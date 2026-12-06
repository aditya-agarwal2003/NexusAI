import { randomUUID } from "node:crypto";

const cleanText = (value) =>
  typeof value === "string"
    ? value.trim().slice(0, 100)
    : "";

export const reverseGeocode = async ({
  latitude,
  longitude,
} = {}) => {
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return { status: "invalid_coordinates" };
  }

  const key = process.env.OLA_MAPS_API_KEY?.trim();

  if (!key) {
    return { status: "not_configured" };
  }

  const url = new URL(
    "https://api.olamaps.io/places/v1/reverse-geocode"
  );

  url.searchParams.set("latlng", `${latitude},${longitude}`);
  url.searchParams.set("api_key", key);

  try {
    const response = await fetch(url, {
      headers: {
        "X-Request-Id": randomUUID(),
      },
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      return {
        status: "provider_error",
        httpStatus: response.status,
      };
    }

    const data = await response.json();

    if (
      data.status !== "ok" ||
      !Array.isArray(data.results) ||
      !data.results.length
    ) {
      return { status: "location_unavailable" };
    }

    const components = data.results[0]?.address_components;

    if (!Array.isArray(components)) {
      return { status: "location_unavailable" };
    }

    const getComponent = (type) => {
      const component = components.find(
        (item) =>
          Array.isArray(item?.types) &&
          item.types.includes(type)
      );

      return cleanText(
        component?.long_name || component?.short_name
      );
    };

    const country = getComponent("country");
    const state = getComponent("administrative_area_level_1");
    const city = getComponent("locality") ||
      getComponent("administrative_area_level_2");

    if (!country && !city) {
      return { status: "location_unavailable" };
    }

    return {
      status: "success",
      source: "ola_maps",
      location: {
        city,
        state,
        country,
      },
    };
  } catch (error) {
    return {
      status: error.name === "TimeoutError"
        ? "timeout"
        : "failed",
    };
  }
};
