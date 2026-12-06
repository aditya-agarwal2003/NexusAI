import mongoose from "mongoose";

const searchUsageSchema = new mongoose.Schema({
  _id: {
    type: String,
    required: true,
  },

  count: {
    type: Number,
    default: 0,
    min: 0,
  },

  expiresAt: {
    type: Date,
    required: true,
  },
}, { timestamps: true });

searchUsageSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0 }
);

const SearchUsage = mongoose.model(
  "SearchUsage",
  searchUsageSchema
);

export default SearchUsage;
