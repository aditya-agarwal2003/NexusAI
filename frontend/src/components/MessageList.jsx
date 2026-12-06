import React, { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Network, Code2, Wrench, Database,
  User as UserIcon,
  Copy,
  Check,
  RotateCcw,
  ArrowDown,

  AlertCircle, Globe, ExternalLink,
} from "lucide-react";
import { useAuthStore } from "../store/useAuthStore";
import { BrandMark } from "./Brand";
import { MarkdownRenderer } from "./MarkdownRenderer";

const PROMPT_SUGGESTIONS = [
  {
    title: "System Design",
    icon: Network,
    prompt: "Design a streaming API and explain its tradeoffs.",
  },
  {
    title: "Code Review",
    icon: Code2,
    prompt: "How do atomic updates prevent quota race conditions?",
  },
  {
    title: "Debug & Refactor",
    icon: Wrench,
    prompt: "Explain how to safely render Markdown in React.",
  },
  {
    title: "SQL vs NoSQL",
    icon: Database,
    prompt: "Compare MongoDB and PostgreSQL for analytics.",
  },
];

export const MessageList = ({
  messages = [],
  streamingContent = "",
  isStreaming = false,
  retryStatus = "",
  searchStatus = "",
  lastFailedPrompt = null,
  onSelectSuggestion,
  onRegenerate,
  onRetryFailed,
  isRegenerating = false,
}) => {
  const user = useAuthStore((s) => s.user);
  const firstName = user?.name?.trim().split(/\s+/)[0];
  const scrollRef = useRef(null);
  const [showJumpButton, setShowJumpButton] = useState(false);
  const [copiedId, setCopiedId] = useState(null);

  const scrollToBottom = (behavior = "smooth") => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
  };

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distanceFromBottom < 140) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, streamingContent]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowJumpButton(distanceFromBottom > 180);
  };

  const handleCopy = async (id, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  if (messages.length === 0 && !isStreaming && !lastFailedPrompt) {
    return (
      <div className="flex min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
        <div className="welcome-content">
          <BrandMark className="welcome-mark" />
          <h1 className="display-heading">{firstName ? `Welcome back, ${firstName}` : "Welcome to NexusAI"}</h1>
          <p className="welcome-intro">Write a message or start with one of these prompts.</p>
          <div className="suggestion-grid">
            {PROMPT_SUGGESTIONS.map((item) => (
              <button key={item.title} type="button" className="suggestion-card" onClick={() => onSelectSuggestion?.(item.prompt)}>
                <item.icon size={18} className="suggestion-icon" aria-hidden="true" />
                <strong>{item.title}</strong>
                <span>{item.prompt}</span>
                <ArrowUpRight className="suggestion-arrow" size={15} aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-0 flex-1 overflow-hidden">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="h-full overflow-y-auto overscroll-contain px-3 py-4 sm:px-4 sm:py-6"
      >
        <div className="message-thread mx-auto max-w-3xl space-y-7">
          {messages.map((msg, idx) => {
            const isUser = msg.role === "user";
            const isLastAssistant = !isUser && idx === messages.length - 1 && !isStreaming;

            return (
              <div
                key={msg._id || idx}
                className={`flex gap-3.5 ${isUser ? "justify-end" : "justify-start"}`}
              >
                {!isUser && (
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                    <BrandMark className="assistant-mark" />
                  </div>
                )}

                <div
                  className={`group min-w-0 max-w-[calc(100%-2.75rem)] ${
                    isUser
                      ? "user-bubble"
                      : "assistant-message flex-1 py-1"
                  }`}
                >
                  {isUser ? (
                    <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                  ) : (
                    <>
                      <MarkdownRenderer content={msg.content} />
                      {msg.searchStatus === "completed" &&
                        Array.isArray(msg.sources) &&
                        msg.sources.length > 0 && (
                        <div className="mt-4 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-emerald-600">
                            <Globe className="h-4 w-4" />
                            Web sources
                          </div>
                          <div className="grid gap-2 sm:grid-cols-2">
                            {msg.sources.slice(0, 5).map((source, i) => {
                              try {
                                const url = new URL(source.url);

                                if (!["http:", "https:"].includes(url.protocol) ||
                                    url.username || url.password) return null;

                                return (
                                  <a
                                    key={i}
                                    href={url.href}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="min-w-0 rounded-lg border border-slate-200 p-2.5 transition hover:border-emerald-600 dark:border-slate-700"
                                  >
                                    <div className="flex items-center gap-1 text-[10px] text-slate-500">
                                      [{source.id}] {url.hostname}
                                      <ExternalLink className="ml-auto h-3 w-3 shrink-0" />
                                    </div>
                                    <p className="mt-1 line-clamp-2 text-xs font-medium">
                                      {source.title}
                                    </p>
                                  </a>
                                );
                              } catch {
                                return null;
                              }
                            })}
                          </div>
                        </div>
                      )}

                      {["failed", "empty", "unavailable", "quota_exceeded"].includes(msg.searchStatus) && (
                        <p className="mt-3 text-xs text-amber-600">
                          Live web search was unavailable or limited.
                        </p>
                      )}

                      <div className="response-controls mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-400 dark:border-slate-800/80">
                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                          {msg.model && (
                            <span className="break-all font-mono">
                              {msg.model === "nexusai/system-clock"
                                ? "NexusAI · System Clock"
                                : msg.model === "nexusai/location-engine"
                                ? "NexusAI · Location Engine"
                                : msg.model}
                            </span>
                          )}
                          {msg.status === "aborted" && (
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                              Stopped
                            </span>
                          )}
                          {["nexusai/system-clock", "nexusai/location-engine"].includes(msg.model) && (
                            <span>• 0 tok</span>
                          )}
                          {msg.usage?.totalTokens > 0 && (
                            <span>• {msg.usage.totalTokens.toLocaleString()} tok</span>
                          )}
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleCopy(msg._id || idx, msg.content)}
                            aria-label="Copy response"
                            className="inline-flex items-center gap-1 rounded px-1.5 py-1 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
                          >
                            {copiedId === (msg._id || idx) ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-500" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>

                          {isLastAssistant && (
                            <button
                              type="button"
                              disabled={isRegenerating}
                              onClick={onRegenerate}
                              aria-label="Regenerate response"
                              className="inline-flex items-center gap-1 rounded px-1.5 py-1 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
                            >
                              <RotateCcw
                                className={`h-3.5 w-3.5 ${isRegenerating ? "animate-spin" : ""}`}
                              />
                              <span>Regenerate</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {isUser && (
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    <UserIcon className="h-4 w-4" />
                  </div>
                )}
              </div>
            );
          })}

          {isStreaming && (
            <div className="flex gap-3.5 justify-start">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                <BrandMark />
              </div>
              <div className="min-w-0 flex-1 py-1">
                {streamingContent ? (
                  <MarkdownRenderer content={streamingContent} />
                ) : (
                  <div className="flex items-center gap-1.5 py-1 text-xs text-slate-500">
                    <span className="h-2 w-2 animate-bounce rounded-full bg-slate-400" />
                    <span className="h-2 w-2 animate-bounce rounded-full bg-slate-400 [animation-delay:0.15s]" />
                    <span className="h-2 w-2 animate-bounce rounded-full bg-slate-400 [animation-delay:0.3s]" />
                    <span className="ml-1">
                      {searchStatus === "searching"
                        ? "Searching the web..."
                        : retryStatus || "Generating response..."}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {lastFailedPrompt && !isStreaming && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>Failed to generate response: {lastFailedPrompt.error}</span>
              </div>
              <button
                type="button"
                onClick={onRetryFailed}
                className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1 font-medium text-white hover:bg-red-700 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Retry</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {showJumpButton && (
        <button
          type="button"
          onClick={() => scrollToBottom("smooth")}
          aria-label="Jump to bottom"
          className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full border border-slate-200 bg-white p-2 text-slate-600 shadow-lg hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 cursor-pointer"
        >
          <ArrowDown className="h-4 w-4" />
        </button>
      )}
    </div>
  );
};
