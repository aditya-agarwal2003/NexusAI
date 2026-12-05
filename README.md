# NexusAI

A full-stack, multi-model AI assistant platform built with the **MERN** stack (MongoDB, Express 5, React + Vite, Node.js), **OpenRouter**, **Tailwind CSS**, **Zustand**, and **TanStack Query**.

NexusAI provides real-time SSE token streaming, stream cancellation, rolling conversation summarization with an inspectable Memory Drawer, atomic per-user token quota enforcement, HTTP-only cookie JWT authentication, and a side-by-side **AI Model Comparison Arena**.

---

## Architecture Overview

```mermaid
flowchart LR
  User["Browser (React + Vite + Tailwind)"] -->|"/api/* (Same-Origin Proxy / Credentials)"| API["Express 5 API Server"]
  API -->|"Auth & Rate Limiting"| MW["JWT Cookie + Helmet + RateLimit"]
  MW -->|"CRUD & Atomic Quotas"| DB[("MongoDB Atlas / Mongoose")]
  MW -->|"SSE Stream / Chat / Compare"| AI["OpenRouter API"]
  API -->|"Every 20 msgs (Locked)"| Sum["Summary Service"]
  Sum --> DB
```

### Key Features

- **Multi-Model AI Chat**: Select from live OpenRouter models (`GET /models`) or run in explicit `AI_PROVIDER_MODE=mock` for zero-cost local development and automated testing.
- **Real-Time SSE Streaming & Cancellation**: Token-by-token streaming over `POST /msg/:chatId/stream` with `AbortController` support to stop generation mid-stream and persist partial responses cleanly.
- **Conversation Memory & Summarization**: Bounded context window (`AI_MAX_CONTEXT_CHARS`, `AI_MAX_CONTEXT_MESSAGES`) with automatic rolling summarization every 20 messages protected by an atomic `isSummarizing` lock. Saved summaries are injected as **untrusted historical context** (user-role delimited block) to mitigate prompt injection.
- **Memory Inspector**: Per-conversation drawer (`GET /chat/:chatId/memory`) showing context window utilization, total vs. summarized message counts, and the current rolling summary.
- **AI Model Comparison Arena**: Submit one prompt to two models concurrently (`POST /compare`), view responses side by side with measured TTFT (Time to First Token), total latency, token usage, estimated cost (when provider pricing is available), and vote on preferred outputs.
- **Atomic Quota & Usage Tracking**: Concurrency-safe `findOneAndUpdate` quota reservation, reconciliation, and rollback prevent race-condition overshoots.
- **Security**: HTTP-only `SameSite=Lax` cookies, bcrypt (cost 12), Zod validation, Helmet headers, IPv6-safe rate limiting, strict CORS allowlist, ObjectId validation, ownership enforcement, and XSS-safe Markdown rendering (`react-markdown` without `rehype-raw`).

---

## MongoDB Schema Relationships

```mermaid
erDiagram
  USER ||--o{ CHAT : owns
  USER ||--o{ MESSAGE : authors
  USER ||--o{ COMPARISON : creates
  CHAT ||--o{ MESSAGE : contains

  USER {
    ObjectId _id
    string name
    number age
    string email
    string password
    object usage
  }
  CHAT {
    ObjectId _id
    ObjectId userId
    string topic
    string model
    string summary
    number summarizedTillMessageNumber
    boolean isSummarizing
    number messageCount
    object usage
  }
  MESSAGE {
    ObjectId _id
    ObjectId userId
    ObjectId chatId
    string role
    string content
    string model
    string status
    string clientRequestId
    object usage
  }
  COMPARISON {
    ObjectId _id
    ObjectId userId
    string prompt
    string modelA
    string modelB
    object resultA
    object resultB
    string preferredSide
  }
```

---

## Project Structure

```text
├── app.js                     # Express app factory (middleware, routes, /health, error handler)
├── index.js                   # Server entrypoint (DB connect, listen, graceful shutdown)
├── config/                    # Database & OpenRouter configuration
├── controllers/               # Route handlers (user, chat, message, model, comparison)
├── middlewares/               # JWT auth, rate limiters, centralized error handler
├── model/                     # Mongoose schemas (User, Chat, Message, Comparison)
├── routes/                    # Express routers
├── service/                   # OpenRouter streaming/chat, model catalog, summary service
├── utils/                     # Context builder, atomic usage/quota helpers, cookies, errors
├── validators/                # Zod schemas
├── tests/                     # Backend Vitest + Supertest integration tests
├── frontend/                  # React + Vite + Tailwind CSS v4 frontend
│   ├── src/components/        # Sidebar, MarkdownRenderer, ModelSelector, MemoryInspectorDrawer, UI
│   ├── src/pages/             # Login, Signup, Workspace, Compare, Settings
│   ├── src/store/             # Zustand auth & UI stores
│   ├── src/lib/               # Centralized credentialed API & SSE client
│   └── vercel.json            # Production /api rewrite proxy template
├── .env.example               # Backend environment variable template
└── INTERVIEW_GUIDE.md         # Architecture & interview Q&A
```

