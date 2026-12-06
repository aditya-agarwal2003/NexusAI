import React from "react";
import { GoogleOAuthProvider } from "@react-oauth/google";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AppRoutes } from "../App";
import { useAuthStore } from "../store/useAuthStore";
import { useUIStore } from "../store/useUIStore";
import { api } from "../lib/api";

describe("Authentication persistence & NexusAI Workspace", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ user: null, isCheckingAuth: true });
    useUIStore.setState({ theme: "light", selectedModel: "" });
  });

  it("redirects unauthenticated users to /login", async () => {
    vi.spyOn(api, "getProfile").mockRejectedValue(new Error("Unauthorized"));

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

    await waitFor(() => {
      expect(screen.getByText(/Sign in to NexusAI/i)).toBeInTheDocument();
    });
  });

  it("renders NexusAI workspace when authenticated via cookie session", async () => {
    vi.spyOn(api, "getProfile").mockResolvedValue({
      user: {
        id: "u1",
        name: "Aditya",
        email: "aditya@example.com",
        usage: { tokenUsed: 120, tokenLimit: 10000, totalTokenUsed: 120 },
      },
    });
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

    expect(api.getProfile).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/System Design/i)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /chat message input/i })).toBeInTheDocument();
  });

  it("toggles dark mode class on documentElement", () => {
    useUIStore.getState().setTheme("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    useUIStore.getState().setTheme("light");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });
});
