import {
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
  vi,
} from "vitest";

import request from "supertest";
import { OAuth2Client } from "google-auth-library";
import { createApp } from "../app.js";
import User from "../model/userSchema.js";
import AuthChallenge from "../model/authChallengeSchema.js";
import "./setup.js";

const ORIGIN = "http://localhost:5173";
const EMAIL = "google-test@example.com";
const PASSWORD = "TestPassword@123";

let app;
let verifier;

const googlePayload = {
  sub: "google-test-identity-001",
  email: EMAIL,
  email_verified: true,
  name: "Google Test User",
};

function mockGoogle(overrides = {}) {
  verifier.mockResolvedValue({
    getPayload: () => ({
      ...googlePayload,
      ...overrides,
    }),
  });
}

function post(agent, path, body) {
  return agent
    .post(`/user/${path}`)
    .set("Origin", ORIGIN)
    .send(body);
}

async function googleSignup(agent) {
  mockGoogle();

  const res = await post(agent, "google", {
    credential: "mock-google-token",
  });

  expect(res.status).toBe(201);
  return res.body.user;
}

async function createChallenge(agent, purpose) {
  const res = await post(agent, "auth-challenge", {
    purpose,
  });

  expect(res.status).toBe(201);
  expect(res.body.nonce).toMatch(/^[a-f0-9]{64}$/);

  return res.body.nonce;
}

beforeEach(() => {
  vi.stubEnv("GOOGLE_CLIENT_ID", "mock-client.apps.googleusercontent.com");
  vi.stubEnv("CORS_ORIGIN", ORIGIN);

  verifier = vi.spyOn(
    OAuth2Client.prototype,
    "verifyIdToken"
  );

  app = createApp();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("Google Authentication Security", () => {

  it("rejects an invalid Google token", async () => {
    verifier.mockRejectedValue(new Error("Invalid token"));

    const res = await post(request(app), "google", {
      credential: "invalid-token",
    });

    expect(res.status).toBe(401);
  });

  it("rejects an unverified Google email", async () => {
    mockGoogle({ email_verified: false });

    const res = await post(request(app), "google", {
      credential: "mock-token",
    });

    expect([401, 403]).toContain(res.status);
    expect(await User.countDocuments()).toBe(0);
  });

  it("rejects requests without an allowed origin", async () => {
    mockGoogle();

    const res = await request(app)
      .post("/user/google")
      .send({ credential: "mock-token" });

    expect(res.status).toBe(403);
  });

  it("reuses the same account on repeated Google login", async () => {
    const first = await googleSignup(request.agent(app));

    mockGoogle();

    const res = await post(request(app), "google", {
      credential: "mock-token",
    });

    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(first.id);
    expect(await User.countDocuments()).toBe(1);
  });

  it("blocks automatic linking to an existing email", async () => {
    const signup = await request(app)
      .post("/user/signup")
      .send({
        name: "Local Test User",
        email: EMAIL,
        password: PASSWORD,
      });

    expect(signup.status).toBe(201);

    mockGoogle();

    const res = await post(request(app), "google", {
      credential: "mock-token",
    });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe("ACCOUNT_LINK_REQUIRED");
    expect(await User.countDocuments()).toBe(1);
  });

  it("rejects unauthenticated challenge requests", async () => {
    const res = await post(
      request(app),
      "auth-challenge",
      { purpose: "set-password" }
    );

    expect(res.status).toBe(401);
  });

  it("rejects a different Google identity", async () => {
    const agent = request.agent(app);
    await googleSignup(agent);

    const nonce = await createChallenge(
      agent,
      "set-password"
    );

    mockGoogle({
      sub: "different-google-identity",
      nonce,
    });

    const res = await post(agent, "set-password", {
      credential: "mock-token",
      password: PASSWORD,
    });

    expect(res.status).toBe(403);
  });

  it("rejects an expired authentication challenge", async () => {
    const agent = request.agent(app);
    await googleSignup(agent);

    const nonce = await createChallenge(
      agent,
      "set-password"
    );

    await AuthChallenge.updateOne(
      {},
      { $set: { expiresAt: new Date(Date.now() - 1000) } }
    );

    mockGoogle({ nonce });

    const res = await post(agent, "set-password", {
      credential: "mock-token",
      password: PASSWORD,
    });

    expect(res.status).toBe(403);
    expect(res.body.code).toBe("INVALID_AUTH_CHALLENGE");
  });

  it("rejects a missing nonce", async () => {
    const agent = request.agent(app);
    await googleSignup(agent);

    mockGoogle();

    const res = await post(agent, "set-password", {
      credential: "mock-token",
      password: PASSWORD,
    });

    expect(res.status).toBe(403);
  });

  it("sets a password and preserves the original account", async () => {
    const agent = request.agent(app);
    const original = await googleSignup(agent);

    const nonce = await createChallenge(
      agent,
      "set-password"
    );

    mockGoogle({ nonce });

    const res = await post(agent, "set-password", {
      credential: "mock-token",
      password: PASSWORD,
    });

    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(original.id);
    expect(res.body.user.authProvider).toBe("both");
    expect(res.body.user.hasPassword).toBe(true);
    expect(res.body.user.password).toBeUndefined();

    expect(await User.countDocuments()).toBe(1);
    expect(await AuthChallenge.countDocuments()).toBe(0);

    const login = await request(app)
      .post("/user/login")
      .send({
        email: EMAIL,
        password: PASSWORD,
      });

    expect(login.status).toBe(200);
  });

  it("prevents an existing password from being overwritten", async () => {
    const agent = request.agent(app);
    await googleSignup(agent);

    const nonce = await createChallenge(
      agent,
      "set-password"
    );

    mockGoogle({ nonce });

    const first = await post(agent, "set-password", {
      credential: "mock-token",
      password: PASSWORD,
    });

    expect(first.status).toBe(200);

    const second = await post(agent, "set-password", {
      credential: "mock-token",
      password: "AnotherPassword@123",
    });

    expect(second.status).toBe(409);

    const login = await request(app)
      .post("/user/login")
      .send({ email: EMAIL, password: PASSWORD });

    expect(login.status).toBe(200);
  });

  it("rejects linking with an incorrect current password", async () => {
    const agent = request.agent(app);

    const signup = await agent.post("/user/signup").send({
      name: "Local Test User",
      email: EMAIL,
      password: PASSWORD,
    });

    expect(signup.status).toBe(201);

    const nonce = await createChallenge(agent, "link-google");

    mockGoogle({ nonce });

    const res = await post(agent, "link-google", {
      credential: "mock-token",
      password: "WrongPassword@123",
    });

    expect(res.status).toBe(401);
  });

  it("securely links Google to an existing password account", async () => {
    const agent = request.agent(app);

    const signup = await agent.post("/user/signup").send({
      name: "Local Test User",
      email: EMAIL,
      password: PASSWORD,
    });

    expect(signup.status).toBe(201);

    const nonce = await createChallenge(agent, "link-google");

    mockGoogle({ nonce });

    const res = await post(agent, "link-google", {
      credential: "mock-token",
      password: PASSWORD,
    });

    expect(res.status).toBe(200);
    expect(res.body.user.authProvider).toBe("both");
    expect(res.body.user.googleConnected).toBe(true);
    expect(await User.countDocuments()).toBe(1);
    expect(await AuthChallenge.countDocuments()).toBe(0);
  });

});
