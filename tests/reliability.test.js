import { describe, it, expect, afterEach } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import Message from "../model/messageSchema.js";
import User from "../model/userSchema.js";
import { setAIProvider, resetAIProvider } from "../service/openRouterService.js";
import { AppError } from "../utils/errors.js";
import "./setup.js";
import { establishConsent } from "./consentFixtures.js";

const app = createApp();

const createAuthedAgent = async (email = "rel@example.com") => {
  const agent = request.agent(app);
  await agent.post("/user/signup").send({
    name: "Reliability User",
    email,
    password: "Password@123",
  });
  await establishConsent(agent);
  return agent;
};

describe("OpenRouter Reliability, Retries & Quota Accounting", () => {
  afterEach(() => {
    resetAIProvider();
  });

  it("retries on empty stream and succeeds without duplicating messages or quota", async () => {
    const agent = await createAuthedAgent("empty-retry@example.com");
    let attempts = 0;

    setAIProvider({
      async stream({ onDelta }) {
        attempts += 1;
        if (attempts === 1) {
          const err = new AppError("Empty stream", 502, "AI_EMPTY_RESPONSE");
          err.httpStatus = 200;
          err.usage = { promptTokens: 10, completionTokens: 20, totalTokens: 30 };
          throw err;
        }
        onDelta?.("Recovered ");
        onDelta?.("reply");
        return {
          aiReply: "Recovered reply",
          respondingModel: "nvidia/nemotron-3.5-lightning:free",
          httpStatus: 200,
          finishReason: "stop",
          usage: { promptTokens: 15, completionTokens: 10, totalTokens: 25 },
        };
      },
    });

    const res = await agent.post("/msg/stream").send({
      content: "Hello retry",
      model: "mock/gpt-agent-fast",
    });

    expect(res.status).toBe(200);
    expect(attempts).toBe(2);
    expect(res.text).toContain("event: retry");
    expect(res.text).toContain("event: done");
    expect(res.text).toContain("Recovered ");

    const user = await User.findOne({ email: "empty-retry@example.com" });
    expect(user.usage.tokenUsed).toBe(25);

    const msgs = await Message.find({ userId: user._id });
    expect(msgs.length).toBe(2);
    expect(msgs.find((m) => m.role === "assistant").model).toBe(
      "nvidia/nemotron-3.5-lightning:free"
    );
  });

  it("retries on HTTP 429 rate limit with Retry-After and succeeds", async () => {
    const agent = await createAuthedAgent("ratelimit@example.com");
    let attempts = 0;

    setAIProvider({
      async generate() {
        attempts += 1;
        if (attempts === 1) {
          const err = new AppError("Rate limited", 429, "AI_RATE_LIMIT");
          err.httpStatus = 429;
          err.retryAfter = "0";
          throw err;
        }
        return {
          aiReply: "Success after 429",
          respondingModel: "openrouter/free",
          usage: { promptTokens: 10, completionTokens: 10, totalTokens: 20 },
        };
      },
    });

    const res = await agent.post("/msg").send({
      content: "Test 429",
      model: "mock/gpt-agent-fast",
    });

    expect(res.status).toBe(201);
    expect(attempts).toBe(2);
    expect(res.body.reply).toBe("Success after 429");
  });

  it("releases quota and cleans up pending user message when all retries are exhausted", async () => {
    const agent = await createAuthedAgent("exhausted@example.com");
    let attempts = 0;

    setAIProvider({
      async stream() {
        attempts += 1;
        const err = new AppError("Upstream 503", 502, "AI_PROVIDER_ERROR");
        err.httpStatus = 503;
        throw err;
      },
    });

    const res = await agent.post("/msg/stream").send({
      content: "Fail all",
      model: "mock/gpt-agent-fast",
    });

    expect(attempts).toBe(3); // 1 initial + 2 retries
    expect(res.text).toContain("event: error");

    const user = await User.findOne({ email: "exhausted@example.com" });
    expect(user.usage.tokenUsed).toBe(0);

    const msgs = await Message.find({ userId: user._id });
    expect(msgs.length).toBe(0);
  });

  it("does NOT automatically retry after visible content has already been streamed", async () => {
    const agent = await createAuthedAgent("partial@example.com");
    let attempts = 0;

    setAIProvider({
      async stream({ onDelta }) {
        attempts += 1;
        onDelta?.("Partial ");
        const err = new AppError("Mid-stream drop", 502, "AI_STREAM_ERROR");
        err.partialContent = "Partial ";
        throw err;
      },
    });

    const res = await agent.post("/msg/stream").send({
      content: "Partial test",
      model: "mock/gpt-agent-fast",
    });

    expect(attempts).toBe(1);
    expect(res.text).toContain("event: error");
  });
});
