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
  /\b(latest|current|currently|recent|today|tonight|yesterday|tomorrow)\b/i,
  /\b(news|weather|forecast|live score|stock price|exchange rate)\b/i,
  /\b(who is|who was|who are)\b/i,
  /\b(search|browse|look up|check online|find online)\b/i,
  /\b(price|pricing|availability|release date|latest version)\b/i,
  /\b(aaj|abhi|kal|taaza|mausam|khabar)\b/i,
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

  if (SEARCH_PATTERNS.some((pattern) => pattern.test(text))) {
    return { shouldSearch: true, reason: "external_information" };
  }

  return { shouldSearch: false, reason: "model_knowledge" };
};
