import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validator.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import * as ctrl from '../controllers/assessments.controller.js';

const router = Router();

const idParam   = z.object({ id:   z.coerce.number().int().positive() });
const slugParam = z.object({ slug: z.string().min(1).max(255) });

const formField = z.object({
  id:         z.string().min(1).max(40),
  type:       z.enum(['short_answer', 'paragraph', 'multiple_choice',
                      'checkboxes', 'dropdown', 'file_upload',
                      'date', 'time', 'rating', 'rating_matrix']),
  label:      z.string().min(1).max(500),
  required:   z.boolean().optional(),
  options:    z.array(z.string()).optional(),
  scaleMax:   z.number().int().min(2).max(10).optional(), // rating_matrix: top of the score scale
  allowOther: z.boolean().optional(),          // choice types: "other" option with free text
  textOptions: z.array(z.number().int().min(0).max(500)).optional(), // indexes of options that carry a text box
  otherLabel: z.string().max(100).optional(),  // its wording, set by the admin
  helpText:   z.string().max(500).optional(),
  validation: z.record(z.any()).optional(),
});

const formSchema = z.object({ fields: z.array(formField).min(1) });

const createBody = z.object({
  title:        z.string().min(1).max(255),
  // description holds the user-visible text plus the admin's certificate
  // config as a trailing <!-- CERT_CONFIG:{…} --> comment. The cert config
  // can include a base64 background image, which blows past TEXT's 64KB
  // limit — allow up to ~10 MB of chars here, matched by LONGTEXT in DB.
  description:  z.string().max(10_000_000).nullable().optional(),
  type:         z.enum(['pre_test', 'post_test', 'satisfaction', 'custom']).default('satisfaction'),
  form_schema:  formSchema,
  is_published: z.boolean().default(false),
  open_at:      z.string().nullable().optional(),
  close_at:     z.string().nullable().optional(),
});

const updateBody = createBody.partial();

const submitBody = z.object({
  participant_id: z.coerce.number().int().positive(),
  response_data:  z.record(z.any()),
});

/* ---------- ADMIN — nested under an activity ---------- */
router.get('/by-activity/:id',
  requireAuth, validate({ params: idParam }), ctrl.listForActivity);

router.post('/by-activity/:id',
  requireAuth, requireRole('super_admin', 'admin'),
  validate({ params: idParam, body: createBody }), ctrl.create);

/* ---------- ADMIN — by assessment id ---------- */
router.get   ('/:id/responses',
  requireAuth, validate({ params: idParam }), ctrl.listResponses);

router.delete('/:id/responses/:responseId',
  requireAuth, requireRole('super_admin', 'admin'),
  validate({
    params: z.object({
      id:         z.coerce.number().int().positive(),
      responseId: z.coerce.number().int().positive(),
    }),
    query: z.object({ with_certificate: z.enum(['0', '1']).optional() }),
  }), ctrl.deleteResponse);

router.get   ('/:id/summary',
  requireAuth, validate({ params: idParam }), ctrl.getSummary);

router.get   ('/:id',
  requireAuth, validate({ params: idParam }), ctrl.getById);

router.patch ('/:id',
  requireAuth, requireRole('super_admin', 'admin'),
  validate({ params: idParam, body: updateBody }), ctrl.update);

router.delete('/:id',
  requireAuth, requireRole('super_admin'),
  validate({ params: idParam }), ctrl.remove);

/* ---------- PUBLIC (trainee) ---------- */
router.get('/public/activity/:slug/active',
  validate({ params: slugParam }), ctrl.getActiveBySlug);

router.post('/:id/public/submit',
  validate({ params: idParam, body: submitBody }), ctrl.publicSubmit);

export default router;
