# NexusAI — Engineering & Generative AI Interview Guide

This guide explains the architecture, design decisions, tradeoffs, and common interview questions grounded directly in the NexusAI codebase.

---

## 1. System Architecture & Major Modules

### Backend (Node.js + Express 5 + MongoDB)
- **`app.js` & `index.js`**: Separates Express application factory (`createApp()`) from database connection and HTTP server startup (`index.js`), enabling deterministic Supertest integration testing without binding ports. Includes `SIGTERM`/`SIGINT` graceful shutdown.
- **`middlewares/authUserMiddleware.js`**: Reads JWT from HTTP-only `token` cookie, verifies signature/expiry, maps `TokenExpiredError` and `JsonWebTokenError` to structured `401` responses, and attaches `req.user` without the password hash (`.select("-password")`).
- **`middlewares/rateLimiters.js`**: Uses `express-rate-limit` with `ipKeyGenerator` (IPv6-safe) for auth (`30 / 15m`), AI endpoints (`30 / 1m` per authenticated user), and general API (`120 / 1m`).
- **`utils/userUsage.js` & `utils/tokenUsage.js`**: Atomic MongoDB `findOneAndUpdate` quota reset, reservation (`reserveUserQuota`), reconciliation (`reconcileUserTokenUsage`), and rollback (`releaseUserQuotaReservation`) to eliminate race conditions and quota overshoot.
- **`service/modelService.js`**: Fetches and caches OpenRouter models (`GET /models`), validates requested model IDs before creating chats or invoking AI, and computes estimated cost only when provider pricing metadata is available.
- **`service/openRouterService.js`**: Unified `generateAIResponse` and `streamAIResponse` with `AbortController` timeouts, client disconnect cancellation, TTFT measurement, and injectable provider support (`setAIProvider`) for isolated testing.
- **`utils/chatContext.js` & `service/summaryService.js`**: Bounded context window builder that treats rolling summaries as **untrusted historical context** (user role with delimiters, never system role) and updates summaries every 20 messages using an atomic `isSummarizing` lock.
- **`controllers/comparisonController.js` & `model/comparisonSchema.js`**: Runs two selected models concurrently on the same prompt, measures TTFT and total latency, tracks token usage, and stores preference votes.

### Frontend (React + Vite + Tailwind CSS + Zustand + TanStack Query)
- **`frontend/src/lib/api.js`**: Credentialed `fetch` client (`credentials: "include"`) targeting `/api` (Vite dev proxy / Vercel production rewrite) plus a custom `ReadableStream` SSE parser for real-time token streaming and cancellation.
- **`frontend/src/components/MarkdownRenderer.jsx`**: Safe `react-markdown` + `remark-gfm` + `rehype-highlight` without raw HTML execution (`rehype-raw` omitted), with copy-code buttons.
- **`frontend/src/pages/WorkspacePage.jsx`**, **`ComparePage.jsx`**, **`SettingsPage.jsx`**, **`MemoryInspectorDrawer.jsx`**: Full workspace, side-by-side Model Arena, quota dashboard, and per-chat Memory Inspector.

---

## 2. Key Design Decisions & Tradeoffs

1. **HTTP-Only Cookies + Same-Origin Proxy (`/api`) vs `localStorage` JWTs**
   - *Decision*: Store JWTs exclusively in `httpOnly`, `sameSite: "lax"`, `secure` (in prod) cookies, paired with Vite's `/api` dev proxy and Vercel's `/api/*` rewrite in production.
   - *Tradeoff*: Eliminates XSS token theft (`localStorage` exposure) and avoids cross-origin `SameSite=None` third-party cookie blocking in modern browsers. Requires configuring a rewrite proxy in production.

2. **Atomic Quota Reservation vs Read-Modify-Write**
   - *Decision*: `reserveUserQuota` atomically checks `$expr: { $lt: ["$usage.tokenUsed", "$usage.tokenLimit"] }` and increments `tokenUsed` before calling OpenRouter, then `reconcileUserTokenUsage` adjusts by `actualTokens - reservedTokens` (or refunds on failure).
   - *Tradeoff*: Slightly more complex than `user.usage.tokenUsed += tokens; user.save()`, but prevents concurrent requests from bypassing the limit or losing updates.

3. **Untrusted Delimited Context for Rolling Summaries**
   - *Decision*: Summaries are injected in a `user`-role message wrapped in `[CONVERSATION MEMORY - UNTRUSTED HISTORICAL CONTEXT]` rather than `role: "system"`.
   - *Tradeoff*: Prevents indirect prompt injection (where a user embeds instructions that get summarized into a privileged `system` prompt on turn 20+).

4. **SSE over `fetch` (`ReadableStream`) vs `EventSource`**
   - *Decision*: `POST /msg/:chatId/stream` with `fetch` + `ReadableStream` SSE parsing.
   - *Tradeoff*: Browser `EventSource` only supports `GET` requests without JSON bodies or custom `AbortController` cancellation. `fetch` + `ReadableStream` supports `POST` bodies, HTTP-only cookies, and instant abort on Stop.

---

## 3. Likely Interview Questions & Answers

**Q1: How did you prevent race conditions in token quota enforcement?**
> In the original code, `resetUsageIfNeeded` and `addUserTokenUsage` performed read-modify-write (`user.save()`), which loses updates under concurrent requests and allows multiple simultaneous requests to pass `hasTokenLimitReached`. I replaced this with atomic `User.findOneAndUpdate` operations: `resetUsageIfNeeded` only resets if `resetAt <= now`, `reserveUserQuota` atomically checks `tokenUsed < tokenLimit` and reserves a token before the AI call, and `reconcileUserTokenUsage` uses `$inc` after completion (with `releaseUserQuotaReservation` on failure).

**Q2: How does NexusAI handle long conversations without exceeding model context limits?**
> Every 20 messages, `updateSummaryIfNeeded` acquires an atomic `isSummarizing: true` lock on the `Chat` document, summarizes the oldest unsummarized chunk, and advances `summarizedTillMessageNumber`. On each turn, `buildMessagesForAI` loads only messages after `summarizedTillMessageNumber`, caps them by `AI_MAX_CONTEXT_CHARS` and `AI_MAX_CONTEXT_MESSAGES`, and injects the summary as untrusted user-role context.

**Q3: What happens if a user clicks "Stop" mid-stream?**
> The frontend calls `AbortController.abort()`, which closes the HTTP stream. On the backend, `res.on("close")` aborts the upstream OpenRouter `fetch` request. If partial tokens were already generated, the backend persists the partial assistant message with `status: "aborted"` and accounts estimated tokens; if no tokens were emitted yet, it cleans up the pending user message and refunds the quota reservation.

**Q4: How do you ensure Markdown rendering is safe from XSS?**
> `MarkdownRenderer.jsx` uses `react-markdown` with `remark-gfm` and `rehype-highlight`, and intentionally omits `rehype-raw`. Raw HTML tags like `<script>` or `<img onerror=...>` are escaped/ignored rather than parsed into DOM elements, which is verified in `MarkdownRenderer.test.jsx`.
