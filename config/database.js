import mongoose from "mongoose";

/**
 * Connect to MongoDB using MONGO_URL (or MONGODB_URI fallback).
 */
const connectDB = async () => {
  const mongoUrl = process.env.MONGO_URL || process.env.MONGODB_URI;

  if (!mongoUrl) {
    throw new Error("Database connection string is missing. Set MONGO_URL in your environment.");
  }

  await mongoose.connect(mongoUrl, {
    serverSelectionTimeoutMS: 10000,
  });

  console.log("Connected to Database Successfully");
};

export const disconnectDB = async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
};

export default connectDB;
