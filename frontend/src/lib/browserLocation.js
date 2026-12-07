import { api } from "./api";

export const detectBrowserLocation = async (grant) => {
  if (!navigator.geolocation) {
    throw new Error("Location detection is not supported by this browser.");
  }

  if (!window.isSecureContext) {
    throw new Error("Location detection requires HTTPS or localhost.");
  }

  const position = await new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      resolve,
      (error) => {
        const messages = {
          1: "Location permission denied. You can enter your city manually.",
          2: "Your location is currently unavailable.",
          3: "Location detection timed out. Please try again.",
        };

        reject(
          new Error(messages[error.code] || "Location detection failed.")
        );
      },
      {
        enableHighAccuracy: false,
        timeout: 10000,
        maximumAge: 300000,
      }
    );
  });

  const result = await api.reverseGeocode({
    latitude: position.coords.latitude,
    longitude: position.coords.longitude,
    grant,
  });

  if (result?.status !== "success" || !result.location) {
    throw new Error("Unable to identify your city. Please enter it manually.");
  }

  return {
    city: result.location.city || "",
    state: result.location.state || "",
    country: result.location.country || "",
    source: "browser_geolocation",
  };
};
