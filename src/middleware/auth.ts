import type { RequestHandler } from 'express';

import type { AppConfig } from '../config';
import { HttpError } from '../lib/errors';
import { verifyAuthToken } from '../lib/jwt';

export const createRequireAuth = (config: AppConfig): RequestHandler => (req, _res, next) => {
  const header = req.headers.authorization || '';
  const [, token] = header.match(/^Bearer\s+(.+)$/i) || [];
  if (!token) {
    next(new HttpError(401, 'Missing bearer token'));
    return;
  }

  try {
    req.auth = verifyAuthToken(token, config.jwtSecret);
    next();
  } catch (error) {
    next(new HttpError(401, 'Invalid or expired token'));
  }
};
