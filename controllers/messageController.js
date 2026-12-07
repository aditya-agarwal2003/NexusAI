import { getConsentedLocation, hasConsentedSearch } from "../service/consentService.js";
import { resolveLocationQuery } from "../service/locationIntentService.js";
import { resolveDateTimeQuery } from "../service/dateTimeService.js";
import { searchWeb } from "../service/webSearchService.js";
import { getSearchSources, buildSearchContext } from "../service/searchContextService.js";
import mongoose from "mongoose";
import Chat from "../model/chatSchema.js";
import Message from "../model/messageSchema.js";
import { generateAIResponse, streamAIResponse } from "../service/openRouterService.js";
import { updateSummaryIfNeeded } from "../service/summaryService.js";
import { validateModelId } from "../service/modelService.js";
import { buildMessagesForAI, estimateTokenCount } from "../utils/chatContext.js";
import {
  reserveUserQuota,
  reconcileUserTokenUsage,
  releaseUserQuotaReservation,
} from "../utils/userUsage.js";
import { addChatTokenUsage } from "../utils/tokenUsage.js";

const MAX_MESSAGE_LENGTH = 32000;

const writeSSE = (res, event, data) => {
  if (res.writableEnded || res.destroyed) return;
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
};

const resolveOrCreateChat = async ({ chatId, userId, model, topicSeed }) => {
  if (chatId) {
    if (!mongoose.Types.ObjectId.isValid(chatId)) {
      return { error: { status: 400, message: "Invalid chat id", code: "INVALID_CHAT_ID" } };
    }

    const chat = await Chat.findOne({ _id: chatId, userId });
    if (!chat) {
      return { error: { status: 404, message: "Chat not found", code: "CHAT_NOT_FOUND" } };
    }

    // Allow switching model on an existing chat if a valid model is explicitly passed
    if (model && model !== chat.model) {
      const validModel = await validateModelId(model);
      chat.model = validModel.id;
      await chat.save();
    }

    return { chat, isNewChat: false };
  }

  if (!model) {
    return { error: { status: 400, message: "Model is required for new chat", code: "MODEL_REQUIRED" } };
  }

  const validModel = await validateModelId(model);
  const chat = await Chat.create({
    userId,
    model: validModel.id,
    topic: topicSeed ? topicSeed.slice(0, 40) : "New Chat",
  });

  return { chat, isNewChat: true };
};

export const getMessage = async (req, res, next) => {
  try {
    const { chatId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(chatId)) {
      return res.status(400).json({
        message: "Invalid chat id",
        code: "INVALID_CHAT_ID",
      });
    }

    const chat = await Chat.findOne({
      _id: chatId,
      userId: req.user._id,
    });

    if (!chat) {
      return res.status(404).json({
        message: "Chat not found",
        code: "CHAT_NOT_FOUND",
      });
    }

    const messages = await Message.find({ chatId: chat._id }).sort({ createdAt: 1 });

    return res.status(200).json({
      message: "Messages fetched successfully",
      messages: "Messages fetched successfully",
      msg: messages,
      chat: {
        chatId: chat._id,
        topic: chat.topic,
        model: chat.model,
        usage: chat.usage,
        messageCount: chat.messageCount,
      },
    });
  } catch (err) {
    return next(err);
  }
};

