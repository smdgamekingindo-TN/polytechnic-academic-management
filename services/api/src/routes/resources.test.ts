import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  role: 'TEACHER' as 'ADMIN' | 'HOD' | 'TEACHER',
  service: { listResources: vi.fn(), beginResourceUpload: vi.fn(), completeResourceUpload: vi.fn(), getResourceDownload: vi.fn() },
}));
vi.mock('../middleware/authentication.js', () => ({
  authenticate: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    req.auth = {
      id: '00000000-0000-4000-8000-000000000010', email: 'teacher@example.test',
      fullName: 'Teacher', role: state.role, collegeId: '00000000-0000-4000-8000-000000000001',
      teacherId: '00000000-0000-4000-8000-000000000020',
      branchIds: ['00000000-0000-4000-8000-000000000002'],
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
vi.mock('../resources/service.js', () => state.service);
import { resourceRouter } from './resources.js';
import { errorHandler } from '../middleware/error-handler.js';

const app = () => {
  const instance = express();
  instance.use(express.json());
  instance.use('/api/v1', resourceRouter);
  instance.use(errorHandler);
  return instance;
};
const payload = {
  resourceType: 'TEACHER_NOTES', title: 'Unit 1 notes', fileName: 'unit-1.pdf',
  mimeType: 'application/pdf', sizeBytes: 1200,
};

describe('shared resource routes', () => {
  beforeEach(() => { vi.clearAllMocks(); state.role = 'TEACHER'; });

  it('lists resources from the authenticated scope', async () => {
    state.service.listResources.mockResolvedValue([]);
    const response = await request(app()).get('/api/v1/resources?semester=3');
    expect(response.status).toBe(200);
    expect(state.service.listResources).toHaveBeenCalledWith(expect.objectContaining({
      collegeId: '00000000-0000-4000-8000-000000000001', role: 'TEACHER', semester: 3,
    }));
  });

  it('allows teachers to request a signed upload and does not expose storage credentials', async () => {
    state.service.beginResourceUpload.mockResolvedValue({
      kind: 'OK', resource: { id: 'resource-id', status: 'UPLOADING' },
      uploadUrl: 'https://storage.example.test/signed-upload', method: 'PUT',
      headers: { 'Content-Type': 'application/pdf' },
    });
    const response = await request(app()).post('/api/v1/resources/upload').send(payload);
    expect(response.status).toBe(201);
    expect(response.body.uploadUrl).toContain('signed-upload');
    expect(response.body).not.toHaveProperty('serviceRoleKey');
  });

  it('rejects unit or topic metadata without its parent link', async () => {
    const response = await request(app()).post('/api/v1/resources/upload').send({
      ...payload, topicId: '00000000-0000-4000-8000-000000000030',
    });
    expect(response.status).toBe(400);
    expect(state.service.beginResourceUpload).not.toHaveBeenCalled();
  });

  it('prevents HOD users from initiating uploads', async () => {
    state.role = 'HOD';
    const response = await request(app()).post('/api/v1/resources/upload').send(payload);
    expect(response.status).toBe(403);
    expect(state.service.beginResourceUpload).not.toHaveBeenCalled();
  });
});
