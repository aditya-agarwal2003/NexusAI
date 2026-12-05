import React, { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  Search,
  MessageSquare,
  Pencil,
  Trash2,
  Check,
  X,
  Sun,
  Moon,
  LogOut,
  Settings,
  Columns2,

  PanelLeftClose,
} from "lucide-react";
import { api } from "../lib/api";
import { groupChatsByDate } from "../lib/dateGroups";
import { useAuthStore } from "../store/useAuthStore";
import { useUIStore } from "../store/useUIStore";
import { Button } from "./ui/Button";
import { Brand } from "./Brand";
import { Dialog } from "./ui/Dialog";
import { Skeleton } from "./ui/Skeleton";

export const Sidebar = ({ activeChatId }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();

  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);

  const sidebarOpen = useUIStore((s) => s.sidebarOpen);
  const setSidebarOpen = useUIStore((s) => s.setSidebarOpen);
  const theme = useUIStore((s) => s.theme);
  const toggleTheme = useUIStore((s) => s.toggleTheme);
  const addToast = useUIStore((s) => s.addToast);

  const [search, setSearch] = useState("");
  const [editingChatId, setEditingChatId] = useState(null);
  const [editingTopic, setEditingTopic] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);

  useEffect(() => {
    if (!sidebarOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape" && window.innerWidth < 1024) {
        setSidebarOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sidebarOpen, setSidebarOpen]);

  const { data, isLoading } = useQuery({
    queryKey: ["chats", search],
    queryFn: () => api.getRecentChats({ limit: 50, q: search }),
    enabled: Boolean(user),
  });

  const renameMutation = useMutation({
    mutationFn: ({ chatId, topic }) => api.renameChat(chatId, topic),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["chats"] });
      setEditingChatId(null);
      addToast({ title: "Conversation renamed", variant: "success" });
    },
    onError: (err) => {
      addToast({ title: "Rename failed", description: err.message, variant: "error" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (chatId) => api.deleteChat(chatId),
    onSuccess: (_, deletedId) => {
      queryClient.invalidateQueries({ queryKey: ["chats"] });
      setDeleteTarget(null);
      addToast({ title: "Conversation deleted", variant: "success" });
      if (activeChatId === deletedId) {
        navigate("/");
      }
    },
    onError: (err) => {
      addToast({ title: "Delete failed", description: err.message, variant: "error" });
    },
  });

  const chats = data?.chats || [];
  const grouped = groupChatsByDate(chats);

  const handleNewChat = () => {
    navigate("/");
    if (window.innerWidth < 1024) setSidebarOpen(false);
  };

  const handleSelectChat = (chatId) => {
    navigate(`/chat/${chatId}`);
    if (window.innerWidth < 1024) setSidebarOpen(false);
  };

  const handleLogout = async () => {
    await logout();
    queryClient.clear();
    navigate("/login");
  };

  const submitRename = (chatId) => {
    const trimmed = editingTopic.trim();
    if (!trimmed) return;
    renameMutation.mutate({ chatId, topic: trimmed });
  };

  const tokenUsed = user?.usage?.tokenUsed;
  const tokenLimit = user?.usage?.tokenLimit;
  const hasQuota = Number.isFinite(tokenUsed) && tokenLimit > 0;
  const remainingTokens = Math.max(0, tokenLimit - tokenUsed);
  const resetAtLabel = user?.usage?.resetAt
    ? new Date(user.usage.resetAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : null;
  const usagePct = Math.min(100, Math.round((tokenUsed / tokenLimit) * 100));

  return (
    <>
      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Conversation sidebar"
        className={`workspace-sidebar fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200 transition-transform duration-200 dark:border-slate-800 lg:static lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full lg:hidden"
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between h-14 px-4">
          <Link to="/" className="flex items-center gap-2.5 font-semibold text-slate-900 dark:text-slate-100">
            <Brand />
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Collapse sidebar"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        </div>

        {/* New Chat + Primary Nav */}
        <div className="space-y-1.5 px-3">
          <Button
            onClick={handleNewChat}
            variant="primary"
            className="w-full justify-start"
          >
            <Plus className="h-4 w-4" />
            <span>New Chat</span>
          </Button>

          <div className="grid gap-0.5 pt-1">
            <Link
              to="/compare"
              onClick={() => window.innerWidth < 1024 && setSidebarOpen(false)}
              className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                location.pathname === "/compare"
                  ? "bg-slate-200 text-slate-900 dark:bg-slate-800 dark:text-slate-100"
                  : "text-slate-600 hover:bg-slate-200/60 dark:text-slate-400 dark:hover:bg-slate-800/60"
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" />
              <span>Compare</span>
            </Link>
            <Link
              to="/settings"
              onClick={() => window.innerWidth < 1024 && setSidebarOpen(false)}
              className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                location.pathname === "/settings"
                  ? "bg-slate-200 text-slate-900 dark:bg-slate-800 dark:text-slate-100"
                  : "text-slate-600 hover:bg-slate-200/60 dark:text-slate-400 dark:hover:bg-slate-800/60"
              }`}
            >
              <Settings className="h-3.5 w-3.5" />
              <span>Settings</span>
            </Link>
          </div>
        </div>

        {/* Search */}
        <div className="px-3 pt-3">
          <h2 className="mb-2 px-1 text-xs font-semibold text-slate-600 dark:text-slate-400">Conversations</h2>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search conversations..."
              aria-label="Search conversations"
              className="h-8 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        {/* Conversations List */}
        <div className="mt-3 flex-1 overflow-y-auto px-2 pb-3">
          {isLoading ? (
            <div className="space-y-2 px-2">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-3/4" />
            </div>
          ) : grouped.length === 0 ? (
            <p className="px-2 py-3 text-xs text-slate-500 dark:text-slate-400">
              {search ? "No matching conversations" : "No conversations yet"}
            </p>
          ) : (
            <div className="space-y-4">
              {grouped.map(([groupLabel, items]) => (
                <div key={groupLabel}>
                  <p className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    {groupLabel}
                  </p>
                  <div className="space-y-0.5">
                    {items.map((chat) => {
                      const isActive = activeChatId === chat._id;
                      const isEditing = editingChatId === chat._id;

                      return (
                        <div
                          key={chat._id}
                          className={`conversation-row group flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs transition-colors ${
                            isActive
                              ? "bg-slate-200/90 font-medium text-slate-900 dark:bg-slate-800 dark:text-slate-100"
                              : "text-slate-700 hover:bg-slate-200/50 dark:text-slate-300 dark:hover:bg-slate-800/50"
                          }`}
                        >
                          {isEditing ? (
                            <div className="flex flex-1 items-center gap-1">
                              <input
                                type="text"
                                value={editingTopic}
                                onChange={(e) => setEditingTopic(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") submitRename(chat._id);
                                  if (e.key === "Escape") setEditingChatId(null);
                                }}
                                autoFocus
                                maxLength={100}
                                className="h-6 flex-1 rounded border border-slate-300 bg-white px-1.5 text-xs text-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                              />
                              <button
                                type="button"
                                onClick={() => submitRename(chat._id)}
                                aria-label="Save rename"
                                className="p-0.5 text-emerald-600 hover:text-emerald-500 cursor-pointer"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingChatId(null)}
                                aria-label="Cancel rename"
                                className="p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : (
                            <>
                              <button
                                type="button"
                                aria-current={isActive ? "page" : undefined}
                                onClick={() => handleSelectChat(chat._id)}
                                className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
                              >
                                <MessageSquare className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                <span className="truncate">{chat.topic || "New Chat"}</span>
                              </button>
                              <div className="hidden shrink-0 items-center gap-0.5 group-hover:flex group-focus-within:flex">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setEditingChatId(chat._id);
                                    setEditingTopic(chat.topic || "New Chat");
                                  }}
                                  aria-label={`Rename ${chat.topic}`}
                                  className="rounded p-1 text-slate-400 hover:bg-slate-300/60 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200 cursor-pointer"
                                >
                                  <Pencil className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setDeleteTarget(chat);
                                  }}
                                  aria-label={`Delete ${chat.topic}`}
                                  className="rounded p-1 text-slate-400 hover:bg-red-100 hover:text-red-600 dark:hover:bg-red-950/60 dark:hover:text-red-400 cursor-pointer"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* User Footer */}
        <div className="border-t border-slate-200 p-3 dark:border-slate-800">
          {hasQuota && (
            <div className="mb-2.5 px-2 py-2">
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>{remainingTokens.toLocaleString()} tokens left</span>
                <span className="font-mono">
                  {tokenUsed.toLocaleString()} / {tokenLimit.toLocaleString()}
                </span>
              </div>
              {resetAtLabel && (
                <p className="mt-0.5 text-[10px] text-slate-400 dark:text-slate-500">
                  Resets at {resetAtLabel}
                </p>
              )}
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all ${
                    usagePct >= 90 ? "bg-red-500" : "bg-slate-900 dark:bg-slate-100"
                  }`}
                  style={{ width: `${usagePct}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <Link
              to="/settings"
              onClick={() => window.innerWidth < 1024 && setSidebarOpen(false)}
              className="profile-link min-w-0 flex-1"
            >
              <span className="profile-avatar" aria-hidden="true">{user?.name?.trim().charAt(0).toUpperCase() || "N"}</span>
              <div className="min-w-0">
              <p className="truncate text-xs font-medium text-slate-900 dark:text-slate-100">
                {user?.name}
              </p>
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {user?.email}
              </p>
              </div>
            </Link>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
              >
                {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={handleLogout}
                aria-label="Log out"
                className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete conversation?"
        description={`"${deleteTarget?.topic || "New Chat"}" and all its messages will be permanently removed.`}
      >
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setDeleteTarget(null)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            disabled={deleteMutation.isPending}
            onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget._id)}
          >
            {deleteMutation.isPending ? "Deleting..." : "Delete"}
          </Button>
        </div>
      </Dialog>
    </>
  );
};
