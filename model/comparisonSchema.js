import mongoose from "mongoose";

const sideResultSchema = new mongoose.Schema(
  {
    model: { type: String, required: true },
    modelName: { type: String, default: "" },
    content: { type: String, default: "" },
    status: {
      type: String,
      enum: ["completed", "error"],
      default: "completed",
    },
    error: { type: String, default: "" },
    ttftMs: { type: Number, default: null },
    totalMs: { type: Number, default: null },
    estimatedCost: { type: Number, default: null },
    usage: {
      promptTokens: { type: Number, default: 0 },
      completionTokens: { type: Number, default: 0 },
      totalTokens: { type: Number, default: 0 },
    },
  },
  { _id: false }
);

const comparisonSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    prompt: {
      type: String,
      required: true,
    },
    modelA: {
      type: String,
      required: true,
    },
    modelB: {
      type: String,
      required: true,
    },
    resultA: {
      type: sideResultSchema,
      required: true,
    },
    resultB: {
      type: sideResultSchema,
      required: true,
    },
    preferredSide: {
      type: String,
      enum: ["A", "B", "tie", null],
      default: null,
    },
  },
  { timestamps: true }
);

comparisonSchema.index({ userId: 1, createdAt: -1 });

const Comparison = mongoose.model("Comparison", comparisonSchema);

export default Comparison;
