import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import { env } from './env.ts';

export type DbState = 'unconfigured' | 'connecting' | 'connected' | 'disconnected' | 'error';
export type DbMode = 'external' | 'embedded' | 'none';

let currentState: DbState = 'disconnected';
let currentMode: DbMode = 'none';
let lastErrorMessage: string | null = null;
let listenersAttached = false;
let embeddedServer: { getUri: () => string; stop: () => Promise<boolean> } | null = null;
let externalFailureNotice: string | null = null;

function formatMongoError(err: unknown): string {
  const raw = err instanceof Error ? err.message : 'Failed to connect to MongoDB';
  if (/tlsv1 alert internal error|ssl alert number 80|0A000438/i.test(raw)) {
    return 'External MongoDB Atlas rejected the TLS handshake (SSL alert 80 — IP not allowlisted in Atlas → Network Access).';
  }
  if (/authentication failed|bad auth/i.test(raw)) {
    return 'External MongoDB authentication failed. Verify username/password in MONGODB_URI.';
  }
  if (/ENOTFOUND|querySrv/i.test(raw)) {
    return 'External MongoDB host could not be resolved.';
  }
  return raw;
}

export function getDbStatus(): {
  status: DbState;
  mode: DbMode;
  configured: boolean;
  ready: boolean;
  message: string;
  externalNotice?: string | null;
} {
  const rs = mongoose.connection.readyState;
  if (rs === 1) {
    return {
      status: 'connected',
      mode: currentMode,
      configured: true,
      ready: true,
      message:
        currentMode === 'embedded'
          ? 'Connected to built-in persistent MongoDB engine'
          : 'Connected to external MongoDB',
      externalNotice: externalFailureNotice,
    };
  }
  if (rs === 2) {
    return {
      status: 'connecting',
      mode: currentMode,
      configured: true,
      ready: false,
      message: 'Connecting to MongoDB...',
      externalNotice: externalFailureNotice,
    };
  }

  return {
    status: currentState === 'error' ? 'error' : 'disconnected',
    mode: currentMode,
    configured: Boolean(env.mongoUri),
    ready: false,
    message: lastErrorMessage || 'Disconnected from MongoDB.',
    externalNotice: externalFailureNotice,
  };
}

export function isDbReady(): boolean {
  return mongoose.connection.readyState === 1;
}

async function startEmbeddedMongo(): Promise<boolean> {
  try {
    currentState = 'connecting';
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    const dbDir = path.resolve(process.cwd(), 'data', 'mongo');
    fs.mkdirSync(dbDir, { recursive: true });

    const server = await MongoMemoryServer.create({
      instance: {
        dbPath: dbDir,
        storageEngine: 'wiredTiger',
      },
    });
    embeddedServer = server;
    const uri = server.getUri('observa');

    await mongoose.connect(uri, {
      maxPoolSize: 15,
      serverSelectionTimeoutMS: 10000,
    });

    currentMode = 'embedded';
    currentState = 'connected';
    lastErrorMessage = null;

    const cleanup = async () => {
      try {
        await mongoose.disconnect();
        await embeddedServer?.stop();
      } catch {
        // ignore shutdown errors
      }
    };
    process.once('SIGINT', cleanup);
    process.once('SIGTERM', cleanup);

    console.log(`[OBSERVA] Built-in persistent MongoDB started at ${dbDir}`);
    return true;
  } catch (err) {
    // Fallback to pure in-memory instance if wiredTiger dbPath lock exists from prior restart
    try {
      const { MongoMemoryServer } = await import('mongodb-memory-server');
      const server = await MongoMemoryServer.create();
      embeddedServer = server;
      const uri = server.getUri('observa');
      await mongoose.connect(uri, { maxPoolSize: 15, serverSelectionTimeoutMS: 10000 });
      currentMode = 'embedded';
      currentState = 'connected';
      lastErrorMessage = null;
      console.log('[OBSERVA] Built-in in-memory MongoDB started (fallback).');
      return true;
    } catch (innerErr) {
      currentMode = 'none';
      currentState = 'error';
      lastErrorMessage =
        innerErr instanceof Error
          ? innerErr.message
          : err instanceof Error
            ? err.message
            : 'Unable to initialize MongoDB.';
      return false;
    }
  }
}

export async function connectDatabase(): Promise<boolean> {
  if (!listenersAttached) {
    listenersAttached = true;
    mongoose.connection.on('connected', () => {
      currentState = 'connected';
      lastErrorMessage = null;
    });
    mongoose.connection.on('disconnected', () => {
      if (currentState !== 'error') {
        currentState = 'disconnected';
      }
    });
    mongoose.connection.on('error', (err) => {
      if (currentMode === 'external') {
        lastErrorMessage = formatMongoError(err);
      }
    });
  }

  // First try external MONGODB_URI if supplied
  if (env.mongoUri) {
    try {
      currentState = 'connecting';
      const isSrv = env.mongoUri.startsWith('mongodb+srv://');
      await mongoose.connect(env.mongoUri, {
        serverSelectionTimeoutMS: 7000,
        connectTimeoutMS: 7000,
        socketTimeoutMS: 45000,
        maxPoolSize: 15,
        family: 4,
        ...(isSrv ? { tls: true } : {}),
      });
      currentMode = 'external';
      currentState = 'connected';
      lastErrorMessage = null;
      externalFailureNotice = null;
      return true;
    } catch (err) {
      externalFailureNotice = formatMongoError(err);
      console.warn(`[OBSERVA] ${externalFailureNotice} Falling back to built-in MongoDB engine.`);
      try {
        await mongoose.disconnect();
      } catch {
        // ignore disconnect errors before fallback
      }
    }
  } else {
    externalFailureNotice = null;
  }

  return startEmbeddedMongo();
}
