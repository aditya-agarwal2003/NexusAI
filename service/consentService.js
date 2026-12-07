import {
  PRIVACY_POLICY_VERSION, TERMS_VERSION, CONSENT_VERSION, MINIMUM_USER_AGE, AI_PROVIDER_DATA_COLLECTION_CONSENT_VERSION,
  REQUIRED_CONSENT_PURPOSES, OPTIONAL_CONSENT_PURPOSES, CONSENT_PURPOSES,
} from "../config/privacy.js";
import { normalizeLocation } from "../utils/runtimeContext.js";

const coreVersions = Object.freeze({
  privacyPolicy: PRIVACY_POLICY_VERSION,
  terms: TERMS_VERSION,
  consent: CONSENT_VERSION,
  minimumAge: MINIMUM_USER_AGE,
});

export const currentVersions = Object.freeze({
  ...coreVersions,
  aiProviderDataCollection: AI_PROVIDER_DATA_COLLECTION_CONSENT_VERSION,
});

export const matchesVersions = (versions) =>
  Object.entries(coreVersions).every(([key, value]) => versions?.[key] === value);

const providerPurpose = CONSENT_PURPOSES.AI_PROVIDER_DATA_COLLECTION;

const allPurposes = new Set([...REQUIRED_CONSENT_PURPOSES, ...OPTIONAL_CONSENT_PURPOSES]);
const validDate = (value) => value instanceof Date && Number.isFinite(value.getTime());
const validGrant = (value) => typeof value === "string" &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);

export function isMalformedConsent(record) {
  if (record === undefined) return false;
  return !record || !Number.isSafeInteger(record.revision) || record.revision < 1 ||
    !validDate(record.acceptedAt) || !validDate(record.ageConfirmedAt) ||
    !Array.isArray(record.purposes) || record.purposes.length !== new Set(record.purposes).size ||
    !record.purposes.every((purpose) => allPurposes.has(purpose)) ||
    !["privacyPolicy", "terms", "consent"].every((key) => typeof record.versions?.[key] === "string") ||
    !Number.isSafeInteger(record.versions?.minimumAge) ||
    OPTIONAL_CONSENT_PURPOSES.some((purpose) =>
      purpose !== providerPurpose && record.purposes.includes(purpose) && !validGrant(record.grants?.[purpose]));
}

export const isKnownUnderage = (user) =>
  Number.isFinite(user?.age) && user.age < MINIMUM_USER_AGE;

function hasCurrentProviderConsent(record, now = Date.now()) {
  const permission = record.providerDataCollection;
  return record.purposes.includes(providerPurpose) &&
    validGrant(record.grants?.[providerPurpose]) &&
    permission?.version === currentVersions.aiProviderDataCollection &&
    validDate(permission.acceptedAt) &&
    permission.acceptedAt >= record.acceptedAt && permission.acceptedAt.getTime() <= now &&
    (permission.expiresAt === undefined || (validDate(permission.expiresAt) && permission.expiresAt.getTime() > now));
}

export function getConsentStatus(user) {
  const record = user?.consent;
  const ageBlocked = isKnownUnderage(user);
  const needsReview = isMalformedConsent(record);
  const coreAccepted = Boolean(
    !ageBlocked && record && !needsReview &&
    matchesVersions(record.versions) &&
    REQUIRED_CONSENT_PURPOSES.every((purpose) => record.purposes.includes(purpose))
  );

  return {
    versions: currentVersions,
    revision: needsReview ? null : record?.revision ?? 0,
    ageBlocked,
    coreAccepted,
    requiredPurposes: REQUIRED_CONSENT_PURPOSES,
    optional: Object.fromEntries(OPTIONAL_CONSENT_PURPOSES.map((purpose) => [
      purpose,
      purpose === providerPurpose
        ? coreAccepted && hasCurrentProviderConsent(record)
        : coreAccepted && record.purposes.includes(purpose) ? record.grants?.[purpose] ?? null : null,
    ])),
    acceptedAt: coreAccepted ? record.acceptedAt : null,
    ...(needsReview ? { needsReview: true } : {}),
  };
}

export function getConsentedLocation(req) {
  const submitted = req.body?.runtimeContext?.location;
  const grant = req.consent.optional[CONSENT_PURPOSES.LOCATION];
  if (!grant || submitted?.grant !== grant) return null;

  const location = normalizeLocation(submitted);
  return location ? { enabled: true, ...location } : null;
}

export function hasConsentedSearch(req) {
  const grant = req.consent.optional[CONSENT_PURPOSES.WEB_SEARCH];
  return Boolean(grant && req.body?.searchGrant === grant);
}
