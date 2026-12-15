import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { prisma } from '../db/prisma.js';
import {
  deleteFileFromGoogleDrive,
  downloadStreamFromGoogleDrive,
  getGoogleDriveConfig,
  getResourceStorageProviderMode,
  GoogleDriveStorageError,
  isExplicitLocalResourceStorage,
  uploadFileToGoogleDrive,
  verifyGoogleDriveFile,
} from './google-drive.js';

const allowedMimeTypes = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/msword',
  'application/vnd.ms-excel',
  'application/vnd.ms-powerpoint',
  'text/plain',
  'image/png',
  'image/jpeg',
]);
const maxFileBytes = 25 * 1024 * 1024;

type StorageBackend = 'GOOGLE_DRIVE' | 'LOCAL';

function resolveStorageBackend(): StorageBackend {
  const mode = getResourceStorageProviderMode();
  if (mode === 'LOCAL') return 'LOCAL';
  if (getGoogleDriveConfig()) return 'GOOGLE_DRIVE';
  throw new GoogleDriveStorageError(
    'DRIVE_NOT_CONFIGURED',
    'Google Drive resource storage is not configured. Set GOOGLE_DRIVE_CLIENT_ID, GOOGLE_DRIVE_CLIENT_SECRET, GOOGLE_DRIVE_REFRESH_TOKEN, and GOOGLE_DRIVE_ROOT_FOLDER_ID.',
    503,
  );
}

function localStorageDir(): string {
  return (
    process.env.LOCAL_RESOURCE_STORAGE_DIR ??
    path.resolve(process.cwd(), 'storage', 'resources')
  );
}

function localFilePath(objectPath: string): string {
  const root = path.resolve(localStorageDir());
  const target = path.resolve(root, objectPath);
  if (!target.startsWith(root + path.sep)) {
    throw new Error('Invalid resource path.');
  }
  return target;
}

function branchScopeFilter(role: 'ADMIN' | 'HOD' | 'TEACHER', branchIds: string[]) {
  return role === 'ADMIN'
    ? {}
    : { OR: [{ branchId: null }, { branchId: { in: branchIds } }] };
}

export async function listResources(input: {
  collegeId: string;
  userId?: string;
  role: 'ADMIN' | 'HOD' | 'TEACHER';
  branchIds: string[];
  curriculumId?: string;
  branchId?: string;
  semester?: number;
  subjectId?: string;
  resourceType?: string;
  search?: string;
  includePending?: boolean;
}) {
  const rows = await prisma.academicResource.findMany({
    where: {
      collegeId: input.collegeId,
      deletedAt: null,
      ...(input.includePending && input.userId
        ? {
            OR: [
              { status: 'READY' },
              { status: 'UPLOADING', uploadedById: input.userId },
            ],
          }
        : { status: 'READY' }),
      ...branchScopeFilter(input.role, input.branchIds),
      ...(input.curriculumId ? { curriculumId: input.curriculumId } : {}),
      ...(input.branchId ? { branchId: input.branchId } : {}),
      ...(input.semester ? { semester: input.semester } : {}),
      ...(input.subjectId ? { curriculumSubjectId: input.subjectId } : {}),
      ...(input.resourceType ? { resourceType: input.resourceType } : {}),
      ...(input.search
        ? {
            AND: [
              {
                OR: [
                  { title: { contains: input.search, mode: 'insensitive' } },
                  { fileName: { contains: input.search, mode: 'insensitive' } },
                ],
              },
            ],
          }
        : {}),
    },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      curriculumId: true,
      branchId: true,
      curriculumSubjectId: true,
      unitId: true,
      topicId: true,
      semester: true,
      resourceType: true,
      title: true,
      description: true,
      fileName: true,
      mimeType: true,
      sizeBytes: true,
      storageProvider: true,
      lastError: true,
      status: true,
      createdAt: true,
      uploadedBy: { select: { id: true, fullName: true, role: true } },
    },
    take: 100,
  });
  return rows.map((resource) => ({
    ...resource,
    sizeBytes: Number(resource.sizeBytes),
  }));
}

