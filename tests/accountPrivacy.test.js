import { describe, it, expect, afterEach, vi } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import { createApp } from "../app.js";
import User from "../model/userSchema.js";
import Chat from "../model/chatSchema.js";
import Message from "../model/messageSchema.js";
import Comparison from "../model/comparisonSchema.js";
import AuthChallenge from "../model/authChallengeSchema.js";
import SearchUsage from "../model/searchUsageSchema.js";
import { CONSENT_PURPOSES } from "../config/privacy.js";
import { establishConsent } from "./consentFixtures.js";
import { runAccountWork } from "../service/accountWork.js";
import "./setup.js";

const app = createApp();
const confirmation = { confirmation: "DELETE" };
const model = "mock/gpt-agent-fast";
const signup = async (email = "data@example.test") => {
  const agent = request.agent(app);
  const { body } = await agent.post("/user/signup").send({ name: "Data User", email, password: "Password@123" }).expect(201);
  return { agent, id: body.user.id };
};
const remove = (agent) => agent.delete("/user/delete").send(confirmation);
const day = "2026-12-07";
const searchKey = (id) => `user:${id}:${day}`;
const globalKey = "global:2026-12";

async function seed(userId, label) {
  const chat = await Chat.create({ userId, model, topic: label, summary: `${label} summary` });
  await Message.create({ userId, chatId: chat._id, role: "user", content: `${label} prompt`, clientRequestId: "internal-request-id" });
  await Message.create({ userId, chatId: chat._id, role: "assistant", content: `${label} response` });
  await Comparison.create({
    userId, prompt: label, modelA: model, modelB: model,
    resultA: { model, content: `${label} first response`, error: "internal-provider-error" },
    resultB: { model, content: `${label} second response` },
  });
  await AuthChallenge.create({ userId, nonceHash: `${label} secret nonce`, purpose: "link-google", expiresAt: new Date() });
  await SearchUsage.create({ _id: searchKey(userId), count: 2, expiresAt: new Date() });
}

