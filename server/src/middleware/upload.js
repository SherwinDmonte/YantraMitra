import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import multer from 'multer';

import config from '../config/env.js';
import ApiError from '../utils/ApiError.js';

/** Directory for a user's uploads: <UPLOAD_DIR>/<userId>/ */
export const userUploadDir = (userId) => path.join(config.uploads.dir, String(userId));

const storage = multer.diskStorage({
  destination(req, _file, cb) {
    const dir = userUploadDir(req.user._id);
    fs.mkdir(dir, { recursive: true }, (err) => cb(err, dir));
  },
  // Never trust the client's filename on disk: random name, fixed extension.
  filename(_req, _file, cb) {
    cb(null, `${Date.now()}-${crypto.randomUUID()}.pdf`);
  },
});

const pdfUpload = multer({
  storage,
  limits: { fileSize: config.uploads.maxMb * 1024 * 1024, files: 1, fields: 20 },
  fileFilter(_req, file, cb) {
    const okType = file.mimetype === 'application/pdf';
    const okExt = path.extname(file.originalname).toLowerCase() === '.pdf';
    if (okType && okExt) return cb(null, true);
    return cb(
      ApiError.badRequest('Only PDF files are accepted', [
        { field: 'file', message: 'Only PDF files are accepted' },
      ]),
    );
  },
}).single('file');

/** Accept one PDF in the "file" field; translate Multer errors into API errors. */
export function uploadPdf(req, res, next) {
  pdfUpload(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      const message =
        err.code === 'LIMIT_FILE_SIZE'
          ? `File is too large (maximum ${config.uploads.maxMb} MB)`
          : err.code === 'LIMIT_UNEXPECTED_FILE'
            ? 'Upload exactly one file in the "file" field'
            : err.message;
      return next(ApiError.badRequest(message, [{ field: 'file', message }]));
    }
    return next(err);
  });
}

/** True if the file starts with the PDF signature "%PDF-" (MIME types can be faked). */
export async function hasPdfSignature(filePath) {
  const handle = await fs.promises.open(filePath, 'r');
  try {
    const { buffer } = await handle.read(Buffer.alloc(5), 0, 5, 0);
    return buffer.toString('latin1') === '%PDF-';
  } finally {
    await handle.close();
  }
}

/** SHA-256 of a file, streamed (used to detect duplicate uploads). */
export function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    fs.createReadStream(filePath)
      .on('error', reject)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve(hash.digest('hex')));
  });
}

/** Delete a file, ignoring "already gone". */
export async function removeFile(filePath) {
  if (!filePath) return;
  await fs.promises.rm(filePath, { force: true });
}
