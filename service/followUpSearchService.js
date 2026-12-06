const FOLLOW_UP_PATTERNS = [
  /\b(it|its|they|their|he|his|she|her|that company|that product)\b/i,
  /\b(what about|how about|and what|tell me more)\b/i,
  /^(price|pricing|cost|salary|founder|ceo|reviews|specifications|latest news)\b/i,
  /\b(uska|uski|uske|iska|iski|iske|inke|unke|un­ki|uske baare mein)\b/i,
  /^(aur batao|aur btao|aur kya|kitne ka|kitna hai)\b/i,
  /उसका|उसकी|उसके|इसके|इसकी|इनके/u,
];

export const isFollowUpQuery = (query) => {
  if (typeof query !== "string") return false;

  const text = query.trim();

  if (!text || text.length > 500) return false;

  return FOLLOW_UP_PATTERNS.some(
    pattern => pattern.test(text)
  );
};

const SENSITIVE_CONTEXT_PATTERNS = [
  /\b(password|passwd|otp|secret|api[\s_-]?key|access token|private key)\b/i,
  /\b(aadhaar|aadhar|pan card|bank account|credit card)\b/i,
  /\b(phone number|home address|medical records|personal details)\b/i,
  /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i,
  /\b\d{10,}\b/,
];

export const extractFollowUpContext = ({
  query,
  oldMessages = [],
} = {}) => {
  if (!isFollowUpQuery(query)) return [];

  if (!Array.isArray(oldMessages)) return [];

  const recent = oldMessages.slice(-6);

  return recent
    .filter(message =>
      message?.role === "user" &&
      typeof message.content === "string"
    )
    .map(message => message.content.trim())
    .filter(content =>
      content.length > 0 &&
      content.length <= 300 &&
      !SENSITIVE_CONTEXT_PATTERNS.some(
        pattern => pattern.test(content)
      )
    )
    .slice(-3)
    .map(content => ({
      role: "user",
      content,
    }));
};
