import { z } from 'zod';
import { createApp } from './app.js';

const environmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
});

const environment = environmentSchema.safeParse(process.env);

if (!environment.success) {
  console.error('Invalid server environment configuration:', environment.error.flatten().fieldErrors);
  process.exit(1);
}

const app = createApp();
const server = app.listen(environment.data.PORT, () => {
  console.info(`PAMS API listening on port ${environment.data.PORT}`);
});

function shutdown(signal: string): void {
  console.info(`Received ${signal}; shutting down HTTP server.`);
  server.close((error) => {
    if (error) {
      console.error('HTTP server shutdown failed:', error);
      process.exitCode = 1;
    }
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));