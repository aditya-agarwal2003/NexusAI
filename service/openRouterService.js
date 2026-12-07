import { allowsProviderDataCollection } from "./providerRouting.js";
import { isMockAIMode } from "../config/openRouter.js";
import { AppError } from "../utils/errors.js";
import { estimateTokenCount } from "../utils/chatContext.js";

const DEFAULT_ATTEMPT_TIMEOUT_MS = Number(process.env.AI_TIMEOUT_MS) || 30000;
const DEFAULT_OVERALL_TIMEOUT_MS = Number(process.env.AI_OVERALL_TIMEOUT_MS) || 75000;
const DEFAULT_MAX_TOKENS = Number(process.env.AI_MAX_TOKENS) || 4096;
const MAX_RETRIES = 2; // 1 initial attempt + up to 2 automatic retries

let customProvider = null;

/**
 * Allows injecting a mock or custom AI provider in automated tests.
 */
export const setAIProvider = (provider) => {
  customProvider = provider;
};

export const resetAIProvider = () => {
  customProvider = null;
};

const parseRetryAfterMs = (retryAfterHeader) => {
  if (!retryAfterHeader) return null;
  const seconds = Number(retryAfterHeader);
  if (!Number.isNaN(seconds) && seconds >= 0) {
    return Math.min(10000, Math.round(seconds * 1000));
  }
  const dateMs = Date.parse(retryAfterHeader);
  if (!Number.isNaN(dateMs)) {
    const delta = dateMs - Date.now();
    return delta > 0 ? Math.min(10000, delta) : 0;
  }
  return null;
};

const computeRetryDelayMs = (retryIndex, retryAfterHeader, remainingBudgetMs) => {
  const headerDelay = parseRetryAfterMs(retryAfterHeader);
  const baseDelay = 400 * Math.pow(2, retryIndex); // 400ms, 800ms
  const jitter = Math.floor(Math.random() * 250);
  const desired = headerDelay !== null ? headerDelay : baseDelay + jitter;
  return Math.max(0, Math.min(desired, Math.max(0, remainingBudgetMs - 500)));
};

const sleepWithSignal = (ms, signal) =>
  new Promise((resolve, reject) => {
    if (ms <= 0) return resolve();
    if (signal?.aborted) {
      const err = new Error("Aborted");
      err.name = "AbortError";
      return reject(err);
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      const err = new Error("Aborted");
      err.name = "AbortError";
      reject(err);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });

const logSanitizedDiagnostic = (diag) => {
  if (process.env.NODE_ENV === "test") return;
  console.info(
    JSON.stringify({
      event: "ai_attempt",
      attempt: diag.attempt,
      respondingModel: diag.respondingModel,
      httpStatus: diag.httpStatus ?? null,
      finishReason: diag.finishReason ?? null,
      latencyMs: diag.latencyMs,
      usage: diag.usage ?? null,
      failureCategory: diag.failureCategory ?? null,
    })
  );
};

const createCombinedSignal = (externalSignal, timeoutMs) => {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error("AI_TIMEOUT"));
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason || new Error("CLIENT_ABORTED"));
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      onExternalAbort();
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  const cleanup = () => {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  };

  return {
    signal: controller.signal,
    isTimedOut: () => timedOut,
    cleanup,
  };
};

const mapOpenRouterError = (status, errorText = "", retryAfter = null) => {
  const cleanMsg = errorText.slice(0, 200);
  let err;
  if (status === 400) {
    err = new AppError(
      `Invalid AI request or unsupported model parameters${cleanMsg ? `: ${cleanMsg}` : ""}`,
      400,
      "AI_BAD_REQUEST"
    );
  } else if (status === 401 || status === 403) {
    err = new AppError("AI provider authentication failed", 502, "AI_AUTH_FAILED");
  } else if (status === 404) {
    err = new AppError("Selected AI model is unavailable", 404, "MODEL_UNAVAILABLE");
  } else if (status === 429) {
    err = new AppError(
      "AI provider rate limit exceeded. Please try again shortly.",
      429,
      "AI_RATE_LIMIT"
    );
  } else {
    err = new AppError("AI provider error. Please try again.", 502, "AI_PROVIDER_ERROR");
  }
  err.httpStatus = status;
  err.retryAfter = retryAfter;
  return err;
};

