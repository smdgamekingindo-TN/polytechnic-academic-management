import 'dotenv/config';
import { z } from 'zod';
import { createApp } from './app.js';
import { checkDatabaseConnection, disconnectDatabase } from './db/prisma.js';

const environmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
  DATABASE_URL: z.string().url(),
  AUTH_ACCESS_TOKEN_SECRET: z.string().min(32),
});

const environment = environmentSchema.safeParse(process.env);

if (!environment.success) {
  console.error('Invalid server environment configuration:', environment.error.flatten().fieldErrors);
  process.exit(1);
}

const app = createApp(checkDatabaseConnection);
const server = app.listen(environment.data.PORT, () => {
  console.info(`PAMS API listening on port ${environment.data.PORT}`);
});

let shuttingDown = false;

function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  console.info(`Received ${signal}; shutting down HTTP server.`);

  server.close((serverError) => {
    void disconnectDatabase()
      .catch((databaseError: unknown) => {
        console.error('Prisma shutdown failed:', databaseError);
        process.exitCode = 1;
      })
      .finally(() => {
        if (serverError) {
          console.error('HTTP server shutdown failed:', serverError);
          process.exitCode = 1;
        }
      });
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
