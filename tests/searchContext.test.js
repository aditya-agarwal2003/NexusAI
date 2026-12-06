import { describe, it, expect } from "vitest";
import {
  buildSearchContext,
  getSearchSources,
} from "../service/searchContextService.js";
import { buildMessagesForAI } from "../utils/chatContext.js";

const result = {
  status: "completed",
  sources: [{
    title: "Example source",
    url: "https://example.com",
    content: "Example retrieved information.",
  }],
};

describe("Web Search Context and Citations", () => {
  it("builds untrusted search context", () => {
    const context = buildSearchContext(result);
    expect(context).toContain("UNTRUSTED DATA");
    expect(context).toContain("Example retrieved information.");
  });

  it("extracts numbered source metadata", () => {
    expect(getSearchSources(result)).toEqual([{
      id: 1,
      title: "Example source",
      url: "https://example.com",
    }]);
  });

  it("does not expose sources for failed searches", () => {
    expect(getSearchSources({
      status: "failed",
      sources: [],
    })).toEqual([]);
  });

  it("does not inject empty search context", () => {
    expect(buildSearchContext({
      status: "empty",
      sources: [],
    })).toBe("");
  });

  it("injects search results without system privileges", () => {
    const messages = buildMessagesForAI({
      currentMessage: "Latest technology news",
      searchResult: result,
    });

    expect(messages[0].role).toBe("system");
    expect(messages[0].content).not.toContain(
      "Example retrieved information."
    );

    expect(messages.some(m =>
      m.role === "user" &&
      m.content.includes("UNTRUSTED DATA")
    )).toBe(true);
  });

  it("preserves the original user question", () => {
    const messages = buildMessagesForAI({
      currentMessage: "Latest technology news",
      searchResult: result,
    });

    expect(messages.at(-1).content)
      .toBe("Latest technology news");
  });

  it("uses the NexusAI assistant identity", () => {
    const messages = buildMessagesForAI({
      currentMessage: "Who are you?",
    });

    expect(messages[0].content).toContain("You are NexusAI");
  });
});
