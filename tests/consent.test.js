import { describe, it, expect, afterEach, vi } from "vitest";
import request from "supertest";
import { OAuth2Client } from "google-auth-library";
import { createApp } from "../app.js";
import { CONSENT_PURPOSES, MINIMUM_USER_AGE } from "../config/privacy.js";
import User from "../model/userSchema.js";
import Chat from "../model/chatSchema.js";
import { setAIProvider, resetAIProvider } from "../service/openRouterService.js";
import { setSearchProvider, resetSearchProvider } from "../service/webSearchService.js";
import { establishConsent } from "./consentFixtures.js";
import "./setup.js";

const app = createApp();
const password = "Password@123";
const model = "mock/gpt-agent-fast";

async function signup(email = "privacy@example.test", extra = {}) {
  const agent = request.agent(app);
  const { body } = await agent.post("/user/signup").send({ name: "Privacy User", email, password, ...extra }).expect(201);
  return { agent, id: body.user.id };
}

const withdraw = (agent, status, purposes) =>
  agent.post("/consent/withdraw").send({ revision: status.revision, purposes }).expect(200);

describe("Account consent", () => {
  afterEach(() => {
    resetAIProvider();
    resetSearchProvider();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("blocks direct AI, streaming, chat, models, comparison and location calls, while retaining account access", async () => {
    const { agent } = await signup();
    const { body } = await agent.get("/consent").expect(200).expect("Cache-Control", "no-store");
    expect(body).toMatchObject({ coreAccepted: false, revision: 0, ageBlocked: false });
    for (const path of ["/msg", "/msg/stream", "/msg/507f1f77bcf86cd799439011/regenerate", "/compare", "/chat/createChat", "/user/location/reverse"]) {
      const denied = await agent.post(path).send({ model, content: "Hello", searchConsent: true, consent: true }).expect(403);
      expect(denied.body.code).toBe("CONSENT_REQUIRED");
    }
    await agent.get("/models").expect(403);
    await agent.get("/chat/getRecentChat").expect(403);
    await agent.get("/user/profile").expect(200);
    expect(await Chat.countDocuments()).toBe(0);
    await agent.delete("/user/delete").send({ confirmation: "DELETE" }).expect(200);
    await agent.post("/user/logout").set("X-Requested-With", "NexusAI").expect(200);
  });

  it("persists consent using server timestamps and rejects stale concurrent updates", async () => {
    const { agent, id } = await signup();
    const { body: status } = await agent.get("/consent");
    const payload = {
      revision: status.revision, versions: status.versions, purposes: status.requiredPurposes,
      ageConfirmed: true, acceptedAt: "2001-01-01",
    };
    const responses = await Promise.all([agent.post("/consent/accept").send(payload), agent.post("/consent/accept").send(payload)]);
    expect(responses.map((result) => result.status).sort()).toEqual([200, 409]);
    const user = await User.findById(id);
    expect(user.consent.history).toHaveLength(1);
    expect(user.consent.acceptedAt.getUTCFullYear()).toBe(new Date().getUTCFullYear());
    expect(user.consent.history[0].versions.privacyPolicy).toBe(status.versions.privacyPolicy);
    await agent.post("/msg").send({ model, content: "Hello" }).expect(201);
  });

  it.each(["privacyPolicy", "terms", "consent"])("requires explicit renewal when the stored %s version is outdated", async (field) => {
    const { agent, id } = await signup();
    const accepted = await establishConsent(agent, [CONSENT_PURPOSES.LOCATION]);
    await User.updateOne({ _id: id }, { $set: { [`consent.versions.${field}`]: "0.0.0" } });
    await agent.get("/models").expect(403);
    await agent.post("/consent/accept").send({
      revision: accepted.revision,
      versions: { ...accepted.versions, [field]: "0.0.0" },
      purposes: accepted.requiredPurposes,
      ageConfirmed: true,
    }).expect(409);
    const renewed = await establishConsent(agent);
    expect(renewed.optional.location_awareness).toBeNull();
  });

  it("requires review of the 1.1.0 policies and does not carry forward any 1.0.0 optional grants", async () => {
    const { agent, id } = await signup();
    const current = await establishConsent(agent, [
      CONSENT_PURPOSES.LOCATION, CONSENT_PURPOSES.WEB_SEARCH, CONSENT_PURPOSES.AI_PROVIDER_DATA_COLLECTION,
    ]);
    const previousVersions = { ...current.versions, privacyPolicy: "1.0.0", terms: "1.0.0", consent: "1.0.0" };
    await User.updateOne({ _id: id }, { $set: {
      "consent.versions": previousVersions,
      "consent.history": [{ action: "accepted", purposes: current.requiredPurposes, versions: previousVersions, at: new Date() }],
    } });

    const { body: status } = await agent.get("/consent").expect(200);
    expect(status.versions).toMatchObject({
      privacyPolicy: "1.1.0", terms: "1.1.0", consent: "1.1.0", aiProviderDataCollection: "1.0.0",
    });
    expect(status.coreAccepted).toBe(false);
    expect(Object.values(status.optional).every((grant) => !grant)).toBe(true);
    await agent.get("/models").expect(403);
    await agent.post("/consent/accept").send({
      revision: status.revision, versions: previousVersions, purposes: status.requiredPurposes, ageConfirmed: true,
    }).expect(409);

    const renewed = await establishConsent(agent);
    expect(Object.values(renewed.optional).every((grant) => !grant)).toBe(true);
    const { body: exported } = await agent.get("/user/export").expect(200);
    expect(exported.consentHistory.map((event) => event.versions.terms)).toEqual(["1.0.0", "1.1.0"]);
    await agent.get("/models").expect(200);
  });

  it("rejects unauthenticated writes and isolates consent even when a different account ID is supplied", async () => {
    const { agent: first, id } = await signup();
    const { agent: second } = await signup("second@example.test");
    for (const action of ["accept", "withdraw"]) await request(app).post(`/consent/${action}`).send({ userId: id }).expect(401);
    await request(app).get("/consent").expect(401);
    const status = await establishConsent(first);
    await second.post("/consent/withdraw").send({ userId: id, revision: 0, purposes: status.requiredPurposes }).expect(200);
    await first.get("/models").expect(200);
    await second.get("/models").expect(403);
    expect((await User.findById(id)).consent.history).toHaveLength(1);
  });

  it("records withdrawal and blocks service access without deleting existing chats", async () => {
    const { agent, id } = await signup();
    const status = await establishConsent(agent, [CONSENT_PURPOSES.WEB_SEARCH]);
    await agent.post("/chat/createChat").send({ model }).expect(201);
    const { body } = await withdraw(agent, status, [CONSENT_PURPOSES.AI]);
    expect(body.coreAccepted).toBe(false);
    expect(body.optional.web_search).toBeNull();
    expect((await User.findById(id)).consent.history.map((event) => event.action)).toEqual(["accepted", "withdrawn"]);
    expect(await Chat.countDocuments({ userId: id })).toBe(1);
    await agent.post("/msg").send({ model, content: "Hello" }).expect(403);
    await agent.get("/user/profile").expect(200);
  });

  it("enforces independent search and location grants and strips coordinate fields from AI context", async () => {
    const { agent } = await signup();
    const generate = vi.fn(async () => ({ aiReply: "A reply", usage: { totalTokens: 2 } }));
    setAIProvider({ generate });
    const search = vi.fn(async () => [{ url: "https://example.test/result", title: "Result", content: "Public information" }]);
    setSearchProvider(search);
    const coordinates = { latitude: 12.34567, longitude: 76.54321 };
    const message = (grant, searchGrant) => agent.post("/msg").send({
      content: "What are today's technology headlines?", model, searchMode: "always", searchConsent: true, searchGrant,
      runtimeContext: { location: { enabled: true, city: "Pune", country: "India", grant, ...coordinates } },
    }).expect(201);

    await establishConsent(agent);
    await message("old-browser-grant");
    expect(search).not.toHaveBeenCalled();
    expect(JSON.stringify(generate.mock.lastCall)).not.toContain("Pune");
    await agent.post("/user/location/reverse").send({ consent: true, ...coordinates }).expect(403);

    const enabled = await establishConsent(agent, [CONSENT_PURPOSES.WEB_SEARCH, CONSENT_PURPOSES.LOCATION]);
    const grant = enabled.optional.location_awareness;
    await agent.post("/user/location/reverse").send({ grant, consent: true, latitude: "invalid" }).expect(400);
    await message(grant, enabled.optional.web_search);
    expect(search).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(generate.mock.lastCall)).toContain("Pune");
    expect(JSON.stringify(generate.mock.lastCall)).not.toContain("12.34567");

    const { body: locationOnly } = await withdraw(agent, enabled, [CONSENT_PURPOSES.WEB_SEARCH]);
    await message(grant, enabled.optional.web_search);
    expect(search).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(generate.mock.lastCall)).toContain("Pune");
    await withdraw(agent, locationOnly, [CONSENT_PURPOSES.LOCATION]);
    await agent.post("/user/location/reverse").send({ grant, consent: true, ...coordinates }).expect(403);
    await establishConsent(agent, [CONSENT_PURPOSES.LOCATION, CONSENT_PURPOSES.WEB_SEARCH]);
    await message(grant, enabled.optional.web_search);
    expect(search).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(generate.mock.lastCall)).not.toContain("Pune");
  });

  it("requires an age declaration and rejects known underage accounts", async () => {
    const { agent } = await signup();
    const { body: status } = await agent.get("/consent").expect(200);
    const payload = { revision: 0, versions: status.versions, purposes: status.requiredPurposes };
    await agent.post("/consent/accept").send(payload).expect(400);
    await agent.post("/consent/accept").send({ ...payload, ageConfirmed: true, purposes: [CONSENT_PURPOSES.LOCATION] }).expect(400);
    const { agent: minor } = await signup("minor@example.test", { age: MINIMUM_USER_AGE - 1 });
    const refusal = await minor.post("/consent/accept").send({ ...payload, ageConfirmed: true, age: 25 }).expect(403);
    expect(refusal.body.code).toBe("AGE_INELIGIBLE");
    await minor.get("/models").expect(403);
    await minor.delete("/user/delete").send({ confirmation: "DELETE" }).expect(200);
  });

  it("retains consent on password login and requires Google users to opt in independently", async () => {
    const { agent } = await signup();
    await establishConsent(agent);
    await agent.post("/user/logout").set("X-Requested-With", "NexusAI").expect(200);
    await agent.post("/user/login").send({ email: "privacy@example.test", password }).expect(200);
    await agent.get("/models").expect(200);

    const origin = "http://localhost:5173";
    vi.stubEnv("GOOGLE_CLIENT_ID", "privacy-client.apps.googleusercontent.com");
    vi.stubEnv("CORS_ORIGIN", origin);
    vi.spyOn(OAuth2Client.prototype, "verifyIdToken").mockResolvedValue({
      getPayload: () => ({ sub: "privacy-google-id", email: "google-privacy@example.test", email_verified: true, name: "Google User" }),
    });
    const google = request.agent(createApp());
    const signin = () => google.post("/user/google").set("Origin", origin).send({ credential: "test-token" });
    await signin().expect(201);
    await google.get("/models").expect(403);
    await establishConsent(google);
    await google.post("/user/logout").set("X-Requested-With", "NexusAI").expect(200);
    await signin().expect(200);
    await google.get("/models").expect(200);
  });
});
