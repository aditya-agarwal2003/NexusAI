import React from "react";
import { GoogleOAuthProvider } from "@react-oauth/google";
import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AppRoutes } from "../App";
import { useAuthStore } from "../store/useAuthStore";
import { useUIStore } from "../store/useUIStore";
import { api } from "../lib/api";

describe("Authentication persistence & NexusAI Workspace", () => {
  beforeAll(async () => {
    await Promise.all([import("../pages/LoginPage"), import("../pages/WorkspacePage")]);
  });

  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ user: null, isCheckingAuth: true });
    useUIStore.setState({ theme: "light", selectedModel: "" });
  });

  it("redirects unauthenticated users to /login", async () => {
    vi.spyOn(api, "getSession").mockResolvedValue({ authenticated: false, user: null });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={["/"]}>
          <GoogleOAuthProvider clientId="test-client-id">
            <AppRoutes />
          </GoogleOAuthProvider>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(await screen.findByRole("heading", { name: /Sign in to NexusAI/i }, { timeout: 5000 })).toBeInTheDocument();
  });

  it("renders NexusAI workspace when authenticated via cookie session", async () => {
    vi.spyOn(api, "getSession").mockResolvedValue({ authenticated: true,
      user: {
        id: "u1",
        name: "Aditya",
        email: "aditya@example.com",
        usage: { tokenUsed: 120, tokenLimit: 10000, totalTokenUsed: 120 },
      },
    });
    vi.spyOn(api, "getConsent").mockResolvedValue({ coreAccepted: true, optional: {} });
    vi.spyOn(api, "getModels").mockResolvedValue({
      models: [{ id: "mock/gpt-agent-fast", name: "Mock Fast", contextLength: 32000 }],
      isMockMode: true,
    });
    vi.spyOn(api, "getRecentChats").mockResolvedValue({ chats: [] });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={["/"]}>
          <GoogleOAuthProvider clientId="test-client-id">
            <AppRoutes />
          </GoogleOAuthProvider>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(
      await screen.findByRole(
        "heading",
        { name: /Welcome back, Aditya/i },
        { timeout: 5000 }
      )
    ).toBeInTheDocument();

    expect(api.getSession).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/System Design/i)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /chat message input/i })).toBeInTheDocument();
  });

  it("redirects a signed-in account without current consent and leaves both optional purposes unchecked", async () => {
    vi.spyOn(api, "getSession").mockResolvedValue({ authenticated: true, user: { id: "legacy", name: "Existing user" } });
    vi.spyOn(api, "getConsent").mockResolvedValue({
      coreAccepted: false,
      revision: 0,
      versions: { privacyPolicy: "1.0.0", terms: "1.0.0", consent: "1.0.0", minimumAge: 18 },
      requiredPurposes: ["account_management", "ai_processing", "chat_history"],
      optional: { web_search: null, location_awareness: null },
    });
    const getModels = vi.spyOn(api, "getModels");
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={["/chat/previous"]}>
          <AppRoutes />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(await screen.findByRole("heading", { name: "Review your privacy choices" }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Web search" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Location awareness" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "AI provider data collection" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: /18 or older/i })).toBeRequired();
    expect(screen.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute("href", "/privacy");
    expect(screen.getByRole("link", { name: "Terms" })).toHaveAttribute("href", "/terms");
    expect(getModels).not.toHaveBeenCalled();
  });

  it("toggles dark mode class on documentElement", () => {
    useUIStore.getState().setTheme("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    useUIStore.getState().setTheme("light");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });
});
