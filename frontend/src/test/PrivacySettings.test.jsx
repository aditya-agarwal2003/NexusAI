import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { PrivacySettings } from "../components/PrivacySettings";
import { api } from "../lib/api";
import { useAuthStore } from "../store/useAuthStore";

describe("Privacy settings", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    useAuthStore.getState().setUser(null);
    localStorage.clear();
  });

  function openSettings(coreAccepted = false) {
    const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    useAuthStore.getState().setUser({ id: "privacy-test", name: "Current Name" });
    vi.spyOn(api, "getConsent").mockResolvedValue({
      coreAccepted, revision: 1, versions: { aiProviderDataCollection: "1.0.0" },
      optional: { web_search: null, location_awareness: null, ai_provider_data_collection: false },
    });
    render(
      <QueryClientProvider client={cache}>
        <MemoryRouter><PrivacySettings /></MemoryRouter>
      </QueryClientProvider>
    );
  }

  it("keeps export and correction available after withdrawal", async () => {
    openSettings();
    expect(await screen.findByText(/Core consent: Required/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Download personal data/ })).toBeEnabled();
    expect(screen.getByLabelText("Display name")).toHaveValue("Current Name");
    expect(screen.getByRole("link", { name: "adityaagarwal20122003@gmail.com" }))
      .toHaveAttribute("href", "mailto:adityaagarwal20122003@gmail.com");
  });

  it("offers a separate routing preference and updates it from the server response", async () => {
    openSettings(true);
    const purpose = "ai_provider_data_collection";
    const accept = vi.spyOn(api, "acceptConsent").mockResolvedValue({
      coreAccepted: true, revision: 2, versions: { aiProviderDataCollection: "1.0.0" },
      optional: { [purpose]: true },
    });
    const withdraw = vi.spyOn(api, "withdrawConsent").mockResolvedValue({
      coreAccepted: true, revision: 3, optional: { [purpose]: false },
    });

    const allow = await screen.findByRole("button", { name: "Allow broader provider routing" });
    expect(allow).toHaveAccessibleDescription(/Faster responses are not guaranteed/);
    fireEvent.click(allow);
    const revoke = await screen.findByRole("button", { name: "Withdraw broader routing permission" });
    expect(accept).toHaveBeenCalledWith({ revision: 1, purposes: [purpose], versions: { aiProviderDataCollection: "1.0.0" } });
    fireEvent.click(revoke);
    expect(await screen.findByRole("button", { name: "Allow broader provider routing" })).toBeEnabled();
    expect(withdraw).toHaveBeenCalledWith(expect.objectContaining({ revision: 2, purposes: [purpose] }));
  });

  it("requires typed confirmation and clears this browser's account preferences after successful deletion", async () => {
    openSettings();
    localStorage.setItem("nexusai:search:v2:privacy-test", "search");
    localStorage.setItem("nexusai:location:v2:privacy-test", "location");
    localStorage.setItem("nexusai:search:v2:another-account", "keep");
    const deleting = vi.spyOn(api, "deleteAccount").mockResolvedValue({ message: "Account deleted successfully" });

    fireEvent.click(screen.getByRole("button", { name: "Delete account" }));
    const button = screen.getByRole("button", { name: "Permanently delete" });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: /Type DELETE/ }), { target: { value: "DELETE" } });
    await act(async () => fireEvent.click(button));

    await vi.waitFor(() => expect(useAuthStore.getState().user).toBeNull());
    expect(deleting).toHaveBeenCalledWith("DELETE");
    expect(localStorage.getItem("nexusai:search:v2:privacy-test")).toBeNull();
    expect(localStorage.getItem("nexusai:location:v2:privacy-test")).toBeNull();
    expect(localStorage.getItem("nexusai:search:v2:another-account")).toBe("keep");
  });
});
