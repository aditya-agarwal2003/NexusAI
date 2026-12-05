import express from "express";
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

chatRouter.use(authUserMiddleware);

chatRouter.post("/createChat", createChat);
chatRouter.get("/getRecentChat", getRecentChat);
chatRouter.get("/:chatId/memory", getChatMemory);
chatRouter.get("/:chatId", getSingleChat);
chatRouter.patch("/:chatId", renameChat);
chatRouter.delete("/:chatId", deleteChat);

export default chatRouter;
