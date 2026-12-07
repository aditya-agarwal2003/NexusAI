import { extractFollowUpContext } from "./followUpSearchService.js";
import { planFollowUpSearch } from "./searchPlannerService.js";
import {
  buildLocationAwareQuery,
  isLocalSearchQuery,
} from "./locationSearchService.js";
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
  location = null,
  oldMessages = [],
  signal,
  onStatus,
  providerRoutingContext,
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

    let effectiveQuery = query.trim();

    const followUpContext = extractFollowUpContext({
      query,
      oldMessages,
    }).filter(message =>
      decideWebSearch({
        query: message.content,
        mode: "always",
        consent,
      }).shouldSearch
    );

    const needsPlanner = followUpContext.length > 0;

    if (
      needsPlanner ||
      decision.reason === "classification_required"
    ) {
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
        const onUsage = (usage) => {
          classifierTokens += Math.max(
            0, Number(usage?.totalTokens) || 0
          );
        };

        if (needsPlanner) {
          const plan = await planFollowUpSearch({
            query: effectiveQuery,
            context: followUpContext,
            signal,
            onUsage,
            providerRoutingContext,
          });

          if (plan.shouldSearch && plan.query) {
            const validated = decideWebSearch({
              query: plan.query,
              mode: "always",
              consent,
            });

            shouldSearch = validated.shouldSearch;

            if (shouldSearch) {
              effectiveQuery = plan.query;
            }
          }
        } else {
          shouldSearch = await classifySearchIntent({
            query: effectiveQuery,
            signal,
            onUsage,
            providerRoutingContext,
          });
        }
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

    const enrichedQuery =
      consent === true && isLocalSearchQuery(effectiveQuery)
        ? buildLocationAwareQuery({
            query: effectiveQuery,
            location,
          })
        : effectiveQuery;

    const results = await searchProvider({
      query: enrichedQuery,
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