export async function beginResourceUpload(input: {
  collegeId: string;
  userId: string;
  role: 'ADMIN' | 'HOD' | 'TEACHER';
  branchIds: string[];
  curriculumId?: string;
  branchId?: string;
  subjectId?: string;
  unitId?: string;
  topicId?: string;
  semester?: number;
  resourceType: string;
  title: string;
  description?: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}) {
  if (!allowedMimeTypes.has(input.mimeType)) {
    return { kind: 'UNSUPPORTED_FILE' as const };
  }
  if (input.sizeBytes < 1 || input.sizeBytes > maxFileBytes) {
    return { kind: 'INVALID_SIZE' as const };
  }
  if (
    input.role !== 'ADMIN' &&
    input.branchId &&
    !input.branchIds.includes(input.branchId)
  ) {
    return { kind: 'FORBIDDEN' as const };
  }

  if (input.curriculumId) {
    const curriculum = await prisma.curriculum.findFirst({
      where: {
        id: input.curriculumId,
        collegeId: input.collegeId,
        ...(input.branchId
          ? { branches: { some: { branchId: input.branchId } } }
          : {}),
      },
      select: { id: true },
    });
    if (!curriculum) return { kind: 'INVALID_ACADEMIC_LINK' as const };
  }
  if (input.subjectId) {
    const subject = await prisma.curriculumSubject.findFirst({
      where: {
        id: input.subjectId,
        curriculum: { collegeId: input.collegeId },
        ...(input.role === 'ADMIN'
          ? {}
          : { branchId: { in: input.branchIds } }),
      },
      select: {
        id: true,
        curriculumId: true,
        branchId: true,
        semester: true,
      },
    });
    if (
      !subject ||
      (input.curriculumId && subject.curriculumId !== input.curriculumId) ||
      (input.branchId && subject.branchId !== input.branchId) ||
      (input.semester && subject.semester !== input.semester)
    ) {
      return { kind: 'INVALID_ACADEMIC_LINK' as const };
    }
    input.curriculumId = subject.curriculumId;
    input.branchId = subject.branchId;
    input.semester = subject.semester;
  }
  if (input.unitId) {
    const unit = await prisma.curriculumUnit.findFirst({
      where: {
        id: input.unitId,
        subject: {
          ...(input.subjectId ? { id: input.subjectId } : {}),
          curriculum: { collegeId: input.collegeId },
        },
      },
      select: { id: true, curriculumSubjectId: true },
    });
    if (!unit || (input.subjectId && unit.curriculumSubjectId !== input.subjectId)) {
      return { kind: 'INVALID_ACADEMIC_LINK' as const };
    }
  }
  if (input.topicId) {
    if (!input.unitId) return { kind: 'INVALID_ACADEMIC_LINK' as const };
    const topic = await prisma.curriculumTopic.findFirst({
      where: {
        id: input.topicId,
        unit: {
          id: input.unitId,
          subject: { curriculum: { collegeId: input.collegeId } },
        },
      },
      select: { id: true },
    });
    if (!topic) return { kind: 'INVALID_ACADEMIC_LINK' as const };
  }

  const backend = resolveStorageBackend();
  const id = randomUUID();
  const safeFileName = input.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const objectPath = `${input.collegeId}/${id}/${safeFileName}`;

  const resource = await prisma.academicResource.create({
    data: {
      id,
      collegeId: input.collegeId,
      uploadedById: input.userId,
      objectPath,
      storageProvider: backend,
      ...(input.curriculumId ? { curriculumId: input.curriculumId } : {}),
      ...(input.branchId ? { branchId: input.branchId } : {}),
      ...(input.subjectId ? { curriculumSubjectId: input.subjectId } : {}),
      ...(input.unitId ? { unitId: input.unitId } : {}),
      ...(input.topicId ? { topicId: input.topicId } : {}),
      ...(input.semester ? { semester: input.semester } : {}),
      resourceType: input.resourceType,
      title: input.title,
      ...(input.description ? { description: input.description } : {}),
      fileName: input.fileName,
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
    },
    select: { id: true, objectPath: true, status: true, storageProvider: true },
  });

  return {
    kind: 'OK' as const,
    resource,
    uploadUrl: `/api/v1/resources/${id}/content`,
    method: 'PUT' as const,
    headers: { 'Content-Type': input.mimeType },
  };
}

