import express from 'express';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { z } from 'zod';
import { createApp } from './app.js';
import { errorHandler } from './middleware/error-handler.js';
import { validateBody } from './middleware/validation.js';

describe('PAMS API health endpoints', () => {
  const app = createApp();

  it('reports that the process is alive', async () => {
    const response = await request(app).get('/api/v1/health/live');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  it('reports readiness without claiming a database is configured', async () => {
    const response = await request(app).get('/api/v1/health/ready');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      status: 'ready',
      dependencies: { database: 'not_configured' },
    });
  });

  it('returns a consistent JSON error for unknown routes', async () => {
    const response = await request(app).get('/not-a-route');

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });
});

describe('request validation middleware', () => {
  const schema = z.object({ name: z.string().min(2) });
  const app = express();

  app.use(express.json());
  app.post('/validated', validateBody(schema), (request, response) => {
    response.status(200).json({ accepted: request.body });
  });
  app.use(errorHandler);

  it('accepts a valid request body', async () => {
    const response = await request(app).post('/validated').send({ name: 'PAMS' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ accepted: { name: 'PAMS' } });
  });

  it('returns field-level details for an invalid request body', async () => {
    const response = await request(app).post('/validated').send({ name: 'x' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details).toEqual([
      { path: 'name', message: expect.any(String) },
    ]);
  });

  it('returns a consistent error for malformed JSON', async () => {
    const response = await request(app)
      .post('/validated')
      .set('Content-Type', 'application/json')
      .send('{"name":');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_JSON');
  });
});
