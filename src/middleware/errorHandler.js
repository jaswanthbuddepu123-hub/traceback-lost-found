import { logger } from "../services/logger.js";

/**
 * Centralized Express error handler that maps errors to clean JSON responses
 * without ever leaking stack traces or internal implementation details.
 */
export function errorHandler(err, _req, res, _next) {
  const statusCode =
    Number.isInteger(err?.statusCode) && err.statusCode >= 400 && err.statusCode < 600
      ? err.statusCode
      : 500;

  // Handle oversized JSON payloads cleanly as 413 instead of generic 500
  const resolvedStatus = err?.type === "entity.too.large" ? 413 : statusCode;

  if (resolvedStatus >= 500) {
    logger.error("Unhandled API request error", err);
  }

  const publicMessage =
    resolvedStatus >= 500
      ? "Internal server error."
      : err?.publicMessage || err?.message || "Request could not be processed.";

  res.status(resolvedStatus).json({
    ok: false,
    error: {
      code: err?.code || (resolvedStatus === 413 ? "PAYLOAD_TOO_LARGE" : "REQUEST_ERROR"),
      message: publicMessage
    }
  });
}
