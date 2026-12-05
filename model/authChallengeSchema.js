import mongoose from "mongoose";

const authChallengeSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    index: true,
  },

  nonceHash: {
    type: String,
    required: true,
    unique: true,
  },

  purpose: {
    type: String,
    enum: ["set-password", "link-google"],
    required: true,
  },

  expiresAt: {
    type: Date,
    required: true,
  },
}, { timestamps: true });

authChallengeSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0 }
);

export default mongoose.model(
  "AuthChallenge",
  authChallengeSchema
);