---

## Local Installation

### Prerequisites
- Node.js `>= 20` (tested on Node `v22.20.0`)
- npm `>= 10`
- MongoDB Atlas URI or local MongoDB instance
- OpenRouter API key (or use `AI_PROVIDER_MODE=mock` for local testing without spending credits)

### 1. Backend Setup

```bash
npm install
cp .env.example .env
```

Edit `.env` and configure:
- `PORT=3000`
- `MONGO_URL=<your-mongodb-connection-string>`
- `JWT_SECRET=<strong-random-secret>`
- `OPENROUTER_API_KEY=<your-openrouter-api-key>` (or `AI_PROVIDER_MODE=mock`)

Start the backend:

```bash
npm run dev   # or npm start
```

### 2. Frontend Setup

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api/*` requests to `http://localhost:3000/*`, keeping cookies same-origin in development.

---

## API Documentation

### Health
- `GET /health` — Returns `{ status, uptime, timestamp, dbState, aiMode }`.

### Auth & User (`/user`)
- `POST /user/signup` — Register account, sets HTTP-only `token` cookie.
- `POST /user/login` — Authenticate user, sets HTTP-only `token` cookie.
- `POST /user/logout` — Clears `token` cookie.
- `GET /user/profile` — Returns authenticated user profile & quota usage.
- `DELETE /user/delete` — Permanently deletes user, chats, messages, and comparisons.

### Models (`/models`)
- `GET /models` — Lists available OpenRouter models (or mock models when `AI_PROVIDER_MODE=mock`).

### Chats (`/chat`)
- `POST /chat/createChat` — Create a chat with validated `model`.
- `GET /chat/getRecentChat?page=1&limit=20&q=` — Paginated & searchable recent chats.
- `GET /chat/:chatId` — Get single chat metadata.
- `PATCH /chat/:chatId` — Rename chat `topic`.
- `GET /chat/:chatId/memory` — Inspect rolling summary and context window utilization.
- `DELETE /chat/:chatId` — Delete chat and all associated messages.

### Messages (`/msg`)
- `GET /msg/:chatId` — Fetch messages for an owned chat.
- `POST /msg` / `POST /msg/:chatId` — Non-streaming chat completion (supports `clientRequestId` idempotency).
- `POST /msg/stream` / `POST /msg/:chatId/stream` — SSE streaming (`chat`, `userMessage`, `delta`, `done`, `aborted`, `error`).
- `POST /msg/:chatId/regenerate` — Replace and regenerate the last assistant response.

### Model Comparison (`/compare`)
- `POST /compare` — Run prompt concurrently on `modelA` and `modelB`, measure TTFT & total latency.
- `GET /compare/history` — Paginated comparison history.
- `PATCH /compare/:comparisonId/vote` — Record preference (`"A"`, `"B"`, or `"tie"`).
- `DELETE /compare/:comparisonId` — Delete comparison record.

---

## Testing

```bash
# Backend integration tests
npm test

# Frontend unit & component tests
cd frontend && npm test

# Frontend production build
cd frontend && npm run build
```

---

## Deployment Guide

1. **MongoDB Atlas**: Create a cluster, database user, and copy the SRV connection string into `MONGO_URL`.
2. **Backend (Render / Railway / Fly.io)**:
   - Build command: `npm install`
   - Start command: `npm start`
   - Set `NODE_ENV=production`, `MONGO_URL`, `JWT_SECRET`, `OPENROUTER_API_KEY`, and `CORS_ORIGIN=https://your-app.vercel.app`.
3. **Frontend (Vercel)**:
   - Set Root Directory to `frontend`.
   - Update `frontend/vercel.json` destination URL to your deployed backend host so `/api/*` proxies same-origin (preserving HTTP-only `SameSite=Lax` cookies).
   - If using direct cross-origin requests instead of a rewrite proxy, set `VITE_API_BASE_URL=https://your-backend.onrender.com` and configure `COOKIE_SAME_SITE=none` and `COOKIE_SECURE=true` on the backend.

---

## Known Limitations

- In-memory model catalog cache (`15m` TTL) and in-memory `express-rate-limit` store are per-instance; multi-instance horizontal scaling should use a Redis store.
- Summarization triggers every `SUMMARY_CHUNK_SIZE` (default `20`) messages asynchronously after the response is sent.
- Optional future phases (file uploads, RAG, web search, tool calling) are intentionally omitted to keep the core platform focused and reliable.
