import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  PanelLeft,
  Columns2,
  Clock,
  Zap,
  Coins,
  ThumbsUp,
  Trash2,
  Send,
  AlertCircle,
} from "lucide-react";
import { api } from "../lib/api";
import { useUIStore } from "../store/useUIStore";
import { useAuthStore } from "../store/useAuthStore";
import { Sidebar } from "../components/Sidebar";
import { ModelSelector } from "../components/ModelSelector";
import { MarkdownRenderer } from "../components/MarkdownRenderer";
import { Button } from "../components/ui/Button";
import { Skeleton } from "../components/ui/Skeleton";

const SideCard = ({ label, sideKey, result, preferredSide, onVote }) => {
  const isWinner = preferredSide === sideKey;

  return (
    <div
      className={`flex flex-col rounded-2xl border bg-white p-4 dark:bg-slate-900/50 ${
        isWinner
          ? "border-emerald-500 ring-1 ring-emerald-500/40"
          : "border-slate-200 dark:border-slate-800"
      }`}
    >
      <div className="mb-3 flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5 dark:border-slate-800">
        <div className="min-w-0">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {label}
          </span>
          <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
            {result.modelName || result.model}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onVote(sideKey)}
          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
            isWinner
              ? "bg-emerald-600 text-white"
              : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          }`}
        >
          <ThumbsUp className="h-3.5 w-3.5" />
          <span>{isWinner ? "Preferred" : "Vote"}</span>
        </button>
      </div>

      {/* Measured Metrics */}
      <div className="mb-3 flex flex-wrap gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        {result.ttftMs !== null && result.ttftMs !== undefined && (
          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 dark:bg-slate-800">
            <Zap className="h-3 w-3 text-amber-500" />
            TTFT: {result.ttftMs}ms
          </span>
        )}
        {result.totalMs !== null && result.totalMs !== undefined && (
          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 dark:bg-slate-800">
            <Clock className="h-3 w-3 text-sky-500" />
            Total: {result.totalMs}ms
          </span>
        )}
        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono dark:bg-slate-800">
          In: {result.usage?.promptTokens || 0} / Out: {result.usage?.completionTokens || 0} tok
        </span>
        {result.estimatedCost !== null && result.estimatedCost !== undefined && (
          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-mono dark:bg-slate-800">
            <Coins className="h-3 w-3 text-emerald-500" />
            ${result.estimatedCost.toFixed(6)}
          </span>
        )}
      </div>

      {result.status === "error" ? (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{result.error || "Model failed to respond"}</span>
        </div>
      ) : (
        <div className="flex-1 overflow-x-auto">
          <MarkdownRenderer content={result.content} />
        </div>
      )}
    </div>
  );
};

export const ComparePage = () => {
  const queryClient = useQueryClient();
  const sidebarOpen = useUIStore((s) => s.sidebarOpen);
  const setSidebarOpen = useUIStore((s) => s.setSidebarOpen);
  const addToast = useUIStore((s) => s.addToast);
  const updateUsage = useAuthStore((s) => s.updateUsage);

  const [modelA, setModelA] = useState("");
  const [modelB, setModelB] = useState("");
  const [prompt, setPrompt] = useState("");
  const [activeComparison, setActiveComparison] = useState(null);

  const { data: modelsData } = useQuery({
    queryKey: ["models"],
    queryFn: () => api.getModels(),
    staleTime: 5 * 60 * 1000,
  });

  const models = modelsData?.models || [];
  const isMockMode = Boolean(modelsData?.isMockMode);
  const canCompare = models.length >= 2;

  useEffect(() => {
    if (models.length > 0) {
      if (!modelA) setModelA(models[0].id);
      if (!modelB) setModelB((models[1] || models[0]).id);
    }
  }, [models, modelA, modelB]);

  const { data: historyData, isLoading: isLoadingHistory } = useQuery({
    queryKey: ["comparisons"],
    queryFn: () => api.getComparisonHistory({ limit: 15 }),
  });

  const compareMutation = useMutation({
    mutationFn: () => api.runComparison({ prompt: prompt.trim(), modelA, modelB }),
    onSuccess: (res) => {
      setActiveComparison(res.comparison);
      if (res.userUsage) updateUsage(res.userUsage);
      queryClient.invalidateQueries({ queryKey: ["comparisons"] });
      addToast({ title: "Comparison complete", variant: "success" });
    },
    onError: (err) => {
      addToast({ title: "Comparison failed", description: err.message, variant: "error" });
    },
  });

  const voteMutation = useMutation({
    mutationFn: ({ id, side }) => api.voteComparison(id, side),
    onSuccess: (res) => {
      setActiveComparison(res.comparison);
      queryClient.invalidateQueries({ queryKey: ["comparisons"] });
      addToast({ title: "Vote saved", variant: "success" });
    },
    onError: (err) => {
      addToast({ title: "Vote failed", description: err.message, variant: "error" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => api.deleteComparison(id),
    onSuccess: (_, id) => {
      if (activeComparison?._id === id) setActiveComparison(null);
      queryClient.invalidateQueries({ queryKey: ["comparisons"] });
      addToast({ title: "Comparison deleted", variant: "success" });
    },
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!prompt.trim() || !modelA || !modelB) return;
    compareMutation.mutate();
  };

  return (
    <div className="flex h-[var(--app-height,100dvh)] w-full overflow-hidden overscroll-none bg-white dark:bg-slate-950">
      <Sidebar />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200/80 px-4 dark:border-slate-800/80">
          <div className="flex items-center gap-2.5">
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
            <Columns2 className="h-4 w-4 text-slate-700 dark:text-slate-300" />
            <h1 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              AI Model Comparison Arena
            </h1>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="mx-auto max-w-6xl space-y-6">
            {/* Prompt & Model Selection Bar */}
            <form
              onSubmit={handleSubmit}
              className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/40"
            >
              <div className="mb-3 flex flex-wrap items-center gap-3">
                <ModelSelector
                  models={models}
                  value={modelA}
                  onChange={setModelA}
                  isMockMode={isMockMode}
                  labelPrefix="A: "
                  disabled={compareMutation.isPending}
                />
                <span className="text-xs font-medium text-slate-400">vs</span>
                <ModelSelector
                  models={models}
                  value={modelB}
                  onChange={setModelB}
                  isMockMode={isMockMode}
                  labelPrefix="B: "
                  disabled={compareMutation.isPending}
                />
              </div>

              <div className="flex flex-col gap-3 sm:flex-row">
                <textarea
                  rows={2}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  disabled={!canCompare}
                  placeholder={
                    canCompare
                      ? "Enter a prompt to test both models side-by-side..."
                      : "Comparison Arena requires at least two distinct models. Currently only OpenRouter Free — Auto Select is enabled."
                  }
                  className="flex-1 resize-none rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 disabled:opacity-60 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
                />
                <Button
                  type="submit"
                  disabled={!canCompare || compareMutation.isPending || !prompt.trim() || !modelA || !modelB}
                  size="lg"
                  className="sm:self-end"
                >
                  <Send className="h-4 w-4" />
                  <span>{compareMutation.isPending ? "Running..." : "Compare"}</span>
                </Button>
              </div>
            </form>

            {/* Active Side-by-Side Results */}
            {compareMutation.isPending && (
              <div className="grid gap-4 md:grid-cols-2">
                <Skeleton className="h-56 w-full rounded-2xl" />
                <Skeleton className="h-56 w-full rounded-2xl" />
              </div>
            )}

            {activeComparison && !compareMutation.isPending && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-medium text-slate-500">
                    Prompt: <span className="text-slate-800 dark:text-slate-200">{activeComparison.prompt}</span>
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      voteMutation.mutate({ id: activeComparison._id, side: "tie" })
                    }
                  >
                    {activeComparison.preferredSide === "tie" ? "Marked as Tie" : "Mark as Tie"}
                  </Button>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <SideCard
                    label="Model A"
                    sideKey="A"
                    result={activeComparison.resultA}
                    preferredSide={activeComparison.preferredSide}
                    onVote={(side) => voteMutation.mutate({ id: activeComparison._id, side })}
                  />
                  <SideCard
                    label="Model B"
                    sideKey="B"
                    result={activeComparison.resultB}
                    preferredSide={activeComparison.preferredSide}
                    onVote={(side) => voteMutation.mutate({ id: activeComparison._id, side })}
                  />
                </div>
              </div>
            )}

            {/* Comparison History */}
            <section className="space-y-3 pt-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Recent Comparisons
              </h2>
              {isLoadingHistory ? (
                <Skeleton className="h-24 w-full rounded-xl" />
              ) : (historyData?.comparisons || []).length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-slate-800">
                  No comparisons yet. Submit a prompt above to benchmark two models side by side.
                </p>
              ) : (
                <div className="space-y-2">
                  {historyData.comparisons.map((item) => (
                    <div
                      key={item._id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs dark:border-slate-800 dark:bg-slate-900/40"
                    >
                      <button
                        type="button"
                        onClick={() => setActiveComparison(item)}
                        className="min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <p className="truncate font-medium text-slate-900 dark:text-slate-100">
                          {item.prompt}
                        </p>
                        <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
                          {item.modelA} vs {item.modelB}
                          {item.preferredSide ? ` • Winner: ${item.preferredSide}` : ""}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteMutation.mutate(item._id)}
                        aria-label="Delete comparison"
                        className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </main>
      </div>
    </div>
  );
};
