import {
  describe, it, expect, vi, beforeEach, afterEach
} from "vitest";

vi.mock("../utils/searchQuota.js", () => ({
  reserveSearchQuota: vi.fn(),
}));

import { reserveSearchQuota } from "../utils/searchQuota.js";

import {
  searchWeb,
  setSearchProvider,
  resetSearchProvider,
} from "../service/webSearchService.js";

describe("Web Search Service Security", () => {
  let provider;

  const request = {
    query: "Latest AI news",
    mode: "auto",
    consent: true,
    userId: "test-user",
  };

  beforeEach(() => {
    vi.clearAllMocks();

    reserveSearchQuota.mockResolvedValue({
      allowed: true,
    });

    provider = vi.fn().mockResolvedValue([{
      title: "Example news",
      url: "https://example.com/news",
      content: "Example information",
    }]);

    setSearchProvider(provider);
  });

  afterEach(() => {
    resetSearchProvider();
  });

  it("returns valid search results", async () => {
    const result = await searchWeb(request);
    expect(result.status).toBe("completed");
    expect(result.sources).toHaveLength(1);
  });

  it("blocks search when quota is exhausted", async () => {
    reserveSearchQuota.mockResolvedValue({
      allowed: false,
      reason: "daily_limit",
    });

    const result = await searchWeb(request);
    expect(result.status).toBe("quota_exceeded");
    expect(provider).not.toHaveBeenCalled();
  });

  it("does not search without consent", async () => {
    const result = await searchWeb({
      ...request,
      consent: false,
    });

    expect(result.status).toBe("skipped");
    expect(provider).not.toHaveBeenCalled();
  });

  it("rejects unsafe source URLs", async () => {
    provider.mockResolvedValue([{
      title: "Unsafe source",
      url: "javascript:alert(1)",
      content: "Invalid source",
    }]);

    const result = await searchWeb(request);
    expect(result.sources).toHaveLength(0);
  });

  it("removes duplicate sources", async () => {
    const source = {
      title: "Example",
      url: "https://example.com",
      content: "Example content",
    };

    provider.mockResolvedValue([source, source]);

    const result = await searchWeb(request);
    expect(result.sources).toHaveLength(1);
  });

  it("handles provider failures safely", async () => {
    provider.mockRejectedValue(new Error("API failure"));

    const result = await searchWeb(request);
    expect(result.status).toBe("failed");
    expect(result.sources).toEqual([]);
  });

  it("limits retrieved content length", async () => {
    provider.mockResolvedValue([{
      title: "Example",
      url: "https://example.com",
      content: "a".repeat(5000),
    }]);

    const result = await searchWeb(request);
    expect(result.sources[0].content.length).toBe(1000);
  });

  it("does not search if request is aborted", async () => {
    const controller = new AbortController();
    controller.abort();

    const result = await searchWeb({
      ...request,
      signal: controller.signal,
    });

    expect(result.status).toBe("aborted");
    expect(provider).not.toHaveBeenCalled();
  });
});
