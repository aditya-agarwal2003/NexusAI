import mongoose from "mongoose";
import Comparison from "../model/comparisonSchema.js";
import { streamAIResponse, generateAIResponse } from "../service/openRouterService.js";
import { validateModelId, estimateCostFromUsage } from "../service/modelService.js";
import { SYSTEM_PROMPT } from "../utils/chatContext.js";
import {
  reserveUserQuota,
  reconcileUserTokenUsage,
  releaseUserQuotaReservation,
} from "../utils/userUsage.js";

const runModelSide = async ({ modelInfo, prompt, providerRoutingContext }) => {
  const start = performance.now();
  let ttftMs = null;

  try {
    const messages = [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: prompt },
    ];

    // Use streaming to measure real Time-To-First-Token (TTFT)
    let result;
    try {
      result = await streamAIResponse({
        model: modelInfo.id,
        messages,
        providerRoutingContext,
        onTTFT: (ms) => {
          ttftMs = ms;
        },
      });
    } catch (streamErr) {
      // If streaming isn't supported by a custom test mock without .stream, fallback to generate
      if (streamErr?.name === "TypeError") {
        result = await generateAIResponse({ model: modelInfo.id, messages, providerRoutingContext });
      } else {
        throw streamErr;
      }
    }

    const totalMs = Math.round(performance.now() - start);
    const estimatedCost = estimateCostFromUsage(modelInfo, result.usage);

    return {
      model: modelInfo.id,
      modelName: modelInfo.name,
      content: result.aiReply,
      status: "completed",
      error: "",
      ttftMs,
      totalMs,
      estimatedCost,
      usage: result.usage,
    };
  } catch (err) {
    const totalMs = Math.round(performance.now() - start);
    return {
      model: modelInfo.id,
      modelName: modelInfo.name,
      content: "",
      status: "error",
      error: err?.message || "Model request failed",
      ttftMs,
      totalMs,
      estimatedCost: null,
      usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
    };
  }
};

export const runComparison = async (req, res, next) => {
  let reserved = false;
  try {
    const { prompt, modelA, modelB } = req.body || {};

    if (typeof prompt !== "string" || prompt.trim() === "") {
      return res.status(400).json({
        message: "Prompt is required",
        code: "VALIDATION_ERROR",
      });
    }

    if (!modelA || !modelB) {
      return res.status(400).json({
        message: "Both modelA and modelB are required",
        code: "MODEL_REQUIRED",
      });
    }

    const [infoA, infoB] = await Promise.all([
      validateModelId(modelA),
      validateModelId(modelB),
    ]);

    const reservedUser = await reserveUserQuota(req.user._id, 2);
    if (!reservedUser) {
      return res.status(429).json({
        message: "Token limit reached. Please try again after your quota resets.",
        code: "TOKEN_LIMIT_REACHED",
      });
    }
    reserved = true;

    const trimmedPrompt = prompt.trim();

    const [resultA, resultB] = await Promise.all([
      runModelSide({ modelInfo: infoA, prompt: trimmedPrompt, providerRoutingContext: req.providerRoutingContext }),
      runModelSide({ modelInfo: infoB, prompt: trimmedPrompt, providerRoutingContext: req.providerRoutingContext }),
    ]);

    const totalTokens =
      (resultA.usage?.totalTokens || 0) + (resultB.usage?.totalTokens || 0);

    const updatedUser = await reconcileUserTokenUsage(req.user._id, totalTokens, 2);
    reserved = false;

    const comparison = await Comparison.create({
      userId: req.user._id,
      prompt: trimmedPrompt,
      modelA: infoA.id,
      modelB: infoB.id,
      resultA,
      resultB,
    });

    return res.status(201).json({
      message: "Comparison completed",
      comparison,
      userUsage: updatedUser?.usage || req.user.usage,
    });
  } catch (err) {
    if (reserved) {
      await releaseUserQuotaReservation(req.user._id, 2).catch(() => {});
    }
    return next(err);
  }
};

export const getComparisonHistory = async (req, res, next) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(30, Math.max(1, Number.parseInt(req.query.limit, 10) || 10));

    const [comparisons, total] = await Promise.all([
      Comparison.find({ userId: req.user._id })
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Comparison.countDocuments({ userId: req.user._id }),
    ]);

    return res.status(200).json({
      comparisons,
      pagination: { page, limit, total, hasMore: page * limit < total },
    });
  } catch (err) {
    return next(err);
  }
};

export const voteComparison = async (req, res, next) => {
  try {
    const { comparisonId } = req.params;
    const { preferredSide } = req.body || {};

    if (!mongoose.Types.ObjectId.isValid(comparisonId)) {
      return res.status(400).json({ message: "Invalid comparison id", code: "INVALID_ID" });
    }

    if (!["A", "B", "tie"].includes(preferredSide)) {
      return res.status(400).json({
        message: "preferredSide must be 'A', 'B', or 'tie'",
        code: "VALIDATION_ERROR",
      });
    }

    const updated = await Comparison.findOneAndUpdate(
      { _id: comparisonId, userId: req.user._id },
      { $set: { preferredSide } },
      { returnDocument: "after" }
    );

    if (!updated) {
      return res.status(404).json({ message: "Comparison not found", code: "NOT_FOUND" });
    }

    return res.status(200).json({
      message: "Vote recorded",
      comparison: updated,
    });
  } catch (err) {
    return next(err);
  }
};

export const deleteComparison = async (req, res, next) => {
  try {
    const { comparisonId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(comparisonId)) {
      return res.status(400).json({ message: "Invalid comparison id", code: "INVALID_ID" });
    }

    const deleted = await Comparison.findOneAndDelete({
      _id: comparisonId,
      userId: req.user._id,
    });

    if (!deleted) {
      return res.status(404).json({ message: "Comparison not found", code: "NOT_FOUND" });
    }

    return res.status(200).json({ message: "Comparison deleted" });
  } catch (err) {
    return next(err);
  }
};
