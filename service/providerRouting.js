import User from "../model/userSchema.js";
import { CONSENT_PURPOSES } from "../config/privacy.js";
import { getConsentStatus } from "./consentService.js";

const purpose = CONSENT_PURPOSES.AI_PROVIDER_DATA_COLLECTION;
const verifiedContexts = new WeakMap();
export const routingConsentFields = "age consent.purposes consent.revision consent.versions consent.acceptedAt consent.ageConfirmedAt consent.grants consent.providerDataCollection";

// Call with the account loaded by authenticated work or a server-owned background task.
export function createProviderRoutingContext(account, status = getConsentStatus(account)) {
  if (!account?._id || !status.optional[purpose]) return undefined;

  const context = Object.freeze({});
  verifiedContexts.set(context, { userId: account._id, grant: account.consent.grants[purpose] });
  return context;
}

export async function allowsProviderDataCollection(context) {
  const verified = verifiedContexts.get(context);
  if (!verified) return false;

  try {
    const account = await User.findOne({ _id: verified.userId, deletionRequestedAt: { $exists: false } })
      .select(routingConsentFields).lean();
    return getConsentStatus(account).optional[purpose] &&
      verified.grant === account.consent.grants[purpose];
  } catch {
    return false;
  }
}
