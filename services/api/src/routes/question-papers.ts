import { Router, type Request } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../middleware/authentication.js';
import { validateBody } from '../middleware/validation.js';
import * as service from '../question-papers/service.js';

const router = Router();
const scope = (req: Request) => ({
  collegeId: req.auth!.collegeId,
  role: req.auth!.role,
  branchIds: req.auth!.branchIds,
  userId: req.auth!.id,
});

const coSchema = z.object({
  code: z.string().trim().min(1).max(20),
  description: z.string().trim().min(3).max(500),
});

const questionSchema = z.object({
  subjectId: z.string().uuid(),
  unitId: z.string().uuid().nullable().optional(),
  topicId: z.string().uuid().nullable().optional(),
  courseOutcomeId: z.string().uuid().nullable().optional(),
  questionType: z.enum(['MCQ', 'SHORT', 'LONG']),
  prompt: z.string().trim().min(3).max(4000),
  options: z.array(z.string().trim().min(1).max(300)).max(8).default([]),
  marks: z.number().int().positive().max(100),
});

const patternSchema = z.object({
  name: z.string().trim().min(2).max(120),
  totalMarks: z.number().int().positive().max(500),
  durationMinutes: z.number().int().positive().max(600),
  instructions: z.string().trim().max(1000).nullable().optional(),
  sections: z.array(z.object({
    title: z.string().trim().min(1).max(120),
    questionType: z.enum(['MCQ', 'SHORT', 'LONG']),
    count: z.number().int().positive().max(100),
    marksPerQuestion: z.number().int().positive().max(100),
  })).min(1).max(20),
});

const paperItemSchema = z.object({
  sectionTitle: z.string().trim().min(1).max(120),
  questionType: z.enum(['MCQ', 'SHORT', 'LONG']),
  prompt: z.string().trim().min(1).max(4000),
  options: z.array(z.string().trim().max(300)).max(8).optional(),
  marks: z.number().int().positive().max(100),
  unitId: z.string().uuid().nullable().optional(),
  topicId: z.string().uuid().nullable().optional(),
  courseOutcomeCode: z.string().trim().max(20).nullable().optional(),
});

const createPaperSchema = z.object({
  subjectId: z.string().uuid(),
  patternId: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(2).max(160),
  requiresHodApproval: z.boolean().default(false),
  items: z.array(paperItemSchema).max(200).optional(),
  sourceCoverageNote: z.string().trim().max(500).nullable().optional(),
});

const addVersionSchema = z.object({
  items: z.array(paperItemSchema).min(1).max(200),
  sourceCoverageNote: z.string().trim().max(500).nullable().optional(),
});

const generateSchema = z.object({
  unitIds: z.array(z.string().uuid()).max(50).optional(),
  topicIds: z.array(z.string().uuid()).max(200).optional(),
  useAi: z.boolean().default(false),
});

router.use(authenticate);

router.get('/curriculum-subjects/:subjectId/course-outcomes', async (req, res) => {
  const outcomes = await service.listCourseOutcomes({ ...scope(req), subjectId: req.params.subjectId! });
  if (!outcomes) { res.status(404).json({ error: { code: 'CURRICULUM_SUBJECT_NOT_FOUND', message: 'Subject not found in your scope.' } }); return; }
  res.status(200).json({ courseOutcomes: outcomes });
});

router.post('/curriculum-subjects/:subjectId/course-outcomes', requireRoles('ADMIN', 'HOD', 'TEACHER'), validateBody(coSchema), async (req, res) => {
  try {
    const co = await service.createCourseOutcome({ ...scope(req), subjectId: req.params.subjectId!, ...req.body });
    if (!co) { res.status(404).json({ error: { code: 'CURRICULUM_SUBJECT_NOT_FOUND', message: 'Subject not found in your scope.' } }); return; }
    res.status(201).json({ courseOutcome: co });
  } catch (e) {
    if (typeof e === 'object' && e !== null && 'code' in e && e.code === 'P2002') {
      res.status(409).json({ error: { code: 'CO_ALREADY_EXISTS', message: 'A Course Outcome with this code already exists for this subject.' } });
      return;
    }
    throw e;
  }
});

router.delete('/course-outcomes/:coId', requireRoles('ADMIN', 'HOD'), async (req, res) => {
  if (!await service.deleteCourseOutcome({ ...scope(req), coId: req.params.coId! })) {
    res.status(404).json({ error: { code: 'COURSE_OUTCOME_NOT_FOUND', message: 'Course outcome not found.' } });
    return;
  }
  res.status(204).end();
});

router.get('/question-bank', async (req, res) => {
  const questions = await service.listQuestionBank({
    ...scope(req),
    ...(typeof req.query.subjectId === 'string' ? { subjectId: req.query.subjectId } : {}),
    ...(typeof req.query.unitId === 'string' ? { unitId: req.query.unitId } : {}),
    ...(typeof req.query.topicId === 'string' ? { topicId: req.query.topicId } : {}),
    ...(req.query.questionType === 'MCQ' || req.query.questionType === 'SHORT' || req.query.questionType === 'LONG'
      ? { questionType: req.query.questionType }
      : {}),
  });
  res.status(200).json({ questions });
});

router.post('/question-bank', validateBody(questionSchema), async (req, res) => {
  const question = await service.createQuestionBankItem({ ...scope(req), ...req.body });
  if (!question) { res.status(404).json({ error: { code: 'CURRICULUM_SUBJECT_NOT_FOUND', message: 'Subject not found in your scope.' } }); return; }
  res.status(201).json({ question });
});

