import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  PanelLeft,
  User,
  Sun,
  Moon,
  LogOut,
  Trash2,
  Clock,
  Cpu,
} from "lucide-react";
import { api } from "../lib/api";
import { useAuthStore } from "../store/useAuthStore";
import { useUIStore } from "../store/useUIStore";
import { Sidebar } from "../components/Sidebar";
import AccountSecurity from "../components/AccountSecurity";
import LocationSettings from "../components/LocationSettings";
import { Button } from "../components/ui/Button";
import { Dialog } from "../components/ui/Dialog";

export const SettingsPage = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const sidebarOpen = useUIStore((s) => s.sidebarOpen);
  const setSidebarOpen = useUIStore((s) => s.setSidebarOpen);
  const theme = useUIStore((s) => s.theme);
  const setTheme = useUIStore((s) => s.setTheme);
  const selectedModel = useUIStore((s) => s.selectedModel);
  const addToast = useUIStore((s) => s.addToast);

  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const { data: chatsData } = useQuery({
    queryKey: ["chats", "settings-stats"],
    queryFn: () => api.getRecentChats({ limit: 50 }),
    enabled: Boolean(user),
  });

  const deleteAccountMutation = useMutation({
    mutationFn: () => api.deleteAccount(),
    onSuccess: async () => {
      await logout();
      queryClient.clear();
      addToast({ title: "Account deleted", variant: "success" });
      navigate("/signup");
    },
    onError: (err) => {
      addToast({ title: "Delete failed", description: err.message, variant: "error" });
    },
  });

  const tokenUsed = user?.usage?.tokenUsed;
  const tokenLimit = user?.usage?.tokenLimit;
  const hasQuota = Number.isFinite(tokenUsed) && tokenLimit > 0;
  const remaining = Math.max(0, tokenLimit - tokenUsed);
  const totalLifetime = user?.usage?.totalTokenUsed;
  const resetAt = user?.usage?.resetAt ? new Date(user.usage.resetAt).toLocaleString() : null;
  const usagePct = Math.min(100, Math.round((tokenUsed / tokenLimit) * 100));

  const chats = chatsData?.chats || [];

  return (
    <div className="workspace-shell flex h-[var(--app-height,100dvh)] w-full overflow-hidden overscroll-none">
      <Sidebar />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-2.5 border-b border-slate-200/80 px-4 dark:border-slate-800/80">
          {!sidebarOpen && (
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open sidebar"
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <PanelLeft className="h-4 w-4" />
            </button>
          )}
          <h1 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Settings
          </h1>
        </header>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="mx-auto max-w-3xl space-y-7 py-3 sm:py-5">
            {/* User Details */}
            <section className="settings-section">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <User className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {user?.name}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {user?.email} {user?.age ? `• Age ${user.age}` : ""}
                  </p>
                </div>
              </div>

              <div className="mt-4 flex items-center gap-2 rounded-xl px-0 py-1 text-xs text-slate-600 dark:text-slate-300">
                <Cpu className="h-4 w-4 text-slate-400" />
                <span>Default model</span>
                <span className="min-w-0 break-all font-mono font-medium">{selectedModel || "Auto"}</span>
              </div>
            </section>

            <AccountSecurity />

            {(user?.id || user?._id) && (
              <LocationSettings
                key={user.id || user._id}
                userId={user.id || user._id}
              />
            )}

            {/* Token Usage Dashboard */}
            <section className="settings-section">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Token usage
                  </h2>
                </div>
                {resetAt && (
                  <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                    <Clock className="h-3.5 w-3.5" />
                    Resets: {resetAt}
                  </span>
                )}
              </div>

              <div className="usage-stats grid grid-cols-3 gap-2">
                <div className="border-l-2 border-slate-200 pl-3 dark:border-slate-700">
                  <p className="text-xs text-slate-500">Window Used</p>
                  <p className="mt-1 text-xl font-semibold text-slate-900 dark:text-slate-100">
                    {tokenUsed?.toLocaleString() ?? "—"}
                  </p>
                </div>
                <div className="border-l-2 border-slate-200 pl-3 dark:border-slate-700">
                  <p className="text-xs text-slate-500">Remaining</p>
                  <p className="mt-1 text-xl font-semibold text-[var(--accent)]">
                    {hasQuota ? remaining.toLocaleString() : "—"}
                  </p>
                </div>
                <div className="border-l-2 border-slate-200 pl-3 dark:border-slate-700">
                  <p className="text-xs text-slate-500">Lifetime Total</p>
                  <p className="mt-1 text-xl font-semibold text-slate-900 dark:text-slate-100">
                    {totalLifetime?.toLocaleString() ?? "—"}
                  </p>
                </div>
              </div>

              {hasQuota && (
                <div className="mt-4">
                  <div className="mb-1 flex justify-between text-xs text-slate-500">
                    <span>Current quota window</span>
                    <span>{usagePct}%</span>
                  </div>
                  <div role="progressbar" aria-label="Token quota used" aria-valuenow={usagePct} aria-valuemin={0} aria-valuemax={100} className="quota-progress h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all ${
                        usagePct >= 90 ? "bg-red-500" : "bg-[var(--accent)]"
                      }`}
                      style={{ width: `${usagePct}%` }}
                    />
                  </div>
                </div>
              )}
            </section>

            {/* Per-Conversation Token Stats */}
            <section className="settings-section">
              <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                Conversation usage
              </h2>
              {chats.length === 0 ? (
                <p className="text-xs text-slate-500">No conversations recorded yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="usage-table w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                        <th className="py-2 pr-3 font-medium">Conversation</th>
                        <th className="py-2 pr-3 font-medium">Model</th>
                        <th className="py-2 pr-3 font-medium">Msgs</th>
                        <th className="py-2 text-right font-medium">Total Tokens</th>
                      </tr>
                    </thead>
                    <tbody>
                      {chats.slice(0, 15).map((chat) => (
                        <tr
                          key={chat._id}
                          className="border-b border-slate-100 last:border-0 dark:border-slate-800/60"
                        >
                          <td className="max-w-[200px] truncate py-2 pr-3 font-medium text-slate-800 dark:text-slate-200">
                            {chat.topic}
                          </td>
                          <td className="py-2 pr-3 font-mono text-[11px] text-slate-500">
                            {chat.model}
                          </td>
                          <td className="py-2 pr-3 text-slate-600 dark:text-slate-400">
                            {chat.messageCount ?? "—"}
                          </td>
                          <td className="py-2 text-right font-mono text-slate-700 dark:text-slate-300">
                            {chat.usage?.totalTokens?.toLocaleString() ?? "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Appearance */}
            <section className="settings-section">
              <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                Appearance
              </h2>
              <div className="flex gap-3">
                <Button
                  variant={theme === "light" ? "primary" : "outline"}
                  onClick={() => setTheme("light")}
                >
                  <Sun className="h-4 w-4" />
                  <span>Light Mode</span>
                </Button>
                <Button
                  variant={theme === "dark" ? "primary" : "outline"}
                  onClick={() => setTheme("dark")}
                >
                  <Moon className="h-4 w-4" />
                  <span>Dark Mode</span>
                </Button>
              </div>
            </section>

            {/* Session & Danger Zone */}
            <section className="account-actions flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Account Actions
                </h2>
                <p className="text-xs text-slate-500">
                  Sign out or permanently delete your account and all chat history.
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  onClick={async () => {
                    await logout();
                    queryClient.clear();
                    navigate("/login");
                  }}
                >
                  <LogOut className="h-4 w-4" />
                  <span>Log out</span>
                </Button>
                <Button variant="danger" onClick={() => setConfirmDeleteOpen(true)}>
                  <Trash2 className="h-4 w-4" />
                  <span>Delete Account</span>
                </Button>
              </div>
            </section>
          </div>
        </main>
      </div>

      <Dialog
        open={confirmDeleteOpen}
        onClose={() => setConfirmDeleteOpen(false)}
        title="Delete your account?"
        description="This action is permanent. All conversations, messages, comparisons, and profile data will be erased."
      >
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setConfirmDeleteOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            disabled={deleteAccountMutation.isPending}
            onClick={() => deleteAccountMutation.mutate()}
          >
            {deleteAccountMutation.isPending ? "Deleting..." : "Confirm Delete"}
          </Button>
        </div>
      </Dialog>
    </div>
  );
};
