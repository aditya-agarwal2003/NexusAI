import {
  describe, it, expect, vi, beforeEach, afterEach
} from "vitest";

import {
  tavilySearchProvider
} from "../service/tavilySearchProvider.js";

describe("Tavily Search Provider", () => {
  let mockFetch;

  beforeEach(() => {
    vi.stubEnv("TAVILY_API_KEY", "test-key");

    mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        results: [{
          title: "Example",
          url: "https://example.com",
          content: "Public information",
        }],
      }),
    });

    vi.stubGlobal("fetch", mockFetch);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("returns normalized search results", async () => {
    const results = await tavilySearchProvider({
      query: "Latest AI news",
    });

    expect(results).toEqual([{
      title: "Example",
      url: "https://example.com",
      content: "Public information",
    }]);
  });

  it("uses basic search and limits result count", async () => {
    await tavilySearchProvider({
      query: "AI news",
      maxResults: 20,
    });

    const [url, options] = mockFetch.mock.calls[0];
    const body = JSON.parse(options.body);

    expect(url).toBe("https://api.tavily.com/search");
    expect(body.search_depth).toBe("basic");
    expect(body.max_results).toBe(5);
    expect(body.auto_parameters).toBe(false);
    expect(body.include_answer).toBe(false);
    expect(body.include_raw_content).toBe(false);
    expect(body.include_images).toBe(false);
  });

  it("rejects missing API key without network calls", async () => {
    vi.stubEnv("TAVILY_API_KEY", "");

    await expect(
      tavilySearchProvider({ query: "AI news" })
    ).rejects.toThrow("Search provider not configured");

    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("handles provider rate limits", async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 429,
    });

    await expect(
      tavilySearchProvider({ query: "AI news" })
    ).rejects.toThrow("429");
  });

  it("handles malformed results", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ results: null }),
    });

    const results = await tavilySearchProvider({
      query: "AI news",
    });

    expect(results).toEqual([]);
  });

  it("forwards cancellation signal", async () => {
    const controller = new AbortController();

    await tavilySearchProvider({
      query: "AI news",
      signal: controller.signal,
    });

    expect(mockFetch.mock.calls[0][1].signal)
      .toBe(controller.signal);
  });
});
