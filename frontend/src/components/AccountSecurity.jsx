import React, { useState, useRef } from "react";
import { GoogleLogin } from "@react-oauth/google";
import { ShieldCheck, LockKeyhole } from "lucide-react";
import { api } from "../lib/api";
import { useAuthStore } from "../store/useAuthStore";
import { useUIStore } from "../store/useUIStore";
import { Button } from "./ui/Button";
import { Input } from "./ui/Input";

export const AccountSecurity = () => {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const addToast = useUIStore((s) => s.addToast);

  const [mode, setMode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [challenge, setChallenge] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const pending = useRef(false);

  const googleConnected = Boolean(user?.googleConnected);
  const hasPassword = user?.hasPassword ?? true;
  const googleEnabled = Boolean(
    import.meta.env.VITE_GOOGLE_CLIENT_ID
  );

  const resetForm = () => {
    setMode("");
    setPassword("");
    setConfirmPassword("");
    setChallenge(null);
    setError("");
  };

  const startVerification = async (e) => {
    e.preventDefault();
    setError("");

    if (!password || pending.current) return;

    if (mode === "set-password") {
      const valid =
        password.length >= 8 &&
        password.length <= 30 &&
        /[A-Z]/.test(password) &&
        /[a-z]/.test(password) &&
        /[0-9]/.test(password) &&
        /[~?@.,<>,{}:'!^#()&+-]/.test(password);

      if (!valid) {
        setError("Please enter a valid strong password.");
        return;
      }

      if (password !== confirmPassword) {
        setError("Passwords do not match.");
        return;
      }
    }

    pending.current = true;
    setLoading(true);

    try {
      const data = await api.createAuthChallenge(mode);

      if (!data.nonce) {
        throw new Error("Unable to start verification.");
      }

      setChallenge(data);
    } catch (err) {
      setError(err.message || "Verification failed.");
    } finally {
      pending.current = false;
      setLoading(false);
    }
  };

  const handleGoogleSuccess = async (response) => {
    if (pending.current || !challenge || !mode) return;

    setError("");

    if (
      !response?.credential ||
      Date.now() >= new Date(challenge.expiresAt).getTime()
    ) {
      setChallenge(null);
      setError("Verification expired. Please try again.");
      return;
    }

    pending.current = true;
    setLoading(true);

    try {
      const payload = {
        credential: response.credential,
        password,
      };

      const data =
        mode === "link-google"
          ? await api.linkGoogle(payload)
          : await api.setPassword(payload);

      if (!data.user) {
        throw new Error("Unable to retrieve updated account.");
      }

      setUser(data.user);

      addToast({
        title:
          mode === "link-google"
            ? "Google account connected"
            : "Password configured",
        variant: "success",
      });

      resetForm();
    } catch (err) {
      setChallenge(null);
      setPassword("");
      setConfirmPassword("");
      setError(err.message || "Account verification failed.");
    } finally {
      pending.current = false;
      setLoading(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/40">

      <div className="mb-5 flex items-center gap-2">
        <ShieldCheck className="h-5 w-5 text-slate-500" />
        <h2 className="text-sm font-semibold">
          Account Security
        </h2>
      </div>

      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-medium">
              Google Authentication
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              {googleConnected ? "Connected" : "Not connected"}
            </p>
          </div>

          {googleConnected ? (
            <span className="text-xs font-medium text-emerald-600">
              Connected
            </span>
          ) : (
            <Button
              variant="outline"
              disabled={!googleEnabled || loading || Boolean(mode)}
              onClick={() => {
                resetForm();
                setMode("link-google");
              }}
            >
              Connect Google
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <LockKeyhole className="h-4 w-4 text-slate-500" />
            <div>
              <h3 className="text-sm font-medium">
                Email & Password
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                {hasPassword
                  ? "Password configured"
                  : "No password configured"}
              </p>
            </div>
          </div>

          {hasPassword ? (
            <span className="text-xs font-medium text-emerald-600">
              Active
            </span>
          ) : (
            <Button
              variant="outline"
              disabled={!googleEnabled || loading || Boolean(mode)}
              onClick={() => {
                resetForm();
                setMode("set-password");
              }}
            >
              Set password
            </Button>
          )}
        </div>
      </div>

      {mode && (
        <div className="mt-4 space-y-4 rounded-xl bg-slate-50 p-4 dark:bg-slate-800/50">

          <h3 className="text-sm font-semibold">
            {mode === "link-google"
              ? "Connect your Google account"
              : "Create a NexusAI password"}
          </h3>

          {error && (
            <p role="alert" className="text-xs text-red-600">
              {error}
            </p>
          )}

          {!challenge ? (
            <form
              onSubmit={startVerification}
              className="space-y-3"
            >
              <Input
                type="password"
                aria-label={
                  mode === "link-google"
                    ? "Current password"
                    : "New password"
                }
                autoComplete={
                  mode === "link-google"
                    ? "current-password"
                    : "new-password"
                }
                placeholder={
                  mode === "link-google"
                    ? "Enter current password"
                    : "Enter new password"
                }
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                maxLength={30}
                disabled={loading}
                required
              />

              {mode === "set-password" && (
                <>
                  <Input
                    type="password"
                    aria-label="Confirm password"
                    autoComplete="new-password"
                    placeholder="Confirm new password"
                    value={confirmPassword}
                    onChange={(e) =>
                      setConfirmPassword(e.target.value)
                    }
                    maxLength={30}
                    disabled={loading}
                    required
                  />

                  <p className="text-xs text-slate-500">
                    8-30 characters, uppercase, lowercase,
                    number and special symbol.
                  </p>
                </>
              )}

              <Button type="submit" disabled={loading}>
                {loading ? "Preparing..." : "Verify with Google"}
              </Button>
            </form>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-slate-500">
                Select the Google account associated with
                your NexusAI email address.
                Verification expires in 5 minutes.
              </p>

              {loading ? (
                <p role="status" className="text-sm">
                  Verifying account...
                </p>
              ) : (
                <GoogleLogin
                  key={challenge.nonce}
                  nonce={challenge.nonce}
                  onSuccess={handleGoogleSuccess}
                  onError={() => {
                    setChallenge(null);
                    setError("Google verification failed. Please retry.");
                  }}
                  useOneTap={false}
                  theme="outline"
                  size="large"
                  text="continue_with"
                />
              )}
            </div>
          )}

          <Button
            variant="outline"
            disabled={loading}
            onClick={resetForm}
          >
            Cancel
          </Button>
        </div>
      )}

      <p className="mt-4 text-xs leading-relaxed text-slate-500">
        Connected authentication methods use the same
        NexusAI account, conversations, memory and token quota.
      </p>
    </section>
  );
};

export default AccountSecurity;
