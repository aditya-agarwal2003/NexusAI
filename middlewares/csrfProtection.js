const safe = new Set(["GET", "HEAD", "OPTIONS"]);

export const csrfProtection = (allowedOrigins) => (req, res, next) => {
  if (safe.has(req.method)) return next();

  const origin = req.get("Origin");
  const unsafeOrigin = origin
    ? !allowedOrigins.includes(origin)
    : req.get("Sec-Fetch-Site") === "cross-site";
  // JSON and custom headers require preflight for cross-origin browser requests.
  const supportedRequest = req.is("application/json") || req.get("X-Requested-With") === "NexusAI";
  if (unsafeOrigin || !supportedRequest) {
    return res.status(403).json({ code: "CSRF_REJECTED", message: "Request origin or format is not allowed." });
  }
  return next();
};
