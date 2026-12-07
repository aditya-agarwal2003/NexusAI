import { useConsent } from "../lib/useConsent";
import { getClientRuntimeContext } from "../lib/runtimeContext";
import {
  getSearchPreferences,
  saveSearchPreferences,
} from "../lib/searchPreferences";
import React, { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PanelLeft, BrainCircuit, AlertTriangle } from "lucide-react";
import { api } from "../lib/api";
import { useUIStore } from "../store/useUIStore";
import { useAuthStore } from "../store/useAuthStore";
import { Sidebar } from "../components/Sidebar";
import { ModelSelector } from "../components/ModelSelector";
import { MessageList } from "../components/MessageList";
import { ChatInput } from "../components/ChatInput";
import { MemoryInspectorDrawer } from "../components/MemoryInspectorDrawer";
import { Skeleton } from "../components/ui/Skeleton";

export const WorkspacePage = () => {
  const { chatId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const user = useAuthStore((s) => s.user);
  const updateUsage = useAuthStore((s) => s.updateUsage);
  const isQuotaExhausted =
    (user?.usage?.tokenUsed || 0) >= (user?.usage?.tokenLimit || 10000);
  const resetAtText = user?.usage?.resetAt
    ? new Date(user.usage.resetAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : "later";
  const sidebarOpen = useUIStore((s) => s.sidebarOpen);
  const setSidebarOpen = useUIStore((s) => s.setSidebarOpen);
  const selectedModel = useUIStore((s) => s.selectedModel);
  const setSelectedModel = useUIStore((s) => s.setSelectedModel);
  const memoryDrawerOpen = useUIStore((s) => s.memoryDrawerOpen);
  const setMemoryDrawerOpen = useUIStore((s) => s.setMemoryDrawerOpen);
  const addToast = useUIStore((s) => s.addToast);

  const [input, setInput] = useState("");
  const userId = user?.id || user?._id || null;

  const { data: consent } = useConsent();
  const searchGrant = consent?.optional.web_search;
  const locationGrant = consent?.optional.location_awareness;

  const [searchPreferences, setSearchPreferences] = useState(() => ({
    ownerId: userId,
    grant: searchGrant,
    ...getSearchPreferences(userId, searchGrant),
  }));

  const preferencesMatch = searchPreferences.ownerId === userId && searchPreferences.grant === searchGrant;
  const searchMode = preferencesMatch ? searchPreferences.mode : "off";
  const searchConsent = Boolean(searchGrant && userId && preferencesMatch && searchPreferences.consent);

  const [searchStatus, setSearchStatus] = useState("");

  useEffect(() => {
    setSearchPreferences({
      ownerId: userId,
      grant: searchGrant,
      ...getSearchPreferences(userId, searchGrant),
    });
  }, [userId, searchGrant]);

  const handleSearchMode = (mode) => {
    if (!userId || !["auto", "always", "off"].includes(mode)) {
      return;
    }

    if (!searchGrant) return;

    const nextPreferences = {
      mode,
      consent: mode !== "off",
      grant: searchGrant,
    };

    setSearchPreferences({
      ownerId: userId,
      ...nextPreferences,
    });

    if (!saveSearchPreferences(userId, nextPreferences)) {
      addToast({
        title: "Search preference not saved",
        description: "Your browser could not save the preference.",
        variant: "error",
      });
    }
  };

  const [messages, setMessages] = useState([]);
  const [streamingContent, setStreamingContent] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [retryStatus, setRetryStatus] = useState("");
  const [lastFailedPrompt, setLastFailedPrompt] = useState(null);
  const abortControllerRef = useRef(null);

  const { data: modelsData } = useQuery({
    queryKey: ["models"],
    queryFn: () => api.getModels(),
    staleTime: 5 * 60 * 1000,
  });

  const models = modelsData?.models || [];
  const isMockMode = Boolean(modelsData?.isMockMode);

  useEffect(() => {
    if (models.length > 0 && (!selectedModel || !models.some((m) => m.id === selectedModel))) {
      setSelectedModel(models[0].id);
    }
  }, [models, selectedModel, setSelectedModel]);

  const {
    data: chatData,
    isLoading: isLoadingMessages,
    isError: isChatError,
    error: chatError,
  } = useQuery({
    queryKey: ["messages", chatId],
    queryFn: () => api.getMessages(chatId),
    enabled: Boolean(chatId),
  });

  useEffect(() => {
    if (!chatId) {
      setMessages([]);
      setLastFailedPrompt(null);
      return;
    }
    if (chatData?.msg) {
      setMessages(chatData.msg);
    }
    if (chatData?.chat?.model) {
      setSelectedModel(chatData.chat.model);
    }
  }, [chatId, chatData, setSelectedModel]);

  const regenerateMutation = useMutation({
    mutationFn: () => api.regenerateMessage(chatId, {
      model: selectedModel,
      searchMode,
      searchConsent,
      searchGrant,
      runtimeContext: getClientRuntimeContext(userId, locationGrant),
    }),
    onSuccess: (res) => {
      setMessages((prev) => {
        const next = [...prev];
        if (next.length > 0 && next[next.length - 1].role === "assistant") {
          next.pop();
        }
        return [...next, res.assistantMessage];
      });
      if (res.userUsage) updateUsage(res.userUsage);
      queryClient.invalidateQueries({ queryKey: ["chats"] });
      queryClient.invalidateQueries({ queryKey: ["chat-memory", chatId] });
    },
    onError: (err) => {
      addToast({ title: "Regenerate failed", description: err.message, variant: "error" });
    },
  });

  const handleStop = () => {
    abortControllerRef.current?.abort();
  };

  const sendPrompt = async (promptText) => {
    const trimmed = (promptText ?? input).trim();
    if (!trimmed || isStreaming) return;

    if (!selectedModel) {
      addToast({
        title: "No model selected",
        description: "Configure an AI model or check your backend API key.",
        variant: "error",
      });
      return;
    }

    setLastFailedPrompt(null);
    setRetryStatus("");
    setSearchStatus("");
    if (promptText === undefined) setInput("");
    setIsStreaming(true);
    setStreamingContent("");

    const controller = new AbortController();
    abortControllerRef.current = controller;
    const clientRequestId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    let activeChatId = chatId;
    let streamError = null;

    try {
      await api.streamMessage({
        chatId: activeChatId,
        content: trimmed,
        model: selectedModel,
        clientRequestId,
        searchMode,
        searchConsent,
        searchGrant,
        runtimeContext: getClientRuntimeContext(userId, locationGrant),
        signal: controller.signal,
        onEvent: (event, data) => {
          if (event === "chat") {
            activeChatId = data.chatId;
          } else if (event === "userMessage" && data.userMessage) {
            setMessages((prev) => [...prev, data.userMessage]);
          } else if (event === "search") {
            setSearchStatus(data.status || "");
          } else if (event === "retry") {
            setRetryStatus("Retrying with an available free model...");
          } else if (event === "delta" && typeof data.content === "string") {
            setRetryStatus("");
            setStreamingContent((prev) => prev + data.content);
          } else if (event === "done") {
            setRetryStatus("");
            if (data.assistantMessage) {
              setMessages((prev) => [...prev, data.assistantMessage]);
            }
            if (data.userUsage) {
              updateUsage(data.userUsage);
            }
            setStreamingContent("");
            queryClient.invalidateQueries({ queryKey: ["chats"] });
            if (data.chatId) {
              queryClient.invalidateQueries({ queryKey: ["chat-memory", data.chatId] });
              if (!chatId) {
                navigate(`/chat/${data.chatId}`, { replace: true });
              }
            }
          } else if (event === "aborted") {
            if (data.assistantMessage) {
              setMessages((prev) => [...prev, data.assistantMessage]);
              if (data.chatId && !chatId) {
                navigate(`/chat/${data.chatId}`, { replace: true });
              }
            } else {
              // Aborted before any tokens; remove optimistic userMessage if added
              setMessages((prev) => prev.filter((m) => m.clientRequestId !== clientRequestId));
            }
            setStreamingContent("");
            queryClient.invalidateQueries({ queryKey: ["chats"] });
          } else if (event === "error") {
            streamError = data.message || "Streaming failed";
            setMessages((prev) => prev.filter((m) => m.clientRequestId !== clientRequestId));
            setStreamingContent("");
          }
        },
      });

      if (streamError) {
        setLastFailedPrompt({ content: trimmed, error: streamError });
        addToast({ title: "AI response failed", description: streamError, variant: "error" });
      }
    } catch (err) {
      if (err.name === "AbortError") {
        setStreamingContent("");
      } else {
        setMessages((prev) => prev.filter((m) => m.clientRequestId !== clientRequestId));
        setStreamingContent("");
        setLastFailedPrompt({ content: trimmed, error: err.message });
        addToast({ title: "Failed to send message", description: err.message, variant: "error" });
      }
    } finally {
      setIsStreaming(false);
      setRetryStatus("");
      setSearchStatus("");
      abortControllerRef.current = null;
    }
  };

  return (
    <div className="workspace-shell flex h-[var(--app-height,100dvh)] w-full overflow-hidden overscroll-none">
      <Sidebar activeChatId={chatId} />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-200/80 px-4 dark:border-slate-800/80">
          <div className="flex min-w-0 items-center gap-2.5">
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

            <ModelSelector
              models={models}
              value={selectedModel}
              onChange={setSelectedModel}
              isMockMode={isMockMode}
              disabled={isStreaming}
            />
          </div>

          <div className="flex items-center gap-2">
            {chatId && (
              <button
                type="button"
                onClick={() => setMemoryDrawerOpen(true)}
                aria-label="Open Memory Inspector"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-900 cursor-pointer"
              >
                <BrainCircuit className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Memory</span>
              </button>
            )}
          </div>
        </header>

        {/* Main Chat Area */}
        {chatId && isLoadingMessages ? (
          <div className="mx-auto w-full max-w-3xl flex-1 space-y-4 p-6">
            <Skeleton className="ml-auto h-12 w-2/3 rounded-2xl" />
            <Skeleton className="h-28 w-4/5 rounded-2xl" />
            <Skeleton className="ml-auto h-10 w-1/2 rounded-2xl" />
          </div>
        ) : chatId && isChatError ? (
          <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
            <AlertTriangle className="mb-2 h-8 w-8 text-amber-500" />
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              Unable to load conversation
            </p>
            <p className="mt-1 text-xs text-slate-500">{chatError?.message}</p>
          </div>
        ) : (
          <MessageList
            messages={messages}
            streamingContent={streamingContent}
            isStreaming={isStreaming}
            retryStatus={retryStatus}
            searchStatus={searchStatus}
            lastFailedPrompt={lastFailedPrompt}
            onSelectSuggestion={(prompt) => sendPrompt(prompt)}
            onRegenerate={() => regenerateMutation.mutate()}
            onRetryFailed={() => lastFailedPrompt && sendPrompt(lastFailedPrompt.content)}
            isRegenerating={regenerateMutation.isPending}
          />
        )}

        <ChatInput
          value={input}
          onChange={setInput}
          onSend={() => sendPrompt()}
          onStop={handleStop}
          searchAllowed={Boolean(searchGrant)}
          searchMode={searchMode}
          searchConsent={searchConsent}
          onSearchModeChange={handleSearchMode}
          isStreaming={isStreaming}
          disabled={isQuotaExhausted}
          placeholder={
            isQuotaExhausted
              ? `Daily token quota exhausted. Resets at ${resetAtText}.`
              : undefined
          }
        />
      </div>

      <MemoryInspectorDrawer
        chatId={chatId}
        open={memoryDrawerOpen}
        onClose={() => setMemoryDrawerOpen(false)}
      />
    </div>
  );
};
