import React from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { GoogleOAuthProvider } from "@react-oauth/google";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { AppRoutes } from "../App";
import { api } from "../lib/api";
import { useAuthStore } from "../store/useAuthStore";

function open(path) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <GoogleOAuthProvider clientId="test-client-id"><AppRoutes /></GoogleOAuthProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("Public policies and account notices", () => {
  beforeAll(async () => {
    await Promise.all([import("../pages/PolicyPages"), import("../pages/LoginPage"), import("../pages/SignupPage")]);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    useAuthStore.getState().setUser(null);
  });

  it.each([
    ["/privacy", "Privacy Policy", "Optional web search and location", "#search-and-location"],
    ["/terms", "Terms of Service", "Applicable law and contact", "#law-and-contact"],
  ])("opens %s without authentication and provides working contents targets", async (path, title, section, anchor) => {
    vi.spyOn(api, "getSession").mockResolvedValue({ authenticated: false, user: null });
    open(path);
    expect(await screen.findByRole("heading", { name: title, level: 1 }, { timeout: 12000 })).toBeInTheDocument();
    const toc = screen.getByRole("navigation", { name: "Table of contents" });
    expect(within(toc).getByRole("link", { name: section })).toHaveAttribute("href", anchor);
    expect(document.getElementById(anchor.slice(1))).toHaveTextContent(section);
    expect(screen.getByText("Version 1.1.0")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "adityaagarwal20122003@gmail.com" })[0])
      .toHaveAttribute("href", "mailto:adityaagarwal20122003@gmail.com");
  });

  it.each([
    ["/login", "Sign in to NexusAI", "Sign in"],
    ["/signup", "Create an account", "Create account"],
  ])("places both policy links before the %s submission action", async (path, heading, submit) => {
    vi.spyOn(api, "getSession").mockResolvedValue({ authenticated: false, user: null });
    open(path);
    await screen.findByRole("heading", { name: heading, level: 1 }, { timeout: 12000 });
    const terms = screen.getByRole("link", { name: "Terms" });
    expect(terms).toHaveAttribute("href", "/terms");
    expect(screen.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute("href", "/privacy");
    expect(terms.compareDocumentPosition(screen.getByRole("button", { name: submit })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it.each([
    ["local", false, true],
    ["google", true, false],
    ["both", true, true],
  ])("shows the relevant account disclosure for %s sign-in", async (authProvider, googleConnected, hasPassword) => {
    vi.spyOn(api, "getSession").mockResolvedValue({ authenticated: true, user: { id: "u1", name: "Example User", authProvider, googleConnected, hasPassword } });
    vi.spyOn(api, "getConsent").mockResolvedValue({
      revision: 0, coreAccepted: false, requiredPurposes: ["account_management", "ai_processing", "chat_history"],
      optional: {}, versions: { privacyPolicy: "1.1.0", terms: "1.1.0", consent: "1.1.0", minimumAge: 18 },
    });
    open("/consent");
    await screen.findByRole("heading", { name: "Account data & permissions" });
    expect(Boolean(screen.queryByText("Gmail messages"))).toBe(googleConnected);
    expect(Boolean(screen.queryByText("Stored as a bcrypt hash"))).toBe(hasPassword);
  });
});
