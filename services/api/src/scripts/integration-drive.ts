import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createApp } from '../app.js';
import { signAccessToken } from '../auth/tokens.js';
import { checkDatabaseConnection, disconnectDatabase, prisma } from '../db/prisma.js';
import {
  deleteFileFromGoogleDrive,
  getGoogleDriveAccessToken,
  getGoogleDriveConfig,
  verifyGoogleDriveFile,
} from '../resources/google-drive.js';

async function main(): Promise<void> {
  const driveConfig = getGoogleDriveConfig();
  if (!driveConfig) {
    console.error(
      'BLOCKED: Real Google Drive integration test skipped/blocked because GOOGLE_DRIVE_CLIENT_ID, GOOGLE_DRIVE_CLIENT_SECRET, GOOGLE_DRIVE_REFRESH_TOKEN, and GOOGLE_DRIVE_ROOT_FOLDER_ID are not all configured.',
    );
    process.exitCode = 2;
    return;
  }

  if (!process.env.DATABASE_URL || !process.env.AUTH_ACCESS_TOKEN_SECRET) {
    console.error(
      'BLOCKED: DATABASE_URL and AUTH_ACCESS_TOKEN_SECRET are required for API integration testing.',
    );
    process.exitCode = 2;
    return;
  }

  const runId = randomUUID().slice(0, 8);
  const collegeAId = randomUUID();
  const collegeBId = randomUUID();
  const teacherAId = randomUUID();
  const userBId = randomUUID();
  const branchAId = randomUUID();

  let uploadedDriveFileId: string | null = null;
  let createdResourceId: string | null = null;

  try {
    await getGoogleDriveAccessToken(driveConfig);

    await prisma.college.createMany({
      data: [
        { id: collegeAId, name: `Integration Test College A ${runId}`, code: `ITCA${runId}` },
        { id: collegeBId, name: `Integration Test College B ${runId}`, code: `ITCB${runId}` },
      ],
    });
    await prisma.branch.create({
      data: {
        id: branchAId,
        collegeId: collegeAId,
        code: `ITB${runId}`,
        name: 'Integration Test Branch',
      },
    });
    await prisma.user.createMany({
      data: [
        {
          id: teacherAId,
          collegeId: collegeAId,
          email: `drive-it-a-${runId}@example.test`,
          passwordHash: 'not-used-in-token-test',
          fullName: 'Drive Integration Teacher A',
          role: 'TEACHER',
          isActive: true,
        },
        {
          id: userBId,
          collegeId: collegeBId,
          email: `drive-it-b-${runId}@example.test`,
          passwordHash: 'not-used-in-token-test',
          fullName: 'Drive Integration User B',
          role: 'TEACHER',
          isActive: true,
        },
      ],
    });

    const tokenA = await signAccessToken({
      id: teacherAId,
      collegeId: collegeAId,
      role: 'TEACHER',
    });
    const tokenB = await signAccessToken({
      id: userBId,
      collegeId: collegeBId,
      role: 'TEACHER',
    });

    const app = createApp(checkDatabaseConnection);
    const payloadText = `PAMS Google Drive integration payload ${runId} @ ${new Date().toISOString()}\n`;
    const payloadBuffer = Buffer.from(payloadText, 'utf8');
    const fileName = `pams-drive-it-${runId}.txt`;

    const initRes = await request(app)
      .post('/api/v1/resources/upload')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        resourceType: 'OTHER',
        title: `Integration Test ${runId}`,
        fileName,
        mimeType: 'text/plain',
        sizeBytes: payloadBuffer.byteLength,
      });
    assert.equal(initRes.status, 201, `Expected 201 from upload init, got ${initRes.status}`);
    createdResourceId = initRes.body.resource.id as string;

    const putRes = await request(app)
      .put(`/api/v1/resources/${createdResourceId}/content`)
      .set('Authorization', `Bearer ${tokenA}`)
      .set('Content-Type', 'text/plain')
      .send(payloadBuffer);
    assert.equal(putRes.status, 200, `Expected 200 from content upload, got ${putRes.status}`);

    const completeRes = await request(app)
      .post(`/api/v1/resources/${createdResourceId}/complete`)
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(completeRes.status, 200, `Expected 200 from complete, got ${completeRes.status}`);
    uploadedDriveFileId = completeRes.body.resource.driveFileId as string;
    assert.ok(uploadedDriveFileId, 'Expected non-empty driveFileId');

    const meta = await verifyGoogleDriveFile(uploadedDriveFileId);
    assert.ok(meta, 'Expected Drive metadata to exist after upload');
    assert.equal(meta.size, payloadBuffer.byteLength);

    const downloadRes = await request(app)
      .get(`/api/v1/resources/${createdResourceId}/content`)
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(downloadRes.status, 200);
    assert.equal(downloadRes.text, payloadText);

    const crossCollegeRes = await request(app)
      .get(`/api/v1/resources/${createdResourceId}/content`)
      .set('Authorization', `Bearer ${tokenB}`);
    assert.equal(crossCollegeRes.status, 404, 'Cross-college download must be blocked');

    const deleteRes = await request(app)
      .delete(`/api/v1/resources/${createdResourceId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(deleteRes.status, 200);

    const afterDeleteMeta = await verifyGoogleDriveFile(uploadedDriveFileId);
    assert.equal(afterDeleteMeta, null, 'Deleted file should no longer exist in Drive');
    uploadedDriveFileId = null;

    console.info(`PASS: Real Google Drive v3 integration test succeeded (run ${runId}).`);
  } finally {
    if (uploadedDriveFileId) {
      await deleteFileFromGoogleDrive(uploadedDriveFileId).catch(() => undefined);
    }
    if (createdResourceId) {
      await prisma.academicResource.deleteMany({ where: { id: createdResourceId } }).catch(() => undefined);
    }
    await prisma.user.deleteMany({ where: { id: { in: [teacherAId, userBId] } } }).catch(() => undefined);
    await prisma.branch.deleteMany({ where: { id: branchAId } }).catch(() => undefined);
    await prisma.college.deleteMany({ where: { id: { in: [collegeAId, collegeBId] } } }).catch(() => undefined);
    await disconnectDatabase();
  }
}

void main();
