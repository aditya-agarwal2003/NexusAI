import { normalizeLocation } from "../utils/runtimeContext.js";

const LOCAL_PATTERNS = [
  /\b(near me|nearby|around me|close to me|in my area|in my city|in my country)\b/i,
  /\b(mere aas[\s-]?paas|mere as[\s-]?pas|mere yahan|mere yahaan|mere shehar|mere area|mere city|mere desh)\b/i,
  /मेरे आसपास|मेरे आस-पास|मेरे यहाँ|मेरे शहर/u,
];

const LOCAL_TOPIC_PATTERNS = [
  /\b(restaurants?|cafes?|hotels?|hospitals?|pharmacies|schools?|colleges?|shops?|malls?|gyms?|parks?)\b/i,
  /\b(weather|forecast|temperature|rain|mausam|barish|garmi|sardi)\b/i,
  /\b(local news|traffic|air quality|aqi|petrol price|diesel price)\b/i,
  /\b(emergency number|police station|ambulance|fire station)\b/i,
  /मौसम|बारिश|अस्पताल|रेस्टोरेंट|स्थानीय समाचार/u,
];

const EXPLICIT_PLACE_PATTERN =
  /\b(?:in|near|around|from|at)\s+(?!me\b|my\b|here\b|the\b)[\p{L}\p{M}][\p{L}\p{M}\s-]*/iu;

export const isLocalSearchQuery = (query) => {
  if (typeof query !== "string") return false;

  return (
    LOCAL_PATTERNS.some(p => p.test(query)) &&
    LOCAL_TOPIC_PATTERNS.some(p => p.test(query))
  );
};

export const buildLocationAwareQuery = ({
  query,
  location,
} = {}) => {
  if (typeof query !== "string") return query;

  const saved = normalizeLocation(location);
  const text = query.trim();

  if (!saved || !isLocalSearchQuery(text)) {
    return text;
  }

  if (EXPLICIT_PLACE_PATTERN.test(text)) {
    return text;
  }

  const place = [saved.city, saved.country]
    .filter(Boolean)
    .join(", ");

  return `${text} (Location: ${place})`;
};
