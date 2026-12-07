import { getClientRuntimeContext } from "./runtimeContext";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/+$/, "");

export class ApiError extends Error {
  constructor(message, status, code = "API_ERROR", details = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const refreshConsent = (code) => {
  if (["CONSENT_REQUIRED", "AGE_INELIGIBLE", "LOCATION_CONSENT_REQUIRED"].includes(code)) {
    window.dispatchEvent(new Event("nexusai-consent-refresh"));
  }
};

async function request(path, options = {}, download = false) {
  const url = `${API_BASE}${path}`;
  const headers = {
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...(options.method && !["GET", "HEAD"].includes(options.method) ? { "X-Requested-With": "NexusAI" } : {}),
    ...options.headers,
  };

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: "include",
  });

  if (res.ok && download) return res.blob();

  const contentType = res.headers.get("content-type") || "";
  const isJson = contentType.includes("application/json");
  const data = isJson ? await res.json().catch(() => ({})) : {};

  if (!res.ok) {
    refreshConsent(data?.code);
    throw new ApiError(
      data?.message || data?.messages || `Request failed (${res.status})`,
      res.status,
      data?.code || "API_ERROR",
      data?.details || null
    );
  }

  return data;
}

export const api = {
  reverseGeocode: ({ latitude, longitude, grant }) =>
    request("/user/location/reverse", {
      method: "POST",
      body: JSON.stringify({
        latitude,
        longitude,
        consent: true,
        grant,
      }),
    }),

  // Health
  health: () => request("/health"),

  // Auth & User
  signup: (payload) => request("/user/signup", { method: "POST", body: JSON.stringify(payload) }),
  login: (payload) => request("/user/login", { method: "POST", body: JSON.stringify(payload) }),
  googleLogin: (credential) =>
    request("/user/google", {
      method: "POST",
      body: JSON.stringify({ credential }),
    }),

  createAuthChallenge: (purpose) =>
    request("/user/auth-challenge", {
      method: "POST",
      body: JSON.stringify({ purpose }),
    }),

  linkGoogle: ({ credential, password }) =>
    request("/user/link-google", {
      method: "POST",
      body: JSON.stringify({ credential, password }),
    }),

  setPassword: ({ credential, password }) =>
    request("/user/set-password", {
      method: "POST",
      body: JSON.stringify({ credential, password }),
    }),

  logout: () => request("/user/logout", { method: "POST" }),
  getSession: () => request("/user/session"),
  getProfile: () => request("/user/profile"),
  correctProfile: (name) => request("/user/profile", { method: "PATCH", body: JSON.stringify({ name }) }),
  exportPersonalData: () => request("/user/export", {}, true),
  deleteAccount: (confirmation) => request("/user/delete", { method: "DELETE", body: JSON.stringify({ confirmation }) }),

  getConsent: () => request("/consent"),
  acceptConsent: (payload) => request("/consent/accept", { method: "POST", body: JSON.stringify(payload) }),
  withdrawConsent: (payload) => request("/consent/withdraw", { method: "POST", body: JSON.stringify(payload) }),

  // Models
  getModels: (refresh = false) => request(`/models${refresh ? "?refresh=true" : ""}`),

  // Chats
  getRecentChats: ({ page = 1, limit = 30, q = "" } = {}) => {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (q.trim()) params.set("q", q.trim());
    return request(`/chat/getRecentChat?${params.toString()}`);
  },
  getSingleChat: (chatId) => request(`/chat/${chatId}`),
  createChat: (payload) => request("/chat/createChat", { method: "POST", body: JSON.stringify(payload) }),
  renameChat: (chatId, topic) =>
    request(`/chat/${chatId}`, { method: "PATCH", body: JSON.stringify({ topic }) }),
  deleteChat: (chatId) => request(`/chat/${chatId}`, { method: "DELETE" }),
  getChatMemory: (chatId) => request(`/chat/${chatId}/memory`),

  // Messages
  getMessages: (chatId) => request(`/msg/${chatId}`),
  sendMessage: ({ chatId, content, model, clientRequestId, searchMode = "auto", searchConsent = false, searchGrant, runtimeContext = getClientRuntimeContext() }) => {
    const path = chatId ? `/msg/${chatId}` : "/msg";
    return request(path, {
      method: "POST",
      body: JSON.stringify({
        content,
        model,
        clientRequestId,
        searchMode,
        searchConsent,
        searchGrant,
        runtimeContext,
      }),
    });
  },
  regenerateMessage: (chatId, { model, searchMode = "auto", searchConsent = false, searchGrant, runtimeContext = getClientRuntimeContext() } = {}) =>
    request(`/msg/${chatId}/regenerate`, {
      method: "POST",
      body: JSON.stringify({
      model,
      searchMode,
      searchConsent,
      searchGrant,
      runtimeContext,
    }),
    }),

  /**
   * Streams assistant response over SSE using fetch + ReadableStream.
   */
  async streamMessage({ chatId, content, model, clientRequestId, signal, onEvent, searchMode = "auto", searchConsent = false, searchGrant, runtimeContext = getClientRuntimeContext() }) {
    const path = chatId ? `/msg/${chatId}/stream` : "/msg/stream";
    const res = await fetch(`${API_BASE}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      signal,
      body: JSON.stringify({
        content,
        model,
        clientRequestId,
        searchMode,
        searchConsent,
        searchGrant,
        runtimeContext,
      }),
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      refreshConsent(data?.code);
      throw new ApiError(
        data?.message || `Streaming request failed (${res.status})`,
        res.status,
        data?.code || "STREAM_ERROR"
      );
    }

    if (!res.body) {
      throw new ApiError("Streaming response body is unavailable", 500, "STREAM_ERROR");
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    let currentEvent = "message";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const rawLine of lines) {
        const line = rawLine.trimEnd();
        if (line === "") {
          currentEvent = "message";
          continue;
        }
        if (line.startsWith("event:")) {
          currentEvent = line.slice(6).trim();
          continue;
        }
        if (line.startsWith("data:")) {
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;
          try {
            const parsed = JSON.parse(jsonStr);
            onEvent?.(currentEvent, parsed);
          } catch {
            // Ignore malformed JSON chunk
          }
        }
      }
    }
  },

  // Model Comparison
  runComparison: (payload) =>
    request("/compare", { method: "POST", body: JSON.stringify(payload) }),
  getComparisonHistory: ({ page = 1, limit = 10 } = {}) =>
    request(`/compare/history?page=${page}&limit=${limit}`),
  voteComparison: (comparisonId, preferredSide) =>
    request(`/compare/${comparisonId}/vote`, {
      method: "PATCH",
      body: JSON.stringify({ preferredSide }),
    }),
  deleteComparison: (comparisonId) =>
    request(`/compare/${comparisonId}`, { method: "DELETE" }),
};
