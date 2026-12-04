import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { runImport } from '../services/importService.js';
import { HttpError } from '../utils/httpError.js';

const ALLOWED_EXTENSIONS = ['.csv', '.xlsx', '.xls'];
const MAX_FILE_SIZE = 50 * 1024 * 1024;

const upload = multer({
  dest: path.join(os.tmpdir(), 'policy-uploads'),
  limits: { fileSize: MAX_FILE_SIZE, files: 1 },
  fileFilter: (req, file, callback) => {
    const isAllowed = ALLOWED_EXTENSIONS.includes(path.extname(file.originalname).toLowerCase());
    callback(isAllowed ? null : new HttpError(400, 'Only .csv, .xlsx or .xls files are allowed'), isAllowed);
  },
});

// Multer errors (too large, wrong field) are the client's fault -> 400
const uploadSingleFile = (req, res, next) =>
  upload.single('file')(req, res, (error) => {
    if (error instanceof multer.MulterError) return next(new HttpError(400, error.message));
    next(error);
  });

const router = Router();

router.post('/', uploadSingleFile, async (req, res) => {
  if (!req.file) throw new HttpError(400, 'Send the sheet in a form field named "file"');

  // The worker picks the parser from the file extension
  const filePath = req.file.path + path.extname(req.file.originalname).toLowerCase();
  try {
    await fs.rename(req.file.path, filePath);
    const summary = await runImport(filePath);
    res.status(201).json({ message: 'Import completed', file: req.file.originalname, ...summary });
  } finally {
    await Promise.all([fs.rm(req.file.path, { force: true }), fs.rm(filePath, { force: true })]);
  }
});

export default router;
