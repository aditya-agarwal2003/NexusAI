import mongoose from "mongoose";
import Chat from "../model/chatSchema.js";
import Message from "../model/messageSchema.js";
import { validateModelId, getAvailableModels } from "../service/modelService.js";
import { getContextInspectionStats } from "../utils/chatContext.js";

const validateObjectId = (id, res) => {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    res.status(400).json({
      message: "Invalid chat id",
      code: "INVALID_CHAT_ID",
    });
    return false;
  }
  return true;
};

export const getRecentChat = async (req, res, next) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
    const search = typeof req.query.q === "string" ? req.query.q.trim() : "";

    const filter = { userId: req.user._id };
    if (search) {
      filter.topic = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
    }

    const [chats, total] = await Promise.all([
      Chat.find(filter)
        .select("topic model messageCount usage updatedAt createdAt")
        .sort({ updatedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Chat.countDocuments(filter),
    ]);

    return res.status(200).json({
      message: "Recent chats fetched successfully",
      chats,
      pagination: {
        page,
        limit,
        total,
        hasMore: page * limit < total,
      },
    });
  } catch (err) {
    return next(err);
  }
};

export const getSingleChat = async (req, res, next) => {
  try {
    const { chatId } = req.params;
    if (!validateObjectId(chatId, res)) return;

    const chat = await Chat.findOne({ _id: chatId, userId: req.user._id });

    if (!chat) {
      return res.status(404).json({
        message: "Chat not found",
        code: "CHAT_NOT_FOUND",
      });
    }

    return res.status(200).json({
      chatId: chat._id,
      userId: chat.userId,
      topic: chat.topic,
      model: chat.model,
      messageCount: chat.messageCount,
      usage: chat.usage,
      createdAt: chat.createdAt,
      updatedAt: chat.updatedAt,
    });
  } catch (err) {
    return next(err);
  }
};

export const createChat = async (req, res, next) => {
  try {
    const { model, topic } = req.body || {};

    if (!model) {
      return res.status(400).json({
        message: "Model name is missing",
        code: "MODEL_REQUIRED",
      });
    }

    const validModel = await validateModelId(model);

    const chat = await Chat.create({
      userId: req.user._id,
      model: validModel.id,
      ...(typeof topic === "string" && topic.trim() ? { topic: topic.trim().slice(0, 100) } : {}),
    });

    return res.status(201).json({
      chatId: chat._id,
      userId: req.user._id,
      model: chat.model,
      topic: chat.topic,
      createdAt: chat.createdAt,
    });
  } catch (err) {
    return next(err);
  }
};

export const renameChat = async (req, res, next) => {
  try {
    const { chatId } = req.params;
    if (!validateObjectId(chatId, res)) return;

    const topic = typeof req.body?.topic === "string" ? req.body.topic.trim() : "";
    if (!topic) {
      return res.status(400).json({
        message: "Topic is required",
        code: "VALIDATION_ERROR",
      });
    }

    if (topic.length > 100) {
      return res.status(400).json({
        message: "Topic must be 100 characters or fewer",
        code: "VALIDATION_ERROR",
      });
    }

    const chat = await Chat.findOneAndUpdate(
      { _id: chatId, userId: req.user._id },
      { $set: { topic } },
      { returnDocument: "after" }
    ).select("topic model messageCount usage updatedAt createdAt");

    if (!chat) {
      return res.status(404).json({
        message: "Chat not found",
        code: "CHAT_NOT_FOUND",
      });
    }

    return res.status(200).json({
      message: "Chat renamed successfully",
      chat,
    });
  } catch (err) {
    return next(err);
  }
};

export const getChatMemory = async (req, res, next) => {
  try {
    const { chatId } = req.params;
    if (!validateObjectId(chatId, res)) return;

    const chat = await Chat.findOne({ _id: chatId, userId: req.user._id });
    if (!chat) {
      return res.status(404).json({
        message: "Chat not found",
        code: "CHAT_NOT_FOUND",
      });
    }

    const oldMessages = await Message.find({ chatId: chat._id })
      .sort({ createdAt: 1 })
      .skip(chat.summarizedTillMessageNumber || 0);

    let contextWindow = null;
    try {
      const { models } = await getAvailableModels();
      const matched = models.find((m) => m.id === chat.model);
      if (matched && matched.contextLength !== undefined) {
        contextWindow = matched.contextLength;
      }
    } catch {
      // Non-fatal; keep null
    }

    const memory = getContextInspectionStats({
      chat,
      oldMessages,
      contextWindow,
    });

    return res.status(200).json({
      chatId: chat._id,
      topic: chat.topic,
      model: chat.model,
      memory,
    });
  } catch (err) {
    return next(err);
  }
};

export const deleteChat = async (req, res, next) => {
  try {
    const { chatId } = req.params;
    if (!validateObjectId(chatId, res)) return;

    const chat = await Chat.findOne({ _id: chatId, userId: req.user._id });

    if (!chat) {
      return res.status(404).json({
        message: "Chat not found",
        code: "CHAT_NOT_FOUND",
      });
    }

    await Message.deleteMany({ chatId: chat._id });
    await Chat.deleteOne({ _id: chat._id });

    return res.status(200).json({
      message: "Your chat deleted successfully",
    });
  } catch (err) {
    return next(err);
  }
};