export const sendMessage = async (req, res, next) => {
  let reserved = false;
  let estimatedPromptReserve = 0;
  try {
    const { chatId } = req.params;
    const {
      content,
      model,
      clientRequestId,
      searchMode = "auto",
      searchConsent = false,
    } = req.body || {};

    if (!["auto", "always", "off"].includes(searchMode)) {
      return res.status(400).json({
        message: "Invalid search mode",
        code: "VALIDATION_ERROR",
      });
    }

    if (typeof content !== "string" || content.trim() === "") {
      return res.status(400).json({
        message: "Message content is required",
        code: "VALIDATION_ERROR",
      });
    }

    const trimmedContent = content.trim();
    if (trimmedContent.length > MAX_MESSAGE_LENGTH) {
      return res.status(400).json({
        message: `Message exceeds maximum length of ${MAX_MESSAGE_LENGTH} characters`,
        code: "MESSAGE_TOO_LONG",
      });
    }

    // Idempotency check if clientRequestId was supplied on an existing chat
    if (chatId && clientRequestId && mongoose.Types.ObjectId.isValid(chatId)) {
      const existingUserMsg = await Message.findOne({
        chatId,
        userId: req.user._id,
        clientRequestId: String(clientRequestId),
        role: "user",
      });
      if (existingUserMsg) {
        const existingAssistantMsg = await Message.findOne({
          chatId,
          userId: req.user._id,
          role: "assistant",
          createdAt: { $gte: existingUserMsg.createdAt },
        }).sort({ createdAt: 1 });

        if (existingAssistantMsg) {
          return res.status(200).json({
            message: "Message already processed",
            chatId,
            reply: existingAssistantMsg.content,
            usage: existingAssistantMsg.usage,
            userMessage: existingUserMsg,
            assistantMessage: existingAssistantMsg,
            deduplicated: true,
          });
        }
      }
    }

    estimatedPromptReserve = Math.max(1, estimateTokenCount(trimmedContent));
    const reservedUser = await reserveUserQuota(req.user._id, estimatedPromptReserve);
    if (!reservedUser) {
      return res.status(429).json({
        message: "Token limit reached. Please try again after your quota resets.",
        code: "TOKEN_LIMIT_REACHED",
        usage: req.user.usage,
      });
    }
    reserved = true;

    const { chat, error } = await resolveOrCreateChat({
      chatId,
      userId: req.user._id,
      model,
      topicSeed: trimmedContent,
    });

    if (error) {
      await releaseUserQuotaReservation(req.user._id, estimatedPromptReserve);
      reserved = false;
      return res.status(error.status).json({ message: error.message, code: error.code });
    }

    const oldMessages = await Message.find({ chatId: chat._id })
      .sort({ createdAt: 1 })
      .skip(chat.summarizedTillMessageNumber || 0);

    const location = getConsentedLocation(req);
    const directDateTime = resolveDateTimeQuery({
      query: trimmedContent,
      timezone: req.body?.runtimeContext?.timezone,
    }) || resolveLocationQuery({
      query: trimmedContent,
      location,
    });

    const searchResult = directDateTime
      ? { status: "skipped", reason: "local_runtime_context", sources: [] }
      : await searchWeb({
      providerRoutingContext: req.providerRoutingContext,
      query: trimmedContent,
      oldMessages: oldMessages,
      mode: searchMode,
      consent: searchConsent === true && hasConsentedSearch(req),
      userId: req.user._id,
      location,
    });

    const sources = getSearchSources(searchResult);

    const extraTokens = estimateTokenCount(
      buildSearchContext(searchResult)
    );

    if (extraTokens > 0) {
      const extraReservation = await reserveUserQuota(
        req.user._id, extraTokens
      );

      if (extraReservation) {
        estimatedPromptReserve += extraTokens;
      } else {
        sources.length = 0;
        searchResult.sources = [];
        searchResult.status = "quota_exceeded";
      }
    }

    const messagesForAI = buildMessagesForAI({
      chat,
      oldMessages,
      currentMessage: trimmedContent,
      searchResult,
      runtimeContext: {
        timezone: req.body?.runtimeContext?.timezone,
        location,
      },
    });

    if (!["completed", "skipped"].includes(searchResult.status)) {
      messagesForAI[0].content +=
        "\nLive search was unsuccessful. Disclose this limitation and do not invent citations.";
    }

    const { aiReply, respondingModel, usage } = directDateTime
      ? {
          aiReply: directDateTime.answer,
          respondingModel: ["time", "date", "day"].includes(directDateTime.type)
            ? "nexusai/system-clock"
            : "nexusai/location-engine",
          usage: {
            promptTokens: 0,
            completionTokens: 0,
            totalTokens: 0,
          },
        }
      : await generateAIResponse({
      providerRoutingContext: req.providerRoutingContext,
      model: chat.model,
      messages: messagesForAI,
    });

    const userMessage = await Message.create({
      chatId: chat._id,
      role: "user",
      content: trimmedContent,
      userId: req.user._id,
      clientRequestId: clientRequestId ? String(clientRequestId) : null,
    });

    const assistantMessage = await Message.create({
      chatId: chat._id,
      role: "assistant",
      content: aiReply,
      model: respondingModel || chat.model,
      status: "completed",
      userId: req.user._id,
      searchMode,
      searchStatus: searchResult.status,
      sources,
      usage,
    });

    const topicUpdate = chat.topic === "New Chat" ? { topic: trimmedContent.slice(0, 40) } : {};
    await Chat.findByIdAndUpdate(chat._id, {
      $inc: { messageCount: 2 },
      ...(Object.keys(topicUpdate).length > 0 ? { $set: topicUpdate } : {}),
    });

    await addChatTokenUsage(chat._id, usage);
    const updatedUser = await reconcileUserTokenUsage(
      req.user._id,
      usage.totalTokens,
      estimatedPromptReserve
    );
    reserved = false;

    res.status(201).json({
      message: "Message sent successfully",
      chatId: chat._id,
      topic: topicUpdate.topic || chat.topic,
      model: chat.model,
      reply: aiReply,
      usage,
      userUsage: updatedUser?.usage || req.user.usage,
      userMessage,
      assistantMessage,
    });

    // Fire-and-forget safe background summary update after HTTP response is sent
    updateSummaryIfNeeded(chat._id).catch(() => {});
  } catch (err) {
    if (reserved) {
      await releaseUserQuotaReservation(
        req.user._id,
        estimatedPromptReserve
      ).catch(() => {});
    }
    if (res.headersSent) return;
    return next(err);
  }
};

