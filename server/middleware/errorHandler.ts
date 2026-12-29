import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { env } from '../config/env.ts';

export class HttpError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function asyncHandler<T extends Request>(
  fn: (req: T, res: Response, next: NextFunction) => Promise<unknown>
) {
  return (req: T, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
    res.status(400).json({
      error: details[0]?.message || 'Invalid request payload.',
      details,
    });
    return;
  }

  if (err instanceof HttpError) {
    res.status(err.status).json({
      error: err.message,
      ...(err.code ? { code: err.code } : {}),
    });
    return;
  }

  const maybeErr = err as { name?: string; code?: number; status?: number; message?: string };

  if (maybeErr?.code === 11000) {
    res.status(409).json({ error: 'A record with that unique value already exists.' });
    return;
  }

  if (maybeErr?.name === 'CastError') {
    res.status(400).json({ error: 'Invalid resource identifier format.' });
    return;
  }

  if (maybeErr?.name === 'SyntaxError' && maybeErr?.status === 400) {
    res.status(400).json({ error: 'Malformed JSON payload.' });
    return;
  }

  if (!env.isProd) {
    console.error('[OBSERVA Server Error]', maybeErr?.message || err);
  }

  res.status(maybeErr?.status && maybeErr.status >= 400 && maybeErr.status < 600 ? maybeErr.status : 500).json({
    error: 'An unexpected server error occurred.',
  });
}
