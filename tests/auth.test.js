import { describe, it, expect } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import { createApp } from "../app.js";
import "./setup.js";

const app = createApp();

const validUser = {
  name: "Aditya Test",
  age: 23,
  email: "aditya@example.com",
  password: "Password@123",
};

describe("Auth & User Routes", () => {
  it("validates signup input and rejects weak passwords", async () => {
    const res = await request(app).post("/user/signup").send({
      name: "Ad",
      email: "not-an-email",
      password: "weak",
    });
    expect(res.status).toBe(400);
    expect(res.body.message).toBeTruthy();
  });

  it("signs up a user, sets HTTP-only cookie, and fetches profile", async () => {
    const agent = request.agent(app);

    const signupRes = await agent.post("/user/signup").send(validUser);
    expect(signupRes.status).toBe(201);
    expect(signupRes.headers["set-cookie"]).toBeDefined();
    expect(signupRes.headers["set-cookie"][0]).toContain("HttpOnly");
    expect(signupRes.body.email).toBe("aditya@example.com");

    const profileRes = await agent.get("/user/profile");
    expect(profileRes.status).toBe(200);
    expect(profileRes.body.email).toBe("aditya@example.com");
    expect(profileRes.body.password).toBeUndefined();
  });

  it("rejects duplicate email signup with 409", async () => {
    await request(app).post("/user/signup").send(validUser);
    const dupRes = await request(app).post("/user/signup").send(validUser);
    expect(dupRes.status).toBe(409);
  });

  it("returns 401 for missing, invalid, and expired JWTs", async () => {
    const noTokenRes = await request(app).get("/user/profile");
    expect(noTokenRes.status).toBe(401);

    const invalidRes = await request(app)
      .get("/user/profile")
      .set("Cookie", ["token=not.a.valid.jwt"]);
    expect(invalidRes.status).toBe(401);
    expect(invalidRes.body.code).toBe("INVALID_TOKEN");

    const expiredToken = jwt.sign(
      { id: "507f1f77bcf86cd799439011", email: "x@example.com" },
      process.env.JWT_SECRET,
      { expiresIn: -10 }
    );
    const expiredRes = await request(app)
      .get("/user/profile")
      .set("Cookie", [`token=${expiredToken}`]);
    expect(expiredRes.status).toBe(401);
    expect(expiredRes.body.code).toBe("TOKEN_EXPIRED");
  });

  it("logs in, logs out, and deletes account cleanly", async () => {
    const agent = request.agent(app);
    await agent.post("/user/signup").send(validUser);

    const logoutRes = await agent.post("/user/logout").set("X-Requested-With", "NexusAI");
    expect(logoutRes.status).toBe(200);

    const afterLogout = await agent.get("/user/profile");
    expect(afterLogout.status).toBe(401);

    const loginRes = await agent.post("/user/login").send({
      email: validUser.email,
      password: validUser.password,
    });
    expect(loginRes.status).toBe(200);

    const deleteRes = await agent.delete("/user/delete").send({ confirmation: "DELETE" });
    expect(deleteRes.status).toBe(200);

    const afterDelete = await agent.get("/user/profile");
    expect(afterDelete.status).toBe(401);
  });
});
