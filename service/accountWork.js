import { createProviderRoutingContext, routingConsentFields } from "./providerRouting.js";
import User from "../model/userSchema.js";
import { getConsentStatus } from "./consentService.js";
import { AppError } from "../utils/errors.js";

const active = new Map();

export async function runAccountWork(userId, work) {
  const key = String(userId);
  const operations = active.get(key) || new Set();
  active.set(key, operations);
  let complete;
  const operation = new Promise((resolve) => { complete = resolve; });
  operations.add(operation);
  try {
    const user = await User.findOne({ _id: userId, deletionRequestedAt: { $exists: false } })
      .select(routingConsentFields).lean();
    if (!user) throw new AppError("Account deletion is in progress.", 409, "ACCOUNT_DELETION_PENDING");
    return await work(user);
  } finally {
    complete();
    operations.delete(operation);
    if (!operations.size) active.delete(key);
  }
}

export const trackAccountWork = (handler) => (req, res, next) =>
  runAccountWork(req.user._id, (user) => {
    if (req.consent) {
      req.consent = getConsentStatus(user);
      if (!req.consent.coreAccepted) {
        throw new AppError("Review your privacy choices to continue.", 403, "CONSENT_REQUIRED");
      }
      req.providerRoutingContext = createProviderRoutingContext(user, req.consent);
    }
    return handler(req, res, next);
  });

export async function waitForAccountWork(userId) {
  const operations = active.get(String(userId));
  if (!operations?.size) return;
  let timer;
  try {
    await Promise.race([
      Promise.all(operations),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new AppError(
          "Account deletion is waiting for active requests. Please retry.", 409, "ACCOUNT_DELETION_PENDING"
        )), 8000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
