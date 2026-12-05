import { isMockAIMode } from "../config/openRouter.js";
import { AppError } from "../utils/errors.js";

export const DEFAULT_OPENROUTER_MODEL_ID = "openrouter/free";

export const DEFAULT_OPENROUTER_MODEL = {
  id: DEFAULT_OPENROUTER_MODEL_ID,
  name: "OpenRouter Free — Auto Select",
  contextLength: null, // Dynamic: varies by routed free model
  pricing: {
    promptPerToken: 0,
    completionPerToken: 0,
  },
  isMock: false,
};

export const MOCK_MODELS = [
  {
    id: "mock/gpt-agent-fast",
    name: "Mock Fast Assistant (Dev/Test)",
    contextLength: 32000,
    pricing: null,
    isMock: true,
  },
  {
    id: "mock/gpt-agent-reasoning",
    name: "Mock Reasoning Assistant (Dev/Test)",
    contextLength: 128000,
    pricing: null,
    isMock: true,
  },
];

export const clearModelCache = () => {
  // Kept for backward compatibility with tests
};

/**
 * Returns the selectable models.
 * In mock mode (AI_PROVIDER_MODE=mock), returns deterministic mock models for tests.
 * In normal mode, returns only `openrouter/free` ("OpenRouter Free — Auto Select").
 */
export const getAvailableModels = async () => {
  if (isMockAIMode()) {
    return {
      models: MOCK_MODELS,
      source: "mock",
      isMockMode: true,
    };
  }

  return {
    models: [DEFAULT_OPENROUTER_MODEL],
    source: "openrouter",
    isMockMode: false,
  };
};

/**
 * Validates that a requested model ID is allowed/available.
 */
export const validateModelId = async (modelId) => {
  if (!modelId || typeof modelId !== "string" || modelId.trim() === "") {
    throw new AppError("Model is required", 400, "MODEL_REQUIRED");
  }

  const cleanId = modelId.trim();
  const { models } = await getAvailableModels();

  const matched = models.find((m) => m.id === cleanId);
  if (!matched) {
    throw new AppError(
      `Model "${cleanId}" is not available or not supported`,
      400,
      "INVALID_MODEL"
    );
  }

  return matched;
};

export const estimateCostFromUsage = (modelInfo, usage) => {
  if (!modelInfo?.pricing || !usage) return null;
  const promptCost = (usage.promptTokens || 0) * modelInfo.pricing.promptPerToken;
  const completionCost = (usage.completionTokens || 0) * modelInfo.pricing.completionPerToken;
  const total = promptCost + completionCost;
  return Number.isFinite(total) ? Number(total.toFixed(8)) : null;
};
