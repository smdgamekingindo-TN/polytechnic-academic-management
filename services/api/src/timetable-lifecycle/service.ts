import { prisma } from '../db/prisma.js';
import { validateTimetable } from '../timetable-validation/service.js';
import type { TimetableScope } from '../timetable-versions/service.js';

export type LifecycleAction = 'GENERATE' | 'PUBLISH' | 'ARCHIVE';
type Failure = 'NOT_FOUND' | 'INVALID_TRANSITION' | 'NOT_GENERATED' | 'VALIDATION_FAILED';
function where(scope: TimetableScope, id: string) {
  return { id, section: { branch: { collegeId: scope.collegeId, ...(scope.role === 'HOD' ? { id: { in: scope.branchIds } } : {}) } } };
}

export async function transitionTimetable(scope: TimetableScope, timetableId: string, action: LifecycleAction) {
  return prisma.$transaction(async tx => {
    const timetable = await tx.timetableVersion.findFirst({
      where: where(scope, timetableId),
      select: { id: true, sectionId: true, status: true, generatedAt: true },
    });
    if (!timetable) return { kind: 'NOT_FOUND' as const };
    const transitions = {
      GENERATE: { from: 'DRAFT' as const, to: 'GENERATED' as const },
      PUBLISH: { from: 'GENERATED' as const, to: 'PUBLISHED' as const },
      ARCHIVE: { from: 'PUBLISHED' as const, to: 'ARCHIVED' as const },
    };
    const next = transitions[action];
    if (timetable.status !== next.from) return { kind: 'INVALID_TRANSITION' as const, currentStatus: timetable.status, expectedStatus: next.from };
    if (action === 'GENERATE' || action === 'PUBLISH') {
      if (!timetable.generatedAt) return { kind: 'NOT_GENERATED' as const };
      const validation = await validateTimetable(scope, timetable.id, tx);
      if (validation.kind !== 'OK' || !validation.validation.valid) return { kind: 'VALIDATION_FAILED' as const, validation: validation.kind === 'OK' ? validation.validation : undefined };
    }
    if (action === 'PUBLISH') {
      const previousPublished = await tx.timetableVersion.findMany({
        where: { sectionId: timetable.sectionId, status: 'PUBLISHED', id: { not: timetable.id } },
        select: { id: true },
      });
      if (previousPublished.length) {
        await tx.timetableVersion.updateMany({
          where: { id: { in: previousPublished.map(item => item.id) }, status: 'PUBLISHED' },
          data: { status: 'ARCHIVED' },
        });
        await tx.timetableLifecycleEvent.createMany({
          data: previousPublished.map(item => ({
            timetableVersionId: item.id, actorId: scope.userId,
            fromStatus: 'PUBLISHED' as const, toStatus: 'ARCHIVED' as const,
          })),
        });
      }
    }
    const updated = await tx.timetableVersion.update({
      where: { id: timetable.id },
      data: {
        status: next.to,
        ...(action === 'PUBLISH' ? { publishedAt: new Date(), publishedById: scope.userId } : {}),
      },
      select: { id: true, sectionId: true, version: true, status: true, generatedAt: true, publishedAt: true, publishedById: true, updatedAt: true },
    });
    await tx.timetableLifecycleEvent.create({
      data: { timetableVersionId: timetable.id, actorId: scope.userId, fromStatus: next.from, toStatus: next.to },
    });
    if (action === 'PUBLISH') {
      const previous = await tx.timetableVersion.findMany({
        where: { sectionId: timetable.sectionId, status: 'ARCHIVED', id: { not: timetable.id } },
        select: { id: true, status: true },
      });
      for (const item of previous) {
        const wasPublished = await tx.timetableLifecycleEvent.findFirst({
          where: { timetableVersionId: item.id, toStatus: 'ARCHIVED' },
          select: { id: true },
        });
        if (!wasPublished) continue;
      }
    }
    return { kind: 'OK' as const, timetable: updated };
  }, { isolationLevel: 'Serializable' });
}
