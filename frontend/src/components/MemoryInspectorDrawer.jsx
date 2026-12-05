import React from "react";
import { useQuery } from "@tanstack/react-query";
import { BrainCircuit, X, RefreshCw, AlertTriangle } from "lucide-react";
import { api } from "../lib/api";
import { Skeleton } from "./ui/Skeleton";

export const MemoryInspectorDrawer = ({ chatId, open, onClose }) => {
  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["chat-memory", chatId],
    queryFn: () => api.getChatMemory(chatId),
    enabled: Boolean(open && chatId),
  });

  if (!open) return null;

  const memory = data?.memory;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs"
      onClick={onClose}
    >
      <aside
        className="flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-950"
        onClick={(e) => e.stopPropagation()}
        aria-label="Memory Inspector"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <BrainCircuit className="h-5 w-5 text-slate-700 dark:text-slate-300" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Memory Inspector
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Context window & rolling summary state
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => refetch()}
              aria-label="Refresh memory state"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Memory Inspector"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {!chatId ? (
            <p className="text-sm text-slate-500">
              Start or open a conversation to inspect its context memory.
            </p>
          ) : isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-32 w-full" />
            </div>
          ) : isError ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
              Failed to load conversation memory details.
            </div>
          ) : memory ? (
            <>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900/60">
                <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                  <span>Estimated Context Utilization</span>
                  <span>
                    {memory.utilizationPercent !== null ? `${memory.utilizationPercent}%` : "Dynamic"}
                  </span>
                </div>
                {memory.utilizationPercent !== null && (
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-slate-900 transition-all dark:bg-slate-100"
                      style={{ width: `${Math.min(100, memory.utilizationPercent)}%` }}
                    />
                  </div>
                )}
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  ~{memory.estimatedPromptTokens.toLocaleString()} /{" "}
                  {memory.contextWindow
                    ? `${memory.contextWindow.toLocaleString()} tokens`
                    : "Dynamic (varies by routed model)"}{" "}
                  (active model: <span className="font-mono">{data.model}</span>)
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                  <p className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                    {memory.totalMessages}
                  </p>
                  <p className="text-[11px] text-slate-500">Total Msgs</p>
                </div>
                <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                  <p className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                    {memory.summarizedTillMessageNumber}
                  </p>
                  <p className="text-[11px] text-slate-500">Summarized</p>
                </div>
                <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                  <p className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                    {memory.unsummarizedMessageCount}
                  </p>
                  <p className="text-[11px] text-slate-500">In Window</p>
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Rolling Summary (Untrusted Context)
                  </h3>
                  {memory.isSummarizing && (
                    <span className="text-[11px] text-sky-500">Updating...</span>
                  )}
                </div>

                {memory.summaryError && (
                  <div className="mb-2 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>Last summary attempt failed: {memory.summaryError}</span>
                  </div>
                )}

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-300">
                  {memory.summary ? (
                    <p className="whitespace-pre-wrap">{memory.summary}</p>
                  ) : (
                    <p className="text-slate-500">
                      No rolling summary yet. NexusAI automatically summarizes older turns every 20
                      messages to keep long conversations fast and bounded.
                    </p>
                  )}
                </div>

                {memory.summaryUpdatedAt && (
                  <p className="mt-2 text-[11px] text-slate-400">
                    Last updated: {new Date(memory.summaryUpdatedAt).toLocaleString()}
                  </p>
                )}
              </div>
            </>
          ) : null}
        </div>
      </aside>
    </div>
  );
};
