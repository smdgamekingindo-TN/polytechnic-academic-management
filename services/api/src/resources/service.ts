import { randomUUID } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { prisma } from '../db/prisma.js';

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

function storageConfig() {
  const url = process.env.SUPABASE_URL?.replace(/\/$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const bucket = process.env.SUPABASE_STORAGE_BUCKET;
  if (!url || !key || !bucket) return null;
  return { url, key, bucket };
}

function localStorageDir(): string {
  return process.env.LOCAL_RESOURCE_STORAGE_DIR ?? path.resolve(process.cwd(), 'storage', 'resources');
}

function localFilePath(objectPath: string): string {
  const root = path.resolve(localStorageDir());
  const target = path.resolve(root, objectPath);
  if (!target.startsWith(root + path.sep)) {
    throw new Error('Invalid resource path.');
  }
  return target;
}

async function storageRequest(path: string, init: RequestInit) {
  const config = storageConfig();
  if (!config) throw new Error('Resource storage is not configured.');
  const response = await fetch(`${config.url}/storage/v1${path}`, {
    ...init,
    headers: { apikey: config.key, Authorization: `Bearer ${config.key}`, ...(init.headers ?? {}) },
  });
  const body = await response.text();
  if (!response.ok) throw new Error(`Storage provider returned ${response.status}: ${body.slice(0, 300)}`);
  return body ? JSON.parse(body) as Record<string, unknown> : {};
}

export async function listResources(input: {
  collegeId: string; role: 'ADMIN' | 'HOD' | 'TEACHER'; branchIds: string[];
  curriculumId?: string; branchId?: string; semester?: number; subjectId?: string; resourceType?: string; search?: string;
}) {
  const rows = await prisma.academicResource.findMany({
    where: {
      collegeId: input.collegeId, status: 'READY',
      ...(input.role === 'ADMIN' ? {} : { OR: [{ branchId: null }, { branchId: { in: input.branchIds } }] }),
      ...(input.curriculumId ? { curriculumId: input.curriculumId } : {}),
      ...(input.branchId ? { branchId: input.branchId } : {}),
      ...(input.semester ? { semester: input.semester } : {}),
      ...(input.subjectId ? { curriculumSubjectId: input.subjectId } : {}),
      ...(input.resourceType ? { resourceType: input.resourceType } : {}),
      ...(input.search ? { AND: [{ OR: [{ title: { contains: input.search, mode: 'insensitive' } }, { fileName: { contains: input.search, mode: 'insensitive' } }] }] } : {}),
    },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true, curriculumId: true, branchId: true, curriculumSubjectId: true, unitId: true, topicId: true,
      semester: true, resourceType: true, title: true, description: true, fileName: true, mimeType: true,
      sizeBytes: true, status: true, createdAt: true,
      uploadedBy: { select: { id: true, fullName: true, role: true } },
    },
    take: 100,
  });
  return rows.map((resource) => ({ ...resource, sizeBytes: Number(resource.sizeBytes) }));
}

