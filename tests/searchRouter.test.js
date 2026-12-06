import { describe, it, expect } from "vitest";
import { decideWebSearch } from "../service/searchRouterService.js";

describe("Automatic Web Search Routing", () => {
  const decide = (query, mode = "auto", consent = true) =>
    decideWebSearch({ query, mode, consent });

  it("searches for public information queries", () => {
    expect(decide("Who is Narendra Modi?").shouldSearch).toBe(true);
  });

  it("searches for current information", () => {
    expect(decide("Latest AI news").shouldSearch).toBe(true);
  });

  it("searches for weather information", () => {
    expect(decide("Today's weather").shouldSearch).toBe(true);
  });

  it("avoids unnecessary search for coding questions", () => {
    expect(decide("Explain React hooks").shouldSearch).toBe(false);
  });

  it("does not search for greetings", () => {
    expect(decide("Hello").shouldSearch).toBe(false);
  });

  it("respects manual search mode", () => {
    expect(decide("React hooks", "always").shouldSearch).toBe(true);
  });

  it("respects disabled search mode", () => {
    expect(decide("Latest news", "off").shouldSearch).toBe(false);
  });

  it("requires user consent", () => {
    expect(decide("Latest news", "auto", false).shouldSearch).toBe(false);
  });

  it("blocks passwords even in manual mode", () => {
    expect(decide("My password is example123", "always").shouldSearch).toBe(false);
  });

  it("blocks email addresses", () => {
    expect(decide("Search test@example.com", "always").shouldSearch).toBe(false);
  });

  it("rejects invalid search modes", () => {
    expect(decide("Latest news", "invalid").shouldSearch).toBe(false);
  });

  it("blocks excessively long search queries", () => {
    expect(decide("a".repeat(501), "always").shouldSearch).toBe(false);
  });
});