export async function uploadResourceContent(input: {
  collegeId: string;
  userId: string;
  resourceId: string;
  role: 'ADMIN' | 'HOD' | 'TEACHER';
  branchIds: string[];
  content: Buffer;
}) {
  if (input.content.byteLength < 1 || input.content.byteLength > maxFileBytes) {
    return { kind: 'INVALID_SIZE' as const };
  }

  const resource = await prisma.academicResource.findFirst({
    where: {
      id: input.resourceId,
      collegeId: input.collegeId,
      deletedAt: null,
      status: 'UPLOADING',
      ...branchScopeFilter(input.role, input.branchIds),
    },
    select: {
      id: true,
      uploadedById: true,
      driveFileId: true,
      objectPath: true,
      fileName: true,
      mimeType: true,
      storageProvider: true,
    },
  });
  if (!resource) return { kind: 'NOT_FOUND' as const };
  if (input.role === 'TEACHER' && resource.uploadedById !== input.userId) {
    return { kind: 'FORBIDDEN' as const };
  }

  const backend = resolveStorageBackend();
  const previousDriveFileId = resource.driveFileId;
  try {
    if (backend === 'GOOGLE_DRIVE') {
      const uploaded = await uploadFileToGoogleDrive({
        fileName: `${resource.id}_${resource.fileName}`,
        mimeType: resource.mimeType,
        content: input.content,
      });
      await prisma.$transaction(async (tx) => {
        await tx.academicResource.update({
          where: { id: resource.id },
          data: {
            driveFileId: uploaded.id,
            storageProvider: 'GOOGLE_DRIVE',
            sizeBytes: BigInt(input.content.byteLength),
            lastError: null,
          },
        });
        await tx.resourceAuditEvent.create({
          data: {
            resourceId: resource.id,
            actorId: input.userId,
            action: 'UPLOADED_TO_DRIVE',
            details: `Stored in Google Drive (${uploaded.id})`,
          },
        });
      });
      if (previousDriveFileId && previousDriveFileId !== uploaded.id) {
        await deleteFileFromGoogleDrive(previousDriveFileId).catch(() => undefined);
      }
    } else {
      const target = localFilePath(resource.objectPath);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, input.content);
      await prisma.academicResource.update({
        where: { id: resource.id },
        data: {
          storageProvider: 'LOCAL',
          sizeBytes: BigInt(input.content.byteLength),
          lastError: null,
        },
      });
    }
    return { kind: 'OK' as const };
  } catch (error) {
    const message =
      error instanceof Error ? error.message.slice(0, 500) : 'Upload failed.';
    await prisma.academicResource.update({
      where: { id: resource.id },
      data: { lastError: message },
    });
    throw error;
  }
}

export async function completeResourceUpload(input: {
  collegeId: string;
  userId?: string;
  resourceId: string;
  role: 'ADMIN' | 'HOD' | 'TEACHER';
  branchIds: string[];
}) {
  const resource = await prisma.academicResource.findFirst({
    where: {
      id: input.resourceId,
      collegeId: input.collegeId,
      deletedAt: null,
      status: 'UPLOADING',
      ...branchScopeFilter(input.role, input.branchIds),
    },
    select: {
      id: true,
      uploadedById: true,
      objectPath: true,
      driveFileId: true,
      storageProvider: true,
    },
  });
  if (!resource) return null;
  if (
    input.role === 'TEACHER' &&
    input.userId &&
    resource.uploadedById !== input.userId
  ) {
    return { kind: 'FORBIDDEN' as const };
  }

  if (resource.storageProvider === 'LOCAL') {
    if (!isExplicitLocalResourceStorage()) {
      return { kind: 'UPLOAD_NOT_FOUND' as const };
    }
    try {
      await stat(localFilePath(resource.objectPath));
    } catch {
      return { kind: 'UPLOAD_NOT_FOUND' as const };
    }
  } else {
    if (!resource.driveFileId) {
      return { kind: 'UPLOAD_NOT_FOUND' as const };
    }
    const verified = await verifyGoogleDriveFile(resource.driveFileId);
    if (!verified) {
      return { kind: 'UPLOAD_NOT_FOUND' as const };
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const next = await tx.academicResource.update({
      where: { id: resource.id },
      data: { status: 'READY', lastError: null },
      select: { id: true, title: true, status: true, driveFileId: true },
    });
    if (input.userId) {
      await tx.resourceAuditEvent.create({
        data: {
          resourceId: resource.id,
          actorId: input.userId,
          action: 'PUBLISHED',
          details: 'Verified upload and marked resource READY',
        },
      });
    }
    return next;
  });
  return { kind: 'OK' as const, resource: updated };
}

