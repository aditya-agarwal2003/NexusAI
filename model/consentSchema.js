import mongoose from "mongoose";

const options = { _id: false };
const versions = {
  privacyPolicy: String,
  terms: String,
  consent: String,
  minimumAge: Number,
  aiProviderDataCollection: String,
};

const eventSchema = new mongoose.Schema({
  action: { type: String, enum: ["accepted", "withdrawn"], required: true },
  purposes: [String],
  versions,
  at: { type: Date, required: true },
  ageConfirmed: Boolean,
}, options);

export const consentSchema = new mongoose.Schema({
  revision: Number,
  versions,
  purposes: [String],
  acceptedAt: Date,
  ageConfirmedAt: Date,
  grants: {
    web_search: String,
    location_awareness: String,
    ai_provider_data_collection: String,
  },
  providerDataCollection: {
    version: String,
    acceptedAt: Date,
    expiresAt: Date,
  },
  history: [eventSchema],
}, options);