describe("Account privacy", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("exports only the signed-in account after withdrawal, without internal secrets", async () => {
    const a = await signup();
    const b = await signup("other@example.test");
    const consent = await establishConsent(a.agent, [CONSENT_PURPOSES.LOCATION]);
    await seed(a.id, "First");
    await seed(b.id, "Second");
    await SearchUsage.create({ _id: globalKey, count: 42 });
    const { password } = await User.findById(a.id);
    const active = await a.agent.get("/user/export").expect(200);
    expect(active.body.consent.optional.location_awareness).toBe(true);
    expect(active.text).not.toContain(consent.optional.location_awareness);

    await a.agent.post("/consent/withdraw").send({ revision: consent.revision, purposes: consent.requiredPurposes }).expect(200);
    const response = await a.agent.get(`/user/export?userId=${b.id}`).expect(200).expect("Cache-Control", "no-store");
    expect(response.headers["content-disposition"]).toMatch(/attachment.*nexusai-personal-data\.json/);
    expect(response.body.profile.id).toBe(a.id);
    expect(response.body.authentication.provider).toBe("local");
    expect(response.body.consent.coreAccepted).toBe(false);
    expect(response.body.consentHistory.map((event) => event.action)).toEqual(["accepted", "withdrawn"]);
    expect(response.body.chats[0].summary).toBe("First summary");
    expect(response.body.messages.map((message) => message.content)).toEqual(["First prompt", "First response"]);
    expect(response.body.comparisons[0].resultB.content).toBe("First second response");
    expect(response.body.tokenUsage.tokenLimit).toBeGreaterThan(0);
    expect(response.body.searchUsage).toEqual([{ day, count: 2, expiresAt: expect.any(String) }]);
    for (const secret of [password, "Password@123", "secret nonce", "internal-request-id", "internal-provider-error", b.id, "Second summary", globalKey]) {
      expect(response.text).not.toContain(secret);
    }
    await request(app).get("/user/export").expect(401).expect("Cache-Control", "no-store");
  });

  it("rejects oversized exports without sending a partial download", async () => {
    const { agent, id } = await signup();
    const chat = await Chat.create({ userId: id, model });
    await Message.create({ userId: id, chatId: chat._id, role: "user", content: "x".repeat(10 * 1024 * 1024) });
    const response = await agent.get("/user/export").expect(413).expect("Cache-Control", "no-store");
    expect(response.body.code).toBe("EXPORT_TOO_LARGE");
    expect(response.headers["content-disposition"]).toBeUndefined();
  });

  it("limits exports per account", async () => {
    vi.stubEnv("ENABLE_RATE_LIMIT_IN_TEST", "true");
    const { agent } = await signup();
    for (let count = 0; count < 3; count++) await agent.get("/user/export").expect(200);
    await agent.get("/user/export").expect(429).expect("Cache-Control", "no-store");
    const other = await signup("rate-other@example.test");
    await other.agent.get("/user/export").expect(200);
  });

  it("requires confirmation and a fresh authenticated session", async () => {
    const { agent, id } = await signup();
    await agent.delete("/user/delete").send({ confirmation: "no" }).expect(400);
    const token = jwt.sign({ id, iat: Math.floor(Date.now() / 1000) - 6 * 60 }, process.env.JWT_SECRET, { expiresIn: "1h" });
    const stale = await request(app).delete("/user/delete").set("Cookie", `token=${token}`).send(confirmation).expect(403);
    expect(stale.body.code).toBe("RECENT_AUTH_REQUIRED");
    expect(await User.findById(id)).toBeTruthy();
  });

  it("keeps a retryable account after a cleanup failure and protects other accounts and global search counters", async () => {
    const a = await signup();
    const b = await signup("keep@example.test");
    await establishConsent(a.agent);
    await seed(a.id, "Remove");
    await seed(b.id, "Keep");
    await SearchUsage.create({ _id: globalKey, count: 42 });

    vi.spyOn(AuthChallenge, "deleteMany").mockRejectedValueOnce(new Error("database failed"));
    const failed = await remove(a.agent).expect(503);
    expect(failed.body.code).toBe("ACCOUNT_DELETION_INCOMPLETE");
    expect((await User.findById(a.id)).deletionRequestedAt).toBeInstanceOf(Date);
    expect(await AuthChallenge.countDocuments({ userId: a.id })).toBe(1);
    await a.agent.post("/msg").send({ model, content: "New work" }).expect(409);
    const profile = await a.agent.get("/user/profile").expect(200);
    expect(profile.body.user.deletionPending).toBe(true);

    const removed = await remove(a.agent).expect(200);
    expect(removed.headers["set-cookie"][0]).toMatch(/^token=;/);
    expect(await User.findById(a.id)).toBeNull();
    for (const collection of [Message, Chat, Comparison, AuthChallenge]) {
      expect(await collection.countDocuments({ userId: a.id })).toBe(0);
      expect(await collection.countDocuments({ userId: b.id })).toBeGreaterThan(0);
    }
    expect(await SearchUsage.findById(searchKey(a.id))).toBeNull();
    expect((await SearchUsage.findById(searchKey(b.id))).count).toBe(2);
    expect((await SearchUsage.findById(globalKey)).count).toBe(42);
    await a.agent.get("/user/profile").expect(401);
  });

  it("waits for an active account operation before purging its writes", async () => {
    const { agent, id } = await signup();
    let start;
    let release;
    const started = new Promise((resolve) => { start = resolve; });
    const work = runAccountWork(id, async () => {
      start();
      await new Promise((resolve) => { release = resolve; });
      await Chat.create({ userId: id, model });
    });
    await started;
    const deletion = remove(agent).then((response) => response);
    try {
      await vi.waitFor(async () => expect((await User.findById(id)).deletionRequestedAt).toBeTruthy());
      expect(await User.findById(id)).toBeTruthy();
    } finally {
      release();
    }
    await work;
    expect((await deletion).status).toBe(200);
    expect(await Chat.countDocuments({ userId: id })).toBe(0);
  });

  it("validates display-name corrections without allowing edits to security fields or age", async () => {
    const { agent, id } = await signup();
    const updated = await agent.patch("/user/profile").send({ name: "  Updated Name  " }).expect(200);
    expect(updated.body.user.name).toBe("Updated Name");
    for (const extra of [{ googleId: "new" }, { authProvider: "google" }, { emailVerified: true }, { usage: {} }, { consent: {} }, { age: 19 }]) {
      await agent.patch("/user/profile").send({ name: "Unauthorized Change", ...extra }).expect(400);
    }
    await agent.patch("/user/profile").send({ name: "a" }).expect(400);
    await agent.patch("/user/profile").send({ name: "Safe\nName" }).expect(400);
    expect((await User.findById(id)).name).toBe("Updated Name");
    await request(app).patch("/user/profile").send({ name: "Anonymous" }).expect(401);
  });

  it("rejects forged browser mutations and fails closed on a malformed consent record", async () => {
    const { agent, id } = await signup();
    await agent.patch("/user/profile").set("Origin", "https://untrusted.example").send({ name: "Forged" }).expect(403);
    await agent.post("/user/logout").type("form").send({}).expect(403);
    await agent.post("/user/logout").set("Sec-Fetch-Site", "cross-site").set("X-Requested-With", "NexusAI").expect(403);
    const status = await establishConsent(agent);
    await User.updateOne({ _id: id }, { $set: { "consent.purposes": null } });
    const invalid = await agent.get("/consent").expect(200);
    expect(invalid.body).toMatchObject({ coreAccepted: false, needsReview: true });
    await agent.get("/models").expect(403);
    await agent.post("/consent/accept").send({
      revision: status.revision, versions: status.versions, purposes: status.requiredPurposes, ageConfirmed: true,
    }).expect(409);
    await agent.get("/user/export").expect(200);
    await remove(agent).expect(200);
  });
});
