const STORAGE_PREFIX = "nexusai:search:v2:";
const VALID_MODES = new Set(["auto", "always", "off"]);

const defaultPreferences = () => ({
  mode: "off",
  consent: false,
});

export const getSearchPreferences = (userId, grant) => {
  if (!userId || !grant) return defaultPreferences();

  try {
    const saved = JSON.parse(
      localStorage.getItem(STORAGE_PREFIX + userId) || "null"
    );

    if (!saved) return { mode: "auto", consent: true };

    if (
      saved.grant !== grant ||
      !VALID_MODES.has(saved.mode) ||
      saved.mode === "off" ||
      saved.consent !== true
    ) {
      return defaultPreferences();
    }

    return {
      mode: saved.mode,
      consent: true,
    };
  } catch {
    return defaultPreferences();
  }
};

export const saveSearchPreferences = (userId, preferences) => {
  if (!userId) return false;

  try {
    if (
      !preferences?.grant ||
      !VALID_MODES.has(preferences.mode)
    ) {
      localStorage.removeItem(STORAGE_PREFIX + userId);
      return true;
    }

    localStorage.setItem(
      STORAGE_PREFIX + userId,
      JSON.stringify({
        mode: preferences.mode,
        consent: preferences.consent,
        grant: preferences.grant,
      })
    );

    return true;
  } catch {
    return false;
  }
};

export const clearSearchPreferences = (userId) => {
  if (!userId) return false;
  try {
    localStorage.removeItem(STORAGE_PREFIX + userId);
    localStorage.removeItem("nexusai:search:v1:" + userId);
    return true;
  } catch {
    return false;
  }
};
