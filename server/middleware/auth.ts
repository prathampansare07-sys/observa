import type { NextFunction, Request, Response } from 'express';
import type { HydratedDocument, Types } from 'mongoose';
import { getDbStatus, isDbReady } from '../config/db.ts';
import { Application, User, Workspace } from '../models/index.ts';
import type { IApplication, IUser, IWorkspace, UserRole } from '../models/index.ts';
import {
  AUTH_COOKIE_NAME,
  hashApiKey,
  isValidObjectId,
  verifyAuthToken,
} from '../utils/security.ts';

export interface AuthenticatedRequest extends Request {
  user?: HydratedDocument<IUser>;
  workspace?: HydratedDocument<IWorkspace>;
  authViaCookie?: boolean;
  monitoredApp?: HydratedDocument<IApplication>;
}

export function requireDb(_req: Request, res: Response, next: NextFunction): void {
  if (!isDbReady()) {
    const db = getDbStatus();
    res.status(503).json({
      error: db.message,
      code: 'DATABASE_UNAVAILABLE',
      database: db,
    });
    return;
  }
  next();
}

export function extractTokenFromRequest(req: Request): {
  token: string | null;
  viaCookie: boolean;
} {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return { token, viaCookie: false };
  }

  const cookieToken = req.cookies?.[AUTH_COOKIE_NAME];
  if (typeof cookieToken === 'string' && cookieToken.trim()) {
    return { token: cookieToken.trim(), viaCookie: true };
  }

  return { token: null, viaCookie: false };
}

function passesCookieCsrfCheck(req: Request): boolean {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase())) {
    return true;
  }
  if (req.headers['x-requested-with'] === 'OBSERVA') {
    return true;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().split(',')[0].trim();
  if (typeof origin === 'string' && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) return true;
    } catch {
      return false;
    }
  }
  return false;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!isDbReady()) {
    const db = getDbStatus();
    res.status(503).json({ error: db.message, code: 'DATABASE_UNAVAILABLE', database: db });
    return;
  }

  const { token, viaCookie } = extractTokenFromRequest(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  if (viaCookie && !passesCookieCsrfCheck(req)) {
    res.status(403).json({ error: 'Cross-origin mutation blocked.' });
    return;
  }

  try {
    const payload = verifyAuthToken(token);
    if (!isValidObjectId(payload.sub)) {
      res.status(401).json({ error: 'Invalid session credentials.' });
      return;
    }

    const user = await User.findById(payload.sub).exec();
    if (!user) {
      res.status(401).json({ error: 'Account not found or session expired.' });
      return;
    }

    const requestedWorkspace = req.headers['x-workspace-id'];
    let targetWorkspaceId = user.activeWorkspaceId.toString();

    if (
      typeof requestedWorkspace === 'string' &&
      isValidObjectId(requestedWorkspace) &&
      user.workspaceIds.some((id: Types.ObjectId) => id.toString() === requestedWorkspace)
    ) {
      targetWorkspaceId = requestedWorkspace;
    }

    const workspace = await Workspace.findById(targetWorkspaceId).exec();
    if (!workspace) {
      res.status(403).json({ error: 'Workspace access denied.' });
      return;
    }

    req.user = user;
    req.workspace = workspace;
    req.authViaCookie = viaCookie;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired session token.' });
  }
}

export function requireRoles(...allowed: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowed.includes(req.user.role)) {
      res.status(403).json({
        error: `Insufficient permissions. Requires one of: ${allowed.join(', ')}.`,
      });
      return;
    }
    next();
  };
}

export async function authenticateApiKey(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!isDbReady()) {
    const db = getDbStatus();
    res.status(503).json({ error: db.message, code: 'DATABASE_UNAVAILABLE', database: db });
    return;
  }

  const rawKey = req.headers['x-observa-key'];
  if (typeof rawKey !== 'string' || !rawKey.trim() || rawKey.trim().length < 16) {
    res.status(401).json({ error: 'Missing or invalid x-observa-key header.' });
    return;
  }

  try {
    const hash = hashApiKey(rawKey);
    const app = await Application.findOne({ apiKeyHash: hash }).exec();
    if (!app) {
      res.status(401).json({ error: 'Invalid application API key.' });
      return;
    }
    if (!app.monitoringEnabled) {
      res.status(403).json({ error: 'Monitoring is currently disabled for this application.' });
      return;
    }

    req.monitoredApp = app;
    next();
  } catch {
    res.status(500).json({ error: 'Failed to verify API key.' });
  }
}
