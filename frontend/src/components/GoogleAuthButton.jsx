import React, { useState, useRef, useEffect } from "react";
import { GoogleLogin, useGoogleOAuth } from "@react-oauth/google";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useAuthStore } from "../store/useAuthStore";
import { useUIStore } from "../store/useUIStore";

export const GoogleAuthButton = ({
  mode = "signin",
  onError,
  disabled = false,
}) => {
  const navigate = useNavigate();
  const { scriptLoadedSuccessfully } = useGoogleOAuth();
  const theme = useUIStore((s) => s.theme);
  const setUser = useAuthStore((s) => s.setUser);
  const addToast = useUIStore((s) => s.addToast);

  const [loading, setLoading] = useState(false);
  const pending = useRef(false);
  const containerRef = useRef(null);
  const [buttonWidth, setButtonWidth] = useState(undefined);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const measure = () => setButtonWidth(Math.min(400, container.clientWidth));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, [scriptLoadedSuccessfully]);

  const handleSuccess = async (response) => {
    if (pending.current || disabled) return;

    onError?.("");

    if (!response?.credential) {
      onError?.("Google authentication failed. Please try again.");
      return;
    }

    pending.current = true;
    setLoading(true);

    try {
      const data = await api.googleLogin(response.credential);

      if (!data.user) {
        throw new Error("Unable to retrieve user account.");
      }

      setUser(data.user);

      addToast({
        title: data.isNewUser
          ? "Account created successfully!"
          : "Welcome back!",
        variant: "success",
      });

      navigate("/", { replace: true });
    } catch (err) {
      onError?.(
        err.message || "Google authentication failed."
      );
    } finally {
      pending.current = false;
      setLoading(false);
    }
  };

  if (!import.meta.env.VITE_GOOGLE_CLIENT_ID || !scriptLoadedSuccessfully) {
    return null;
  }

  return (
    <div className="mt-5 mb-5 space-y-4">
      <div ref={containerRef} className="flex min-w-0 justify-center">
        {loading ? (
          <p
            role="status"
            className="py-3 text-sm text-slate-500"
          >
            Connecting to Google...
          </p>
        ) : disabled ? (
          <p className="py-3 text-sm text-slate-500">
            Please wait...
          </p>
        ) : !buttonWidth ? null : (
          <GoogleLogin
            onSuccess={handleSuccess}
            onError={() =>
              onError?.(
                "Google sign-in could not be completed. Please try again."
              )
            }
            text={
              mode === "signup"
                ? "signup_with"
                : "continue_with"
            }
            theme={theme === "dark" ? "filled_black" : "outline"}
            width={buttonWidth}
            size="large"
            shape="rectangular"
            logo_alignment="left"
            useOneTap={false}
            use_fedcm_for_button={true}
          />
        )}
      </div>
      <div className="flex items-center gap-3">
        <div className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />

        <span className="text-xs text-slate-400">
          or
        </span>

        <div className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
      </div>
    </div>
  );
};

export default GoogleAuthButton;
