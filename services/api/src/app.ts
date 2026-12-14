import express, { type Express } from 'express';
import helmet from 'helmet';
import { errorHandler } from './middleware/error-handler.js';
import { authRouter } from './routes/auth.js';
import { collegeRouter } from './routes/college.js';
import { academicStructureRouter } from './routes/academic-structure.js';
import { curriculumRouter } from './routes/curriculums.js';
import { curriculumContentRouter } from './routes/curriculum-content.js';
import { resourceRouter } from './routes/resources.js';
import { studentRouter } from './routes/students.js';
import { teacherRouter } from './routes/teachers.js';
import { subjectRouter } from './routes/subjects.js';
import { teachingAssignmentRouter } from './routes/teaching-assignments.js';
import { timetableConfigurationRouter } from './routes/timetable-configuration.js';
import { timetableRequirementRouter } from './routes/timetable-requirements.js';
import { timetableAvailabilityRouter } from './routes/timetable-availability.js';
import { timetableVersionRouter } from './routes/timetable-versions.js';
import { timetableEntryRouter } from './routes/timetable-entries.js';
import { timetableValidationRouter } from './routes/timetable-validation.js';
import { timetableGenerationRouter } from './routes/timetable-generation.js';
import { timetableLifecycleRouter } from './routes/timetable-lifecycle.js';
import { attendanceRouter } from './routes/attendance.js';
import { reportsRouter } from './routes/reports.js';
import { importRouter } from './routes/imports.js';
import { marksRouter } from './routes/marks.js';
import { aiConfigurationRouter } from './routes/ai-configuration.js';
import { questionPaperRouter } from './routes/question-papers.js';
import { allocationsRouter } from './routes/allocations.js';

export type DatabaseHealthCheck = () => Promise<void>;

export function createApp(checkDatabase: DatabaseHealthCheck): Express {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(express.json({ limit: '1mb' }));
  app.use('/api/v1/auth', authRouter);
  app.get('/api/v1/health/live', (_request, response) => response.status(200).json({ status: 'ok' }));
  app.get('/api/v1/health/ready', async (_request, response) => {
    try { await checkDatabase(); response.status(200).json({ status: 'ready', dependencies: { database: 'ok' } }); }
    catch { response.status(503).json({ status: 'not_ready', dependencies: { database: 'unavailable' } }); }
  });
  app.use('/api/v1', collegeRouter);
  app.use('/api/v1', academicStructureRouter);
  app.use('/api/v1', curriculumRouter);
  app.use('/api/v1', curriculumContentRouter);
  app.use('/api/v1', resourceRouter);
  app.use('/api/v1', studentRouter);
  app.use('/api/v1', teacherRouter);
  app.use('/api/v1', subjectRouter);
  app.use('/api/v1', teachingAssignmentRouter);
  app.use('/api/v1', timetableConfigurationRouter);
  app.use('/api/v1', timetableRequirementRouter);
  app.use('/api/v1', timetableAvailabilityRouter);
  app.use('/api/v1', timetableVersionRouter);
  app.use('/api/v1', timetableEntryRouter);
  app.use('/api/v1', timetableValidationRouter);
  app.use('/api/v1', timetableGenerationRouter);
  app.use('/api/v1', timetableLifecycleRouter);
  app.use('/api/v1', attendanceRouter);
  app.use('/api/v1', reportsRouter);
  app.use('/api/v1', importRouter);
  app.use('/api/v1', marksRouter);
  app.use('/api/v1', aiConfigurationRouter);
  app.use('/api/v1', questionPaperRouter);
  app.use('/api/v1', allocationsRouter);
  app.use((_request, response) => response.status(404).json({ error: { code: 'NOT_FOUND', message: 'The requested resource was not found.' } }));
  app.use(errorHandler);
  return app;
}
