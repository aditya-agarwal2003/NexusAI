/**
 * Custom application error for structured HTTP error responses.
 */
export class AppError extends Error {
  constructor(message, statusCode = 500, code = "INTERNAL_ERROR", details = null) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
  }
}

export const createError = (message, statusCode = 500, code = "INTERNAL_ERROR", details = null) =>
  new AppError(message, statusCode, code, details);