export async function getResourceDownload(input: {
  collegeId: string;
  resourceId: string;
  role: 'ADMIN' | 'HOD' | 'TEACHER';
  branchIds: string[];
}) {
  const resource = await prisma.academicResource.findFirst({
    where: {
      id: input.resourceId,
      collegeId: input.collegeId,
      deletedAt: null,
      status: 'READY',
      ...branchScopeFilter(input.role, input.branchIds),
    },
    select: { id: true, fileName: true },
  });
  if (!resource) return null;

  return {
    url: `/api/v1/resources/${resource.id}/content`,
    fileName: resource.fileName,
  };
}

export async function readResourceContent(input: {
  collegeId: string;
  resourceId: string;
  role: 'ADMIN' | 'HOD' | 'TEACHER';
  branchIds: string[];
}): Promise<{ stream: Readable; fileName: string; mimeType: string } | null> {
  const resource = await prisma.academicResource.findFirst({
    where: {
      id: input.resourceId,
      collegeId: input.collegeId,
      deletedAt: null,
      status: 'READY',
      ...branchScopeFilter(input.role, input.branchIds),
    },
    select: {
      id: true,
      objectPath: true,
      driveFileId: true,
      storageProvider: true,
      fileName: true,
      mimeType: true,
    },
  });
  if (!resource) return null;

  if (resource.storageProvider === 'LOCAL') {
    if (!isExplicitLocalResourceStorage()) return null;
    try {
      const target = localFilePath(resource.objectPath);
      await stat(target);
      return {
        stream: createReadStream(target),
        fileName: resource.fileName,
        mimeType: resource.mimeType,
      };
    } catch {
      return null;
    }
  }

  if (!resource.driveFileId) return null;
  const stream = await downloadStreamFromGoogleDrive(resource.driveFileId);
  return {
    stream,
    fileName: resource.fileName,
    mimeType: resource.mimeType,
  };
}

export async function deleteResource(input: {
  collegeId: string;
  userId: string;
  resourceId: string;
  role: 'ADMIN' | 'HOD' | 'TEACHER';
  branchIds: string[];
}) {
  const resource = await prisma.academicResource.findFirst({
    where: {
      id: input.resourceId,
      collegeId: input.collegeId,
      deletedAt: null,
      ...branchScopeFilter(input.role, input.branchIds),
    },
    select: {
      id: true,
      uploadedById: true,
      driveFileId: true,
      objectPath: true,
      storageProvider: true,
      title: true,
    },
  });
  if (!resource) return { kind: 'NOT_FOUND' as const };

  if (input.role === 'TEACHER' && resource.uploadedById !== input.userId) {
    return { kind: 'FORBIDDEN' as const };
  }

  if (resource.storageProvider === 'LOCAL') {
    if (isExplicitLocalResourceStorage()) {
      await rm(localFilePath(resource.objectPath), { force: true });
    }
  } else if (resource.driveFileId) {
    await deleteFileFromGoogleDrive(resource.driveFileId);
  }

  await prisma.$transaction(async (tx) => {
    await tx.academicResource.update({
      where: { id: resource.id },
      data: { deletedAt: new Date(), deletedById: input.userId },
    });
    await tx.resourceAuditEvent.create({
      data: {
        resourceId: resource.id,
        actorId: input.userId,
        action: 'DELETED',
        details: `Deleted resource "${resource.title}"`,
      },
    });
  });

  return { kind: 'OK' as const };
}
