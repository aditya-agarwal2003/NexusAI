import express from "express";
import authUserMiddleware from "../middlewares/authUserMiddleware.js";
import { aiLimiter } from "../middlewares/rateLimiters.js";
import {
  getMessage,
  sendMessage,
  streamMessage,
  regenerateMessage,
} from "../controllers/messageController.js";

const messageRouter = express.Router();

messageRouter.use(authUserMiddleware);

messageRouter.post("/", aiLimiter, sendMessage);
messageRouter.post("/stream", aiLimiter, streamMessage);
messageRouter.get("/:chatId", getMessage);
messageRouter.post("/:chatId", aiLimiter, sendMessage);
messageRouter.post("/:chatId/stream", aiLimiter, streamMessage);
messageRouter.post("/:chatId/regenerate", aiLimiter, regenerateMessage);

export default messageRouter;
