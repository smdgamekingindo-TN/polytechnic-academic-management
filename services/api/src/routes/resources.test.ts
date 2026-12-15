import express from 'express';
import { Readable } from 'node:stream';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  role: 'TEACHER' as 'ADMIN' | 'HOD' | 'TEACHER',
  service: {
    listResources: vi.fn(),
    beginResourceUpload: vi.fn(),
    uploadResourceContent: vi.fn(),
    completeResourceUpload: vi.fn(),
    getResourceDownload: vi.fn(),
    readResourceContent: vi.fn(),
    deleteResource: vi.fn(),
  },
}));

vi.mock('../middleware/authentication.js', () => ({
  authenticate: (
    req: express.Request,
    _res: express.Response,
    next: express.NextFunction,
  ) => {
    req.auth = {
      id: '00000000-0000-4000-8000-000000000010',
      email: 'teacher@example.test',
      fullName: 'Teacher',
      role: state.role,
      collegeId: '00000000-0000-4000-8000-000000000001',
      teacherId: '00000000-0000-4000-8000-000000000020',
      branchIds: ['00000000-0000-4000-8000-000000000002'],
    };
    next();
  },
  requireRoles:
    (...roles: Array<'ADMIN' | 'HOD' | 'TEACHER'>) =>
    (
      req: express.Request,
      res: express.Response,
      next: express.NextFunction,
    ) => {
      if (!req.auth || !roles.includes(req.auth.role)) {
        res
          .status(403)
          .json({ error: { code: 'FORBIDDEN', message: 'Forbidden.' } });
        return;
      }
      next();
    },
}));
vi.mock('../resources/service.js', () => state.service);

import { errorHandler } from '../middleware/error-handler.js';
import { GoogleDriveStorageError } from '../resources/google-drive.js';
import { resourceRouter } from './resources.js';

const app = () => {
  const instance = express();
  instance.use(express.json());
  instance.use('/api/v1', resourceRouter);
  instance.use(errorHandler);
  return instance;
};

const resourceId = '00000000-0000-4000-8000-000000000099';
const payload = {
  resourceType: 'TEACHER_NOTES',
  title: 'Unit 1 notes',
  fileName: 'unit-1.pdf',
  mimeType: 'application/pdf',
  sizeBytes: 1200,
};

describe('shared resource routes (Google Drive v3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.role = 'TEACHER';
  });

  it('lists resources from the authenticated scope', async () => {
    state.service.listResources.mockResolvedValue([]);
    const response = await request(app()).get('/api/v1/resources?semester=3');
    expect(response.status).toBe(200);
    expect(state.service.listResources).toHaveBeenCalledWith(
      expect.objectContaining({
        collegeId: '00000000-0000-4000-8000-000000000001',
        role: 'TEACHER',
        semester: 3,
      }),
    );
  });

  it('initiates, uploads content, completes, and downloads via authenticated API proxy', async () => {
    state.service.beginResourceUpload.mockResolvedValue({
      kind: 'OK',
      resource: {
        id: resourceId,
        status: 'UPLOADING',
        storageProvider: 'GOOGLE_DRIVE',
      },
      uploadUrl: `/api/v1/resources/${resourceId}/content`,
      method: 'PUT',
      headers: { 'Content-Type': 'application/pdf' },
    });
    const initRes = await request(app())
      .post('/api/v1/resources/upload')
      .send(payload);
    expect(initRes.status).toBe(201);
    expect(initRes.body.uploadUrl).toBe(`/api/v1/resources/${resourceId}/content`);

    state.service.uploadResourceContent.mockResolvedValue({ kind: 'OK' });
    const putRes = await request(app())
      .put(`/api/v1/resources/${resourceId}/content`)
      .set('Content-Type', 'application/pdf')
      .send(Buffer.from('pdf-data'));
    expect(putRes.status).toBe(200);
    expect(putRes.body.uploaded).toBe(true);

    state.service.completeResourceUpload.mockResolvedValue({
      kind: 'OK',
      resource: { id: resourceId, title: 'Unit 1 notes', status: 'READY' },
    });
    const completeRes = await request(app()).post(
      `/api/v1/resources/${resourceId}/complete`,
    );
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.resource.status).toBe('READY');

    state.service.readResourceContent.mockResolvedValue({
      stream: Readable.from(Buffer.from('pdf-data')),
      fileName: 'unit-1.pdf',
      mimeType: 'application/pdf',
    });
    const contentRes = await request(app()).get(
      `/api/v1/resources/${resourceId}/content`,
    );
    expect(contentRes.status).toBe(200);
    expect(contentRes.headers['content-disposition']).toContain('unit-1.pdf');
    expect(Buffer.from(contentRes.body).toString('utf8')).toBe('pdf-data');
  });

  it('fails safely with 503 when Google Drive storage is not configured', async () => {
    state.service.beginResourceUpload.mockRejectedValue(
      new GoogleDriveStorageError(
        'DRIVE_NOT_CONFIGURED',
        'Google Drive resource storage is not configured.',
        503,
      ),
    );
    const response = await request(app())
      .post('/api/v1/resources/upload')
      .send(payload);
    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('DRIVE_NOT_CONFIGURED');
  });

  it('blocks unauthorized cross-college or out-of-scope downloads', async () => {
    state.service.readResourceContent.mockResolvedValue(null);
    const response = await request(app()).get(
      `/api/v1/resources/${resourceId}/content`,
    );
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('RESOURCE_NOT_FOUND');
  });

  it('enforces authorization on resource deletion', async () => {
    state.service.deleteResource.mockResolvedValue({ kind: 'FORBIDDEN' });
    const forbidden = await request(app()).delete(
      `/api/v1/resources/${resourceId}`,
    );
    expect(forbidden.status).toBe(403);

    state.role = 'ADMIN';
    state.service.deleteResource.mockResolvedValue({ kind: 'OK' });
    const allowed = await request(app()).delete(
      `/api/v1/resources/${resourceId}`,
    );
    expect(allowed.status).toBe(200);
    expect(allowed.body.deleted).toBe(true);
  });

  it('rejects unit or topic metadata without its parent link', async () => {
    const response = await request(app())
      .post('/api/v1/resources/upload')
      .send({
        ...payload,
        topicId: '00000000-0000-4000-8000-000000000030',
      });
    expect(response.status).toBe(400);
    expect(state.service.beginResourceUpload).not.toHaveBeenCalled();
  });

  it('prevents HOD users from initiating uploads', async () => {
    state.role = 'HOD';
    const response = await request(app())
      .post('/api/v1/resources/upload')
      .send(payload);
    expect(response.status).toBe(403);
    expect(state.service.beginResourceUpload).not.toHaveBeenCalled();
  });

  it('forbids teachers from uploading content or completing another user pending resource', async () => {
    state.service.uploadResourceContent.mockResolvedValue({ kind: 'FORBIDDEN' });
    const putRes = await request(app())
      .put(`/api/v1/resources/${resourceId}/content`)
      .set('Content-Type', 'application/pdf')
      .send(Buffer.from('pdf-data'));
    expect(putRes.status).toBe(403);

    state.service.completeResourceUpload.mockResolvedValue({ kind: 'FORBIDDEN' });
    const completeRes = await request(app()).post(
      `/api/v1/resources/${resourceId}/complete`,
    );
    expect(completeRes.status).toBe(403);
  });
});
