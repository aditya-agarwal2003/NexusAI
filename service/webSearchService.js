import { decideWebSearch } from "./searchRouterService.js";
import { reserveSearchQuota } from "../utils/searchQuota.js";

const MAX_RESULTS = 5;
const MAX_CONTENT_LENGTH = 1000;

let searchProvider = null;

export const setSearchProvider = (provider) => {
  searchProvider = provider;
};

export const resetSearchProvider = () => {
  searchProvider = null;
};

const sanitizeResults = (results) => {
  if (!Array.isArray(results)) return [];

  const seen = new Set();

  return results.flatMap((result) => {
    try {
      const url = new URL(result.url);

      if (!["https:", "http:"].includes(url.protocol)) {
        return [];
      }

      if (url.username || url.password || seen.has(url.href)) {
        return [];
      }

      const title = String(result.title || "")
        .trim().slice(0, 200);

      const content = String(result.content || "")
        .trim().slice(0, MAX_CONTENT_LENGTH);

      if (!content) return [];

      seen.add(url.href);

      return [{
        title: title || url.hostname,
        url: url.href,
        content,
      }];
    } catch {
      return [];
    }
  }).slice(0, MAX_RESULTS);
};

export const searchWeb = async ({
  query,
  mode = "auto",
  consent = false,
  userId,
  signal,
} = {}) => {
  const decision = decideWebSearch({
    query,
    mode,
    consent,
  });

  if (!decision.shouldSearch) {
    return {
      status: "skipped",
      reason: decision.reason,
      sources: [],
    };
  }

  if (!searchProvider) {
    return {
      status: "unavailable",
      reason: "provider_not_configured",
      sources: [],
    };
  }

  try {
    if (signal?.aborted) {
      return { status: "aborted", sources: [] };
    }

    const quota = await reserveSearchQuota(userId);

    if (!quota.allowed) {
      return {
        status: "quota_exceeded",
        reason: quota.reason,
        sources: [],
      };
    }

    if (signal?.aborted) {
      return { status: "aborted", sources: [] };
    }

    const timeout = AbortSignal.timeout(8000);
    const combinedSignal = signal
      ? AbortSignal.any([signal, timeout])
      : timeout;

    const results = await searchProvider({
      query: query.trim(),
      maxResults: MAX_RESULTS,
      signal: combinedSignal,
    });

    const sources = sanitizeResults(results);

    return {
      status: sources.length ? "completed" : "empty",
      sources,
    };
  } catch {
    return {
      status: signal?.aborted ? "aborted" : "failed",
      sources: [],
    };
  }
};
