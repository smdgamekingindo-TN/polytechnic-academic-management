import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prisma } = vi.hoisted(() => ({
  prisma: {
    assessment: { findFirst: vi.fn() },
    markSubmission: { findUnique: vi.fn() },
    enrollment: { findMany: vi.fn() },
    markEntry: { findMany: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock('../db/prisma.js', () => ({ prisma }));

import { saveMarks } from './service.js';

const input = {
  collegeId: 'college-1',
  role: 'TEACHER' as const,
  branchIds: ['branch-1'],
  teacherId: 'teacher-1',
  userId: 'user-1',
  assessmentId: 'assessment-1',
  clientRequestId: '00000000-0000-4000-8000-000000000099',
  entries: [{ studentId: 'student-1', marks: 17.5 }],
};

function hashPayload(entries: typeof input.entries) {
  return createHash('sha256')
    .update(JSON.stringify(entries.map(entry => ({
      studentId: entry.studentId,
      marks: entry.marks,
    })).sort((a, b) => a.studentId.localeCompare(b.studentId))))
    .digest('hex');
}

describe('saveMarks idempotency', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prisma.assessment.findFirst.mockResolvedValue({
      id: input.assessmentId,
      status: 'DRAFT',
      maxMarks: 20,
      teachingAssignment: { sectionId: 'section-1' },
    });
    prisma.markSubmission.findUnique.mockResolvedValue(null);
    prisma.enrollment.findMany.mockResolvedValue([{ studentId: 'student-1' }]);
    prisma.markEntry.findMany.mockResolvedValue([]);
  });

  it('replays an exact request even after the assessment is finalized', async () => {
    prisma.assessment.findFirst.mockResolvedValue({
      id: input.assessmentId,
      status: 'FINALIZED',
      maxMarks: 20,
      teachingAssignment: { sectionId: 'section-1' },
    });
    prisma.markSubmission.findUnique.mockResolvedValue({
      assessmentId: input.assessmentId,
      submittedById: input.userId,
      payloadHash: hashPayload(input.entries),
    });

    await expect(saveMarks(input)).resolves.toEqual({ kind: 'REPLAYED' });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects reusing a request key for a different payload', async () => {
    prisma.markSubmission.findUnique.mockResolvedValue({
      assessmentId: input.assessmentId,
      submittedById: input.userId,
      payloadHash: 'different-payload-hash',
    });

    await expect(saveMarks(input)).resolves.toEqual({ kind: 'IDEMPOTENCY_CONFLICT' });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('records the request key and marks in the same transaction', async () => {
    const submissionCreate = vi.fn();
    const entryCreate = vi.fn();
    const entryFindUnique = vi.fn().mockResolvedValue(null);
    prisma.$transaction.mockImplementation(async (work: (tx: unknown) => Promise<void>) =>
      work({
        markSubmission: { create: submissionCreate },
        markEntry: { findUnique: entryFindUnique, create: entryCreate },
        markCorrection: { create: vi.fn() },
      }),
    );

    await expect(saveMarks(input)).resolves.toEqual({ kind: 'OK' });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(submissionCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        clientRequestId: input.clientRequestId,
        assessmentId: input.assessmentId,
        submittedById: input.userId,
        payloadHash: hashPayload(input.entries),
      }),
    });
    expect(entryCreate).toHaveBeenCalledWith({
      data: { assessmentId: input.assessmentId, studentId: 'student-1', marks: 17.5 },
    });
  });

  it('returns a reviewable conflict when another request inserts the same student mark first', async () => {
    prisma.markSubmission.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);
    prisma.$transaction.mockRejectedValue(
      Object.assign(new Error('unique assessment/student constraint'), { code: 'P2002' }),
    );

    await expect(saveMarks(input)).resolves.toEqual({ kind: 'CONCURRENT_CONFLICT' });
    expect(prisma.markSubmission.findUnique).toHaveBeenCalledTimes(2);
  });

  it('resolves a concurrent duplicate request after the unique key wins', async () => {
    const existing = {
      assessmentId: input.assessmentId,
      submittedById: input.userId,
      payloadHash: hashPayload(input.entries),
    };
    prisma.markSubmission.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(existing);
    prisma.$transaction.mockRejectedValue(Object.assign(new Error('unique constraint'), { code: 'P2002' }));

    await expect(saveMarks(input)).resolves.toEqual({ kind: 'REPLAYED' });
    expect(prisma.markSubmission.findUnique).toHaveBeenCalledTimes(2);
  });
});
