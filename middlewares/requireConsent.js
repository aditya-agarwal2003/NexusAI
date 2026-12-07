import { getConsentStatus } from "../service/consentService.js";

export function requireConsent(req, res, next) {
  req.consent = getConsentStatus(req.user);
  if (!req.consent.coreAccepted) {
    res.set("Cache-Control", "no-store");
    return res.status(403).json({
      code: req.consent.ageBlocked ? "AGE_INELIGIBLE" : "CONSENT_REQUIRED",
      message: req.consent.ageBlocked ? "This account does not meet the beta age requirement." : "Review and accept the current consent choices to continue.",
    });
  }
  return next();
}
