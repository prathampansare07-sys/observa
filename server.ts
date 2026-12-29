import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { connectDatabase, getDbStatus } from './server/config/db.ts';
import { allowedOrigins, env } from './server/config/env.ts';
import { errorHandler } from './server/middleware/errorHandler.ts';
import { initSocketServer } from './server/realtime/socket.ts';
import authRoutes from './server/routes/auth.ts';
import appRoutes from './server/routes/apps.ts';
import monitorRoutes from './server/routes/monitor.ts';
import errorRoutes from './server/routes/errors.ts';
import {
  alertsRouter,
  incidentsRouter,
  notificationsRouter,
} from './server/routes/incidents.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function bootstrap() {
  const app = express();
  const httpServer = http.createServer(app);

  app.set('trust proxy', 1);

  // Security headers tuned for Vite preview iframe compatibility
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      frameguard: false,
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (allowedOrigins.includes(origin)) return callback(null, true);
        try {
          const parsed = new URL(origin);
          if (parsed.hostname.endsWith('.run.app') || parsed.hostname === 'localhost') {
            return callback(null, true);
          }
        } catch {
          return callback(null, false);
        }
        return callback(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'x-observa-key',
        'x-workspace-id',
        'x-requested-with',
      ],
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '512kb' }));
  app.use(express.urlencoded({ extended: false, limit: '256kb' }));

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 600,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Please slow down.' },
  });

  // Public health endpoint reporting real backend & MongoDB status
  app.get('/api/health', (_req, res) => {
    const db = getDbStatus();
    res.json({
      status: 'ok',
      service: 'OBSERVA API',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      database: db,
      authConfigured: env.hasConfiguredJwtSecret,
    });
  });

  app.use('/api', apiLimiter);
  app.use('/api/auth', authRoutes);
  app.use('/api/apps', appRoutes);
  app.use('/api/monitor', monitorRoutes);
  app.use('/api/errors', errorRoutes);
  app.use('/api/incidents', incidentsRouter);
  app.use('/api/alerts', alertsRouter);
  app.use('/api/notifications', notificationsRouter);

  // Explicit 404 for unknown API paths
  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Centralized error handling before SPA fallback
  app.use(errorHandler);

  // Initialize authenticated Socket.IO server on same HTTP port
  initSocketServer(httpServer);

  // Mount Vite middleware in development or static dist in production
  if (!env.isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, fs.existsSync(path.resolve(__dirname, 'dist')) ? 'dist' : '../dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Attempt MongoDB connection without blocking HTTP boot
  connectDatabase().then((connected) => {
    if (connected) {
      console.log('[OBSERVA] Connected to MongoDB.');
    } else {
      console.log(`[OBSERVA] ${getDbStatus().message}`);
    }
  });

  httpServer.listen(env.port, '0.0.0.0', () => {
    console.log(`[OBSERVA] Server listening on http://localhost:${env.port}`);
  });
}

bootstrap().catch((err) => {
  console.error('[OBSERVA] Fatal startup error:', err);
  process.exit(1);
});
