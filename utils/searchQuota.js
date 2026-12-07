import SearchUsage from "../model/searchUsageSchema.js";

export const userSearchUsageFilter = (userId) => {
  const id = String(userId);
  if (!/^[a-f0-9]{24}$/i.test(id)) throw new TypeError("Invalid account ID");
  return { _id: { $regex: `^user:${id}:\\d{4}-\\d{2}-\\d{2}$` } };
};

const readLimit = (value, fallback, maximum) => {
  const parsed = Number(value);

  return Number.isSafeInteger(parsed) && parsed > 0
    ? Math.min(parsed, maximum)
    : fallback;
};

const consumeQuota = async (key, limit, expiresAt) => {
  try {
    await SearchUsage.updateOne(
      { _id: key },
      {
        $setOnInsert: {
          count: 0,
          expiresAt,
        },
      },
      { upsert: true }
    );
  } catch (err) {
    if (err.code !== 11000) throw err;
  }

  const result = await SearchUsage.findOneAndUpdate(
    {
      _id: key,
      count: { $lt: limit },
    },
    {
      $inc: { count: 1 },
    },
    { returnDocument: "after" }
  );

  return Boolean(result);
};

export const reserveSearchQuota = async (userId) => {
  if (!userId) {
    return { allowed: false, reason: "unauthorized" };
  }

  const dailyLimit = readLimit(
    process.env.SEARCH_DAILY_LIMIT, 5, 100
  );

  const monthlyLimit = readLimit(
    process.env.SEARCH_MONTHLY_LIMIT, 900, 900
  );

  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  const month = day.slice(0, 7);

  const nextDay = new Date(Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1
  ));

  const nextMonth = new Date(Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth() + 1,
    1
  ));

  const dailyKey = `user:${userId}:${day}`;
  const globalKey = `global:${month}`;

  const dailyAllowed = await consumeQuota(
    dailyKey, dailyLimit, nextDay
  );

  if (!dailyAllowed) {
    return { allowed: false, reason: "daily_limit" };
  }

  const monthlyAllowed = await consumeQuota(
    globalKey, monthlyLimit, nextMonth
  );

  if (!monthlyAllowed) {
    await SearchUsage.updateOne(
      { _id: dailyKey, count: { $gt: 0 } },
      { $inc: { count: -1 } }
    );

    return { allowed: false, reason: "monthly_limit" };
  }

  return { allowed: true };
};
