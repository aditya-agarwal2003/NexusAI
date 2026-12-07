import { getLocationPreferences } from "./locationPreferences";

export const getClientRuntimeContext = (userId, grant) => {
  let timezone = null;

  try {
    timezone = Intl.DateTimeFormat()
      .resolvedOptions().timeZone || null;
  } catch {
    timezone = null;
  }

  const preferences = getLocationPreferences(userId, grant);

  return {
    timezone,
    location: preferences.enabled === true
      ? {
          enabled: true,
          grant,
          city: preferences.city,
          country: preferences.country,
        }
      : null,
  };
};
