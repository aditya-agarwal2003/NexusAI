import React, { useEffect, useRef, useState } from "react";
import {
  Bot,
  User as UserIcon,
  Copy,
  Check,
  RotateCcw,
  ArrowDown,
  Sparkles,
  AlertCircle,
} from "lucide-react";
import { MarkdownRenderer } from "./MarkdownRenderer";

const PROMPT_SUGGESTIONS = [
  {
    title: "System Design",
    prompt: "Design a rate-limited, multi-region SSE streaming API in Node.js and explain the tradeoffs.",
  },
  {
    title: "Code Review",
    prompt: "What are the most common race conditions in MongoDB quota enforcement and how do atomic updates fix them?",
  },
  {
    title: "Debug & Refactor",
    prompt: "Explain how to safely render user-generated Markdown in React without XSS vulnerabilities.",
  },
  {
    title: "SQL vs NoSQL",
    prompt: "Compare MongoDB aggregation pipelines vs PostgreSQL CTEs for analytics workloads in a concise table.",
  },
];

export const MessageList = ({
  messages = [],
  streamingContent = "",
  isStreaming = false,
  retryStatus = "",
  lastFailedPrompt = null,
  onSelectSuggestion,
  onRegenerate,
  onRetryFailed,
  isRegenerating = false,
}) => {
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
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-6 sm:px-4 sm:py-10">
        <div className="mx-auto flex min-h-full w-full max-w-2xl flex-col items-center justify-center text-center">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-900 text-white sm:mb-4 sm:h-12 sm:w-12 dark:bg-slate-100 dark:text-slate-900">
            <Sparkles className="h-5 w-5 sm:h-6 sm:w-6" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-100">
            Welcome to NexusAI
          </h1>
          <p className="mt-1.5 text-xs text-slate-500 sm:mt-2 sm:text-sm dark:text-slate-400">
            AI workspace with real-time streaming and persistent conversation memory.
          </p>

          <div className="mt-5 grid w-full gap-2.5 text-left sm:mt-8 sm:grid-cols-2 sm:gap-3">
            {PROMPT_SUGGESTIONS.map((item) => (
              <button
                key={item.title}
                type="button"
                onClick={() => onSelectSuggestion?.(item.prompt)}
                className="rounded-xl border border-slate-200 bg-white p-3 transition-colors hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 sm:p-4 dark:border-slate-800 dark:bg-slate-900/60 dark:hover:border-slate-700 dark:hover:bg-slate-900 cursor-pointer"
              >
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {item.title}
                </p>
                <p className="mt-1 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                  {item.prompt}
                </p>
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
        <div className="mx-auto max-w-3xl space-y-6">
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
                    <Bot className="h-4 w-4" />
                  </div>
                )}

                <div
                  className={`group min-w-0 max-w-[88%] sm:max-w-[85%] ${
                    isUser
                      ? "rounded-2xl bg-slate-900 px-3.5 py-2.5 text-sm text-white sm:px-4 sm:py-3 dark:bg-slate-100 dark:text-slate-900"
                      : "flex-1 rounded-2xl border border-slate-200/80 bg-white px-3.5 py-3 sm:px-4 sm:py-3.5 dark:border-slate-800 dark:bg-slate-900/50"
                  }`}
                >
                  {isUser ? (
                    <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                  ) : (
                    <>
                      <MarkdownRenderer content={msg.content} />
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-400 dark:border-slate-800/80">
                        <div className="flex items-center gap-2">
                          {msg.model && <span className="font-mono">{msg.model}</span>}
                          {msg.status === "aborted" && (
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                              Stopped
                            </span>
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
                <Bot className="h-4 w-4 animate-pulse" />
              </div>
              <div className="flex-1 rounded-2xl border border-slate-200/80 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900/50">
                {streamingContent ? (
                  <MarkdownRenderer content={streamingContent} />
                ) : (
                  <div className="flex items-center gap-1.5 py-1 text-xs text-slate-500">
                    <span className="h-2 w-2 animate-bounce rounded-full bg-slate-400" />
                    <span className="h-2 w-2 animate-bounce rounded-full bg-slate-400 [animation-delay:0.15s]" />
                    <span className="h-2 w-2 animate-bounce rounded-full bg-slate-400 [animation-delay:0.3s]" />
                    <span className="ml-1">
                      {retryStatus || "Generating response..."}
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
