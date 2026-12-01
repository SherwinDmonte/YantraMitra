import { Router } from 'express';

import {
  deleteAllDocuments,
  deleteDocument,
  documentStats,
  getDocument,
  listDocuments,
  reindexDocument,
  uploadDocument,
} from '../controllers/document.controller.js';
import { protect } from '../middleware/auth.js';
import { removeFile, uploadPdf } from '../middleware/upload.js';
import validate from '../middleware/validate.js';
import {
  listDocumentsQuerySchema,
  uploadDocumentSchema,
} from '../validators/document.validators.js';
import { confirmDeleteSchema } from '../validators/report.validators.js';
import { idParamSchema } from '../validators/machine.validators.js';

const router = Router();
router.use(protect);

// Multer runs first (it parses the multipart body), then the metadata is validated.
router.post('/upload', uploadPdf, validate({ body: uploadDocumentSchema }), uploadDocument);
router.get('/', validate({ query: listDocumentsQuerySchema }), listDocuments);
router.get('/stats', documentStats);
router.delete('/', validate({ body: confirmDeleteSchema }), deleteAllDocuments);
router.get('/:id', validate({ params: idParamSchema }), getDocument);
router.delete('/:id', validate({ params: idParamSchema }), deleteDocument);
router.post('/:id/reindex', validate({ params: idParamSchema }), reindexDocument);

// If anything after Multer fails (e.g. metadata validation), delete the uploaded file.
router.use((err, req, _res, next) => {
  removeFile(req.file?.path).finally(() => next(err));
});

export default router;
