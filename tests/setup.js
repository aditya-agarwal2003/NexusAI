import SearchUsage from "../model/searchUsageSchema.js";
import AuthChallenge from "../model/authChallengeSchema.js";
import { beforeAll, afterEach } from "vitest";
import User from "../model/userSchema.js";
import Chat from "../model/chatSchema.js";
import Message from "../model/messageSchema.js";
import Comparison from "../model/comparisonSchema.js";
import { attachInMemoryModel } from "./inMemoryDb.js";

const clearStores = [];

beforeAll(() => {
  process.env.NODE_ENV = "test";
  process.env.JWT_SECRET = "test-jwt-secret-key-for-vitest-only";
  process.env.AI_PROVIDER_MODE = "mock";

  clearStores.push(
    attachInMemoryModel(User),
    attachInMemoryModel(Chat),
    attachInMemoryModel(Message),
    attachInMemoryModel(Comparison),
    attachInMemoryModel(AuthChallenge),
    attachInMemoryModel(SearchUsage)
  );
});

afterEach(() => {
  for (const clear of clearStores) {
    clear();
  }
});