const isRetryableError = (err) => {
  if (!err) return false;
  if (err.name === "AbortError") return false;
  if (err.partialContent && err.partialContent.length > 0) return false;
  const retryableCodes = new Set([
    "AI_EMPTY_RESPONSE",
    "AI_RATE_LIMIT",
    "AI_PROVIDER_ERROR",
    "AI_STREAM_ERROR",
    "AI_NETWORK_ERROR",
    "AI_TIMEOUT",
  ]);
  if (retryableCodes.has(err.code)) return true;
  if (err.httpStatus === 429 || (err.httpStatus >= 500 && err.httpStatus < 600)) return true;
  return false;
};

const buildMockReplyText = (model, messages) => {
  const lastUserMsg = [...messages].reverse().find((m) => m.role === "user")?.content || "";
  const preview = lastUserMsg.slice(0, 120);
  return `[Mock Mode - ${model}] Received your prompt: "${preview}". This is a deterministic development/test response.`;
};

const mockProvider = {
  async generate({ model, messages, signal }) {
    if (signal?.aborted) {
      const err = new Error("Aborted");
      err.name = "AbortError";
      throw err;
    }

    const aiReply = buildMockReplyText(model, messages);
    const promptTokens = estimateTokenCount(messages.map((m) => m.content).join(" "));
    const completionTokens = estimateTokenCount(aiReply);

    return {
      aiReply,
      respondingModel: model,
      usage: {
        promptTokens,
        completionTokens,
        totalTokens: promptTokens + completionTokens,
      },
    };
  },

  async stream({ model, messages, signal, onDelta, onTTFT }) {
    const aiReply = buildMockReplyText(model, messages);
    const words = aiReply.split(" ");
    const start = performance.now();
    let firstSent = false;
    let accumulated = "";

    for (let i = 0; i < words.length; i++) {
      if (signal?.aborted) {
        const err = new Error("Aborted");
        err.name = "AbortError";
        err.partialContent = accumulated;
        throw err;
      }
      const chunk = (i === 0 ? "" : " ") + words[i];
      accumulated += chunk;
      if (!firstSent) {
        firstSent = true;
        onTTFT?.(Math.round(performance.now() - start));
      }
      onDelta?.(chunk);
      await new Promise((r) => setTimeout(r, 5));
    }

    const promptTokens = estimateTokenCount(messages.map((m) => m.content).join(" "));
    const completionTokens = estimateTokenCount(accumulated);

    return {
      aiReply: accumulated,
      respondingModel: model,
      usage: {
        promptTokens,
        completionTokens,
        totalTokens: promptTokens + completionTokens,
      },
    };
  },
};

