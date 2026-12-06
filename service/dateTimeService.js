import { getRuntimeContext } from "../utils/runtimeContext.js";

const DATETIME_PATTERNS = [
  /^(?:(?:what is|what's|tell me|show me|give me)\s+)?(?:the\s+)?(?:current\s+)?(?:date and time|time and date|date & time|time & date)(?:\s+(?:now|today))?$/i,
  /^(aaj ki date aur time|abhi ka date aur time|date aur time batao|date and time batao|aaj ki date aur abhi ka time)$/i,
  /^(आज की तारीख और समय|अभी की तारीख और समय)$/u,
];

const TIME_PATTERNS = [
  /^(what (?:is|s) the time(?: now)?|what time is it(?: now)?|current time|time now|tell me the time|time)$/i,
  /^(abhi (?:kitne baje hain|kya time hai|kitna time hua hai)|time batao?|time bata do|abhi ka time)$/i,
  /^(अभी कितने बजे हैं|समय बताओ|अभी क्या समय है)$/u,
];

const DATE_PATTERNS = [
  /^(what is (?:the )?date(?: today)?|what is today's date|today's date|current date|date today|date)$/i,
  /^(aaj ki date|aaj kya date hai|date batao?|aaj ki tarikh)$/i,
  /^(आज की तारीख|आज क्या तारीख है)$/u,
];

const DAY_PATTERNS = [
  /^(what day is it(?: today)?|what day is today|today's day|current day)$/i,
  /^(aaj konsa din hai|aaj kaun sa din hai|aaj kya din hai)$/i,
  /^(आज कौन सा दिन है|आज क्या दिन है)$/u,
];

export const resolveDateTimeQuery = ({
  query,
  timezone,
  now = new Date(),
} = {}) => {
  if (typeof query !== "string") return null;

  const text = query.trim()
    .replace(/[?!।.]+$/u, "")
    .replace(/’/g, "'")
    .replace(/\s+/g, " ");

  const context = getRuntimeContext({ timezone, now });

  const zoneLabel = context.timezoneKnown
    ? context.timezone
    : "UTC — your local timezone is unavailable";

  if (DATETIME_PATTERNS.some(pattern => pattern.test(text))) {
    return {
      type: "time",
      answer: `Today is **${context.date}**.\n\nThe current time is **${context.time}**.\n\nTimezone: ${zoneLabel}`,
    };
  }

  if (TIME_PATTERNS.some(pattern => pattern.test(text))) {
    return {
      type: "time",
      answer: `The current time is **${context.time}**.\n\nTimezone: ${zoneLabel}`,
    };
  }

  if (DATE_PATTERNS.some(pattern => pattern.test(text))) {
    return {
      type: "date",
      answer: `Today's date is **${context.date}**.\n\nTimezone: ${zoneLabel}`,
    };
  }

  if (DAY_PATTERNS.some(pattern => pattern.test(text))) {
    return {
      type: "day",
      answer: `Today is **${context.date}**.\n\nTimezone: ${zoneLabel}`,
    };
  }

  return null;
};
