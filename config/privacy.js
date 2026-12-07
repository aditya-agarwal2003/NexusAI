export const PRIVACY_POLICY_VERSION = "1.1.0";
export const TERMS_VERSION = "1.1.0";
export const CONSENT_VERSION = "1.1.0";

// Version the new optional disclosure independently of existing core consent.
export const AI_PROVIDER_DATA_COLLECTION_CONSENT_VERSION = "1.0.0";

export const MINIMUM_USER_AGE = 18;

export const CONSENT_PURPOSES = Object.freeze({
  ACCOUNT: "account_management",
  AI: "ai_processing",
  CHAT_HISTORY: "chat_history",
  WEB_SEARCH: "web_search",
  LOCATION: "location_awareness",
  AI_PROVIDER_DATA_COLLECTION: "ai_provider_data_collection",
});

export const REQUIRED_CONSENT_PURPOSES = Object.freeze([
  CONSENT_PURPOSES.ACCOUNT,
  CONSENT_PURPOSES.AI,
  CONSENT_PURPOSES.CHAT_HISTORY,
]);

export const OPTIONAL_CONSENT_PURPOSES = Object.freeze([
  CONSENT_PURPOSES.WEB_SEARCH,
  CONSENT_PURPOSES.LOCATION,
  CONSENT_PURPOSES.AI_PROVIDER_DATA_COLLECTION,
]);
