import rateLimit, { ipKeyGenerator } from "express-rate-limit";

const isTestEnv = () => process.env.NODE_ENV === "test" && process.env.ENABLE_RATE_LIMIT_IN_TEST !== "true";

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: isTestEnv,
  message: {
    message: "Too many authentication attempts. Please try again later.",
    code: "RATE_LIMIT_AUTH",
  },
});

export const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: isTestEnv,
  keyGenerator: (req) => (req.user?._id ? `user:${req.user._id}` : ipKeyGenerator(req.ip)),
  message: {
    message: "Too many AI requests. Please slow down and try again shortly.",
    code: "RATE_LIMIT_AI",
  },
});

export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  skip: isTestEnv,
  message: {
    message: "Too many requests. Please try again shortly.",
    code: "RATE_LIMIT_API",
  },
});


export const locationLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  skip: isTestEnv,
  keyGenerator: (req) =>
    req.user?._id
      ? `user:${req.user._id}`
      : ipKeyGenerator(req.ip),
  message: {
    message: "Location refresh limit reached. Please try again later.",
    code: "RATE_LIMIT_LOCATION",
  },
});

export const exportLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 3,
  standardHeaders: true,
  legacyHeaders: false,
  skip: isTestEnv,
  keyGenerator: (req) => `user:${req.user._id}`,
  message: { code: "RATE_LIMIT_EXPORT", message: "Export limit reached. Please try again later." },
});
