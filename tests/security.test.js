import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import User from "../model/userSchema.js";
import "./setup.js";
import { establishConsent } from "./consentFixtures.js";

const app = createApp();

const createAuthedAgent = async (email) => {
  const agent = request.agent(app);
  await agent.post("/user/signup").send({
    name: "Sec User",
    email,
    password: "Password@123",
  });
  await establishConsent(agent);
  return agent;
};

describe("Security Audit Regression Tests", () => {
  it("enforces strict cross-user isolation across chats, memory, messages, and comparisons", async () => {
    const agentA = await createAuthedAgent("sec-a@example.com");
    const agentB = await createAuthedAgent("sec-b@example.com");

    const msgRes = await agentA.post("/msg").send({
      content: "Private message from A",
      model: "mock/gpt-agent-fast",
    });
    expect(msgRes.status).toBe(201);
    const chatId = msgRes.body.chatId;

    const cmpRes = await agentA.post("/compare").send({
      prompt: "Private comparison",
      modelA: "mock/gpt-agent-fast",
      modelB: "mock/gpt-agent-reasoning",
    });
    expect(cmpRes.status).toBe(201);
    const cmpId = cmpRes.body.comparison._id;

    // User B must be denied (404) on all User A resources
    expect((await agentB.get(`/chat/${chatId}`)).status).toBe(404);
    expect((await agentB.get(`/chat/${chatId}/memory`)).status).toBe(404);
    expect((await agentB.patch(`/chat/${chatId}`).send({ topic: "Pwned" })).status).toBe(404);
    expect((await agentB.delete(`/chat/${chatId}`).set("X-Requested-With", "NexusAI")).status).toBe(404);
    expect((await agentB.get(`/msg/${chatId}`)).status).toBe(404);
    expect((await agentB.post(`/msg/${chatId}`).send({ content: "Inject" })).status).toBe(404);
    expect((await agentB.post(`/msg/${chatId}/stream`).send({ content: "Inject" })).status).toBe(404);
    expect((await agentB.post(`/msg/${chatId}/regenerate`).send({})).status).toBe(404);
    expect((await agentB.patch(`/compare/${cmpId}/vote`).send({ preferredSide: "A" })).status).toBe(404);
    expect((await agentB.delete(`/compare/${cmpId}`).set("X-Requested-With", "NexusAI")).status).toBe(404);
  });

  it("rejects NoSQL operator objects in login and signup", async () => {
    const res = await request(app).post("/user/login").send({
      email: { $ne: "" },
      password: { $ne: "" },
    });
    expect(res.status).toBe(400);
  });

  it("blocks streaming requests when estimated prompt exceeds remaining quota", async () => {
    const agent = await createAuthedAgent("stream-quota@example.com");
    await User.updateOne(
      { email: "stream-quota@example.com" },
      { $set: { "usage.tokenLimit": 100, "usage.tokenUsed": 95 } }
    );

    const res = await agent.post("/msg/stream").send({
      content: "x".repeat(200),
      model: "mock/gpt-agent-fast",
    });
    expect(res.status).toBe(429);
  });

  it("never exposes stack traces or password hashes in error or profile responses", async () => {
    const agent = await createAuthedAgent("noleak@example.com");
    const profileRes = await agent.get("/user/profile");
    expect(profileRes.status).toBe(200);
    expect(profileRes.body.password).toBeUndefined();
    expect(profileRes.body.user?.password).toBeUndefined();

    const errRes = await agent.get("/chat/invalid-id");
    expect(errRes.status).toBe(400);
    expect(errRes.body.stack).toBeUndefined();
  });

  it("does not enable global sanitizeFilter and allows login with resetUsageIfNeeded", async () => {
    const mongoose = (await import("mongoose")).default;
    expect(mongoose.get("sanitizeFilter")).not.toBe(true);

    const agent = await createAuthedAgent("login-reset@example.com");
    const loginRes = await agent.post("/user/login").send({
      email: "login-reset@example.com",
      password: "Password@123",
    });
    expect(loginRes.status).toBe(200);
  });
});