export async function beginResourceUpload(input: {
  collegeId: string; userId: string; role: 'ADMIN' | 'HOD' | 'TEACHER'; branchIds: string[];
  curriculumId?: string; branchId?: string; subjectId?: string; unitId?: string; topicId?: string;
  semester?: number; resourceType: string; title: string; description?: string;
  fileName: string; mimeType: string; sizeBytes: number;
}) {
  if (!allowedMimeTypes.has(input.mimeType)) return { kind: 'UNSUPPORTED_FILE' as const };
  if (input.sizeBytes < 1 || input.sizeBytes > maxFileBytes) return { kind: 'INVALID_SIZE' as const };
  if (input.role !== 'ADMIN' && input.branchId && !input.branchIds.includes(input.branchId)) return { kind: 'FORBIDDEN' as const };

  if (input.curriculumId) {
    const curriculum = await prisma.curriculum.findFirst({
      where: { id: input.curriculumId, collegeId: input.collegeId, ...(input.branchId ? { branches: { some: { branchId: input.branchId } } } : {}) },
      select: { id: true },
    });
    if (!curriculum) return { kind: 'INVALID_ACADEMIC_LINK' as const };
  }
  if (input.subjectId) {
    const subject = await prisma.curriculumSubject.findFirst({
      where: { id: input.subjectId, curriculum: { collegeId: input.collegeId }, ...(input.role === 'ADMIN' ? {} : { branchId: { in: input.branchIds } }) },
      select: { id: true, curriculumId: true, branchId: true, semester: true },
    });
    if (!subject || (input.curriculumId && subject.curriculumId !== input.curriculumId) ||
      (input.branchId && subject.branchId !== input.branchId) || (input.semester && subject.semester !== input.semester)) {
      return { kind: 'INVALID_ACADEMIC_LINK' as const };
    }
    input.curriculumId = subject.curriculumId;
    input.branchId = subject.branchId;
    input.semester = subject.semester;
  }
  if (input.unitId) {
    const unit = await prisma.curriculumUnit.findFirst({ where: { id: input.unitId, subject: { ...(input.subjectId ? { id: input.subjectId } : {}), curriculum: { collegeId: input.collegeId } } }, select: { id: true, curriculumSubjectId: true } });
    if (!unit || (input.subjectId && unit.curriculumSubjectId !== input.subjectId)) return { kind: 'INVALID_ACADEMIC_LINK' as const };
  }
  if (input.topicId) {
    if (!input.unitId) return { kind: 'INVALID_ACADEMIC_LINK' as const };
    const topic = await prisma.curriculumTopic.findFirst({ where: { id: input.topicId, unit: { id: input.unitId, subject: { curriculum: { collegeId: input.collegeId } } } }, select: { id: true } });
    if (!topic) return { kind: 'INVALID_ACADEMIC_LINK' as const };
  }

  const config = storageConfig();
  const id = randomUUID();
  const objectPath = `${input.collegeId}/${id}/${input.fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  let uploadUrl: string;
  if (config) {
    const signed = await storageRequest(`/object/upload/sign/${encodeURIComponent(config.bucket)}/${objectPath.split('/').map(encodeURIComponent).join('/')}`, { method: 'POST' });
    const signedUrl = typeof signed.signedURL === 'string' ? signed.signedURL : null;
    if (!signedUrl) throw new Error('Storage provider did not return a signed upload URL.');
    uploadUrl = signedUrl.startsWith('http') ? signedUrl : `${config.url}/storage/v1${signedUrl}`;
  } else {
    uploadUrl = `/api/v1/resources/${id}/local-file`;
  }
  const resource = await prisma.academicResource.create({
    data: {
      id, collegeId: input.collegeId, uploadedById: input.userId, objectPath,
      ...(input.curriculumId ? { curriculumId: input.curriculumId } : {}),
      ...(input.branchId ? { branchId: input.branchId } : {}),
      ...(input.subjectId ? { curriculumSubjectId: input.subjectId } : {}),
      ...(input.unitId ? { unitId: input.unitId } : {}),
      ...(input.topicId ? { topicId: input.topicId } : {}),
      ...(input.semester ? { semester: input.semester } : {}),
      resourceType: input.resourceType, title: input.title,
      ...(input.description ? { description: input.description } : {}),
      fileName: input.fileName, mimeType: input.mimeType, sizeBytes: input.sizeBytes,
    },
    select: { id: true, objectPath: true, status: true },
  });
  return { kind: 'OK' as const, resource, uploadUrl, method: 'PUT' as const, headers: { 'Content-Type': input.mimeType } };
}

export async function saveLocalResourceFile(input: {
  collegeId: string; resourceId: string; role: 'ADMIN' | 'HOD' | 'TEACHER'; branchIds: string[]; content: Buffer;
}) {
  const resource = await prisma.academicResource.findFirst({
    where: {
      id: input.resourceId, collegeId: input.collegeId, status: 'UPLOADING',
      ...(input.role === 'ADMIN' ? {} : { OR: [{ branchId: null }, { branchId: { in: input.branchIds } }] }),
    },
    select: { id: true, objectPath: true },
  });
  if (!resource) return false;
  const target = localFilePath(resource.objectPath);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, input.content);
  return true;
}

export async function readLocalResourceFile(input: {
  collegeId: string; resourceId: string; role: 'ADMIN' | 'HOD' | 'TEACHER'; branchIds: string[];
}) {
  const resource = await prisma.academicResource.findFirst({
    where: {
      id: input.resourceId, collegeId: input.collegeId, status: 'READY',
      ...(input.role === 'ADMIN' ? {} : { OR: [{ branchId: null }, { branchId: { in: input.branchIds } }] }),
    },
    select: { objectPath: true, fileName: true, mimeType: true },
  });
  if (!resource) return null;
  try {
    const content = await readFile(localFilePath(resource.objectPath));
    return { content, fileName: resource.fileName, mimeType: resource.mimeType };
  } catch {
    return null;
  }
}

export async function completeResourceUpload(input: { collegeId: string; resourceId: string; role: 'ADMIN' | 'HOD' | 'TEACHER'; branchIds: string[] }) {
  const resource = await prisma.academicResource.findFirst({
    where: {
      id: input.resourceId, collegeId: input.collegeId, status: 'UPLOADING',
      ...(input.role === 'ADMIN' ? {} : { OR: [{ branchId: null }, { branchId: { in: input.branchIds } }] }),
    },
    select: { id: true, objectPath: true },
  });
  if (!resource) return null;
  const config = storageConfig();
  if (config) {
    const exists = await fetch(`${config.url}/storage/v1/object/info/${encodeURIComponent(config.bucket)}/${resource.objectPath.split('/').map(encodeURIComponent).join('/')}`, {
      headers: { apikey: config.key, Authorization: `Bearer ${config.key}` },
    });
    if (!exists.ok) return { kind: 'UPLOAD_NOT_FOUND' as const };
  } else {
    try {
      await stat(localFilePath(resource.objectPath));
    } catch {
      return { kind: 'UPLOAD_NOT_FOUND' as const };
    }
  }
  const updated = await prisma.academicResource.update({
    where: { id: resource.id }, data: { status: 'READY' },
    select: { id: true, title: true, status: true },
  });
  return { kind: 'OK' as const, resource: updated };
}

export async function getResourceDownload(input: { collegeId: string; resourceId: string; role: 'ADMIN' | 'HOD' | 'TEACHER'; branchIds: string[] }) {
  const resource = await prisma.academicResource.findFirst({
    where: {
      id: input.resourceId, collegeId: input.collegeId, status: 'READY',
      ...(input.role === 'ADMIN' ? {} : { OR: [{ branchId: null }, { branchId: { in: input.branchIds } }] }),
    },
    select: { id: true, objectPath: true, fileName: true },
  });
  if (!resource) return null;
  const config = storageConfig();
  if (!config) {
    return { url: `/api/v1/resources/${resource.id}/local-file`, fileName: resource.fileName };
  }
  const signed = await storageRequest(`/object/sign/${encodeURIComponent(config.bucket)}/${resource.objectPath.split('/').map(encodeURIComponent).join('/')}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: 300 }),
  });
  const signedUrl = typeof signed.signedURL === 'string' ? signed.signedURL : null;
  if (!signedUrl) throw new Error('Storage provider did not return a signed download URL.');
  return { url: signedUrl.startsWith('http') ? signedUrl : `${config.url}/storage/v1${signedUrl}`, fileName: resource.fileName };
}
