import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../middleware/authentication.js';
import { validateBody } from '../middleware/validation.js';
import * as service from '../allocations/service.js';

const router = Router();
const practicalSchema = z.object({
  sectionId: z.string().uuid(),
  subjectId: z.string().uuid(),
  teacherId: z.string().uuid(),
  roomId: z.string().uuid(),
  name: z.string().trim().min(1).max(80),
  studentIds: z.array(z.string().uuid()).min(1).max(200),
  requiredEquipment: z.array(z.string().trim().min(1).max(80)).max(50).optional(),
  dayOfWeek: z.number().int().min(1).max(7).nullable().optional(),
  startsAtMinute: z.number().int().min(0).max(1439).nullable().optional(),
  endsAtMinute: z.number().int().min(1).max(1440).nullable().optional(),
});

const examSessionSchema = z.object({
  title: z.string().trim().min(2).max(160),
  examDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).transform((v) => new Date(`${v}T00:00:00.000Z`)),
  startsAtMinute: z.number().int().min(0).max(1439),
  endsAtMinute: z.number().int().min(1).max(1440),
}).refine((v) => v.endsAtMinute > v.startsAtMinute, 'End time must be after start time.');

const examRoomSchema = z.object({
  roomId: z.string().uuid(),
  invigilatorTeacherId: z.string().uuid().nullable().optional(),
  studentIds: z.array(z.string().uuid()).min(1).max(500),
});

router.use(authenticate);

router.get('/practical-batches', async (req, res) => {
  const sectionId = typeof req.query.sectionId === 'string' ? req.query.sectionId : undefined;
  res.status(200).json({ batches: await service.listPracticalBatches(req.auth!.collegeId, sectionId) });
});

router.post('/practical-batches', requireRoles('ADMIN', 'HOD'), validateBody(practicalSchema), async (req, res) => {
  const result = await service.createPracticalBatch({ collegeId: req.auth!.collegeId, ...req.body });
  if (result.kind === 'INVALID_REFERENCE') {
    res.status(400).json({ error: { code: 'INVALID_REFERENCE', message: 'Section, subject, teacher or room not found.' } });
    return;
  }
  if (result.kind === 'CAPACITY_EXCEEDED') {
    res.status(409).json({ error: { code: 'ROOM_CAPACITY_EXCEEDED', message: `Batch size exceeds room capacity (${result.capacity}).` } });
    return;
  }
  if (result.kind === 'EQUIPMENT_MISSING') {
    res.status(409).json({ error: { code: 'EQUIPMENT_MISSING', message: `Room lacks required equipment: ${result.missing.join(', ')}.` } });
    return;
  }
  if (result.kind === 'SCHEDULE_CONFLICT') {
    res.status(409).json({ error: { code: 'PRACTICAL_SCHEDULE_CONFLICT', message: 'Room or instructor already has an overlapping practical batch.' } });
    return;
  }
  res.status(201).json({ batch: result.batch });
});

router.delete('/practical-batches/:batchId', requireRoles('ADMIN', 'HOD'), async (req, res) => {
  if (!await service.deletePracticalBatch(req.auth!.collegeId, req.params.batchId!)) {
    res.status(404).json({ error: { code: 'BATCH_NOT_FOUND', message: 'Practical batch not found.' } });
    return;
  }
  res.status(204).end();
});

router.get('/exam-sessions', async (req, res) => {
  res.status(200).json({ sessions: await service.listExamSessions(req.auth!.collegeId) });
});

router.post('/exam-sessions', requireRoles('ADMIN', 'HOD'), validateBody(examSessionSchema), async (req, res) => {
  const session = await service.createExamSession({ collegeId: req.auth!.collegeId, ...req.body });
  res.status(201).json({ session });
});

router.delete('/exam-sessions/:sessionId', requireRoles('ADMIN', 'HOD'), async (req, res) => {
  if (!await service.deleteExamSession(req.auth!.collegeId, req.params.sessionId!)) {
    res.status(404).json({ error: { code: 'EXAM_SESSION_NOT_FOUND', message: 'Exam session not found.' } });
    return;
  }
  res.status(204).end();
});

router.post('/exam-sessions/:sessionId/rooms', requireRoles('ADMIN', 'HOD'), validateBody(examRoomSchema), async (req, res) => {
  const result = await service.allocateExamRoom({
    collegeId: req.auth!.collegeId,
    examSessionId: req.params.sessionId!,
    ...req.body,
  });
  if (result.kind === 'SESSION_NOT_FOUND' || result.kind === 'ROOM_NOT_FOUND') {
    res.status(404).json({ error: { code: result.kind, message: 'Exam session or room not found.' } });
    return;
  }
  if (result.kind === 'CAPACITY_EXCEEDED') {
    res.status(409).json({ error: { code: 'ROOM_CAPACITY_EXCEEDED', message: `Student count exceeds room capacity (${result.capacity}).` } });
    return;
  }
  if (result.kind === 'STUDENT_ALREADY_ALLOCATED') {
    res.status(409).json({ error: { code: 'STUDENT_SEATING_CONFLICT', message: 'One or more students are already assigned to another room in this exam session.' } });
    return;
  }
  res.status(200).json({ allocation: result.allocation });
});

router.get('/exam-sessions/:sessionId/export', async (req, res) => {
  const data = await service.getExamSeatingExport(req.auth!.collegeId, req.params.sessionId!);
  if (!data) {
    res.status(404).json({ error: { code: 'EXAM_SESSION_NOT_FOUND', message: 'Exam session not found.' } });
    return;
  }
  const csvCell = (v: unknown) => {
    const s = String(v ?? '');
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const lines = [
    ['Room Code', 'Room Name', 'Student PIN', 'Full Name'].join(','),
    ...data.rows.map((r) => [csvCell(r.roomCode), csvCell(r.roomName), csvCell(r.pin), csvCell(r.fullName)].join(',')),
  ];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="exam-seating-${data.session.id}.csv"`);
  res.status(200).send(lines.join('\r\n'));
});

export { router as allocationsRouter };
