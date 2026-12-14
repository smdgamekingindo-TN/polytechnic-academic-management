import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db/prisma.js';
import { authenticate, requireRoles } from '../middleware/authentication.js';
import { validateBody } from '../middleware/validation.js';

const router = Router();
const subjectSchema = z.object({
  branchId: z.string().uuid(),
  semester: z.number().int().min(1).max(6),
  code: z.string().trim().min(1).max(40),
  name: z.string().trim().min(2).max(160),
  type: z.enum(['THEORY', 'PRACTICAL']),
});
const unitSchema = z.object({
  number: z.number().int().positive(),
  title: z.string().trim().min(2).max(180),
  description: z.string().trim().max(2000).optional(),
});
const topicSchema = z.object({
  number: z.number().int().positive(),
  title: z.string().trim().min(2).max(180),
  description: z.string().trim().max(2000).optional(),
});
const isPrismaCode = (error: unknown, code: string) =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === code;

router.use(authenticate);

router.get('/curriculums/:curriculumId/subjects', async (req, res) => {
  const curriculum = await prisma.curriculum.findFirst({
    where: { id: req.params.curriculumId!, collegeId: req.auth!.collegeId },
    select: { id: true, branches: { select: { branchId: true } } },
  });
  if (!curriculum) {
    res.status(404).json({ error: { code: 'CURRICULUM_NOT_FOUND', message: 'The curriculum was not found in this college.' } });
    return;
  }
  const allowed = req.auth!.role === 'ADMIN'
    ? curriculum.branches.map((item) => item.branchId)
    : curriculum.branches.map((item) => item.branchId).filter((id) => req.auth!.branchIds.includes(id));
  if (req.auth!.role !== 'ADMIN' && allowed.length === 0) {
    res.status(403).json({ error: { code: 'FORBIDDEN', message: 'You do not have access to this curriculum.' } });
    return;
  }
  const subjects = await prisma.curriculumSubject.findMany({
    where: { curriculumId: curriculum.id, branchId: { in: allowed }, ...(req.query.branchId ? { branchId: String(req.query.branchId) } : {}), ...(req.query.semester ? { semester: Number(req.query.semester) } : {}) },
    orderBy: [{ semester: 'asc' }, { name: 'asc' }],
    include: { branch: { select: { id: true, code: true, name: true } }, units: { orderBy: { number: 'asc' }, include: { topics: { orderBy: { number: 'asc' } } } } },
  });
  res.status(200).json({ subjects });
});

router.post('/curriculums/:curriculumId/subjects', requireRoles('ADMIN'), validateBody(subjectSchema), async (req, res) => {
  const curriculum = await prisma.curriculum.findFirst({
    where: { id: req.params.curriculumId!, collegeId: req.auth!.collegeId, branches: { some: { branchId: req.body.branchId } } },
    select: { id: true },
  });
  if (!curriculum) {
    res.status(404).json({ error: { code: 'CURRICULUM_OR_BRANCH_NOT_FOUND', message: 'The curriculum or linked branch was not found.' } });
    return;
  }
  try {
    const subject = await prisma.curriculumSubject.create({
      data: { ...req.body, curriculumId: curriculum.id },
      include: { units: true },
    });
    res.status(201).json({ subject });
  } catch (error) {
    if (isPrismaCode(error, 'P2002')) {
      res.status(409).json({ error: { code: 'CURRICULUM_SUBJECT_EXISTS', message: 'That subject code already exists for this curriculum, branch and semester.' } });
      return;
    }
    throw error;
  }
});

router.get('/curriculum-subjects/:subjectId/units', async (req, res) => {
  const subject = await prisma.curriculumSubject.findFirst({
    where: { id: req.params.subjectId!, curriculum: { collegeId: req.auth!.collegeId }, ...(req.auth!.role === 'ADMIN' ? {} : { branchId: { in: req.auth!.branchIds } }) },
    select: { id: true },
  });
  if (!subject) {
    res.status(404).json({ error: { code: 'CURRICULUM_SUBJECT_NOT_FOUND', message: 'The subject was not found in your accessible scope.' } });
    return;
  }
  const units = await prisma.curriculumUnit.findMany({
    where: { curriculumSubjectId: subject.id },
    orderBy: { number: 'asc' },
    include: { topics: { orderBy: { number: 'asc' } } },
  });
  res.status(200).json({ units });
});

router.post('/curriculum-subjects/:subjectId/units', requireRoles('ADMIN', 'HOD'), validateBody(unitSchema), async (req, res) => {
  const subject = await prisma.curriculumSubject.findFirst({
    where: { id: req.params.subjectId!, curriculum: { collegeId: req.auth!.collegeId }, ...(req.auth!.role === 'ADMIN' ? {} : { branchId: { in: req.auth!.branchIds } }) },
    select: { id: true },
  });
  if (!subject) {
    res.status(404).json({ error: { code: 'CURRICULUM_SUBJECT_NOT_FOUND', message: 'The subject was not found in your accessible scope.' } });
    return;
  }
  try {
    const unit = await prisma.curriculumUnit.create({ data: { ...req.body, curriculumSubjectId: subject.id }, include: { topics: true } });
    res.status(201).json({ unit });
  } catch (error) {
    if (isPrismaCode(error, 'P2002')) {
      res.status(409).json({ error: { code: 'CURRICULUM_UNIT_EXISTS', message: 'That unit number already exists for this subject.' } });
      return;
    }
    throw error;
  }
});

router.post('/curriculum-units/:unitId/topics', requireRoles('ADMIN', 'HOD'), validateBody(topicSchema), async (req, res) => {
  const unit = await prisma.curriculumUnit.findFirst({
    where: { id: req.params.unitId!, subject: { curriculum: { collegeId: req.auth!.collegeId }, ...(req.auth!.role === 'ADMIN' ? {} : { branchId: { in: req.auth!.branchIds } }) } },
    select: { id: true },
  });
  if (!unit) {
    res.status(404).json({ error: { code: 'CURRICULUM_UNIT_NOT_FOUND', message: 'The unit was not found in your accessible scope.' } });
    return;
  }
  try {
    const topic = await prisma.curriculumTopic.create({ data: { ...req.body, unitId: unit.id } });
    res.status(201).json({ topic });
  } catch (error) {
    if (isPrismaCode(error, 'P2002')) {
      res.status(409).json({ error: { code: 'CURRICULUM_TOPIC_EXISTS', message: 'That topic number already exists for this unit.' } });
      return;
    }
    throw error;
  }
});

export { router as curriculumContentRouter };
