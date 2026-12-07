import User from "../model/userSchema.js";
import Chat from "../model/chatSchema.js";
import Message from "../model/messageSchema.js";
import Comparison from "../model/comparisonSchema.js";
import AuthChallenge from "../model/authChallengeSchema.js";
import SearchUsage from "../model/searchUsageSchema.js";
import { getConsentStatus } from "./consentService.js";
import { waitForAccountWork } from "./accountWork.js";
import { userSearchUsageFilter } from "../utils/searchQuota.js";
import { AppError } from "../utils/errors.js";

const MAX_EXPORT_BYTES = 10 * 1024 * 1024;
const MAX_EXPORT_RECORDS = 20_000;

const pick = (record, fields) =>
  Object.fromEntries(fields.split(" ").map((field) => [field, record?.[field]]));

const usage = (record) => pick(record, "promptTokens completionTokens totalTokens");
const versions = (record) => Object.fromEntries(
  ["privacyPolicy", "terms", "consent", "minimumAge", "aiProviderDataCollection"]
    .filter((field) => ["string", "number"].includes(typeof record?.[field]))
    .map((field) => [field, record[field]])
);
const consentEvent = (event) => ({
  action: ["accepted", "withdrawn"].includes(event?.action) ? event.action : undefined,
  purposes: Array.isArray(event?.purposes) ? event.purposes.filter((purpose) => typeof purpose === "string" && /^[a-z0-9_]{1,80}$/.test(purpose)) : [],
  at: event?.at instanceof Date ? event.at : undefined,
  ageConfirmed: event?.ageConfirmed === true,
  versions: versions(event?.versions),
});
const side = (record) => ({
  ...pick(record, "model modelName content status ttftMs totalMs estimatedCost"),
  usage: usage(record?.usage),
});

// Provider URLs can contain signed query strings or credentials.
function exportSource(source) {
  let url;
  try {
    const parsed = new URL(source.url);
    if (["https:", "http:"].includes(parsed.protocol)) url = parsed.origin + parsed.pathname;
  } catch {
    // Keep the source title when there is no safe URL.
  }
  return { ...pick(source, "id title"), url };
}

export async function exportAccountData(userId) {
  const user = await User.findById(userId)
    .select("name email age createdAt updatedAt authProvider googleId emailVerified consent usage").lean();
  if (!user) throw new AppError("Account no longer exists.", 401, "USER_NOT_FOUND");

  const status = getConsentStatus(user);
  const sections = [
    ["consentHistory", () => Array.isArray(user.consent?.history) ? user.consent.history : [], consentEvent],
    ["chats", () => Chat.find({ userId }).select("-summaryError").lean().cursor({ batchSize: 8 }), (chat) => ({
      ...pick(chat, "_id topic model summary summaryUpdatedAt summarizedTillMessageNumber messageCount createdAt updatedAt"),
      usage: usage(chat.usage),
    })],
    ["messages", () => Message.find({ userId }).select("-clientRequestId").lean().cursor({ batchSize: 8 }), (message) => ({
      ...pick(message, "_id chatId role content model status searchMode searchStatus tokens createdAt updatedAt"),
      sources: message.sources?.map(exportSource),
      usage: usage(message.usage),
    })],
    ["comparisons", () => Comparison.find({ userId }).select("-resultA.error -resultB.error").lean().cursor({ batchSize: 8 }), (comparison) => ({
      ...pick(comparison, "_id prompt modelA modelB preferredSide createdAt updatedAt"),
      resultA: side(comparison.resultA),
      resultB: side(comparison.resultB),
    })],
    ["searchUsage", () => SearchUsage.find(userSearchUsageFilter(userId)).lean().cursor({ batchSize: 8 }), (counter) => ({
      day: counter._id.split(":")[2],
      ...pick(counter, "count expiresAt"),
    })],
  ];

  let bytes = 0;
  let records = 0;
  const parts = [];
  const append = (part) => {
    bytes += Buffer.byteLength(part);
    if (bytes > MAX_EXPORT_BYTES || records > MAX_EXPORT_RECORDS) {
      throw new AppError("Your data exceeds the self-service export limit. Contact the privacy team for assistance.", 413, "EXPORT_TOO_LARGE");
    }
    parts.push(part);
  };

  append(JSON.stringify({
    formatVersion: 1,
    exportedAt: new Date(),
    profile: { id: user._id, ...pick(user, "name email age createdAt updatedAt") },
    authentication: {
      provider: user.authProvider || "local",
      ...pick(user, "googleId emailVerified"),
    },
    consent: {
      coreAccepted: status.coreAccepted,
      acceptedAt: status.acceptedAt,
      currentVersions: status.versions,
      recordedVersions: versions(user.consent?.versions),
      currentPurposes: status.coreAccepted ? status.requiredPurposes : [],
      providerDataCollection: {
        ...pick(user.consent?.providerDataCollection, "version acceptedAt expiresAt"),
        effective: Boolean(status.optional.ai_provider_data_collection),
      },
      optional: Object.fromEntries(Object.entries(status.optional).map(([purpose, grant]) => [purpose, Boolean(grant)])),
    },
    tokenUsage: pick(user.usage, "tokenUsed tokenLimit resetAt totalTokenUsed"),
  }).slice(0, -1));

  for (const [name, open, serialize] of sections) {
    append(`,${JSON.stringify(name)}:[`);
    const rows = open();
    try {
      let first = true;
      for await (const row of rows) {
        records += 1;
        if (!first) append(",");
        append(JSON.stringify(serialize(row)));
        first = false;
      }
    } finally {
      await rows.close?.();
    }
    append("]");
  }

  append("}");
  return parts.join("");
}

export async function deleteAccountData(userId) {
  const fence = await User.updateOne(
    { _id: userId, deletionRequestedAt: { $exists: false } },
    { $set: { deletionRequestedAt: new Date() } }
  );
  if (fence.acknowledged === false) throw new AppError("Account deletion could not start. Please retry.", 503, "ACCOUNT_DELETION_INCOMPLETE");
  await waitForAccountWork(userId);

  const results = await Promise.allSettled([
    Message.deleteMany({ userId }),
    Chat.deleteMany({ userId }),
    Comparison.deleteMany({ userId }),
    AuthChallenge.deleteMany({ userId }),
    SearchUsage.deleteMany(userSearchUsageFilter(userId)),
  ]);
  if (results.some((result) => result.status === "rejected" || result.value?.acknowledged === false)) {
    throw new AppError("Account deletion is incomplete. Sign in again if needed, then retry deletion.", 503, "ACCOUNT_DELETION_INCOMPLETE");
  }

  const result = await User.deleteOne({ _id: userId, deletionRequestedAt: { $exists: true } });
  if (result.acknowledged === false || (result.deletedCount !== 1 && await User.findById(userId))) {
    throw new AppError("Account deletion is incomplete. Please retry deletion.", 503, "ACCOUNT_DELETION_INCOMPLETE");
  }
}
