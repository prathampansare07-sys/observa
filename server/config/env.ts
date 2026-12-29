import crypto from 'crypto';
import dotenv from 'dotenv';

dotenv.config();

const fallbackJwtSecret = crypto.randomBytes(32).toString('hex');

function cleanEnvValue(value?: string): string {
  const trimmed = (value || '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT || 3000),
  mongoUri: cleanEnvValue(process.env.MONGODB_URI),
  jwtSecret: cleanEnvValue(process.env.JWT_SECRET) || fallbackJwtSecret,
  hasConfiguredJwtSecret: Boolean(cleanEnvValue(process.env.JWT_SECRET)),
  corsOrigin: (process.env.CORS_ORIGIN || '').trim(),
  appUrl: (process.env.APP_URL || 'http://localhost:3000').trim(),
  jwtExpiresIn: '7d',
};

export const allowedOrigins: string[] = Array.from(
  new Set(
    [
      ...env.corsOrigin.split(',').map((o) => o.trim()).filter(Boolean),
      env.appUrl,
      'http://localhost:3000',
      'http://127.0.0.1:3000',
    ].filter(Boolean)
  )
);
