export const googleAuthSecurity = (req, res, next) => {
  const origin = req.get("Origin");

  const configuredOrigins = (
    process.env.CORS_ORIGIN ||
    process.env.CLIENT_URL ||
    ""
  )
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);

  const allowedOrigins = configuredOrigins.length
    ? configuredOrigins
    : process.env.NODE_ENV === "production"
      ? []
      : ["http://localhost:5173", "http://127.0.0.1:5173"];

  if (!origin || !allowedOrigins.includes(origin)) {
    return res.status(403).json({
      message: "Authentication request origin is not allowed",
      code: "AUTH_ORIGIN_REJECTED",
    });
  }

  if (!req.is("application/json")) {
    return res.status(415).json({
      message: "Invalid authentication request format",
      code: "INVALID_CONTENT_TYPE",
    });
  }

  next();
};
