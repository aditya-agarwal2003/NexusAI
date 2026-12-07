const STORAGE_PREFIX = "nexusai:location:v2:";

const emptyPreferences = () => ({
  enabled: false,
  country: "",
  city: "",
});

const cleanText = (value) =>
  typeof value === "string"
    ? value.trim().slice(0, 100)
    : "";

export const getLocationPreferences = (userId, grant) => {
  if (!userId || !grant) return emptyPreferences();

  try {
    const stored = JSON.parse(
      localStorage.getItem(STORAGE_PREFIX + userId) || "null"
    );

    if (stored?.enabled !== true || stored.grant !== grant) {
      return emptyPreferences();
    }

    return {
      enabled: true,
      country: cleanText(stored.country),
      city: cleanText(stored.city),
    };
  } catch {
    return emptyPreferences();
  }
};

export const saveLocationPreferences = (userId, preferences) => {
  if (!userId) return false;

  try {
    if (preferences?.enabled !== true) {
      localStorage.removeItem(STORAGE_PREFIX + userId);
      localStorage.removeItem("nexusai:location:v1:" + userId);
      return true;
    }

    const data = {
      enabled: true,
      grant: preferences.grant,
      country: cleanText(preferences.country),
      city: cleanText(preferences.city),
    };

    localStorage.setItem(
      STORAGE_PREFIX + userId,
      JSON.stringify(data)
    );

    return true;
  } catch {
    return false;
  }
};

export const clearLocationPreferences = (userId) =>
  saveLocationPreferences(userId, { enabled: false });
