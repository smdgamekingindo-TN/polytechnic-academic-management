import express, { type Express } from 'express';
import helmet from 'helmet';
import { errorHandler } from './middleware/error-handler.js';

export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/v1/health/live', (_request, response) => {
    response.status(200).json({ status: 'ok' });
  });

  app.get('/api/v1/health/ready', (_request, response) => {
    // Database readiness will be added with the persistence phase.
    response.status(200).json({ status: 'ready', dependencies: { database: 'not_configured' } });
  });

  app.use((_request, response) => {
    response.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'The requested resource was not found.',
      },
    });
  });

  app.use(errorHandler);

  return app;
}
