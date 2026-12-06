import { getLocationPreferences } from "./locationPreferences";
import { useAuthStore } from "../store/useAuthStore";

export const getClientRuntimeContext = () => {
  let timezone = null;

  try {
    timezone = Intl.DateTimeFormat()
      .resolvedOptions().timeZone || null;
  } catch {
    timezone = null;
  }

  const user = useAuthStore.getState().user;
  const userId = user?.id || user?._id;
  const preferences = getLocationPreferences(userId);

  return {
    timezone,
    location: preferences.enabled === true
      ? {
          enabled: true,
          city: preferences.city,
          country: preferences.country,
        }
      : null,
  };
};
