/** Errors we throw on purpose. The error handler turns them into { error: { code, message } }. */
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const badRequest = (code: string, message: string, details?: unknown) => new AppError(400, code, message, details);
export const unauthorized = (message = 'Please log in again') => new AppError(401, 'unauthorized', message);
export const forbidden = (message = 'You are not allowed to do this', code = 'forbidden') => new AppError(403, code, message);
export const notFound = (message = 'Not found') => new AppError(404, 'not_found', message);
export const conflict = (code: string, message: string) => new AppError(409, code, message);
export const unprocessable = (code: string, message: string, details?: unknown) => new AppError(422, code, message, details);
export const tooMany = (message: string, retryAfterSec?: number) =>
  new AppError(429, 'rate_limited', message, retryAfterSec ? { retryAfterSec } : undefined);
