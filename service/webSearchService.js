import { decideWebSearch } from "./searchRouterService.js";
import { classifySearchIntent } from "./searchIntentService.js";
import { reserveSearchQuota } from "../utils/searchQuota.js";
import {
  reserveUserQuota,
  reconcileUserTokenUsage,
} from "../utils/userUsage.js";

const CLASSIFIER_TOKEN_RESERVE = 2048;


const MAX_RESULTS = 5;
const MAX_CONTENT_LENGTH = 1000;

let searchProvider = null;

export const isSearchConfigured = () =>
  typeof searchProvider === "function";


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
  onStatus,
} = {}) => {
  const decision = decideWebSearch({
    query,
    mode,
    consent,
  });

  if (
    !decision.shouldSearch &&
    decision.reason !== "classification_required"
  ) {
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

    if (decision.reason === "classification_required") {
      const reservation = await reserveUserQuota(
        userId,
        CLASSIFIER_TOKEN_RESERVE
      );

      if (!reservation) {
        return {
          status: "quota_exceeded",
          reason: "classifier_token_limit",
          sources: [],
        };
      }

      let classifierTokens = 0;
      let shouldSearch = false;

      try {
        shouldSearch = await classifySearchIntent({
          query: query.trim(),
          signal,
          onUsage: (usage) => {
            classifierTokens += Math.max(
              0, Number(usage?.totalTokens) || 0
            );
          },
        });
      } finally {
        await reconcileUserTokenUsage(
          userId,
          classifierTokens,
          CLASSIFIER_TOKEN_RESERVE
        );
      }

      if (signal?.aborted) {
        return { status: "aborted", sources: [] };
      }

      if (!shouldSearch) {
        return {
          status: "skipped",
          reason: "ai_classified_no_search",
          sources: [],
        };
      }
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

    onStatus?.("searching");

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
