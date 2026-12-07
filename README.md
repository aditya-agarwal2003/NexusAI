# NexusAI

A full-stack, multi-model AI assistant platform built with the **MERN** stack (MongoDB, Express 5, React + Vite, Node.js), **OpenRouter**, **Tailwind CSS**, **Zustand**, and **TanStack Query**.

NexusAI provides real-time SSE token streaming, stream cancellation, rolling conversation summarization with an inspectable Memory Drawer, atomic per-user token quota enforcement, HTTP-only cookie JWT authentication, and a side-by-side **AI Model Comparison Arena**.

---

## Architecture Overview

```mermaid
flowchart LR
  User["Browser (React + Vite + Tailwind)"] -->|"/api/* (Same-Origin Proxy / Credentials)"| API["Express 5 API Server"]
  API -->|"Auth & Rate Limiting"| MW["JWT Cookie + CSRF + Consent + Helmet + RateLimit"]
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


## Privacy, Consent & Data Protection

NexusAI includes privacy-focused controls designed with the Indian data protection framework in mind.

- **Google Authentication**: Sign in with Google, verified identity tokens, secure account linking, and password setup.
- **Transparent Data Disclosure**: Users can review the account information collected and the purpose of processing before accessing AI services.
- **Versioned Consent Management**: Persistent MongoDB consent records, server-generated timestamps, withdrawal history, and renewed consent following policy changes.
- **Backend Consent Enforcement**: Protected AI endpoints require current authenticated consent.
- **AI Privacy & Performance Mode**: Privacy-first provider routing using OpenRouter's `data_collection: "deny"` by default. Users may explicitly permit broader provider routing. Faster responses are not guaranteed.
- **Independent Optional Permissions**: Web search, location awareness, and broader AI provider routing can be independently enabled or withdrawn.
- **Personal Data Export**: Authenticated JSON export of account information, consent history, conversations, comparisons, and usage records, excluding internal authentication secrets.
- **Profile Correction**: Server-validated display name updates.
- **Account Deletion**: Recent authentication, typed confirmation, retryable cleanup, and removal of associated active account records.
- **Public Legal Pages**: Privacy Policy and Terms of Service available without authentication.
- **Age Eligibility**: Self-declared 18+ beta access.
- **Grievance Contact**: Privacy-related requests can be submitted through the contact listed in the application.
- **CSRF Protection**: Origin and request-format validation for cookie-authenticated mutation endpoints.

Privacy Policy, Terms of Service, and core consent version: **1.1.0**.

These features support data protection objectives but do not constitute legal certification or guaranteed zero data retention.

---

## Web Search & Runtime Intelligence

- **Tavily Web Search**: Optional live web search with Auto, Always, and Off modes, source citations, and search quotas.
- **Follow-up Search Planning**: Context-aware rewriting of eligible follow-up search queries.
- **Location Awareness**: Optional Ola Maps reverse geocoding and account-specific approximate location preferences.
- **Real-Time Date and Time**: Backend-generated date and time using validated browser timezones.
- **Direct Location Engine**: Common location questions answered without AI generation tokens.
- **Multilingual Support**: English, Hindi, Roman Hindi, and Hinglish instructions.
- **Provider Reliability**: Bounded retries, timeout handling, empty-response recovery, and quota reconciliation.

---

## Live Application

- Frontend: https://nexus-ai-sigma-sage.vercel.app
- Backend health: https://nexusai-nivo.onrender.com/health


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
    string googleId
    string authProvider
    boolean emailVerified
    object consent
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
- `POST /user/google` — Google authentication.
- `POST /user/auth-challenge` — Create a short-lived authentication challenge.
- `POST /user/link-google` — Securely connect a Google account.
- `POST /user/set-password` — Configure password authentication.
- `PATCH /user/profile` — Correct the account display name.
- `GET /user/export` — Download personal account data as JSON.
- `DELETE /user/delete` — Delete the account and associated active records with recent authentication and explicit confirmation.
- `POST /user/location/reverse` — Consent-controlled reverse geocoding.

### Consent (`/consent`)
- `GET /consent` — Retrieve current consent status and policy versions.
- `POST /consent/accept` — Accept current consent purposes.
- `POST /consent/withdraw` — Withdraw selected consent purposes.

### Public Frontend Pages
- `/privacy` — Privacy Policy.
- `/terms` — Terms of Service.
- `/consent` — Authenticated privacy and consent management.

Protected AI endpoints require current core consent in addition to authentication.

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

Latest local verification:

| Test suite | Passed |
|---|---:|
| Backend | 111 |
| Frontend | 16 |
| Total | 127 |
| Production build | Passed |

Tests cover authentication, Google account linking, consent enforcement, privacy routing, data export, account deletion, CSRF protection, cross-account isolation, streaming reliability, memory, quotas, and web search.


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
- Free AI provider availability, response quality, and latency can vary.
- Privacy-first routing may reduce eligible provider availability.
- Account deletion coordination and export rate limits are currently process-local.
- Third-party data retention and backup deletion follow separate provider lifecycles.
- Age eligibility is self-declared, not independently verified.
- Independent legal review and operational data protection verification remain necessary.
- Future improvements may include file uploads, RAG, native tool calling, and distributed coordination.
