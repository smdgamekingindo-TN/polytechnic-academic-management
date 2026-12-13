import type { RequestHandler } from 'express';
import { z } from 'zod';

export class RequestValidationError extends Error {
  constructor(readonly issues: z.ZodIssue[]) {
    super('Request validation failed.');
    this.name = 'RequestValidationError';
  }
}

export function validateBody<TSchema extends z.ZodType>(schema: TSchema): RequestHandler {
  return (request, _response, next) => {
    const result = schema.safeParse(request.body);

    if (!result.success) {
      next(new RequestValidationError(result.error.issues));
      return;
    }

    request.body = result.data;
    next();
  };
}
