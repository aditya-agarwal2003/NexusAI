import { normalizeLocation } from "../utils/runtimeContext.js";

const CITY_PATTERNS = [
  /^(?:batao?\s+)?(?:main|mein|mai|me)?\s*(?:abhi\s+)?(?:kha|kaha|kahan|kidhar)(?:\s+(?:pe|par))?(?:\s+abhi)?\s+(?:hu|hun|hoon|hoo)(?:\s+abhi)?(?:\s+(?:main|mein|mai|me))?$/i,
  /^(?:batao?\s+)?(?:main|mein|mai|me)\s+(?:abhi\s+)?(?:kha|kaha|kahan|kidhar)(?:\s+present)?\s+(?:hu|hun|hoon|hoo)$/i,
  /^(?:means\s+)?where (?:am i|i am)(?: currently| present| present at present| at present| at the moment| right now| now)?$/i,
  /^do you know where i am(?: right now| currently)?$/i,
  /^(where am i(?: right now| now)?|what is my location|what is my current location)$/i,
  /^(which city am i in|what city am i in|what is my city|my current city)$/i,
  /^(main (?:abhi )?kahan hoon|mai (?:abhi )?kaha hu)$/i,
  /^(main (?:abhi )?kis city mein hoon|meri city kya hai|meri location batao?)$/i,
  /^(मैं कहाँ हूँ|मैं किस शहर में हूँ)$/u,
];

const COUNTRY_PATTERNS = [
  /^(which country am i in|what country am i in|what is my country)$/i,
  /^(main kis country mein hoon|meri country kya hai|main kis desh mein hoon)$/i,
  /^(मैं किस देश में हूँ)$/u,
];

const ADDRESS_PATTERNS = [
  /^(do you know my exact address|what is my exact address|what is my exact location)$/i,
  /^(mera exact address kya hai|mera address batao?)$/i,
];

export const resolveLocationQuery = ({
  query,
  location,
} = {}) => {
  if (typeof query !== "string") return null;

  const text = query.trim()
    .replace(/[?!।.]+$/u, "")
    .replace(/\s+/g, " ").trim();

  const saved = normalizeLocation(location);

  const hindi = /[\u0900-\u097F]/u.test(text);
  const hinglish = /\b(main|mein|mai|meri|mera|kha|kaha|kahan|kidhar|abhi|batao)\b/i.test(text);

  if (ADDRESS_PATTERNS.some(p => p.test(text))) {
    return {
      type: "address",
      answer: hinglish
        ? "Mere paas aapka exact address nahi hai."
        : "I don't have access to your exact address.",
    };
  }

  const countryQuery = COUNTRY_PATTERNS.some(p => p.test(text));
  const cityQuery = CITY_PATTERNS.some(p => p.test(text));

  if (!countryQuery && !cityQuery) return null;

  if (!saved) {
    return {
      type: "location",
      answer: hindi
        ? "आपकी लोकेशन उपलब्ध नहीं है।"
        : hinglish
        ? "Aapki location available nahi hai. Settings mein location awareness enable kar sakte hain."
        : "Your location is unavailable. You can enable location awareness in Settings.",
    };
  }

  const place = countryQuery
    ? saved.country
    : [saved.city, saved.country].filter(Boolean).join(", ");

  return {
    type: countryQuery ? "country" : "location",
    answer: hindi
      ? `आपकी सेव की गई अनुमानित लोकेशन **${place}** है।`
      : hinglish
      ? `Aapki saved approximate location **${place}** hai.`
      : `Your saved approximate location is **${place}**.`,
  };
};
