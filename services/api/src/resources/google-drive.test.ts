import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearGoogleDriveTokenCache,
  deleteFileFromGoogleDrive,
  downloadFileFromGoogleDrive,
  getGoogleDriveAccessToken,
  getResourceStorageProviderMode,
  GoogleDriveStorageError,
  uploadFileToGoogleDrive,
  verifyGoogleDriveFile,
} from './google-drive.js';

describe('Google Drive v3 storage client', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    clearGoogleDriveTokenCache();
    process.env.GOOGLE_DRIVE_CLIENT_ID = 'client-id-test';
    process.env.GOOGLE_DRIVE_CLIENT_SECRET = 'super-secret-client-value';
    process.env.GOOGLE_DRIVE_REFRESH_TOKEN = 'super-secret-refresh-token';
    process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID = 'root-folder-id';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    process.env = { ...originalEnv };
    clearGoogleDriveTokenCache();
  });

  it('fails safely with DRIVE_NOT_CONFIGURED when credentials are missing', async () => {
    delete process.env.GOOGLE_DRIVE_REFRESH_TOKEN;
    await expect(
      uploadFileToGoogleDrive({
        fileName: 'syllabus.pdf',
        mimeType: 'application/pdf',
        content: Buffer.from('pdf-bytes'),
      }),
    ).rejects.toMatchObject({
      code: 'DRIVE_NOT_CONFIGURED',
      statusCode: 503,
    });
  });

  it('performs OAuth exchange, resumable upload, and metadata verification', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ access_token: 'drive-access-1', expires_in: 3600 }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(null, {
          status: 200,
          headers: { location: 'https://www.googleapis.com/upload/session/123' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'drive-file-1' }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'drive-file-1',
            name: 'syllabus.pdf',
            mimeType: 'application/pdf',
            size: '9',
            trashed: false,
          }),
          { status: 200 },
        ),
      );

    vi.stubGlobal('fetch', fetchMock);

    const meta = await uploadFileToGoogleDrive({
      fileName: 'syllabus.pdf',
      mimeType: 'application/pdf',
      content: Buffer.from('pdf-bytes'),
    });

    expect(meta.id).toBe('drive-file-1');
    expect(meta.size).toBe(9);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(fetchMock.mock.calls[1]?.[0]).toContain('uploadType=resumable');
    expect(fetchMock.mock.calls[2]?.[0]).toBe(
      'https://www.googleapis.com/upload/session/123',
    );
  });

  it('downloads and deletes files while caching access token', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ access_token: 'drive-access-2', expires_in: 3600 }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(Buffer.from('hello-drive'), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    vi.stubGlobal('fetch', fetchMock);

    const bytes = await downloadFileFromGoogleDrive('drive-file-2');
    expect(bytes.toString('utf8')).toBe('hello-drive');

    await deleteFileFromGoogleDrive('drive-file-2');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('never leaks client secret or refresh token in OAuth failure errors', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response('invalid_grant', { status: 401 }),
    );
    vi.stubGlobal('fetch', fetchMock);

    try {
      await verifyGoogleDriveFile('drive-file-9');
      expect.unreachable('Expected GoogleDriveStorageError');
    } catch (error) {
      expect(error).toBeInstanceOf(GoogleDriveStorageError);
      const msg = (error as Error).message;
      expect(msg).not.toContain('super-secret-client-value');
      expect(msg).not.toContain('super-secret-refresh-token');
    }
  });

  it('deduplicates concurrent OAuth token refreshes and refreshes after expiry', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ access_token: 'concurrent-token-1', expires_in: 1 }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ access_token: 'concurrent-token-2', expires_in: 3600 }),
          { status: 200 },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    const [t1, t2, t3] = await Promise.all([
      getGoogleDriveAccessToken(),
      getGoogleDriveAccessToken(),
      getGoogleDriveAccessToken(),
    ]);
    expect(t1).toBe('concurrent-token-1');
    expect(t2).toBe('concurrent-token-1');
    expect(t3).toBe('concurrent-token-1');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // expires_in=1 means expiresAtMs - 60_000 is already in the past, so next call refreshes
    const refreshed = await getGoogleDriveAccessToken();
    expect(refreshed).toBe('concurrent-token-2');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('validates RESOURCE_STORAGE_PROVIDER and rejects unknown providers', () => {
    delete process.env.RESOURCE_STORAGE_PROVIDER;
    expect(getResourceStorageProviderMode()).toBe('GOOGLE_DRIVE');

    process.env.RESOURCE_STORAGE_PROVIDER = 'local';
    expect(getResourceStorageProviderMode()).toBe('LOCAL');

    process.env.RESOURCE_STORAGE_PROVIDER = 's3-unsupported';
    expect(() => getResourceStorageProviderMode()).toThrowError(
      GoogleDriveStorageError,
    );
  });

  it('invalidates cached token and retries once on 401 from Google Drive API', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ access_token: 'stale-token', expires_in: 3600 }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ access_token: 'fresh-token', expires_in: 3600 }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'drive-file-401',
            name: 'notes.pdf',
            mimeType: 'application/pdf',
            size: '100',
            trashed: false,
          }),
          { status: 200 },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    const meta = await verifyGoogleDriveFile('drive-file-401');
    expect(meta?.id).toBe('drive-file-401');
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('handles 429 rate limits, network interruptions, timeouts, and missing/trashed files safely', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ access_token: 'valid-token', expires_in: 3600 }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response('rate limit', { status: 429 }))
      .mockRejectedValueOnce(Object.assign(new Error('timed out'), { name: 'TimeoutError' }))
      .mockRejectedValueOnce(new TypeError('network down'))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'trashed-1', trashed: true }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 404 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(downloadFileFromGoogleDrive('f1')).rejects.toMatchObject({
      code: 'DRIVE_RATE_LIMITED',
      statusCode: 429,
    });
    await expect(downloadFileFromGoogleDrive('f2')).rejects.toMatchObject({
      code: 'DRIVE_TIMEOUT',
      statusCode: 504,
    });
    await expect(downloadFileFromGoogleDrive('f3')).rejects.toMatchObject({
      code: 'DRIVE_DOWNLOAD_FAILED',
      statusCode: 502,
    });
    expect(await verifyGoogleDriveFile('trashed-1')).toBeNull();
    await expect(deleteFileFromGoogleDrive('missing-1')).resolves.toBeUndefined();
  });
});
