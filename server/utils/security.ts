import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import type { Response } from 'express';
import { env } from '../config/env.ts';
import type { UserRole } from '../models/index.ts';

export const AUTH_COOKIE_NAME = 'observa_session';

export interface AuthTokenPayload {
  sub: string;
  email: string;
  role: UserRole;
  workspaceId: string;
}

export function generateApiKey(environment: string): {
  rawKey: string;
  hash: string;
  prefix: string;
} {
  const envTag =
    environment === 'production' ? 'live' : environment === 'staging' ? 'stg' : 'dev';
  const secretPart = crypto.randomBytes(24).toString('base64url');
  const rawKey = `obs_${envTag}_${secretPart}`;
  const hash = hashApiKey(rawKey);
  const prefix = `${rawKey.slice(0, 14)}...${rawKey.slice(-4)}`;
  return { rawKey, hash, prefix };
}

export function hashApiKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey.trim()).digest('hex');
}

export function signAuthToken(payload: AuthTokenPayload): string {
  return jwt.sign(payload, env.jwtSecret, { expiresIn: env.jwtExpiresIn as jwt.SignOptions['expiresIn'] });
}

export function verifyAuthToken(token: string): AuthTokenPayload {
  const decoded = jwt.verify(token, env.jwtSecret);
  if (typeof decoded !== 'object' || decoded === null || !('sub' in decoded)) {
    throw new Error('Invalid token payload');
  }
  return decoded as AuthTokenPayload;
}

export function setAuthCookie(res: Response, token: string): void {
  const parts = [
    `${AUTH_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=None',
    'Secure',
    'Partitioned',
    `Max-Age=${60 * 60 * 24 * 7}`,
  ];
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearAuthCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    `${AUTH_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=None; Secure; Partitioned; Max-Age=0`
  );
}

export function isValidObjectId(value: unknown): value is string {
  return typeof value === 'string' && mongoose.Types.ObjectId.isValid(value) && /^[a-fA-F0-9]{24}$/.test(value);
}

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const SENSITIVE_KEY_PATTERN =
  /(password|passwd|secret|token|authorization|cookie|api[-_]?key|observa[-_]?key|credit[-_]?card|ssn|bearer|session)/i;

export function sanitizeMetadata(input: unknown, depth = 0): Record<string, unknown> | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input) || depth > 3) {
    return undefined;
  }
  const output: Record<string, unknown> = {};
  const entries = Object.entries(input as Record<string, unknown>).slice(0, 24);
  for (const [key, val] of entries) {
    const cleanKey = key.slice(0, 64);
    if (SENSITIVE_KEY_PATTERN.test(cleanKey)) {
      output[cleanKey] = '[REDACTED]';
      continue;
    }
    if (typeof val === 'string') {
      output[cleanKey] = redactStringSecrets(val.slice(0, 400));
    } else if (typeof val === 'number' || typeof val === 'boolean' || val === null) {
      output[cleanKey] = val;
    } else if (val && typeof val === 'object' && !Array.isArray(val)) {
      output[cleanKey] = sanitizeMetadata(val, depth + 1);
    }
  }
  return output;
}

export function redactStringSecrets(value: string): string {
  return value
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(/obs_(live|stg|dev)_[A-Za-z0-9\-_]+/g, 'obs_$1_[REDACTED]')
    .replace(/(password|token|secret)=([^&\s]+)/gi, '$1=[REDACTED]');
}

export function sanitizeStackTrace(stack?: string): string {
  if (!stack || typeof stack !== 'string') return '';
  return redactStringSecrets(stack).slice(0, 5500);
}

export function buildErrorFingerprint(
  errorType: string,
  message: string,
  endpoint: string
): string {
  const normalizedMsg = message
    .replace(/[0-9a-f]{24}/gi, ':id')
    .replace(/\b\d+\b/g, ':n')
    .trim()
    .slice(0, 240);
  const raw = `${errorType.trim().toLowerCase()}|${endpoint.trim().toLowerCase()}|${normalizedMsg}`;
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 32);
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export function getTimeRangeStart(range?: string): Date {
  const now = Date.now();
  switch (range) {
    case '1h':
      return new Date(now - 60 * 60 * 1000);
    case '6h':
      return new Date(now - 6 * 60 * 60 * 1000);
    case '7d':
      return new Date(now - 7 * 24 * 60 * 60 * 1000);
    case '30d':
      return new Date(now - 30 * 24 * 60 * 60 * 1000);
    case '24h':
    default:
      return new Date(now - 24 * 60 * 60 * 1000);
  }
}

export function percentile(sortedValues: number[], p: number): number {
  if (sortedValues.length === 0) return 0;
  const index = Math.min(
    sortedValues.length - 1,
    Math.max(0, Math.ceil((p / 100) * sortedValues.length) - 1)
  );
  return Math.round(sortedValues[index]);
}
