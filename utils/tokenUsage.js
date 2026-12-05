import Chat from "../model/chatSchema.js";

/**
 * Atomically increments chat token usage to avoid lost updates under concurrency.
 */
export const addChatTokenUsage = async (chatOrId, usage) => {
  const chatId = chatOrId?._id || chatOrId;
  const promptTokens = Math.max(0, Number(usage?.promptTokens) || 0);
  const completionTokens = Math.max(0, Number(usage?.completionTokens) || 0);
  const totalTokens = Math.max(0, Number(usage?.totalTokens) || promptTokens + completionTokens);

  const updated = await Chat.findByIdAndUpdate(
    chatId,
    {
      $inc: {
        "usage.promptTokens": promptTokens,
        "usage.completionTokens": completionTokens,
        "usage.totalTokens": totalTokens,
      },
    },
    { returnDocument: "after" }
  );

  if (updated && typeof chatOrId === "object" && chatOrId.usage) {
    chatOrId.usage = updated.usage;
  }

  return updated;
};
