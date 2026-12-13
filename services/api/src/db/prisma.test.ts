import { afterEach, describe, expect, it, vi } from 'vitest';

const { queryRaw, disconnect } = vi.hoisted(() => ({
  queryRaw: vi.fn(),
  disconnect: vi.fn(),
}));

vi.mock('@prisma/client', () => ({
  PrismaClient: class {
    $queryRaw = queryRaw;
    $disconnect = disconnect;
  },
}));

describe('Prisma database lifecycle', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('probes the database with a lightweight query', async () => {
    queryRaw.mockResolvedValueOnce([{ '?column?': 1 }]);
    const { checkDatabaseConnection } = await import('./prisma.js');

    await expect(checkDatabaseConnection()).resolves.toBeUndefined();
    expect(queryRaw).toHaveBeenCalledOnce();
  });

  it('disconnects the Prisma client cleanly', async () => {
    disconnect.mockResolvedValueOnce(undefined);
    const { disconnectDatabase } = await import('./prisma.js');

    await expect(disconnectDatabase()).resolves.toBeUndefined();
    expect(disconnect).toHaveBeenCalledOnce();
  });
});
