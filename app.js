import { isSearchConfigured } from "./service/webSearchService.js";
import express from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import helmet from "helmet";
import mongoose from "mongoose";
import consentRouter from "./routes/consentRouter.js";
import userRouter from "./routes/userRouter.js";
import messageRouter from "./routes/messageRouter.js";
import chatRouter from "./routes/chatRouter.js";
import modelRouter from "./routes/modelRouter.js";
import comparisonRouter from "./routes/comparisonRouter.js";
import { csrfProtection } from "./middlewares/csrfProtection.js";
import { apiLimiter } from "./middlewares/rateLimiters.js";
import { errorHandler, notFoundHandler } from "./middlewares/errorHandler.js";
import { isMockAIMode, hasOpenRouterKey } from "./config/openRouter.js";

const parseAllowedOrigins = () => {
  const raw = process.env.CORS_ORIGIN || process.env.CLIENT_URL || "";
  const list = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  if (list.length > 0) return list;
  return ["http://localhost:5173", "http://127.0.0.1:5173"];
};

export const createApp = () => {
  const app = express();

  app.set("trust proxy", 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
    })
  );

  const allowedOrigins = parseAllowedOrigins();
  app.use(csrfProtection(allowedOrigins));
  app.use(
    cors({
      origin(origin, callback) {
        // Allow same-origin / server-to-server / curl requests without Origin header
        if (!origin) return callback(null, true);
        if (allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error("Origin not allowed by CORS"));
      },
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
    })
  );

  app.use(express.json({ limit: "256kb" }));
  app.use(cookieParser());
  app.use(apiLimiter);

  app.get("/health", (req, res) => {
    const dbStates = ["disconnected", "connected", "connecting", "disconnecting"];
    const dbState = dbStates[mongoose.connection.readyState] || "unknown";

    res.status(200).json({
      status: "ok",
      uptime: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      dbState,
      webSearch: isSearchConfigured()
        ? "configured"
        : "unconfigured",
      aiMode: isMockAIMode() ? "mock" : hasOpenRouterKey() ? "openrouter" : "unconfigured",
    });
  });

  app.use("/user", userRouter);
  app.use("/consent", consentRouter);
  app.use("/msg", messageRouter);
  app.use("/chat", chatRouter);
  app.use("/models", modelRouter);
  app.use("/compare", comparisonRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};

export default createApp;
