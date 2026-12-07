import { Link } from "react-router-dom";
import React, { useState } from "react";
import { MapPin, LocateFixed, Clock } from "lucide-react";
import { Button } from "./ui/Button";
import { detectBrowserLocation } from "../lib/browserLocation";
import {
  getLocationPreferences,
  saveLocationPreferences,
  clearLocationPreferences,
} from "../lib/locationPreferences";
import { getClientRuntimeContext } from "../lib/runtimeContext";

export default function LocationSettings({ userId, grant }) {
  const [location, setLocation] = useState(
    () => getLocationPreferences(userId, grant)
  );
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  const timezone = getClientRuntimeContext().timezone;

  const save = (data) => {
    if (!userId || !grant || !saveLocationPreferences(userId, { ...data, grant })) {
      setMessage("Unable to save location preferences.");
      return;
    }

    setLocation(data);
    setMessage("Location preferences saved.");
  };

  const detect = async () => {
    const consent = window.confirm(
      "Allow NexusAI to access your device location and send coordinates to Ola Maps to identify your city and country?"
    );

    if (!consent) return;

    setLoading(true);
    setMessage("");

    try {
      const result = await detectBrowserLocation(grant);

      save({
        enabled: true,
        city: result.city,
        country: result.country,
      });
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  };

  const disable = () => {
    if (!clearLocationPreferences(userId)) {
      setMessage("Unable to clear location preferences.");
      return;
    }

    setLocation({
      enabled: false,
      city: "",
      country: "",
    });

    setMessage("Location awareness disabled.");
  };

  const inputClass =
    "w-full rounded-lg border border-slate-200 bg-transparent px-3 py-2 text-sm dark:border-slate-700";

  return (
    <section className="settings-section space-y-4">
      <div className="flex items-center gap-3">
        <MapPin className="h-5 w-5 text-[var(--accent)]" />
        <div>
          <h2 className="text-sm font-semibold">
            Location & Privacy
          </h2>
          <p className="text-xs text-slate-500">
            Manage location-aware AI responses.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 text-sm">
        <Clock className="h-4 w-4 text-slate-500" />
        <span>{timezone || "UTC"}</span>
      </div>

      <p className="text-xs text-slate-500">
        Location awareness: {location.enabled ? "Enabled" : "Disabled"}
      </p>

      {!grant && <Link to="/consent" className="block text-sm underline">Manage location permission</Link>}

      <Button
        variant="outline"
        onClick={detect}
        disabled={loading || !userId || !grant}
      >
        <LocateFixed className="h-4 w-4" />
        {loading ? "Detecting location..." : "Detect my location"}
      </Button>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-xs">
          <span>Country</span>
          <input
            className={inputClass}
            value={location.country}
            disabled={loading || !grant}
            maxLength={100}
            placeholder="India"
            onChange={(e) =>
              setLocation((prev) => ({
                ...prev,
                country: e.target.value,
              }))
            }
          />
        </label>

        <label className="space-y-1 text-xs">
          <span>City</span>
          <input
            className={inputClass}
            value={location.city}
            disabled={loading || !grant}
            maxLength={100}
            placeholder="New Delhi"
            onChange={(e) =>
              setLocation((prev) => ({
                ...prev,
                city: e.target.value,
              }))
            }
          />
        </label>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          disabled={loading || !userId || !grant || !location.country.trim()}
          onClick={() =>
            save({
              enabled: true,
              country: location.country.trim(),
              city: location.city.trim(),
            })
          }
        >
          Save location
        </Button>

        <Button
          variant="outline"
          disabled={loading || !userId}
          onClick={disable}
        >
          Clear saved location on this browser
        </Button>
      </div>

      {message && (
        <p role="status" className="text-xs text-slate-500">
          {message}
        </p>
      )}

      <p className="text-xs text-slate-500">
        Location awareness is optional. Ola Maps processes coordinates
        during detection. Your city and country are saved in this browser
        for your account. When enabled, approximate location may be shared
        with AI providers and relevant web searches. You can withdraw location permission in your privacy settings. Previously generated chat messages
        may still contain location information.
      </p>
    </section>
  );
}
