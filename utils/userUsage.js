import User, { getQuotaWindowMs } from "../model/userSchema.js";

/**
 * Atomically resets tokenUsed to 0 if the user's resetAt timestamp has passed.
 */
export const resetUsageIfNeeded = async (user) => {
  const userId = user._id || user;
  const now = new Date();
  const nextReset = new Date(Date.now() + getQuotaWindowMs());

  const updated = await User.findOneAndUpdate(
    {
      _id: userId,
      "usage.resetAt": { $lte: now },
    },
    {
      $set: {
        "usage.tokenUsed": 0,
        "usage.resetAt": nextReset,
      },
    },
    { returnDocument: "after" }
  ).select("-password");

  if (updated && typeof user === "object" && user.usage) {
    user.usage = updated.usage;
    return updated;
  }

  return updated || user;
};

export const hasTokenLimitReached = (user) => {
  return (user?.usage?.tokenUsed || 0) >= (user?.usage?.tokenLimit || 0);
};

/**
 * Atomically checks quota and reserves `reserveTokens` so concurrent requests
 * cannot both pass the limit check and overshoot together.
 * Returns the updated user document if allowed, or null if quota is exhausted.
 */
export const reserveUserQuota = async (userId, reserveTokens = 1) => {
  await resetUsageIfNeeded(userId);

  const amount = Math.max(1, Math.floor(reserveTokens));

  const updated = await User.findOneAndUpdate(
    {
      _id: userId,
      $expr: {
        $lte: [{ $add: ["$usage.tokenUsed", amount] }, "$usage.tokenLimit"],
      },
    },
    {
      $inc: {
        "usage.tokenUsed": amount,
      },
    },
    { returnDocument: "after" }
  ).select("-password");

  return updated;
};

/**
 * Reconciles a prior reservation with actual provider token usage.
 */
export const reconcileUserTokenUsage = async (userId, actualTokens, reservedTokens = 1) => {
  const safeActual = Math.max(0, Number(actualTokens) || 0);
  const safeReserved = Math.max(0, Number(reservedTokens) || 0);
  const deltaUsed = safeActual - safeReserved;

  const updated = await User.findByIdAndUpdate(
    userId,
    {
      $inc: {
        "usage.tokenUsed": deltaUsed,
        "usage.totalTokenUsed": safeActual,
      },
    },
    { returnDocument: "after" }
  ).select("-password");

  return updated;
};

/**
 * Releases a reservation if an AI request failed before consuming tokens.
 */
export const releaseUserQuotaReservation = async (userId, reservedTokens = 1) => {
  const safeReserved = Math.max(0, Number(reservedTokens) || 0);
  if (safeReserved === 0) return null;

  return User.findByIdAndUpdate(
    userId,
    {
      $inc: {
        "usage.tokenUsed": -safeReserved,
      },
    },
    { returnDocument: "after" }
  ).select("-password");
};

/**
 * Atomically increments user token usage (used for background summary accounting or direct updates).
 */
export const addUserTokenUsage = async (userOrId, totalTokens) => {
  const userId = userOrId?._id || userOrId;
  const safeTokens = Math.max(0, Number(totalTokens) || 0);
  if (safeTokens === 0) return userOrId;

  const updated = await User.findByIdAndUpdate(
    userId,
    {
      $inc: {
        "usage.tokenUsed": safeTokens,
        "usage.totalTokenUsed": safeTokens,
      },
    },
    { returnDocument: "after" }
  ).select("-password");

  if (updated && typeof userOrId === "object" && userOrId.usage) {
    userOrId.usage = updated.usage;
  }

  return updated;
};
