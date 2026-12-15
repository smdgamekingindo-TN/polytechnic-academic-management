import express, { Router } from 'express';
import { pipeline } from 'node:stream/promises';
import { z } from 'zod';
import { authenticate, requireRoles } from '../middleware/authentication.js';
import { validateBody } from '../middleware/validation.js';
import { GoogleDriveStorageError } from '../resources/google-drive.js';
import * as service from '../resources/service.js';

const router = Router();
const uploadSchema = z
  .object({
    curriculumId: z.string().uuid().optional(),
    branchId: z.string().uuid().optional(),
    subjectId: z.string().uuid().optional(),
    unitId: z.string().uuid().optional(),
    topicId: z.string().uuid().optional(),
    semester: z.number().int().min(1).max(6).optional(),
    resourceType: z.enum([
      'OFFICIAL_SYLLABUS',
      'TEXTBOOK',
      'TEACHER_NOTES',
      'REFERENCE',
      'SAMPLE_PAPER',
      'OTHER',
    ]),
    title: z.string().trim().min(2).max(180),
    description: z.string().trim().max(2000).optional(),
    fileName: z
      .string()
      .trim()
      .min(1)
      .max(255)
      .regex(/^[^/\\\\]+$/),
    mimeType: z.string().min(1).max(120),
    sizeBytes: z.number().int().positive().max(25 * 1024 * 1024),
  })
  .refine(
    (value) => !value.unitId || Boolean(value.subjectId),
    'A unit must belong to a selected curriculum subject.',
  )
  .refine(
    (value) => !value.topicId || Boolean(value.unitId),
    'A topic must belong to a selected unit.',
  );

const uuidSchema = z.string().uuid();
const scope = (req: import('express').Request) => ({
  collegeId: req.auth!.collegeId,
  role: req.auth!.role,
  branchIds: req.auth!.branchIds,
});

function handleStorageError(
  error: unknown,
  res: express.Response,
  next: express.NextFunction,
): void {
  if (error instanceof GoogleDriveStorageError) {
    res.status(error.statusCode).json({
      error: { code: error.code, message: error.message },
    });
    return;
  }
  next(error);
}

router.use(authenticate);

router.get('/resources', async (req, res, next) => {
  try {
    const parsedSemester =
      req.query.semester === undefined ? undefined : Number(req.query.semester);
    if (
      parsedSemester !== undefined &&
      (!Number.isInteger(parsedSemester) ||
        parsedSemester < 1 ||
        parsedSemester > 6)
    ) {
      res.status(400).json({
        error: {
          code: 'INVALID_SEMESTER',
          message: 'Semester must be between 1 and 6.',
        },
      });
      return;
    }
    const resources = await service.listResources({
      ...scope(req),
      userId: req.auth!.id,
      includePending: req.query.includePending === 'true',
      ...(typeof req.query.curriculumId === 'string'
        ? { curriculumId: req.query.curriculumId }
        : {}),
      ...(typeof req.query.branchId === 'string'
        ? { branchId: req.query.branchId }
        : {}),
      ...(parsedSemester ? { semester: parsedSemester } : {}),
      ...(typeof req.query.subjectId === 'string'
        ? { subjectId: req.query.subjectId }
        : {}),
      ...(typeof req.query.resourceType === 'string'
        ? { resourceType: req.query.resourceType }
        : {}),
      ...(typeof req.query.search === 'string'
        ? { search: req.query.search.trim().slice(0, 80) }
        : {}),
    });
    res.status(200).json({ resources });
  } catch (error) {
    handleStorageError(error, res, next);
  }
});

router.post(
  '/resources/upload',
  requireRoles('ADMIN', 'TEACHER'),
  validateBody(uploadSchema),
  async (req, res, next) => {
    try {
      const result = await service.beginResourceUpload({
        ...scope(req),
        userId: req.auth!.id,
        ...req.body,
      });
      if (result.kind === 'FORBIDDEN') {
        res.status(403).json({
          error: {
            code: 'FORBIDDEN',
            message: 'You do not have access to this branch.',
          },
        });
        return;
      }
      if (result.kind === 'INVALID_ACADEMIC_LINK') {
        res.status(400).json({
          error: {
            code: 'INVALID_ACADEMIC_LINK',
            message:
              'The selected curriculum, branch, subject, unit or topic does not match.',
          },
        });
        return;
      }
      if (result.kind === 'UNSUPPORTED_FILE') {
        res.status(415).json({
          error: {
            code: 'UNSUPPORTED_FILE_TYPE',
            message: 'This file type is not supported.',
          },
        });
        return;
      }
      if (result.kind === 'INVALID_SIZE') {
        res.status(413).json({
          error: {
            code: 'INVALID_FILE_SIZE',
            message: 'File size must be between 1 byte and 25 MB.',
          },
        });
        return;
      }
      res.status(201).json(result);
    } catch (error) {
      handleStorageError(error, res, next);
    }
  },
);

