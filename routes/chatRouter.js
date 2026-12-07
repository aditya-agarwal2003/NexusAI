import { trackAccountWork } from "../service/accountWork.js";
import express from "express";
import { requireConsent } from "../middlewares/requireConsent.js";
import authUserMiddleware from "../middlewares/authUserMiddleware.js";
import {
  getRecentChat,
  createChat,
  getSingleChat,
  renameChat,
  getChatMemory,
  deleteChat,
} from "../controllers/chatController.js";

const chatRouter = express.Router();

chatRouter.use(authUserMiddleware, requireConsent);

chatRouter.post("/createChat", trackAccountWork(createChat));
chatRouter.get("/getRecentChat", getRecentChat);
chatRouter.get("/:chatId/memory", getChatMemory);
chatRouter.get("/:chatId", getSingleChat);
chatRouter.patch("/:chatId", trackAccountWork(renameChat));
chatRouter.delete("/:chatId", trackAccountWork(deleteChat));

export default chatRouter;
