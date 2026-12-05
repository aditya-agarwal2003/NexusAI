import { AppError } from "../utils/errors.js";

/**
 * Centralized Express error handling middleware.
 * Never exposes stack traces, secrets, or sensitive user content in responses or logs.
 */
export const errorHandler = (err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      message: err.message,
      code: err.code,
      ...(err.details ? { details: err.details } : {}),
    });
  }

  // Mongoose invalid ObjectId
  if (err?.name === "CastError") {
    return res.status(400).json({
      message: "Invalid resource identifier",
      code: "INVALID_ID",
    });
  }

  // Mongoose validation error
  if (err?.name === "ValidationError") {
    const firstMsg = Object.values(err.errors || {})[0]?.message || "Validation failed";
    return res.status(400).json({
      message: firstMsg,
      code: "VALIDATION_ERROR",
    });
  }

  // MongoDB duplicate key
  if (err?.code === 11000) {
    return res.status(409).json({
      message: "Resource already exists",
      code: "DUPLICATE_RESOURCE",
    });
  }

  // JWT errors
  if (err?.name === "TokenExpiredError") {
    return res.status(401).json({
      message: "Session expired. Please login again.",
      code: "TOKEN_EXPIRED",
    });
  }

  if (err?.name === "JsonWebTokenError" || err?.name === "NotBeforeError") {
    return res.status(401).json({
      message: "Invalid authentication token",
      code: "INVALID_TOKEN",
    });
  }

  // Malformed JSON body
  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({
      message: "Invalid JSON payload",
      code: "INVALID_JSON",
    });
  }

  // Payload too large
  if (err?.type === "entity.too.large") {
    return res.status(413).json({
      message: "Request payload too large",
      code: "PAYLOAD_TOO_LARGE",
    });
  }

  // Log only safe error metadata
  console.error(`[Error] ${req.method} ${req.originalUrl}: ${err?.name || "Error"} - ${err?.message || "Unknown"}`);

  return res.status(500).json({
    message: "Internal server error",
    code: "INTERNAL_ERROR",
  });
};

export const notFoundHandler = (req, res) => {
  res.status(404).json({
    message: `Route ${req.method} ${req.originalUrl} not found`,
    code: "NOT_FOUND",
  });
};
