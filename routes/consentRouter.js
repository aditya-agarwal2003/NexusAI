import { trackAccountWork } from "../service/accountWork.js";
import express from "express";
import { randomUUID } from "node:crypto";
import authUserMiddleware from "../middlewares/authUserMiddleware.js";
import User from "../model/userSchema.js";
import { REQUIRED_CONSENT_PURPOSES, OPTIONAL_CONSENT_PURPOSES, CONSENT_PURPOSES } from "../config/privacy.js";
import { currentVersions, getConsentStatus, matchesVersions, isMalformedConsent } from "../service/consentService.js";

const providerPurpose = CONSENT_PURPOSES.AI_PROVIDER_DATA_COLLECTION;
const router = express.Router();
const allPurposes = [...REQUIRED_CONSENT_PURPOSES, ...OPTIONAL_CONSENT_PURPOSES];

router.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
}, authUserMiddleware);

router.get("/", (req, res) => res.json(getConsentStatus(req.user)));

const conflict = (res) => res.status(409).json({
  code: "CONSENT_CHANGED",
  message: "Consent choices or policy versions changed. Review the current choices and try again.",
});

function changeConsent(action) {
  return async (req, res) => {
    const { purposes, revision, versions, ageConfirmed } = req.body || {};
    if (!req.is("application/json") || !Number.isSafeInteger(revision) || revision < 0 ||
      !Array.isArray(purposes) || purposes.length === 0 || purposes.length > allPurposes.length ||
      new Set(purposes).size !== purposes.length || !purposes.every((purpose) => allPurposes.includes(purpose))) {
      return res.status(400).json({ code: "INVALID_CONSENT", message: "Supply a revision and valid consent purposes." });
    }

    if (isMalformedConsent(req.user.consent)) {
      return res.status(409).json({ code: "CONSENT_RECORD_INVALID", message: "Your consent record needs review. Contact the privacy team." });
    }

    const status = getConsentStatus(req.user);
    const accepting = action === "accepted";
    const acceptsProviderRouting = accepting && purposes.includes(providerPurpose);
    if (revision !== status.revision || (accepting && !matchesVersions(versions)) ||
      (acceptsProviderRouting && versions?.aiProviderDataCollection !== currentVersions.aiProviderDataCollection)) {
      return conflict(res);
    }

    const record = req.user.consent;
    if (accepting && status.ageBlocked) {
      return res.status(403).json({ code: "AGE_INELIGIBLE", message: "This account does not meet the beta age requirement." });
    }

    const renewing = accepting && !status.coreAccepted;
    if (renewing && (ageConfirmed !== true || !REQUIRED_CONSENT_PURPOSES.every((purpose) => purposes.includes(purpose)))) {
      return res.status(400).json({
        code: "CORE_CONFIRMATION_REQUIRED",
        message: "Explicitly confirm your age and accept all required purposes.",
      });
    }

    const previous = renewing ? [] : record?.purposes ?? [];
    // Withdrawing any required purpose ends the service grant and its optional grants.
    const scope = !accepting && purposes.some((purpose) => REQUIRED_CONSENT_PURPOSES.includes(purpose))
      ? allPurposes
      : purposes;
    const changed = scope.filter((purpose) => {
      if (acceptsProviderRouting && purpose === providerPurpose) return !status.optional[providerPurpose] || renewing;
      return accepting !== previous.includes(purpose);
    });
    if (!changed.length) return res.json(status);

    const now = new Date();
    const nextPurposes = accepting ? [...new Set([...previous, ...changed])] : previous.filter((purpose) => !changed.includes(purpose));
    const grants = Object.fromEntries(OPTIONAL_CONSENT_PURPOSES.map((purpose) => [
      purpose,
      nextPurposes.includes(purpose) ? (changed.includes(purpose) ? randomUUID() : record?.grants?.[purpose]) : null,
    ]));
    const acceptedProviderRouting = acceptsProviderRouting && changed.includes(providerPurpose);
    const providerConsent = acceptedProviderRouting
      ? { version: currentVersions.aiProviderDataCollection, acceptedAt: now }
      : nextPurposes.includes(providerPurpose) ? record?.providerDataCollection : null;
    const stateVersions = renewing ? currentVersions : record.versions;
    const eventVersions = changed.includes(providerPurpose)
      ? { ...stateVersions, aiProviderDataCollection: accepting ? currentVersions.aiProviderDataCollection : record.providerDataCollection?.version }
      : stateVersions;
    const updated = await User.findOneAndUpdate(
      { _id: req.user._id, deletionRequestedAt: { $exists: false }, "consent.revision": revision || { $exists: false } },
      {
        $set: {
          "consent.revision": revision + 1,
          "consent.versions": stateVersions,
          "consent.providerDataCollection": providerConsent ?? null,
          "consent.purposes": nextPurposes,
          "consent.grants": grants,
          "consent.acceptedAt": renewing ? now : record.acceptedAt,
          "consent.ageConfirmedAt": renewing ? now : record.ageConfirmedAt,
        },
        $push: {
          "consent.history": {
            action, purposes: changed, versions: eventVersions, at: now,
            ...(renewing ? { ageConfirmed: true } : {}),
          },
        },
      },
      { returnDocument: "after", runValidators: true }
    ).select("-password -consent.history");

    return updated ? res.json(getConsentStatus(updated)) : conflict(res);
  };
}

router.post("/accept", trackAccountWork(changeConsent("accepted")));
router.post("/withdraw", trackAccountWork(changeConsent("withdrawn")));

export default router;
