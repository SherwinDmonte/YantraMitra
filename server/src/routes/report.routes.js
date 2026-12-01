import { Router } from 'express';

import { downloadReportPdf, getReport, listReports } from '../controllers/report.controller.js';
import { protect } from '../middleware/auth.js';
import validate from '../middleware/validate.js';
import { listReportsQuerySchema, reportIdParamSchema } from '../validators/report.validators.js';

const router = Router();
router.use(protect);

router.get('/', validate({ query: listReportsQuerySchema }), listReports);
router.get('/:id', validate({ params: reportIdParamSchema }), getReport);
router.get('/:id/pdf', validate({ params: reportIdParamSchema }), downloadReportPdf);

export default router;
