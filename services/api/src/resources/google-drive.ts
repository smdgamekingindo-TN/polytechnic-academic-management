import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';

export interface GoogleDriveConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  rootFolderId: string;
}

export class GoogleDriveStorageError extends Error {
  constructor(
    public readonly code:
      | 'DRIVE_NOT_CONFIGURED'
      | 'DRIVE_AUTH_FAILED'
      | 'DRIVE_UPLOAD_FAILED'
      | 'DRIVE_DOWNLOAD_FAILED'
      | 'DRIVE_DELETE_FAILED'
      | 'DRIVE_RATE_LIMITED'
      | 'DRIVE_TIMEOUT',
    message: string,
    public readonly statusCode = 502,
  ) {
    super(message);
    this.name = 'GoogleDriveStorageError';
  }
}

interface CachedAccessToken {
  token: string;
  expiresAtMs: number;
  cacheKey: string;
}

let cachedToken: CachedAccessToken | null = null;
let inFlightTokenRequest: { cacheKey: string; promise: Promise<string> } | null = null;

export function clearGoogleDriveTokenCache(): void {
  cachedToken = null;
  inFlightTokenRequest = null;
}

export function getResourceStorageProviderMode(): 'GOOGLE_DRIVE' | 'LOCAL' {
  const raw = process.env.RESOURCE_STORAGE_PROVIDER?.trim().toLowerCase();
  if (!raw || raw === 'google_drive') return 'GOOGLE_DRIVE';
  if (raw === 'local') return 'LOCAL';
  throw new GoogleDriveStorageError(
    'DRIVE_NOT_CONFIGURED',
    `Unknown RESOURCE_STORAGE_PROVIDER "${raw}". Expected "google_drive" or "local".`,
    503,
  );
}

export function getGoogleDriveConfig(): GoogleDriveConfig | null {
  const clientId = process.env.GOOGLE_DRIVE_CLIENT_ID?.trim() ?? '';
  const clientSecret = process.env.GOOGLE_DRIVE_CLIENT_SECRET?.trim() ?? '';
  const refreshToken = process.env.GOOGLE_DRIVE_REFRESH_TOKEN?.trim() ?? '';
  const rootFolderId = process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID?.trim() ?? '';
  if (!clientId || !clientSecret || !refreshToken || !rootFolderId) {
    return null;
  }
  return { clientId, clientSecret, refreshToken, rootFolderId };
}

export function isExplicitLocalResourceStorage(): boolean {
  return process.env.RESOURCE_STORAGE_PROVIDER?.trim().toLowerCase() === 'local';
}

function requireDriveConfig(): GoogleDriveConfig {
  const config = getGoogleDriveConfig();
  if (!config) {
    throw new GoogleDriveStorageError(
      'DRIVE_NOT_CONFIGURED',
      'Google Drive resource storage is not configured on the server.',
      503,
    );
  }
  return config;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  failureCode: GoogleDriveStorageError['code'],
): Promise<Response> {
  try {
    return await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') {
      throw new GoogleDriveStorageError(
        'DRIVE_TIMEOUT',
        'Google Drive request timed out. Please retry.',
        504,
      );
    }
    throw new GoogleDriveStorageError(
      failureCode,
      'Network error while communicating with Google Drive.',
      502,
    );
  }
}