router.delete('/question-bank/:questionId', async (req, res) => {
  if (!await service.deleteQuestionBankItem({ ...scope(req), questionId: req.params.questionId! })) {
    res.status(404).json({ error: { code: 'QUESTION_NOT_FOUND', message: 'Question not found.' } });
    return;
  }
  res.status(204).end();
});

router.get('/paper-patterns', async (req, res) => {
  res.status(200).json({ patterns: await service.listPaperPatterns(req.auth!.collegeId) });
});

router.post('/paper-patterns', requireRoles('ADMIN', 'HOD', 'TEACHER'), validateBody(patternSchema), async (req, res) => {
  const pattern = await service.createPaperPattern({ ...scope(req), ...req.body });
  res.status(201).json({ pattern });
});

router.delete('/paper-patterns/:patternId', requireRoles('ADMIN', 'HOD'), async (req, res) => {
  if (!await service.deletePaperPattern(req.auth!.collegeId, req.params.patternId!)) {
    res.status(404).json({ error: { code: 'PAPER_PATTERN_NOT_FOUND', message: 'Paper pattern not found.' } });
    return;
  }
  res.status(204).end();
});

router.get('/question-papers', async (req, res) => {
  const papers = await service.listQuestionPapers({
    ...scope(req),
    ...(typeof req.query.subjectId === 'string' ? { subjectId: req.query.subjectId } : {}),
  });
  res.status(200).json({ papers });
});

router.get('/question-papers/:paperId', async (req, res) => {
  const paper = await service.getQuestionPaper({ ...scope(req), paperId: req.params.paperId! });
  if (!paper) { res.status(404).json({ error: { code: 'QUESTION_PAPER_NOT_FOUND', message: 'Question paper not found.' } }); return; }
  res.status(200).json({ paper });
});

router.post('/question-papers', validateBody(createPaperSchema), async (req, res) => {
  const paper = await service.createQuestionPaper({ ...scope(req), ...req.body });
  if (!paper) { res.status(404).json({ error: { code: 'CURRICULUM_SUBJECT_NOT_FOUND', message: 'Subject not found in your scope.' } }); return; }
  res.status(201).json({ paper });
});

router.post('/question-papers/:paperId/versions', validateBody(addVersionSchema), async (req, res) => {
  const paper = await service.addPaperVersion({ ...scope(req), paperId: req.params.paperId!, ...req.body });
  if (!paper) { res.status(404).json({ error: { code: 'QUESTION_PAPER_NOT_FOUND', message: 'Question paper not found.' } }); return; }
  res.status(201).json({ paper });
});

router.post('/question-papers/:paperId/generate', validateBody(generateSchema), async (req, res) => {
  const result = await service.generateQuestionPaper({ ...scope(req), paperId: req.params.paperId!, ...req.body });
  if (result.kind === 'NOT_FOUND') { res.status(404).json({ error: { code: 'QUESTION_PAPER_NOT_FOUND', message: 'Question paper not found.' } }); return; }
  if (result.kind === 'NO_SYLLABUS_UNITS') { res.status(409).json({ error: { code: 'NO_SYLLABUS_UNITS', message: 'Configure at least one syllabus unit for this subject before generating a paper.' } }); return; }
  if (result.kind === 'AI_NOT_CONFIGURED') { res.status(409).json({ error: { code: 'GEMINI_NOT_CONFIGURED', message: 'Ask your Admin to configure and enable Gemini AI in College Settings.' } }); return; }
  if (result.kind === 'AI_PROVIDER_ERROR') { res.status(502).json({ error: { code: 'GEMINI_GENERATION_FAILED', message: `Gemini returned HTTP ${result.status}.` } }); return; }
  if (result.kind === 'AI_INVALID_RESPONSE') { res.status(502).json({ error: { code: 'GEMINI_INVALID_RESPONSE', message: 'Gemini returned an unreadable paper format.' } }); return; }
  res.status(200).json({ paper: result.paper });
});

router.post('/question-papers/:paperId/submit-review', async (req, res) => {
  const result = await service.transitionQuestionPaper({ ...scope(req), paperId: req.params.paperId!, action: 'SUBMIT' });
  if (result.kind === 'NOT_FOUND') { res.status(404).json({ error: { code: 'QUESTION_PAPER_NOT_FOUND', message: 'Question paper not found.' } }); return; }
  res.status(200).json({ paper: result.paper });
});

router.post('/question-papers/:paperId/approve', requireRoles('ADMIN', 'HOD'), async (req, res) => {
  const result = await service.transitionQuestionPaper({ ...scope(req), paperId: req.params.paperId!, action: 'APPROVE' });
  if (result.kind === 'NOT_FOUND') { res.status(404).json({ error: { code: 'QUESTION_PAPER_NOT_FOUND', message: 'Question paper not found.' } }); return; }
  res.status(200).json({ paper: result.paper });
});

router.post('/question-papers/:paperId/reject', requireRoles('ADMIN', 'HOD'), async (req, res) => {
  const result = await service.transitionQuestionPaper({ ...scope(req), paperId: req.params.paperId!, action: 'REJECT' });
  if (result.kind === 'NOT_FOUND') { res.status(404).json({ error: { code: 'QUESTION_PAPER_NOT_FOUND', message: 'Question paper not found.' } }); return; }
  res.status(200).json({ paper: result.paper });
});

export { router as questionPaperRouter };
