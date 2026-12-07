import { afterEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { CONSENT_PURPOSES } from "../config/privacy.js";
import User from "../model/userSchema.js";
import Chat from "../model/chatSchema.js";
import Message from "../model/messageSchema.js";
import { generateAIResponse, resetAIProvider, setAIProvider } from "../service/openRouterService.js";
import { createProviderRoutingContext } from "../service/providerRouting.js";
import { updateSummaryIfNeeded } from "../service/summaryService.js";
import { setSearchProvider, resetSearchProvider } from "../service/webSearchService.js";
import { establishConsent } from "./consentFixtures.js";
import "./setup.js";

const app = createApp();
const purpose = CONSENT_PURPOSES.AI_PROVIDER_DATA_COLLECTION;
const free = "openrouter/free";
const modelA = "mock/gpt-agent-fast";
const modelB = "mock/gpt-agent-reasoning";
const usage = { promptTokens: 3, completionTokens: 2, totalTokens: 5 };
const messages = [{ role: "user", content: "Explain recursion" }];

async function signup(email = "ai-privacy@example.test") {
  const agent = request.agent(app);
  const { body } = await agent.post("/user/signup").send({ name: "AI Privacy", email, password: "Password@123" }).expect(201);
  return { agent, id: body.user.id };
}

async function choose(agent, enabled) {
  const { body: status } = await agent.get("/consent").expect(200);
  return agent.post(enabled ? "/consent/accept" : "/consent/withdraw").send({
    revision: status.revision, versions: status.versions, purposes: [purpose],
  }).expect(200);
}

function completion(body) {
  const system = body.messages[0]?.content ?? "";
  const content = system.includes("search intent classifier") ? "NO_SEARCH"
    : system.includes("web search planner") ? '{"shouldSearch":false,"query":null}'
    : "A reply";
  if (body.stream) {
    return new Response(`data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`);
  }
  return Response.json({ choices: [{ message: { content } }], usage: { prompt_tokens: 3, completion_tokens: 2 } });
}

function captureOutbound(respond = completion) {
  vi.stubEnv("AI_PROVIDER_MODE", "openrouter");
  vi.stubEnv("OPENROUTER_API_KEY", "mock-key");
  const payloads = [];
  vi.stubGlobal("fetch", vi.fn((_url, options) => {
    const body = JSON.parse(options.body);
    payloads.push(body);
    return Promise.resolve(respond(body, payloads.length));
  }));
  return payloads;
}

const policies = (payloads) => payloads.map((body) => body.provider.data_collection);

describe("AI provider privacy routing", () => {
  afterEach(() => {
    resetAIProvider();
    resetSearchProvider();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("keeps existing accounts privacy-first and ignores request-body policy, account and context overrides", async () => {
    const optedIn = await signup();
    await establishConsent(optedIn.agent, [purpose]);
    const other = await signup("other-routing@example.test");
    await establishConsent(other.agent);
    await User.updateOne({ _id: other.id }, { $set: { "consent.versions.aiProviderDataCollection": undefined } });
    const payloads = captureOutbound();

    await other.agent.post("/msg").send({
      content: "Explain arrays", model: free, userId: optedIn.id, dataCollection: "allow",
      provider: { data_collection: "allow" }, providerRoutingContext: { userId: optedIn.id },
    }).expect(201);
    await generateAIResponse({ model: free, messages, dataCollection: "allow", providerRoutingContext: {} });
    expect(policies(payloads)).toEqual(["deny", "deny"]);
    expect(payloads.every((body) => body.model === free && body.models === undefined)).toBe(true);
  });

  it("applies explicit opt-in to generation, streaming and regeneration, then withdraws independently and exports the history", async () => {
    const { agent } = await signup();
    const initial = await establishConsent(agent);
    const outdated = await agent.post("/consent/accept").send({
      purposes: [purpose], revision: initial.revision,
      versions: { ...initial.versions, aiProviderDataCollection: "0.1.0" },
    });
    expect(outdated.status).toBe(409);
    const accepted = await choose(agent, true);
    expect(accepted.body.optional[purpose]).toBe(true);
    const payloads = captureOutbound();
    const sent = await agent.post("/msg").send({ content: "Explain arrays", model: free }).expect(201);
    await agent.post(`/msg/${sent.body.chatId}/regenerate`).send({}).expect(200);
    await agent.post("/msg/stream").send({ content: "Explain stacks", model: free }).expect(200);

    const withdrawn = await choose(agent, false);
    expect(withdrawn.body).toMatchObject({ coreAccepted: true, optional: { [purpose]: false } });
    await agent.post("/msg").send({ content: "Explain maps", model: free }).expect(201);
    expect(policies(payloads)).toEqual(["allow", "allow", "allow", "deny"]);
    expect(payloads[2].stream).toBe(true);

    const { body } = await agent.get("/user/export").expect(200);
    expect(body.consent.providerDataCollection.effective).toBe(false);
    const history = body.consentHistory.filter((event) => event.purposes.includes(purpose));
    expect(history.map(({ action }) => action)).toEqual(["accepted", "withdrawn"]);
    expect(history.every((event) => event.at && event.versions.aiProviderDataCollection === initial.versions.aiProviderDataCollection)).toBe(true);
  });

  it.each([
    ["expired", "consent.providerDataCollection.expiresAt", new Date(0)],
    ["stale", "consent.providerDataCollection.version", "0.1.0"],
    ["malformed", "consent.grants.ai_provider_data_collection", "forged"],
  ])("defaults to deny with a %s optional grant and keeps core access", async (_label, field, value) => {
    const { agent, id } = await signup();
    await establishConsent(agent, [purpose]);
    const oldContext = createProviderRoutingContext(await User.findById(id).lean());
    await User.updateOne({ _id: id }, { $set: { [field]: value } });
    const payloads = captureOutbound();
    await generateAIResponse({ model: free, messages, providerRoutingContext: oldContext });
    await agent.post("/msg").send({ content: "Explain arrays", model: free }).expect(201);
    await choose(agent, true);
    await generateAIResponse({ model: free, messages, providerRoutingContext: oldContext });
    await agent.post("/msg").send({ content: "Explain lists", model: free }).expect(201);
    expect(policies(payloads)).toEqual(["deny", "deny", "deny", "allow"]);
  });

  it("keeps deny across rate limits and errors even if the account opts in during retries", async () => {
    const { agent } = await signup();
    await establishConsent(agent);
    const payloads = captureOutbound(async (body, attempt) => {
      if (attempt === 1) {
        await choose(agent, true);
        return Response.json({}, { status: 429, headers: { "Retry-After": "0" } });
      }
      if (attempt === 2) return Response.json({}, { status: 503, headers: { "Retry-After": "0" } });
      return completion(body);
    });

    await agent.post("/msg/stream").send({ content: "Explain arrays", model: free }).expect(200);
    expect(policies(payloads)).toEqual(["deny", "deny", "deny"]);
  });

  it("narrows a pending retry after withdrawal and refuses a stale grant even after reauthorization", async () => {
    const { agent } = await signup();
    await establishConsent(agent, [purpose]);
    const payloads = captureOutbound(async (body, attempt) => {
      if (attempt === 1) {
        await choose(agent, false);
        await choose(agent, true);
        return Response.json({}, { status: 429, headers: { "Retry-After": "0" } });
      }
      return completion(body);
    });
    await agent.post("/msg").send({ content: "Explain arrays", model: free }).expect(201);
    expect(policies(payloads)).toEqual(["allow", "deny"]);
  });

  it("derives background summary routing from the chat owner and keeps other accounts private", async () => {
    const optedIn = await signup();
    const other = await signup("summary-other@example.test");
    await establishConsent(optedIn.agent, [purpose]);
    await establishConsent(other.agent);
    const payloads = captureOutbound();

    for (const account of [optedIn, other]) {
      const chat = await Chat.create({ userId: account.id, model: free, messageCount: 20 });
      await Message.insertMany(Array.from({ length: 20 }, () => ({
        chatId: chat._id, userId: account.id, role: "user", content: "A turn",
      })));
      await updateSummaryIfNeeded(chat._id);
    }
    expect(policies(payloads)).toEqual(["allow", "deny"]);
  });

  it("applies the same policy to both sides of comparison and its generate fallback", async () => {
    const { agent } = await signup();
    await establishConsent(agent, [purpose]);
    const stream = vi.fn(async () => { throw new TypeError("Stream unavailable"); });
    const generate = vi.fn(async () => ({ aiReply: "A reply", usage }));
    setAIProvider({ stream, generate });
    await agent.post("/compare").send({ prompt: "Explain stacks", modelA, modelB }).expect(201);
    expect(stream.mock.calls.map(([params]) => params.dataCollection)).toEqual(["allow", "allow"]);
    expect(generate.mock.calls.map(([params]) => params.dataCollection)).toEqual(["allow", "allow"]);
  });

  it("passes verified consent to search classification and follow-up planning", async () => {
    const { agent } = await signup();
    const status = await establishConsent(agent, [purpose, CONSENT_PURPOSES.WEB_SEARCH]);
    setSearchProvider(vi.fn());
    const payloads = captureOutbound();
    const search = { model: free, searchMode: "auto", searchConsent: true, searchGrant: status.optional.web_search };
    const first = await agent.post("/msg").send({ ...search, content: "Acme Research Labs" }).expect(201);
    await agent.post(`/msg/${first.body.chatId}`).send({ ...search, content: "What about its research?" }).expect(201);

    expect(payloads.find((body) => body.messages[0].content.includes("search intent classifier"))?.provider.data_collection).toBe("allow");
    expect(payloads.find((body) => body.messages[0].content.includes("web search planner"))?.provider.data_collection).toBe("allow");
  });
});