const openRouterProvider = {
  async generate({ model, messages, maxTokens, signal, timeoutMs, dataCollection }) {
    const apiKey = process.env.OPENROUTER_API_KEY?.trim();
    if (!apiKey) {
      throw new AppError(
        "AI service is not configured. Missing OPENROUTER_API_KEY.",
        503,
        "AI_NOT_CONFIGURED"
      );
    }

    const { signal: combinedSignal, isTimedOut, cleanup } = createCombinedSignal(
      signal,
      timeoutMs || DEFAULT_ATTEMPT_TIMEOUT_MS
    );

    try {
      const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "X-Title": "NexusAI",
        },
        body: JSON.stringify({
          model,
          messages,
          max_tokens: maxTokens || DEFAULT_MAX_TOKENS,
          provider: {
            data_collection: dataCollection,
          },
          stream: false,
        }),
        signal: combinedSignal,
      });

      if (!response.ok) {
        let errText = "";
        try {
          const errJson = await response.json();
          errText = errJson?.error?.message || errJson?.message || "";
        } catch {
          errText = "";
        }
        throw mapOpenRouterError(response.status, errText, response.headers.get("retry-after"));
      }

      const completion = await response.json();
      const aiReply = completion?.choices?.[0]?.message?.content;
      const finishReason = completion?.choices?.[0]?.finish_reason || null;
      const promptTokens = Number(completion?.usage?.prompt_tokens ?? completion?.usage?.promptTokens ?? 0);
      const completionTokens = Number(
        completion?.usage?.completion_tokens ?? completion?.usage?.completionTokens ?? 0
      );
      const usage = {
        promptTokens,
        completionTokens,
        totalTokens: promptTokens + completionTokens,
      };

      if (!aiReply) {
        const emptyErr = new AppError("AI provider returned an empty response", 502, "AI_EMPTY_RESPONSE");
        emptyErr.httpStatus = 200;
        emptyErr.finishReason = finishReason;
        emptyErr.respondingModel = completion?.model || model;
        emptyErr.usage = usage;
        throw emptyErr;
      }

      return {
        aiReply,
        respondingModel: completion?.model || model,
        finishReason,
        httpStatus: 200,
        usage,
      };
    } catch (err) {
      if (err instanceof AppError) throw err;
      if (err?.name === "AbortError" || combinedSignal.aborted) {
        if (isTimedOut()) {
          const tErr = new AppError("AI request timed out", 504, "AI_TIMEOUT");
          tErr.httpStatus = 504;
          throw tErr;
        }
        const abortErr = new Error("Request aborted");
        abortErr.name = "AbortError";
        throw abortErr;
      }
      const netErr = new AppError("Failed to communicate with AI provider", 502, "AI_NETWORK_ERROR");
      netErr.httpStatus = 502;
      throw netErr;
    } finally {
      cleanup();
    }
  },

  async stream({ model, messages, maxTokens, signal, timeoutMs, onDelta, onTTFT, dataCollection }) {
    const apiKey = process.env.OPENROUTER_API_KEY?.trim();
    if (!apiKey) {
      throw new AppError(
        "AI service is not configured. Missing OPENROUTER_API_KEY.",
        503,
        "AI_NOT_CONFIGURED"
      );
    }

    const { signal: combinedSignal, isTimedOut, cleanup } = createCombinedSignal(
      signal,
      timeoutMs || DEFAULT_ATTEMPT_TIMEOUT_MS
    );
    const startTime = performance.now();
    let ttftRecorded = false;
    let accumulated = "";
    let usage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
    let respondingModel = model;
    let finishReason = null;

    try {
      const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "X-Title": "NexusAI",
        },
        body: JSON.stringify({
          model,
          messages,
          max_tokens: maxTokens || DEFAULT_MAX_TOKENS,
          provider: {
            data_collection: dataCollection,
          },
          stream: true,
          stream_options: { include_usage: true },
        }),
        signal: combinedSignal,
      });

      if (!response.ok) {
        let errText = "";
        try {
          const errJson = await response.json();
          errText = errJson?.error?.message || errJson?.message || "";
        } catch {
          errText = "";
        }
        throw mapOpenRouterError(response.status, errText, response.headers.get("retry-after"));
      }

      if (!response.body) {
        throw new AppError("Streaming response body missing", 502, "AI_STREAM_ERROR");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";

      const processLine = (rawLine) => {
        const line = rawLine.trim();
        if (!line || line.startsWith(":")) return;
        if (!line.startsWith("data:")) return;

        const dataStr = line.slice(5).trim();
        if (dataStr === "[DONE]") return;

        let parsed;
        try {
          parsed = JSON.parse(dataStr);
        } catch {
          return;
        }

        if (parsed?.error) {
          throw new AppError(
            parsed.error.message || "AI stream error",
            502,
            "AI_STREAM_ERROR"
          );
        }

        if (typeof parsed?.model === "string" && parsed.model.trim() !== "") {
          respondingModel = parsed.model;
        }

        if (parsed?.usage) {
          const p = Number(parsed.usage.prompt_tokens ?? parsed.usage.promptTokens ?? 0);
          const c = Number(parsed.usage.completion_tokens ?? parsed.usage.completionTokens ?? 0);
          usage = { promptTokens: p, completionTokens: c, totalTokens: p + c };
        }

        const choice = parsed?.choices?.[0];
        if (choice?.finish_reason) {
          finishReason = choice.finish_reason;
        }
        if (choice?.finish_reason === "error") {
          throw new AppError("AI provider encountered an upstream stream error", 502, "AI_STREAM_ERROR");
        }

        const delta = choice?.delta?.content ?? choice?.message?.content;
        if (typeof delta === "string" && delta.length > 0) {
          if (!ttftRecorded) {
            ttftRecorded = true;
            onTTFT?.(Math.round(performance.now() - startTime));
          }
          accumulated += delta;
          onDelta?.(delta);
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const rawLine of lines) {
          processLine(rawLine);
        }
      }

      if (buffer.trim()) {
        processLine(buffer);
      }

      if (!accumulated) {
        const emptyErr = new AppError(
          "The selected model returned an empty response. Please try again.",
          502,
          "AI_EMPTY_RESPONSE"
        );
        emptyErr.httpStatus = 200;
        emptyErr.finishReason = finishReason;
        emptyErr.respondingModel = respondingModel;
        emptyErr.usage = usage;
        throw emptyErr;
      }

      if (usage.totalTokens === 0) {
        const p = estimateTokenCount(messages.map((m) => m.content).join(" "));
        const c = estimateTokenCount(accumulated);
        usage = { promptTokens: p, completionTokens: c, totalTokens: p + c };
      }

      return {
        aiReply: accumulated,
        respondingModel,
        finishReason,
        httpStatus: 200,
        usage,
      };
    } catch (err) {
      if (err instanceof AppError) {
        err.partialContent = accumulated;
        throw err;
      }
      if (err?.name === "AbortError" || combinedSignal.aborted) {
        if (isTimedOut()) {
          const timeoutErr = new AppError("AI stream timed out", 504, "AI_TIMEOUT");
          timeoutErr.httpStatus = 504;
          timeoutErr.partialContent = accumulated;
          throw timeoutErr;
        }
        const abortErr = new Error("Stream aborted");
        abortErr.name = "AbortError";
        abortErr.partialContent = accumulated;
        throw abortErr;
      }
      const netErr = new AppError("Streaming connection to AI provider failed", 502, "AI_NETWORK_ERROR");
      netErr.httpStatus = 502;
      netErr.partialContent = accumulated;
      throw netErr;
    } finally {
      cleanup();
    }
  },
};

