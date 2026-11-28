import ApiError from '../utils/ApiError.js';

/**
 * Validate request parts against Zod schemas.
 *   router.post('/x', validate({ body: schema }), handler)
 *
 * - The parsed (trimmed, coerced, stripped of unknown keys) body replaces req.body.
 * - Parsed params/query are placed on req.validated (Express 5 makes req.query read-only).
 */
export default function validate(schemas) {
  return (req, _res, next) => {
    const details = [];
    req.validated = req.validated ?? {};

    for (const part of ['body', 'params', 'query']) {
      const schema = schemas[part];
      if (!schema) continue;

      const result = schema.safeParse(req[part] ?? {});
      if (!result.success) {
        for (const issue of result.error.issues) {
          details.push({ field: issue.path.join('.') || part, message: issue.message });
        }
        continue;
      }
      if (part === 'body') req.body = result.data;
      req.validated[part] = result.data;
    }

    if (details.length) return next(ApiError.badRequest('Validation failed', details));
    return next();
  };
}
