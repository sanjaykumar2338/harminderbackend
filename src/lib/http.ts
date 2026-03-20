import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { ZodError } from 'zod';

import { HttpError } from './errors';

export const asyncHandler =
  (handler: (req: Request, res: Response, next: NextFunction) => Promise<void> | void): RequestHandler =>
  (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };

export const toErrorResponse = (error: unknown) => {
  if (error instanceof HttpError) {
    return {
      statusCode: error.statusCode,
      body: {
        error: error.message,
        details: error.details
      }
    };
  }

  if (error instanceof ZodError) {
    return {
      statusCode: 400,
      body: {
        error: 'Invalid request payload',
        details: error.flatten()
      }
    };
  }

  const message = error instanceof Error ? error.message : 'Internal server error';
  return {
    statusCode: 500,
    body: {
      error: message
    }
  };
};
