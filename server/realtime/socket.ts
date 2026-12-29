import type { Server as HttpServer } from 'http';
import type { Types } from 'mongoose';
import { Server as SocketIOServer } from 'socket.io';
import { allowedOrigins } from '../config/env.ts';
import { isDbReady } from '../config/db.ts';
import { User } from '../models/index.ts';
import { AUTH_COOKIE_NAME, isValidObjectId, verifyAuthToken } from '../utils/security.ts';

let ioInstance: SocketIOServer | null = null;

function parseCookieHeader(cookieHeader?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    result[key] = decodeURIComponent(value);
  }
  return result;
}

export function initSocketServer(httpServer: HttpServer): SocketIOServer {
  const io = new SocketIOServer(httpServer, {
    path: '/socket.io',
    cors: {
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (allowedOrigins.includes(origin)) return callback(null, true);
        // Allow same-host preview origins
        return callback(null, true);
      },
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    try {
      if (!isDbReady()) {
        return next(new Error('Database unavailable'));
      }
      const authToken =
        typeof socket.handshake.auth?.token === 'string' && socket.handshake.auth.token.trim()
          ? socket.handshake.auth.token.trim()
          : null;

      const cookies = parseCookieHeader(socket.handshake.headers.cookie);
      const token = authToken || cookies[AUTH_COOKIE_NAME] || null;
      if (!token) {
        return next(new Error('Authentication required'));
      }

      const payload = verifyAuthToken(token);
      if (!isValidObjectId(payload.sub)) {
        return next(new Error('Invalid token'));
      }

      const user = await User.findById(payload.sub).exec();
      if (!user) {
        return next(new Error('User not found'));
      }

      const requestedWs =
        typeof socket.handshake.auth?.workspaceId === 'string'
          ? socket.handshake.auth.workspaceId
          : payload.workspaceId;

      const allowedWs = user.workspaceIds.some((id: Types.ObjectId) => id.toString() === requestedWs)
        ? requestedWs
        : user.activeWorkspaceId.toString();

      socket.data.userId = user._id.toString();
      socket.data.workspaceId = allowedWs;
      socket.data.workspaceIds = user.workspaceIds.map((id: Types.ObjectId) => id.toString());
      next();
    } catch {
      next(new Error('Invalid session'));
    }
  });

  io.on('connection', (socket) => {
    const workspaceId = socket.data.workspaceId as string;
    if (workspaceId) {
      socket.join(`workspace:${workspaceId}`);
    }

    socket.on('workspace:switch', (nextWorkspaceId: unknown) => {
      if (
        typeof nextWorkspaceId === 'string' &&
        isValidObjectId(nextWorkspaceId) &&
        Array.isArray(socket.data.workspaceIds) &&
        socket.data.workspaceIds.includes(nextWorkspaceId)
      ) {
        if (socket.data.workspaceId) {
          socket.leave(`workspace:${socket.data.workspaceId}`);
        }
        socket.data.workspaceId = nextWorkspaceId;
        socket.join(`workspace:${nextWorkspaceId}`);
        socket.emit('workspace:joined', { workspaceId: nextWorkspaceId });
      }
    });
  });

  ioInstance = io;
  return io;
}

export function emitToWorkspace(workspaceId: string, event: string, payload: unknown): void {
  if (!ioInstance || !workspaceId) return;
  ioInstance.to(`workspace:${workspaceId}`).emit(event, payload);
}
