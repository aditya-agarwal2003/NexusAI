const STORAGE_PREFIX = "nexusai:search:v1:";
const VALID_MODES = new Set(["auto", "always", "off"]);

const defaultPreferences = () => ({
  mode: "off",
  consent: false,
});

export const getSearchPreferences = (userId) => {
  if (!userId) return defaultPreferences();

  try {
    const saved = JSON.parse(
      localStorage.getItem(STORAGE_PREFIX + userId) || "null"
    );

    if (
      !saved ||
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
      preferences?.consent !== true ||
      !VALID_MODES.has(preferences.mode) ||
      preferences.mode === "off"
    ) {
      localStorage.removeItem(STORAGE_PREFIX + userId);
      return true;
    }

    localStorage.setItem(
      STORAGE_PREFIX + userId,
      JSON.stringify({
        mode: preferences.mode,
        consent: true,
      })
    );

    return true;
  } catch {
    return false;
  }
};
