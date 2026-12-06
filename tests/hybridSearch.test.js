import {
  describe, it, expect, vi, beforeEach, afterEach
} from "vitest";

vi.mock("../utils/searchQuota.js", () => ({
  reserveSearchQuota: vi.fn(),
}));

vi.mock("../utils/userUsage.js", () => ({
  reserveUserQuota: vi.fn(),
  reconcileUserTokenUsage: vi.fn(),
}));

vi.mock("../service/openRouterService.js", () => ({
  generateAIResponse: vi.fn(),
}));

import { reserveSearchQuota } from "../utils/searchQuota.js";
import {
  reserveUserQuota,
  reconcileUserTokenUsage,
} from "../utils/userUsage.js";

import { generateAIResponse } from "../service/openRouterService.js";

import {
  searchWeb,
  setSearchProvider,
  resetSearchProvider,
} from "../service/webSearchService.js";

describe("Hybrid AI Search Integration", () => {
  let provider;

  const request = {
    query: "Acme Research Labs",
    mode: "auto",
    consent: true,
    userId: "test-user",
  };

  beforeEach(() => {
    vi.resetAllMocks();

    reserveSearchQuota.mockResolvedValue({ allowed: true });
    reserveUserQuota.mockResolvedValue({ _id: "test-user" });
    reconcileUserTokenUsage.mockResolvedValue({});

    generateAIResponse.mockResolvedValue({
      aiReply: "SEARCH",
      usage: { totalTokens: 203 },
      upstreamUsage: { totalTokens: 203 },
    });

    provider = vi.fn().mockResolvedValue([{
      title: "Example source",
      url: "https://example.com",
      content: "Public information",
    }]);

    setSearchProvider(provider);
  });

  afterEach(() => {
    resetSearchProvider();
  });

  it("searches when AI decides SEARCH", async () => {
    const result = await searchWeb(request);

    expect(result.status).toBe("completed");
    expect(generateAIResponse).toHaveBeenCalledTimes(1);
    expect(provider).toHaveBeenCalledTimes(1);
  });

  it("skips search when AI decides NO_SEARCH", async () => {
    generateAIResponse.mockResolvedValue({
      aiReply: "NO_SEARCH",
      usage: { totalTokens: 150 },
    });

    const result = await searchWeb(request);

    expect(result.status).toBe("skipped");
    expect(provider).not.toHaveBeenCalled();
    expect(reserveSearchQuota).not.toHaveBeenCalled();
  });

  it("uses fallback when classifier fails", async () => {
    generateAIResponse.mockRejectedValue(
      new Error("AI timeout")
    );

    const result = await searchWeb(request);

    expect(result.status).toBe("completed");
    expect(provider).toHaveBeenCalledTimes(1);
  });

  it("reserves and reconciles classifier tokens", async () => {
    await searchWeb(request);

    expect(reserveUserQuota).toHaveBeenCalledWith(
      "test-user", 2048
    );

    expect(reconcileUserTokenUsage).toHaveBeenCalledWith(
      "test-user", 203, 2048
    );
  });

  it("accounts for reported failed-attempt tokens", async () => {
    const error = new Error("AI failure");
    error.upstreamUsage = { totalTokens: 215 };

    generateAIResponse.mockRejectedValue(error);

    await searchWeb(request);

    expect(reconcileUserTokenUsage).toHaveBeenCalledWith(
      "test-user", 215, 2048
    );
  });

  it("blocks classifier when token quota is insufficient", async () => {
    reserveUserQuota.mockResolvedValue(null);

    const result = await searchWeb(request);

    expect(result.status).toBe("quota_exceeded");
    expect(generateAIResponse).not.toHaveBeenCalled();
    expect(provider).not.toHaveBeenCalled();
  });

  it("protects sensitive information", async () => {
    const result = await searchWeb({
      ...request,
      query: "My password is example123",
      mode: "always",
    });

    expect(result.status).toBe("skipped");
    expect(generateAIResponse).not.toHaveBeenCalled();
    expect(provider).not.toHaveBeenCalled();
  });

  it("does not classify without consent", async () => {
    await searchWeb({
      ...request,
      consent: false,
    });

    expect(generateAIResponse).not.toHaveBeenCalled();
    expect(provider).not.toHaveBeenCalled();
  });

  it("bypasses classifier for obvious external queries", async () => {
    const result = await searchWeb({
      ...request,
      query: "Latest AI news",
    });

    expect(result.status).toBe("completed");
    expect(generateAIResponse).not.toHaveBeenCalled();
    expect(reserveUserQuota).not.toHaveBeenCalled();
  });

  it("emits searching status before provider execution", async () => {
    const events = [];

    provider.mockImplementation(async () => {
      events.push("provider");
      return [];
    });

    await searchWeb({
      ...request,
      onStatus: (status) => events.push(status),
    });

    expect(events).toEqual(["searching", "provider"]);
  });
});
