import { OpenRouter } from "@openrouter/sdk";
import { AppError } from "../utils/errors.js";

let cachedClient = null;
let cachedApiKey = null;

export const isMockAIMode = () => {
  return process.env.AI_PROVIDER_MODE === "mock";
};

export const hasOpenRouterKey = () => {
  return Boolean(process.env.OPENROUTER_API_KEY && process.env.OPENROUTER_API_KEY.trim() !== "");
};

/**
 * Lazily returns an OpenRouter client without throwing at module import time.
 */
export const getOpenRouterClient = () => {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();

  if (!apiKey) {
    throw new AppError(
      "AI service is not configured. Missing OPENROUTER_API_KEY.",
      503,
      "AI_NOT_CONFIGURED"
    );
  }

  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new OpenRouter({ apiKey });
    cachedApiKey = apiKey;
  }

  return cachedClient;
};

export default getOpenRouterClient;
