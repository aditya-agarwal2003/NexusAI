import { Link } from "react-router-dom";
import React, { useEffect, useRef } from "react";
import { ArrowUp, Square, Globe } from "lucide-react";

export const ChatInput = ({
  value,
  onChange,
  onSend,
  onStop,
  searchAllowed = false,
  searchMode = "auto",
  searchConsent = false,
  onSearchModeChange,
  isStreaming = false,
  disabled = false,
  placeholder = "Message NexusAI…",
}) => {
  const textareaRef = useRef(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [value]);

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!isStreaming && !disabled && value.trim()) {
        onSend?.();
      }
    }
  };

  return (
    <div className="shrink-0 px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:pt-3">
      <div className="mx-auto max-w-3xl">
        <div className="chat-composer flex items-end gap-3">
          <textarea
            ref={textareaRef}
            rows={1}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={disabled}
            placeholder={placeholder}
            aria-label="Chat message input"
            className="max-h-[200px] min-h-[40px] flex-1 resize-none bg-transparent px-2.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none disabled:opacity-50 dark:text-slate-100 dark:placeholder:text-slate-500"
          />

          {isStreaming ? (
            <button
              type="button"
              onClick={onStop}
              aria-label="Stop generating"
              className="composer-stop"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              <span>Stop</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onSend}
              disabled={disabled || !value.trim()}
              aria-label="Send message"
              className="composer-send"
            >
              <ArrowUp className="h-4 w-4" />
            </button>
          )}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700">
            <Globe className="h-3.5 w-3.5 text-emerald-600" />
            <select
              aria-label="Web search mode"
              value={searchConsent ? searchMode : "off"}
              onChange={(e) => onSearchModeChange?.(e.target.value)}
              disabled={isStreaming || disabled || !searchAllowed}
              className="cursor-pointer bg-transparent text-slate-700 outline-none dark:text-slate-200 dark:bg-slate-900"
            >
              <option value="auto">Auto Search</option>
              <option value="always">Always Search</option>
              <option value="off">Search Off</option>
            </select>
          </div>
          <span className="text-[11px] text-slate-400">
            {searchConsent && searchMode !== "off"
              ? "Eligible queries may be sent to a search provider."
              : searchAllowed ? "External search disabled" : <Link className="underline" to="/consent">Manage web search permission</Link>}
          </span>
        </div>
        <p className="mt-2 flex flex-wrap justify-between gap-x-3 text-[11px] text-slate-400 dark:text-slate-500">
          <span>Check important facts and code.</span>
          <span className="hidden sm:inline">Enter to send · Shift + Enter for a new line</span>
        </p>
      </div>
    </div>
  );
};
