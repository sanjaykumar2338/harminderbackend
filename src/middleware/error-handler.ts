import type { ErrorRequestHandler } from 'express';

import { toErrorResponse } from '../lib/http';

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  const response = toErrorResponse(error);
  res.status(response.statusCode).json(response.body);
};
