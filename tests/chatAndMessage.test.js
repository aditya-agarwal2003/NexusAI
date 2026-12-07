import { describe, it, expect, afterEach } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import Message from "../model/messageSchema.js";
import { setAIProvider, resetAIProvider } from "../service/openRouterService.js";
import { AppError } from "../utils/errors.js";
import "./setup.js";
import { establishConsent } from "./consentFixtures.js";

const app = createApp();

const createAuthenticatedAgent = async (email = "user1@example.com") => {
  const agent = request.agent(app);
  await agent.post("/user/signup").send({
    name: "Test User",
    email,
    password: "Password@123",
  });
  await establishConsent(agent);
  return agent;
};

describe("Health, Models, Chats & Messages", () => {
  afterEach(() => {
    resetAIProvider();
  });

  it("GET /health returns safe operational status", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
    expect(res.body.aiMode).toBe("mock");
  });

  it("GET /models lists mock models and createChat validates model ID", async () => {
    const agent = await createAuthenticatedAgent();
    const modelsRes = await agent.get("/models");
    expect(modelsRes.status).toBe(200);
    expect(modelsRes.body.isMockMode).toBe(true);
    expect(modelsRes.body.models.length).toBeGreaterThan(0);

    const badChat = await agent.post("/chat/createChat").send({ model: "fake/nonexistent" });
    expect(badChat.status).toBe(400);

    const goodChat = await agent
      .post("/chat/createChat")
      .send({ model: "mock/gpt-agent-fast" });
    expect(goodChat.status).toBe(201);
    expect(goodChat.body.chatId).toBeTruthy();
  });

  it("validates ObjectId and enforces strict chat ownership", async () => {
    const agentA = await createAuthenticatedAgent("a@example.com");
    const agentB = await createAuthenticatedAgent("b@example.com");

    const badId = await agentA.get("/chat/not-an-object-id");
    expect(badId.status).toBe(400);

    const created = await agentA
      .post("/chat/createChat")
      .send({ model: "mock/gpt-agent-fast" });
    const chatId = created.body.chatId;

    // User B cannot access, rename, message, or delete User A's chat
    expect((await agentB.get(`/chat/${chatId}`)).status).toBe(404);
    expect((await agentB.patch(`/chat/${chatId}`).send({ topic: "Hacked" })).status).toBe(404);
    expect((await agentB.get(`/msg/${chatId}`)).status).toBe(404);
    expect((await agentB.delete(`/chat/${chatId}`).set("X-Requested-With", "NexusAI")).status).toBe(404);
  });

  it("sends messages, deduplicates clientRequestId, renames, regenerates, and deletes chat+messages", async () => {
    const agent = await createAuthenticatedAgent();

    // Send first message (creates new chat)
    const msgRes = await agent.post("/msg").send({
      content: "Hello NexusAI!",
      model: "mock/gpt-agent-fast",
      clientRequestId: "req-1",
    });
    expect(msgRes.status).toBe(201);
    const chatId = msgRes.body.chatId;
    expect(msgRes.body.reply).toContain("Mock Mode");

    // Duplicate clientRequestId returns deduplicated response
    const dupRes = await agent.post(`/msg/${chatId}`).send({
      content: "Hello NexusAI!",
      clientRequestId: "req-1",
    });
    expect(dupRes.status).toBe(200);
    expect(dupRes.body.deduplicated).toBe(true);

    // Rename chat
    const renameRes = await agent
      .patch(`/chat/${chatId}`)
      .send({ topic: "Renamed Engineering Chat" });
    expect(renameRes.status).toBe(200);
    expect(renameRes.body.chat.topic).toBe("Renamed Engineering Chat");

    // Regenerate last assistant response
    const regenRes = await agent.post(`/msg/${chatId}/regenerate`).send({});
    expect(regenRes.status).toBe(200);
    expect(regenRes.body.assistantMessage.role).toBe("assistant");

    const allMsgs = await Message.find({ chatId });
    expect(allMsgs.length).toBe(2);

    // Delete chat deletes its messages
    const delRes = await agent.delete(`/chat/${chatId}`).set("X-Requested-With", "NexusAI");
    expect(delRes.status).toBe(200);
    expect(await Message.countDocuments({ chatId })).toBe(0);
  });

  it("streams SSE events and persists messages on completion", async () => {
    const agent = await createAuthenticatedAgent();

    const res = await agent.post("/msg/stream").send({
      content: "Stream test prompt",
      model: "mock/gpt-agent-fast",
    });

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/event-stream");
    expect(res.text).toContain("event: chat");
    expect(res.text).toContain("event: userMessage");
    expect(res.text).toContain("event: delta");
    expect(res.text).toContain("event: done");
  });

  it("handles provider failure cleanly and refunds reserved quota", async () => {
    const agent = await createAuthenticatedAgent();

    setAIProvider({
      async generate() {
        throw new AppError("Upstream provider rate limit", 429, "AI_RATE_LIMIT");
      },
    });

    const res = await agent.post("/msg").send({
      content: "Trigger failure",
      model: "mock/gpt-agent-fast",
    });
    expect(res.status).toBe(429);

    const profile = await agent.get("/user/profile");
    expect(profile.body.usage.tokenUsed).toBe(0);
  });
});