export async function getGoogleDriveAccessToken(
  config: GoogleDriveConfig = requireDriveConfig(),
): Promise<string> {
  const tokenFingerprint = createHash('sha256')
    .update(`${config.clientSecret}:${config.refreshToken}`)
    .digest('hex')
    .slice(0, 16);
  const cacheKey = `${config.clientId}:${config.rootFolderId}:${tokenFingerprint}`;
  const now = Date.now();
  if (
    cachedToken &&
    cachedToken.cacheKey === cacheKey &&
    cachedToken.expiresAtMs - 60_000 > now
  ) {
    return cachedToken.token;
  }

  if (inFlightTokenRequest && inFlightTokenRequest.cacheKey === cacheKey) {
    return inFlightTokenRequest.promise;
  }

  const refreshPromise = (async () => {
    const body = new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      refresh_token: config.refreshToken,
      grant_type: 'refresh_token',
    });

    const response = await fetchWithTimeout(
      'https://oauth2.googleapis.com/token',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      },
      30_000,
      'DRIVE_AUTH_FAILED',
    );

    if (!response.ok) {
      cachedToken = null;
      throw new GoogleDriveStorageError(
        'DRIVE_AUTH_FAILED',
        `Google Drive OAuth token exchange failed with status ${response.status}.`,
        502,
      );
    }

    const data = (await response.json()) as {
      access_token?: string;
      expires_in?: number;
    };
    if (!data.access_token) {
      throw new GoogleDriveStorageError(
        'DRIVE_AUTH_FAILED',
        'Google Drive OAuth response did not include an access token.',
        502,
      );
    }

    const ttlMs = Math.max(60, Number(data.expires_in ?? 3600)) * 1000;
    cachedToken = {
      token: data.access_token,
      expiresAtMs: Date.now() + ttlMs,
      cacheKey,
    };
    return data.access_token;
  })();

  inFlightTokenRequest = { cacheKey, promise: refreshPromise };
  try {
    return await refreshPromise;
  } finally {
    if (inFlightTokenRequest?.promise === refreshPromise) {
      inFlightTokenRequest = null;
    }
  }
}

async function fetchDriveWithAuthRetry(
  config: GoogleDriveConfig,
  url: string,
  init: Omit<RequestInit, 'headers'> & { headers?: Record<string, string> },
  timeoutMs: number,
  failureCode: GoogleDriveStorageError['code'],
): Promise<Response> {
  const token = await getGoogleDriveAccessToken(config);
  const response = await fetchWithTimeout(
    url,
    {
      ...init,
      headers: {
        ...(init.headers ?? {}),
        Authorization: `Bearer ${token}`,
      },
    },
    timeoutMs,
    failureCode,
  );
  if (response.status !== 401) {
    return response;
  }
  clearGoogleDriveTokenCache();
  const refreshedToken = await getGoogleDriveAccessToken(config);
  return fetchWithTimeout(
    url,
    {
      ...init,
      headers: {
        ...(init.headers ?? {}),
        Authorization: `Bearer ${refreshedToken}`,
      },
    },
    timeoutMs,
    failureCode,
  );
}

function throwRateLimitIfNeeded(response: Response): void {
  if (response.status === 429) {
    throw new GoogleDriveStorageError(
      'DRIVE_RATE_LIMITED',
      'Google Drive API rate limit exceeded. Please retry shortly.',
      429,
    );
  }
}

export interface DriveFileMetadata {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  trashed: boolean;
}

