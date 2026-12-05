import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Check, Cpu, Search } from "lucide-react";

export const ModelSelector = ({
  models = [],
  value,
  onChange,
  isMockMode = false,
  disabled = false,
  labelPrefix = "",
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef(null);

  useEffect(() => {
    const onClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  const currentModel = useMemo(
    () => models.find((m) => m.id === value) || models[0] || null,
    [models, value]
  );

  const filteredModels = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return models.slice(0, 60);
    return models
      .filter(
        (m) =>
          m.id.toLowerCase().includes(q) ||
          (m.name && m.name.toLowerCase().includes(q))
      )
      .slice(0, 60);
  }, [models, query]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        disabled={disabled || models.length === 0}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="inline-flex h-9 max-w-[180px] sm:max-w-[260px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 shadow-2xs transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 cursor-pointer"
      >
        <Cpu className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400" />
        <span className="truncate">
          {labelPrefix}
          {currentModel ? currentModel.name : "No models available"}
        </span>
        {isMockMode && (
          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
            MOCK
          </span>
        )}
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute left-0 z-40 mt-1.5 w-[min(20rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900"
        >
          {models.length > 8 && (
            <div className="border-b border-slate-100 p-2 dark:border-slate-800">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter models..."
                  className="h-8 w-full rounded-lg bg-slate-100 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none dark:bg-slate-800 dark:text-slate-100"
                  autoFocus
                />
              </div>
            </div>
          )}

          <div className="max-h-72 overflow-y-auto p-1">
            {filteredModels.length === 0 ? (
              <p className="px-3 py-4 text-center text-xs text-slate-500">
                No matching models found
              </p>
            ) : (
              filteredModels.map((model) => {
                const selected = model.id === (currentModel?.id || value);
                return (
                  <button
                    key={model.id}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => {
                      onChange?.(model.id);
                      setOpen(false);
                      setQuery("");
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                      selected
                        ? "bg-slate-100 font-medium text-slate-900 dark:bg-slate-800 dark:text-slate-100"
                        : "text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate">{model.name}</p>
                      <p className="truncate font-mono text-[10px] text-slate-400">
                        {model.id} •{" "}
                        {model.contextLength
                          ? `${Math.round(model.contextLength / 1000)}k ctx`
                          : "Dynamic ctx"}
                      </p>
                    </div>
                    {selected && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-500" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
