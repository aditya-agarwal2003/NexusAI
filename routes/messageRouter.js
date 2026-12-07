import { trackAccountWork } from "../service/accountWork.js";
import express from "express";
import { requireConsent } from "../middlewares/requireConsent.js";
import authUserMiddleware from "../middlewares/authUserMiddleware.js";
import { aiLimiter } from "../middlewares/rateLimiters.js";
import {
  getMessage,
  sendMessage,
  streamMessage,
  regenerateMessage,
} from "../controllers/messageController.js";

const messageRouter = express.Router();

messageRouter.use(authUserMiddleware, requireConsent);

messageRouter.post("/", aiLimiter, trackAccountWork(sendMessage));
messageRouter.post("/stream", aiLimiter, trackAccountWork(streamMessage));
messageRouter.get("/:chatId", getMessage);
messageRouter.post("/:chatId", aiLimiter, trackAccountWork(sendMessage));
messageRouter.post("/:chatId/stream", aiLimiter, trackAccountWork(streamMessage));
messageRouter.post("/:chatId/regenerate", aiLimiter, trackAccountWork(regenerateMessage));

export default messageRouter;
