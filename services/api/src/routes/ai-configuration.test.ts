import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  role: 'ADMIN' as 'ADMIN' | 'HOD' | 'TEACHER',
  service: { getAiConfiguration: vi.fn(), saveAiConfiguration: vi.fn(), removeAiConfiguration: vi.fn(), testAiConfiguration: vi.fn() },
}));
vi.mock('../middleware/authentication.js', () => ({
  authenticate: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    req.auth = {
      id: '00000000-0000-4000-8000-000000000010', email: 'admin@example.test',
      fullName: 'Admin', role: state.role, collegeId: '00000000-0000-4000-8000-000000000001',
      teacherId: null, branchIds: [],
    };
    next();
  },
  requireRoles: (...roles: Array<'ADMIN' | 'HOD' | 'TEACHER'>) =>
    (req: express.Request, res: express.Response, next: express.NextFunction) => {
      if (!req.auth || !roles.includes(req.auth.role)) {
        res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Forbidden.' } });
        return;
      }
      next();
    },
}));
vi.mock('../ai/configuration-service.js', () => state.service);
import { aiConfigurationRouter } from './ai-configuration.js';
import { errorHandler } from '../middleware/error-handler.js';

const app = () => {
  const instance = express();
  instance.use(express.json());
  instance.use('/api/v1', aiConfigurationRouter);
  instance.use(errorHandler);
  return instance;
};

describe('Admin Gemini configuration routes', () => {
  beforeEach(() => { vi.clearAllMocks(); state.role = 'ADMIN'; });

  it('returns only safe configuration metadata', async () => {
    state.service.getAiConfiguration.mockResolvedValue({ provider: 'GEMINI', configured: true, enabled: true, model: 'gemini-2.5-flash', updatedAt: null });
    const response = await request(app()).get('/api/v1/admin/ai-configuration');
    expect(response.status).toBe(200);
    expect(response.body.configuration).not.toHaveProperty('apiKey');
    expect(response.body.configuration).not.toHaveProperty('encryptedApiKey');
  });

  it('allows an Admin to save a server-side key', async () => {
    state.service.saveAiConfiguration.mockResolvedValue({ kind: 'OK', configuration: { provider: 'GEMINI', configured: true, enabled: true, model: 'gemini-2.5-flash', updatedAt: null } });
    const response = await request(app()).put('/api/v1/admin/ai-configuration').send({ apiKey: 'AIzaSyExampleKeyThatIsLongEnough123', model: 'gemini-2.5-flash', enabled: true });
    expect(response.status).toBe(200);
    expect(state.service.saveAiConfiguration).toHaveBeenCalledWith(expect.objectContaining({ collegeId: '00000000-0000-4000-8000-000000000001' }));
    expect(response.body.configuration).not.toHaveProperty('apiKey');
  });

  it('blocks HOD and Teacher access', async () => {
    state.role = 'HOD';
    const response = await request(app()).get('/api/v1/admin/ai-configuration');
    expect(response.status).toBe(403);
    expect(state.service.getAiConfiguration).not.toHaveBeenCalled();
  });

  it('reports an unset key without persisting anything', async () => {
    state.service.saveAiConfiguration.mockResolvedValue({ kind: 'MISSING_API_KEY' });
    const response = await request(app()).put('/api/v1/admin/ai-configuration').send({ model: 'gemini-2.5-flash', enabled: true });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('GEMINI_API_KEY_REQUIRED');
  });
});
