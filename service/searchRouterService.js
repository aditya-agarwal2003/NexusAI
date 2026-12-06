import { isLocalSearchQuery } from "./locationSearchService.js";

const VALID_MODES = new Set(["auto", "always", "off"]);

const PRIVATE_PATTERNS = [
  /\b(password|passwd|otp|api[\s_-]?key|secret|access token|private key)\b/i,
  /\b(aadhaar|aadhar|pan card|bank account|credit card)\b/i,
  /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i,
  /\b\d{10,}\b/,
  /\b(my|his|her|their)\s+(phone number|address|location|medical records)\b/i,
  /\b(track|locate|dox|home address|personal details)\b/i,
];

const SEARCH_PATTERNS = [
  /\b(company|startup|organisation|organization|business|firm)\b/i,
  /\b(founder|ceo|chairman|director|headquarters)\b/i,
  /\b(restaurant|hotel|hospital|college|university|school)\b/i,
  /\b(near me|nearby|opening hours|contact details)\b/i,
  /\b(review|reviews|rating|ratings|recommendation)\b/i,
  /\b(population|net worth|market cap|salary|vacancy|hiring)\b/i,
  /\b(codex|claude code|chatgpt|gemini|deepseek|openrouter)\b/i,
  /\b(kaun hai|kahan hai|kaha hai|kitne ka|ke baare mein)\b/i,

  /\b(latest|current|currently|recent|today|tonight|yesterday|tomorrow)\b/i,
  /\b(news|weather|forecast|live score|stock price|exchange rate)\b/i,
  /\b(who is|who was|who are)\b/i,
  /\b(search|browse|look up|check online|find online)\b/i,
  /\b(price|pricing|availability|release date|latest version)\b/i,
  /\b(aaj|abhi|kal|taaza|mausam|khabar)\b/i,
];

const NO_SEARCH_PATTERNS = [
  /^(hi|hello|hey|thanks|thank you|good morning|good night)[!.?\s]*$/i,
  /^(write|generate|create|draft)\s+(a\s+)?(poem|story|email|message|function|program|code)\b/i,
  /^(translate|rewrite|summarize|rephrase)\b/i,
  /^(explain|define|what is)\s+(react hooks|javascript closures|python|recursion|oop|html|css)\b/i,
  /^(calculate|solve)\s+[\d\s+\-*\/().=]+$/i,
];

export const decideWebSearch = ({
  query,
  mode = "auto",
  consent = false,
} = {}) => {
  if (!VALID_MODES.has(mode)) {
    return { shouldSearch: false, reason: "invalid_mode" };
  }

  if (mode === "off") {
    return { shouldSearch: false, reason: "disabled" };
  }

  if (!consent) {
    return { shouldSearch: false, reason: "consent_required" };
  }

  if (typeof query !== "string" || !query.trim()) {
    return { shouldSearch: false, reason: "empty_query" };
  }

  const text = query.trim();

  if (
    text.length > 500 ||
    PRIVATE_PATTERNS.some((pattern) => pattern.test(text))
  ) {
    return { shouldSearch: false, reason: "privacy_guard" };
  }

  if (mode === "always") {
    return { shouldSearch: true, reason: "manual_search" };
  }

  if (isLocalSearchQuery(text)) {
    return {
      shouldSearch: true,
      reason: "local_information",
    };
  }

  if (SEARCH_PATTERNS.some((pattern) => pattern.test(text))) {
    return { shouldSearch: true, reason: "external_information" };
  }

  if (NO_SEARCH_PATTERNS.some((pattern) => pattern.test(text))) {
    return { shouldSearch: false, reason: "model_knowledge" };
  }

  return {
    shouldSearch: false,
    reason: "classification_required",
  };
};
