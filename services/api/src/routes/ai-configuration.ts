import { Router } from 'express';
import { z } from 'zod';
import { getAiConfiguration, removeAiConfiguration, saveAiConfiguration, testAiConfiguration } from '../ai/configuration-service.js';
import { authenticate, requireRoles } from '../middleware/authentication.js';
import { validateBody } from '../middleware/validation.js';

const router = Router();
const updateSchema = z.object({
  apiKey: z.string().trim().min(20).max(256).optional(),
  model: z.string().trim().min(1).max(80).regex(/^[a-zA-Z0-9._-]+$/).default('gemini-2.5-flash'),
  enabled: z.boolean().default(true),
});

router.use(authenticate);
router.get('/admin/ai-configuration', requireRoles('ADMIN'), async (request, response) => {
  response.status(200).json({ configuration: await getAiConfiguration(request.auth!.collegeId) });
});
router.put('/admin/ai-configuration', requireRoles('ADMIN'), validateBody(updateSchema), async (request, response) => {
  try {
    const result = await saveAiConfiguration({ ...request.body, collegeId: request.auth!.collegeId });
    if (result.kind === 'MISSING_API_KEY') {
      response.status(400).json({ error: { code: 'GEMINI_API_KEY_REQUIRED', message: 'Enter a Gemini API key before saving the configuration.' } });
      return;
    }
    response.status(200).json({ configuration: result.configuration });
  } catch (error) {
    if (error instanceof Error && error.message.includes('AI_SETTINGS_ENCRYPTION_KEY')) {
      response.status(503).json({ error: { code: 'AI_SECRET_STORAGE_UNAVAILABLE', message: 'AI secret storage is not configured on the server.' } });
      return;
    }
    throw error;
  }
});
router.post('/admin/ai-configuration/test', requireRoles('ADMIN'), async (request, response) => {
  try {
    const result = await testAiConfiguration(request.auth!.collegeId);
    if (result.kind === 'NOT_CONFIGURED') {
      response.status(409).json({ error: { code: 'GEMINI_NOT_CONFIGURED', message: 'Save and enable a Gemini configuration before testing it.' } });
      return;
    }
    if (result.kind === 'PROVIDER_REJECTED') {
      response.status(502).json({ error: { code: 'GEMINI_CONNECTION_FAILED', message: `Gemini rejected the configured key or model (HTTP ${result.status}).` } });
      return;
    }
    response.status(200).json({ connected: true, provider: 'GEMINI', model: result.model });
  } catch (error) {
    if (error instanceof Error && error.message.includes('AI_SETTINGS_ENCRYPTION_KEY')) {
      response.status(503).json({ error: { code: 'AI_SECRET_STORAGE_UNAVAILABLE', message: 'AI secret storage is not configured on the server.' } });
      return;
    }
    if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      response.status(504).json({ error: { code: 'GEMINI_TIMEOUT', message: 'Gemini did not respond within 10 seconds.' } });
      return;
    }
    throw error;
  }
});
router.delete('/admin/ai-configuration', requireRoles('ADMIN'), async (request, response) => {
  await removeAiConfiguration(request.auth!.collegeId);
  response.status(204).end();
});

export { router as aiConfigurationRouter };
