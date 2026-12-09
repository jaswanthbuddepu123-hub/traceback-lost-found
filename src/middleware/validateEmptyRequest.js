import { emptyObjectSchema } from "../validators/common.js";

export function validateEmptyRequest({ query = false, body = false } = {}) {
  return (req, res, next) => {
    if (query && !emptyObjectSchema.safeParse(req.query).success) {
      return res.status(400).json({
        ok: false,
        error: { code: "INVALID_QUERY", message: "This route does not accept query parameters." }
      });
    }
    if (body && !emptyObjectSchema.safeParse(req.body ?? {}).success) {
      return res.status(400).json({
        ok: false,
        error: { code: "INVALID_INPUT", message: "This route does not accept a request body." }
      });
    }
    next();
  };
}