const getActiveProvider = () => {
  if (customProvider) return customProvider;
  if (isMockAIMode()) return mockProvider;
  return openRouterProvider;
};

const executeWithRetries = async (mode, params) => {
  const provider = getActiveProvider();
  const fn = mode === "stream" ? provider.stream : provider.generate;
  const overallDeadline = Date.now() + (params.overallTimeoutMs || DEFAULT_OVERALL_TIMEOUT_MS);
  const upstreamUsage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
  const diagnostics = [];
  let canAllowDataCollection = Boolean(params.providerRoutingContext);

  for (let attempt = 1; attempt <= MAX_RETRIES + 1; attempt++) {
    // Retries may narrow routing after a withdrawal, but never widen it.
    if (canAllowDataCollection) {
      canAllowDataCollection = await allowsProviderDataCollection(params.providerRoutingContext);
    }
    const remainingBudgetMs = overallDeadline - Date.now();
    if (remainingBudgetMs <= 0) {
      throw new AppError("AI request exceeded overall timeout budget", 504, "AI_TIMEOUT");
    }

    const attemptStart = performance.now();
    try {
      const result = await fn({
        ...params,
        dataCollection: canAllowDataCollection ? "allow" : "deny",
        timeoutMs: Math.min(params.timeoutMs || DEFAULT_ATTEMPT_TIMEOUT_MS, remainingBudgetMs),
      });

      const latencyMs = Math.round(performance.now() - attemptStart);
      if (result?.usage) {
        upstreamUsage.promptTokens += result.usage.promptTokens || 0;
        upstreamUsage.completionTokens += result.usage.completionTokens || 0;
        upstreamUsage.totalTokens += result.usage.totalTokens || 0;
      }

      const diag = {
        attempt,
        respondingModel: result.respondingModel || params.model,
        httpStatus: result.httpStatus || 200,
        finishReason: result.finishReason || "stop",
        latencyMs,
        usage: result.usage || null,
        failureCategory: null,
      };
      diagnostics.push(diag);
      logSanitizedDiagnostic(diag);

      return {
        ...result,
        upstreamUsage,
        diagnostics,
      };
    } catch (err) {
      const latencyMs = Math.round(performance.now() - attemptStart);
      if (err?.usage) {
        upstreamUsage.promptTokens += err.usage.promptTokens || 0;
        upstreamUsage.completionTokens += err.usage.completionTokens || 0;
        upstreamUsage.totalTokens += err.usage.totalTokens || 0;
      }

      const diag = {
        attempt,
        respondingModel: err?.respondingModel || params.model,
        httpStatus: err?.httpStatus || err?.statusCode || null,
        finishReason: err?.finishReason || null,
        latencyMs,
        usage: err?.usage || null,
        failureCategory: err?.code || err?.name || "UNKNOWN_ERROR",
      };
      diagnostics.push(diag);
      logSanitizedDiagnostic(diag);

      const canRetry = attempt <= MAX_RETRIES && isRetryableError(err);
      if (!canRetry) {
        err.upstreamUsage = upstreamUsage;
        err.diagnostics = diagnostics;
        throw err;
      }

      const delayMs = computeRetryDelayMs(
        attempt - 1,
        err?.retryAfter,
        overallDeadline - Date.now()
      );
      params.onRetry?.({
        attempt: attempt + 1,
        maxAttempts: MAX_RETRIES + 1,
        reason: err.code || "TRANSIENT_ERROR",
      });

      await sleepWithSignal(delayMs, params.signal);
    }
  }
};

export const generateAIResponse = async (params) => {
  return executeWithRetries("generate", params);
};

export const streamAIResponse = async (params) => {
  return executeWithRetries("stream", params);
};