export const streamMessage = async (req, res, next) => {
  let reserved = false;
  let reservedAmount = 1;
  let userMessage = null;
  let chat = null;
  let isNewChat = false;

  try {
    const { chatId } = req.params;
    const {
      content,
      model,
      clientRequestId,
      searchMode = "auto",
      searchConsent = false,
    } = req.body || {};

    if (!["auto", "always", "off"].includes(searchMode)) {
      return res.status(400).json({
        message: "Invalid search mode",
        code: "VALIDATION_ERROR",
      });
    }

    if (typeof content !== "string" || content.trim() === "") {
      return res.status(400).json({
        message: "Message content is required",
        code: "VALIDATION_ERROR",
      });
    }

    const trimmedContent = content.trim();
    if (trimmedContent.length > MAX_MESSAGE_LENGTH) {
      return res.status(400).json({
        message: `Message exceeds maximum length of ${MAX_MESSAGE_LENGTH} characters`,
        code: "MESSAGE_TOO_LONG",
      });
    }

    reservedAmount = Math.max(1, estimateTokenCount(trimmedContent));
    const reservedUser = await reserveUserQuota(req.user._id, reservedAmount);
    if (!reservedUser) {
      return res.status(429).json({
        message: "Token limit reached. Please try again after your quota resets.",
        code: "TOKEN_LIMIT_REACHED",
        usage: req.user.usage,
      });
    }
    reserved = true;

    const resolved = await resolveOrCreateChat({
      chatId,
      userId: req.user._id,
      model,
      topicSeed: trimmedContent,
    });

    if (resolved.error) {
      await releaseUserQuotaReservation(req.user._id, reservedAmount);
      reserved = false;
      return res.status(resolved.error.status).json({
        message: resolved.error.message,
        code: resolved.error.code,
      });
    }

    chat = resolved.chat;
    isNewChat = resolved.isNewChat;

    const oldMessages = await Message.find({ chatId: chat._id })
      .sort({ createdAt: 1 })
      .skip(chat.summarizedTillMessageNumber || 0);



    // Establish SSE stream
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    const abortController = new AbortController();
    res.on("close", () => {
      if (!res.writableEnded) {
        abortController.abort(new Error("CLIENT_DISCONNECTED"));
      }
    });

    const topicUpdate = chat.topic === "New Chat" ? trimmedContent.slice(0, 40) : chat.topic;
    writeSSE(res, "chat", {
      chatId: chat._id,
      topic: topicUpdate,
      model: chat.model,
      isNewChat,
    });

    userMessage = await Message.create({
      chatId: chat._id,
      role: "user",
      content: trimmedContent,
      userId: req.user._id,
      clientRequestId: clientRequestId ? String(clientRequestId) : null,
    });

    writeSSE(res, "userMessage", { userMessage });



    const location = getConsentedLocation(req);
    const directDateTime = resolveDateTimeQuery({
      query: trimmedContent,
      timezone: req.body?.runtimeContext?.timezone,
    }) || resolveLocationQuery({
      query: trimmedContent,
      location,
    });

    const searchResult = directDateTime
      ? { status: "skipped", reason: "local_runtime_context", sources: [] }
      : await searchWeb({
      providerRoutingContext: req.providerRoutingContext,
      query: trimmedContent,
      oldMessages: oldMessages,
      mode: searchMode,
      consent: searchConsent === true && hasConsentedSearch(req),
      userId: req.user._id,
      location,
      signal: abortController.signal,
      onStatus: (status) => {
        writeSSE(res, "search", {
          status,
          sources: [],
        });
      },
    });

    if (abortController.signal.aborted) {
      const error = new Error("Request aborted");
      error.name = "AbortError";
      throw error;
    }

    const sources = getSearchSources(searchResult);

    const additionalTokens = estimateTokenCount(
      buildSearchContext(searchResult)
    );

    if (additionalTokens > 0) {
      const extraReservation = await reserveUserQuota(
        req.user._id, additionalTokens
      );

      if (!extraReservation) {
        sources.length = 0;
        searchResult.sources = [];
        searchResult.status = "quota_exceeded";
      } else {
        reservedAmount += additionalTokens;
      }
    }

    writeSSE(res, "search", {
      status: searchResult.status,
      reason: searchResult.reason,
      sources,
    });

    const messagesForAI = buildMessagesForAI({
      chat,
      oldMessages,
      currentMessage: trimmedContent,
      searchResult,
      runtimeContext: {
        timezone: req.body?.runtimeContext?.timezone,
        location,
      },
    });

    if (!["completed", "skipped"].includes(searchResult.status)) {
      messagesForAI[0].content +=
        "\nWeb search did not complete successfully. Clearly disclose that live information could not be retrieved. Do not invent citations.";
    }

    if (directDateTime) {
      writeSSE(res, "delta", {
        content: directDateTime.answer,
      });
    }

    const { aiReply, respondingModel, usage } = directDateTime
      ? {
          aiReply: directDateTime.answer,
          respondingModel: ["time", "date", "day"].includes(directDateTime.type)
            ? "nexusai/system-clock"
            : "nexusai/location-engine",
          usage: {
            promptTokens: 0,
            completionTokens: 0,
            totalTokens: 0,
          },
        }
      : await streamAIResponse({
      providerRoutingContext: req.providerRoutingContext,
      model: chat.model,
      messages: messagesForAI,
      signal: abortController.signal,
      onDelta: (chunk) => {
        writeSSE(res, "delta", { content: chunk });
      },
      onRetry: (info) => {
        writeSSE(res, "retry", info);
      },
    });

    const assistantMessage = await Message.create({
      chatId: chat._id,
      role: "assistant",
      content: aiReply,
      model: respondingModel || chat.model,
      status: "completed",
      userId: req.user._id,
      searchMode,
      searchStatus: searchResult.status,
      sources,
      usage,
    });

    await Chat.findByIdAndUpdate(chat._id, {
      $inc: { messageCount: 2 },
      ...(chat.topic === "New Chat" ? { $set: { topic: topicUpdate } } : {}),
    });

    await addChatTokenUsage(chat._id, usage);
    const updatedUser = await reconcileUserTokenUsage(
      req.user._id,
      usage.totalTokens,
      reservedAmount
    );
    reserved = false;

    writeSSE(res, "done", {
      chatId: chat._id,
      topic: topicUpdate,
      model: chat.model,
      userMessage,
      assistantMessage,
      usage,
      userUsage: updatedUser?.usage || req.user.usage,
    });

    res.end();

    updateSummaryIfNeeded(chat._id).catch(() => {});
  } catch (err) {
    const partialContent = typeof err?.partialContent === "string" ? err.partialContent : "";

    if (err?.name === "AbortError") {
      if (partialContent.trim().length > 0 && chat && userMessage) {
        const estPrompt = estimateTokenCount(userMessage.content);
        const estComp = estimateTokenCount(partialContent);
        const partialUsage = {
          promptTokens: estPrompt,
          completionTokens: estComp,
          totalTokens: estPrompt + estComp,
        };

        const partialMsg = await Message.create({
          chatId: chat._id,
          role: "assistant",
          content: partialContent,
          model: chat.model,
          status: "aborted",
          userId: req.user._id,
          usage: partialUsage,
        }).catch(() => null);

        await Chat.findByIdAndUpdate(chat._id, { $inc: { messageCount: 2 } }).catch(() => {});
        await addChatTokenUsage(chat._id, partialUsage).catch(() => {});
        await reconcileUserTokenUsage(
          req.user._id,
          partialUsage.totalTokens,
          reservedAmount
        ).catch(() => {});
        reserved = false;

        writeSSE(res, "aborted", {
          chatId: chat._id,
          assistantMessage: partialMsg,
          partialContent,
        });
      } else {
        if (userMessage) {
          await Message.deleteOne({ _id: userMessage._id }).catch(() => {});
        }
        if (isNewChat && chat) {
          await Chat.deleteOne({ _id: chat._id }).catch(() => {});
        }
        if (reserved) {
          await releaseUserQuotaReservation(req.user._id, reservedAmount).catch(() => {});
          reserved = false;
        }
        writeSSE(res, "aborted", { chatId: chat?._id || null, partialContent: "" });
      }

      if (!res.writableEnded) res.end();
      return;
    }

    // Non-abort error
    if (userMessage) {
      await Message.deleteOne({ _id: userMessage._id }).catch(() => {});
    }
    if (isNewChat && chat) {
      await Chat.deleteOne({ _id: chat._id }).catch(() => {});
    }
    if (reserved) {
      await releaseUserQuotaReservation(req.user._id, reservedAmount).catch(() => {});
      reserved = false;
    }

    if (res.headersSent) {
      writeSSE(res, "error", {
        message: err?.message || "Failed to generate AI response",
        code: err?.code || "AI_STREAM_ERROR",
      });
      if (!res.writableEnded) res.end();
      return;
    }

    return next(err);
  }
};

