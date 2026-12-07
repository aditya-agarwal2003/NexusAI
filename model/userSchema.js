import mongoose from "mongoose";
import { consentSchema } from "./consentSchema.js";
// validate: rohit@gmail
export const getDefaultTokenLimit = () => {
  const envLimit = Number(process.env.DAILY_TOKEN_LIMIT || process.env.TOKEN_LIMIT);
  if (Number.isFinite(envLimit) && envLimit > 0) return envLimit;
  return process.env.NODE_ENV === "development" ? 100000 : 10000;
};

export const getQuotaWindowMs = () => {
  const hours = Number(process.env.QUOTA_RESET_HOURS);
  if (Number.isFinite(hours) && hours > 0) return hours * 60 * 60 * 1000;
  return 24 * 60 * 60 * 1000;
};

const userSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
  },

  age: {
    type: Number,
    min: 10,
    max: 100
  },
  email: {
    type: String,
    required: true,
    unique: true
  },

  password: {
    type: String,
    required: function () {
      return !this.googleId;
    }
  },

  googleId: {
    type: String,
    unique: true,
    sparse: true
  },

  authProvider: {
    type: String,
    enum: ["local", "google", "both"],
    default: "local"
  },

  emailVerified: {
    type: Boolean,
    default: false
  },

  deletionRequestedAt: Date,

  consent: { type: consentSchema, default: undefined },

  usage: {
    tokenUsed: {
      type: Number,
      default: 0
    },

    tokenLimit: {
      type: Number,
      default: () => getDefaultTokenLimit()
    },

    resetAt: {
      type: Date,
      default: () => new Date(Date.now() + getQuotaWindowMs())
    },

    totalTokenUsed: {
      type: Number,
      default: 0
    }
  }
}, { timestamps: true });

const User = mongoose.model("User", userSchema);

export default User;