export async function verifyGoogleDriveFile(
  driveFileId: string,
): Promise<DriveFileMetadata | null> {
  const config = requireDriveConfig();
  const url =
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}` +
    '?fields=id,name,mimeType,size,trashed&supportsAllDrives=true';

  const response = await fetchDriveWithAuthRetry(
    config,
    url,
    { method: 'GET' },
    30_000,
    'DRIVE_UPLOAD_FAILED',
  );

  if (response.status === 404) return null;
  throwRateLimitIfNeeded(response);
  if (!response.ok) {
    throw new GoogleDriveStorageError(
      'DRIVE_UPLOAD_FAILED',
      `Google Drive metadata check failed with status ${response.status}.`,
      502,
    );
  }

  const data = (await response.json()) as {
    id?: string;
    name?: string;
    mimeType?: string;
    size?: string | number;
    trashed?: boolean;
  };
  if (!data.id || data.trashed) return null;

  return {
    id: data.id,
    name: data.name ?? '',
    mimeType: data.mimeType ?? 'application/octet-stream',
    size: Number(data.size ?? 0),
    trashed: Boolean(data.trashed),
  };
}

export async function uploadFileToGoogleDrive(input: {
  fileName: string;
  mimeType: string;
  content: Buffer;
}): Promise<DriveFileMetadata> {
  const config = requireDriveConfig();

  const initResponse = await fetchDriveWithAuthRetry(
    config,
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': input.mimeType,
        'X-Upload-Content-Length': String(input.content.byteLength),
      },
      body: JSON.stringify({
        name: input.fileName,
        mimeType: input.mimeType,
        parents: [config.rootFolderId],
      }),
    },
    30_000,
    'DRIVE_UPLOAD_FAILED',
  );

  throwRateLimitIfNeeded(initResponse);
  if (!initResponse.ok) {
    throw new GoogleDriveStorageError(
      'DRIVE_UPLOAD_FAILED',
      `Google Drive resumable upload initiation failed with status ${initResponse.status}.`,
      502,
    );
  }

  const uploadLocation = initResponse.headers.get('location');
  if (!uploadLocation) {
    throw new GoogleDriveStorageError(
      'DRIVE_UPLOAD_FAILED',
      'Google Drive did not return a resumable upload session URI.',
      502,
    );
  }

  const uploadResponse = await fetchWithTimeout(
    uploadLocation,
    {
      method: 'PUT',
      headers: {
        'Content-Type': input.mimeType,
        'Content-Length': String(input.content.byteLength),
      },
      body: new Uint8Array(input.content),
    },
    120_000,
    'DRIVE_UPLOAD_FAILED',
  );

  throwRateLimitIfNeeded(uploadResponse);
  if (!uploadResponse.ok) {
    throw new GoogleDriveStorageError(
      'DRIVE_UPLOAD_FAILED',
      `Google Drive file upload failed with status ${uploadResponse.status}.`,
      502,
    );
  }

  const uploaded = (await uploadResponse.json()) as { id?: string };
  if (!uploaded.id) {
    throw new GoogleDriveStorageError(
      'DRIVE_UPLOAD_FAILED',
      'Google Drive upload completed without a file ID.',
      502,
    );
  }

  const verified = await verifyGoogleDriveFile(uploaded.id);
  if (!verified) {
    throw new GoogleDriveStorageError(
      'DRIVE_UPLOAD_FAILED',
      'Uploaded Google Drive file could not be verified.',
      502,
    );
  }

  return verified;
}

export async function downloadStreamFromGoogleDrive(
  driveFileId: string,
): Promise<Readable> {
  const config = requireDriveConfig();
  const url =
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}` +
    '?alt=media&supportsAllDrives=true';

  const response = await fetchDriveWithAuthRetry(
    config,
    url,
    { method: 'GET' },
    120_000,
    'DRIVE_DOWNLOAD_FAILED',
  );

  if (response.status === 404) {
    throw new GoogleDriveStorageError(
      'DRIVE_DOWNLOAD_FAILED',
      'The resource file was not found in Google Drive.',
      404,
    );
  }
  throwRateLimitIfNeeded(response);
  if (!response.ok) {
    throw new GoogleDriveStorageError(
      'DRIVE_DOWNLOAD_FAILED',
      `Google Drive download failed with status ${response.status}.`,
      502,
    );
  }

  if (response.body) {
    return Readable.fromWeb(response.body as unknown as WebReadableStream);
  }
  return Readable.from(Buffer.from(await response.arrayBuffer()));
}

export async function downloadFileFromGoogleDrive(
  driveFileId: string,
): Promise<Buffer> {
  const stream = await downloadStreamFromGoogleDrive(driveFileId);
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

export async function deleteFileFromGoogleDrive(
  driveFileId: string,
): Promise<void> {
  const config = requireDriveConfig();
  const url =
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}` +
    '?supportsAllDrives=true';

  const response = await fetchDriveWithAuthRetry(
    config,
    url,
    { method: 'DELETE' },
    30_000,
    'DRIVE_DELETE_FAILED',
  );

  if (response.status === 404 || response.ok) {
    return;
  }
  throwRateLimitIfNeeded(response);

  throw new GoogleDriveStorageError(
    'DRIVE_DELETE_FAILED',
    `Google Drive delete failed with status ${response.status}.`,
    502,
  );
}
