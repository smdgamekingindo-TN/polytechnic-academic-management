import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { prisma } from '../db/prisma.js';

const DEFAULT_MODEL = 'gemini-2.5-flash';

function encryptionKey(): Buffer {
  const configured = process.env.AI_SETTINGS_ENCRYPTION_KEY;
  const key = configured ? Buffer.from(configured, 'base64') : Buffer.alloc(0);
  if (key.length !== 32) {
    throw new Error('AI_SETTINGS_ENCRYPTION_KEY must be a base64-encoded 32-byte key.');
  }
  return key;
}

function encryptApiKey(apiKey: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(apiKey, 'utf8'), cipher.final()]);
  return { encryptedApiKey: ciphertext.toString('base64'), encryptionIv: iv.toString('base64'), encryptionTag: cipher.getAuthTag().toString('base64') };
}

function decryptApiKey(record: { encryptedApiKey: string; encryptionIv: string; encryptionTag: string }): string {
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(record.encryptionIv, 'base64'));
  decipher.setAuthTag(Buffer.from(record.encryptionTag, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(record.encryptedApiKey, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}

export async function getAiConfiguration(collegeId: string) {
  const record = await prisma.collegeAiConfiguration.findUnique({
    where: { collegeId },
    select: { model: true, enabled: true, updatedAt: true },
  });
  return {
    provider: 'GEMINI' as const,
    configured: Boolean(record),
    enabled: record?.enabled ?? false,
    model: record?.model ?? DEFAULT_MODEL,
    updatedAt: record?.updatedAt ?? null,
  };
}

export async function saveAiConfiguration(input: {
  collegeId: string;
  apiKey?: string;
  model: string;
  enabled: boolean;
}) {
  const existing = await prisma.collegeAiConfiguration.findUnique({ where: { collegeId: input.collegeId } });
  if (!input.apiKey && !existing) return { kind: 'MISSING_API_KEY' as const };

  const encrypted = input.apiKey ? encryptApiKey(input.apiKey) : null;
  const secretFields = encrypted ?? {
    encryptedApiKey: existing!.encryptedApiKey,
    encryptionIv: existing!.encryptionIv,
    encryptionTag: existing!.encryptionTag,
  };
  await prisma.collegeAiConfiguration.upsert({
    where: { collegeId: input.collegeId },
    create: {
      collegeId: input.collegeId,
      model: input.model,
      enabled: input.enabled,
      ...secretFields,
    },
    update: {
      model: input.model,
      enabled: input.enabled,
      ...secretFields,
    },
  });
  return { kind: 'OK' as const, configuration: await getAiConfiguration(input.collegeId) };
}

export async function removeAiConfiguration(collegeId: string): Promise<void> {
  await prisma.collegeAiConfiguration.deleteMany({ where: { collegeId } });
}

export async function testAiConfiguration(collegeId: string) {
  const record = await prisma.collegeAiConfiguration.findUnique({ where: { collegeId } });
  if (!record || !record.enabled) return { kind: 'NOT_CONFIGURED' as const };
  const apiKey = decryptApiKey(record);
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(record.model)}`;
  const response = await fetch(endpoint, { method: 'GET', headers: { 'x-goog-api-key': apiKey }, signal: AbortSignal.timeout(10_000) });
  if (!response.ok) return { kind: 'PROVIDER_REJECTED' as const, status: response.status };
  return { kind: 'OK' as const, model: record.model };
}

export async function getCollegeGeminiCredentials(collegeId: string): Promise<{ apiKey: string; model: string } | null> {
  const record = await prisma.collegeAiConfiguration.findUnique({ where: { collegeId } });
  if (!record || !record.enabled) return null;
  return { apiKey: decryptApiKey(record), model: record.model };
}
