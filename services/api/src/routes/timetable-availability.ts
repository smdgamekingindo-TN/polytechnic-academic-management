import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../middleware/authentication.js';
import { validateBody } from '../middleware/validation.js';
import * as service from '../timetable-availability/service.js';

const router = Router();
const resourceType = z.enum(['TEACHER', 'ROOM', 'SECTION']);
const createSchema = z.object({
  resourceType,
  resourceId: z.string().uuid(),
  dayOfWeek: z.number().int().min(1).max(7),
  startsAtMinute: z.number().int().min(0).max(1439),
  endsAtMinute: z.number().int().min(1).max(1440),
  reason: z.string().trim().max(240).nullable().optional(),
}).refine(value => value.endsAtMinute > value.startsAtMinute, 'End time must be after start time.');
const scope = (req: any) => ({ collegeId: req.auth.collegeId, role: req.auth.role, branchIds: req.auth.branchIds, teacherId: req.auth.teacherId });

router.use(authenticate);

router.get('/timetable/unavailability', async (req, res) => {
  const hasType = req.query.resourceType !== undefined;
  const hasId = req.query.resourceId !== undefined;
  const parsedType = hasType ? resourceType.safeParse(req.query.resourceType) : null;
  const parsedId = hasId ? z.string().uuid().safeParse(req.query.resourceId) : null;
  if ((parsedType && !parsedType.success) || (parsedId && !parsedId.success)) {
    res.status(400).json({ error: { code: 'INVALID_RESOURCE_FILTER', message: 'resourceType must be TEACHER, ROOM, or SECTION and resourceId must be a valid UUID.' } });
    return;
  }
  const records = await service.listUnavailability(
    scope(req),
    parsedType?.success ? parsedType.data : undefined,
    parsedId?.success ? parsedId.data : undefined,
  );
  res.status(200).json({ unavailability: records });
});

router.post('/timetable/unavailability', requireRoles('ADMIN', 'HOD'), validateBody(createSchema), async (req, res) => {
  const result = await service.createUnavailability({ ...scope(req), ...req.body });
  if (result.kind === 'RESOURCE_NOT_FOUND') {
    res.status(404).json({ error: { code: 'RESOURCE_NOT_FOUND', message: 'The selected resource was not found in your accessible college/branch scope.' } });
    return;
  }
  res.status(201).json({ unavailability: result.record });
});

router.delete('/timetable/unavailability/:id', requireRoles('ADMIN', 'HOD'), async (req, res) => {
  if (!await service.deleteUnavailability(scope(req), req.params.id!)) {
    res.status(404).json({ error: { code: 'UNAVAILABILITY_NOT_FOUND', message: 'The record was not found in your accessible scope.' } });
    return;
  }
  res.status(204).end();
});

export { router as timetableAvailabilityRouter };