router.put(
  '/resources/:resourceId/content',
  requireRoles('ADMIN', 'TEACHER'),
  express.raw({ type: '*/*', limit: '25mb' }),
  async (req, res, next) => {
    const idParsed = uuidSchema.safeParse(req.params.resourceId);
    if (!idParsed.success) {
      res.status(400).json({
        error: { code: 'INVALID_RESOURCE_ID', message: 'Invalid resource ID.' },
      });
      return;
    }
    try {
      const body = Buffer.isBuffer(req.body)
        ? req.body
        : Buffer.from(req.body ?? '');
      const result = await service.uploadResourceContent({
        ...scope(req),
        userId: req.auth!.id,
        resourceId: idParsed.data,
        content: body,
      });
      if (result.kind === 'INVALID_SIZE') {
        res.status(413).json({
          error: {
            code: 'INVALID_FILE_SIZE',
            message: 'File size must be between 1 byte and 25 MB.',
          },
        });
        return;
      }
      if (result.kind === 'FORBIDDEN') {
        res.status(403).json({
          error: {
            code: 'FORBIDDEN',
            message: 'You can only upload content for your own pending resource.',
          },
        });
        return;
      }
      if (result.kind === 'NOT_FOUND') {
        res.status(404).json({
          error: {
            code: 'RESOURCE_NOT_FOUND',
            message: 'The pending resource was not found.',
          },
        });
        return;
      }
      res.status(200).json({ uploaded: true });
    } catch (error) {
      handleStorageError(error, res, next);
    }
  },
);

router.post(
  '/resources/:resourceId/complete',
  requireRoles('ADMIN', 'TEACHER'),
  async (req, res, next) => {
    const idParsed = uuidSchema.safeParse(req.params.resourceId);
    if (!idParsed.success) {
      res.status(400).json({
        error: { code: 'INVALID_RESOURCE_ID', message: 'Invalid resource ID.' },
      });
      return;
    }
    try {
      const result = await service.completeResourceUpload({
        ...scope(req),
        userId: req.auth!.id,
        resourceId: idParsed.data,
      });
      if (!result) {
        res.status(404).json({
          error: {
            code: 'RESOURCE_NOT_FOUND',
            message:
              'The pending resource was not found in your accessible scope.',
          },
        });
        return;
      }
      if (result.kind === 'FORBIDDEN') {
        res.status(403).json({
          error: {
            code: 'FORBIDDEN',
            message: 'You can only complete your own pending resource.',
          },
        });
        return;
      }
      if (result.kind === 'UPLOAD_NOT_FOUND') {
        res.status(409).json({
          error: {
            code: 'UPLOAD_NOT_FOUND',
            message: 'The uploaded file could not be verified in storage.',
          },
        });
        return;
      }
      res.status(200).json({ resource: result.resource });
    } catch (error) {
      handleStorageError(error, res, next);
    }
  },
);

router.get('/resources/:resourceId/download', async (req, res, next) => {
  const idParsed = uuidSchema.safeParse(req.params.resourceId);
  if (!idParsed.success) {
    res.status(400).json({
      error: { code: 'INVALID_RESOURCE_ID', message: 'Invalid resource ID.' },
    });
    return;
  }
  try {
    const result = await service.getResourceDownload({
      ...scope(req),
      resourceId: idParsed.data,
    });
    if (!result) {
      res.status(404).json({
        error: {
          code: 'RESOURCE_NOT_FOUND',
          message: 'The resource was not found in your accessible scope.',
        },
      });
      return;
    }
    res.status(200).json(result);
  } catch (error) {
    handleStorageError(error, res, next);
  }
});

router.get('/resources/:resourceId/content', async (req, res, next) => {
  const idParsed = uuidSchema.safeParse(req.params.resourceId);
  if (!idParsed.success) {
    res.status(400).json({
      error: { code: 'INVALID_RESOURCE_ID', message: 'Invalid resource ID.' },
    });
    return;
  }
  try {
    const file = await service.readResourceContent({
      ...scope(req),
      resourceId: idParsed.data,
    });
    if (!file) {
      res.status(404).json({
        error: {
          code: 'RESOURCE_NOT_FOUND',
          message: 'The resource file was not found.',
        },
      });
      return;
    }
    const safeHeaderFileName = file.fileName.replace(/[\r\n"]/g, '_');
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${safeHeaderFileName}"`,
    );
    await pipeline(file.stream, res);
  } catch (error) {
    handleStorageError(error, res, next);
  }
});

router.delete('/resources/:resourceId', async (req, res, next) => {
  const idParsed = uuidSchema.safeParse(req.params.resourceId);
  if (!idParsed.success) {
    res.status(400).json({
      error: { code: 'INVALID_RESOURCE_ID', message: 'Invalid resource ID.' },
    });
    return;
  }
  try {
    const result = await service.deleteResource({
      ...scope(req),
      userId: req.auth!.id,
      resourceId: idParsed.data,
    });
    if (result.kind === 'NOT_FOUND') {
      res.status(404).json({
        error: {
          code: 'RESOURCE_NOT_FOUND',
          message: 'The resource was not found in your accessible scope.',
        },
      });
      return;
    }
    if (result.kind === 'FORBIDDEN') {
      res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: 'You can only delete resources you uploaded.',
        },
      });
      return;
    }
    res.status(200).json({ deleted: true });
  } catch (error) {
    handleStorageError(error, res, next);
  }
});

export { router as resourceRouter };