export const regenerateMessage = async (req, res, next) => {
  let reserved = false;
  let reservedAmount = 1;
  try {
    const { chatId } = req.params;
    const {
      model,
      searchMode = "auto",
      searchConsent = false,
    } = req.body || {};

    if (!["auto", "always", "off"].includes(searchMode)) {
      return res.status(400).json({
        message: "Invalid search mode",
        code: "VALIDATION_ERROR",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(chatId)) {
      return res.status(400).json({ message: "Invalid chat id", code: "INVALID_CHAT_ID" });
    }

    const chat = await Chat.findOne({ _id: chatId, userId: req.user._id });
    if (!chat) {
      return res.status(404).json({ message: "Chat not found", code: "CHAT_NOT_FOUND" });
    }

    if (model && model !== chat.model) {
      const validModel = await validateModelId(model);
      chat.model = validModel.id;
      await chat.save();
    }

    const messages = await Message.find({ chatId: chat._id }).sort({ createdAt: 1 });
    if (messages.length === 0) {
      return res.status(400).json({ message: "No messages to regenerate", code: "EMPTY_CHAT" });
    }

    const lastMsg = messages[messages.length - 1];
    let removedAssistantId = null;

    if (lastMsg.role === "assistant") {
      removedAssistantId = lastMsg._id;
      messages.pop();
    }

    const lastUserMsg = [...messages].reverse().find((m) => m.role === "user");
    if (!lastUserMsg) {
      return res.status(400).json({ message: "No user prompt found to regenerate", code: "NO_USER_PROMPT" });
    }

    const reservedUser = await reserveUserQuota(req.user._id, 1);
    if (!reservedUser) {
      return res.status(429).json({
        message: "Token limit reached. Please try again after your quota resets.",
        code: "TOKEN_LIMIT_REACHED",
      });
    }
    reserved = true;

    const historyBeforePrompt = messages
      .slice(chat.summarizedTillMessageNumber || 0)
      .filter((m) => String(m._id) !== String(lastUserMsg._id));

    const location = getConsentedLocation(req);
    const directDateTime = resolveDateTimeQuery({
      query: lastUserMsg.content,
      timezone: req.body?.runtimeContext?.timezone,
    }) || resolveLocationQuery({
      query: lastUserMsg.content,
      location,
    });

    const searchResult = directDateTime
      ? { status: "skipped", reason: "local_runtime_context", sources: [] }
      : await searchWeb({
      providerRoutingContext: req.providerRoutingContext,
      query: lastUserMsg.content,
      oldMessages: historyBeforePrompt,
      mode: searchMode,
      consent: searchConsent === true && hasConsentedSearch(req),
      userId: req.user._id,
      location,
    });

    const sources = getSearchSources(searchResult);
    const extraTokens = estimateTokenCount(
      buildSearchContext(searchResult)
    );

    if (extraTokens > 0) {
      const extraReservation = await reserveUserQuota(
        req.user._id, extraTokens
      );

      if (extraReservation) {
        reservedAmount += extraTokens;
      } else {
        sources.length = 0;
        searchResult.sources = [];
        searchResult.status = "quota_exceeded";
      }
    }

    const messagesForAI = buildMessagesForAI({
      chat,
      oldMessages: historyBeforePrompt,
      currentMessage: lastUserMsg.content,
      searchResult,
      runtimeContext: {
        timezone: req.body?.runtimeContext?.timezone,
        location,
      },
    });

    if (!["completed", "skipped"].includes(searchResult.status)) {
      messagesForAI[0].content +=
        "\nLive search was unsuccessful. Disclose this limitation and do not invent citations.";
    }

    const { aiReply, respondingModel, usage } = directDateTime
      ? {
          aiReply: directDateTime.answer,
          respondingModel: ["time", "date", "day"].includes(directDateTime.type)
            ? "nexusai/system-clock"
            : "nexusai/location-engine",
          usage: {
            promptTokens: 0,
            completionTokens: 0,
            totalTokens: 0,
          },
        }
      : await generateAIResponse({
      providerRoutingContext: req.providerRoutingContext,
      model: chat.model,
      messages: messagesForAI,
    });

    const assistantMessage = await Message.create({
      chatId: chat._id,
      role: "assistant",
      content: aiReply,
      model: respondingModel || chat.model,
      status: "completed",
      userId: req.user._id,
      searchMode,
      searchStatus: searchResult.status,
      sources,
      usage,
    });

    if (removedAssistantId) {
      await Message.deleteOne({
        _id: removedAssistantId,
        chatId: chat._id,
        userId: req.user._id,
      });
    } else {
      await Chat.findByIdAndUpdate(chat._id, {
        $inc: { messageCount: 1 },
      });
    }
    await addChatTokenUsage(chat._id, usage);
    const updatedUser = await reconcileUserTokenUsage(req.user._id, usage.totalTokens, reservedAmount);
    reserved = false;

    return res.status(200).json({
      message: "Response regenerated successfully",
      chatId: chat._id,
      removedAssistantId,
      assistantMessage,
      usage,
      userUsage: updatedUser?.usage || req.user.usage,
    });
  } catch (err) {
    if (reserved) {
      await releaseUserQuotaReservation(
        req.user._id,
        reservedAmount
      ).catch(() => {});
    }
    return next(err);
  }
};
