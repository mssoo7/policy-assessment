import { HttpError } from '../utils/httpError.js';

// validate('body', schema) -> parsed values are put on req.valid.body
export const validate = (source, schema) => (req, res, next) => {
  const result = schema.safeParse(req[source] ?? {});
  if (!result.success) {
    const details = result.error.issues.map((issue) => ({
      field: issue.path.join('.') || source,
      message: issue.message,
    }));
    return next(new HttpError(400, `Invalid request ${source}`, details));
  }
  req.valid = { ...req.valid, [source]: result.data };
  next();
};
