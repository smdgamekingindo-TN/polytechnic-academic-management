import { prisma } from '../db/prisma.js';

type Scope = { collegeId: string; role: 'ADMIN' | 'HOD' | 'TEACHER'; branchIds: string[]; teacherId: string | null };
type ResourceType = 'TEACHER' | 'ROOM' | 'SECTION';

const select = {
  id: true, teacherId: true, roomId: true, sectionId: true, dayOfWeek: true,
  startsAtMinute: true, endsAtMinute: true, reason: true, createdAt: true, updatedAt: true,
} as const;

function scopeWhere(scope: Scope, type?: ResourceType) {
  const teacherFilter = {
    teacher: {
      collegeId: scope.collegeId,
      ...(scope.role === 'TEACHER' ? { id: scope.teacherId ?? '__no_teacher__' } : {}),
    },
  };
  const roomFilter = {
    room: {
      collegeId: scope.collegeId,
      ...(scope.role === 'HOD' ? { OR: [{ branchId: null }, { branchId: { in: scope.branchIds } }] } : {}),
    },
  };
  const sectionFilter = {
    section: {
      branch: {
        collegeId: scope.collegeId,
        ...(scope.role === 'HOD' ? { id: { in: scope.branchIds } } : {}),
      },
    },
  };
  if (type === 'TEACHER') return teacherFilter;
  if (type === 'ROOM') return roomFilter;
  if (type === 'SECTION') return sectionFilter;
  if (scope.role === 'TEACHER') return teacherFilter;
  return { OR: [teacherFilter, roomFilter, sectionFilter] };
}

export async function listUnavailability(scope: Scope, type?: ResourceType, id?: string) {
  if (scope.role === 'TEACHER' && ((type && type !== 'TEACHER') || (id && id !== scope.teacherId))) return [];
  const idFilter = id
    ? type === 'TEACHER'
      ? { teacherId: id }
      : type === 'ROOM'
        ? { roomId: id }
        : type === 'SECTION'
          ? { sectionId: id }
          : { OR: [{ teacherId: id }, { roomId: id }, { sectionId: id }] }
    : {};
  return prisma.timetableUnavailability.findMany({
    where: {
      ...scopeWhere(scope, type),
      ...idFilter,
    },
    orderBy: [{ dayOfWeek: 'asc' }, { startsAtMinute: 'asc' }],
    select,
  });
}

export async function createUnavailability(input: Scope & {
  resourceType: ResourceType; resourceId: string; dayOfWeek: number;
  startsAtMinute: number; endsAtMinute: number; reason?: string | null;
}) {
  const { resourceType, resourceId, collegeId, role, branchIds, teacherId, ...data } = input;
  const scope: Scope = { collegeId, role, branchIds, teacherId };
  const resource = resourceType === 'TEACHER'
    ? await prisma.teacher.findFirst({ where: { id: resourceId, collegeId, ...(role === 'TEACHER' ? { id: teacherId ?? '__no_teacher__' } : {}) }, select: { id: true } })
    : resourceType === 'ROOM'
      ? await prisma.room.findFirst({ where: { id: resourceId, collegeId, ...(role === 'HOD' ? { OR: [{ branchId: null }, { branchId: { in: branchIds } }] } : {}) }, select: { id: true } })
      : await prisma.section.findFirst({ where: { id: resourceId, branch: { collegeId, ...(role === 'HOD' ? { id: { in: branchIds } } : {}) } }, select: { id: true } });
  if (!resource) return { kind: 'RESOURCE_NOT_FOUND' as const };
  const target = resourceType === 'TEACHER' ? { teacherId: resourceId } : resourceType === 'ROOM' ? { roomId: resourceId } : { sectionId: resourceId };
  const record = await prisma.timetableUnavailability.create({ data: { ...data, ...target }, select });
  return { kind: 'CREATED' as const, record };
}

export async function deleteUnavailability(scope: Scope, id: string) {
  const record = await prisma.timetableUnavailability.findFirst({
    where: {
      id,
      OR: [
        { teacher: { collegeId: scope.collegeId, ...(scope.role === 'TEACHER' ? { id: scope.teacherId ?? '__no_teacher__' } : {}) } },
        { room: { collegeId: scope.collegeId, ...(scope.role === 'HOD' ? { OR: [{ branchId: null }, { branchId: { in: scope.branchIds } }] } : {}) } },
        { section: { branch: { collegeId: scope.collegeId, ...(scope.role === 'HOD' ? { id: { in: scope.branchIds } } : {}) } } },
      ],
    },
    select: { id: true },
  });
  if (!record) return false;
  const result = await prisma.timetableUnavailability.deleteMany({ where: { id } });
  return result.count === 1;
}
