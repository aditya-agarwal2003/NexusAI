import { PolicyLinks } from "../components/PolicyLinks";
import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Brand } from "../components/Brand";
import { Button } from "../components/ui/Button";
import { Dialog } from "../components/ui/Dialog";
import { aiPrivacyPermission } from "../lib/aiPrivacyPermission";
import { api } from "../lib/api";
import { clearLocationPreferences } from "../lib/locationPreferences";
import { useConsent } from "../lib/useConsent";
import { useAuthStore } from "../store/useAuthStore";

const optionalPurposes = [
  {
    id: "web_search",
    label: "Web search",
    description: "Eligible search queries are sent to Tavily. Relevant searches may include your approximate city or country if location awareness is also enabled.",
  },
  {
    id: "location_awareness",
    label: "Location awareness",
    description: "If you choose to detect your location, device coordinates are sent to Ola Maps. Your approximate city and country are saved in this browser and shared with AI providers on chat requests while location awareness is enabled. Device coordinates are excluded from AI requests.",
  },
  aiPrivacyPermission,
];

function PrivacyLayout({ title, children }) {
  return (
    <div className="auth-shell">
      <header className="auth-masthead"><Link to="/" aria-label="NexusAI home"><Brand /></Link></header>
      <main className="mx-auto w-full max-w-2xl py-8 sm:py-12">
        <h1 className="display-heading mb-5">{title}</h1>
        {children}
      </main>
    </div>
  );
}

const CoreDisclosure = () => (
  <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-[var(--text-secondary)]">
    <li>Account management uses your name, email address, and sign-in details.</li>
    <li>OpenRouter and its underlying model providers process prompts and relevant conversation context to generate replies and maintain conversation memory.</li>
    <li>NexusAI stores chat history and conversation summaries in your account and tracks token usage to apply your quota.</li>
  </ul>
);

function AccountDataDisclosure() {
  const user = useAuthStore((s) => s.user);

  const googleConnected =
    user?.googleConnected ||
    ["google", "both"].includes(user?.authProvider);
  const hasPassword = user?.hasPassword ?? (user?.authProvider !== "google");

  const items = [
    {
      name: "Full name",
      value: user?.name || "Not available",
      purpose: "Account identification and personalization.",
    },
    {
      name: "Email address",
      value: user?.email || "Not available",
      purpose: "Account identification and sign-in.",
    },
    ...(googleConnected ? [
      {
        name: "Google account identifier",
        value: "Connected securely",
        purpose: "Unique identification of your Google account.",
      },
      {
        name: "Email verification status",
        value: user?.emailVerified ? "Verified" : "Not verified",
        purpose: "Confirmation of your email identity.",
      },
    ] : []),
    ...(hasPassword ? [
      {
        name: "NexusAI password",
        value: "Stored as a bcrypt hash",
        purpose: "Authentication using your email and password.",
      },
    ] : []),
  ];

  return (
    <section className="space-y-4 rounded-xl border border-[var(--border-color)] bg-[var(--field)] p-5 sm:p-6">
      <div>
        <h2 className="text-lg font-semibold">
          Account data & permissions
        </h2>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Understand what NexusAI accesses and why.
        </p>
      </div>

      <div className="rounded-lg border border-[var(--border-color)] p-4">
        <p className="text-xs font-medium uppercase tracking-wider text-[var(--text-secondary)]">
          Your connected account
        </p>
        <p className="mt-2 text-base font-semibold break-words">
          {user?.name || "NexusAI User"}
        </p>
        <p className="text-sm break-all text-[var(--text-secondary)]">
          {user?.email}
        </p>
        <p className="mt-2 text-xs font-medium">
          {googleConnected && hasPassword
            ? "Google and password sign-in enabled"
            : googleConnected ? "Google sign-in enabled" : "Email and password account"}
        </p>
      </div>

      <h3 className="text-sm font-semibold">
        Information we use
      </h3>

      <div className="divide-y divide-[var(--border-color)]">
        {items.map((item) => (
          <div key={item.name} className="space-y-1 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium">
                {item.name}
              </span>
              <span className="max-w-full break-all text-xs text-[var(--text-secondary)]">
                {item.value}
              </span>
            </div>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              {item.purpose}
            </p>
          </div>
        ))}
      </div>

      {googleConnected && (
        <div className="border-t border-[var(--border-color)] pt-4">
          <h3 className="text-sm font-semibold">
            Google data outside this connection
          </h3>
          <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {[
              "Google account password",
              "Gmail messages",
              "Google Drive files",
              "Google Contacts",
              "Google Photos",
              "Google Calendar",
            ].map((item) => (
              <li key={item} className="rounded-md border border-[var(--border-color)] px-3 py-2 text-xs">{item}</li>
            ))}
          </ul>
          <p className="mt-3 text-xs leading-relaxed text-[var(--text-secondary)]">
            NexusAI requests Google identity information for sign-in and account linking. It does not request access to the items above.
          </p>
        </div>
      )}
    </section>
  );
}

export function ConsentPage() {
  const navigate = useNavigate();
  const cache = useQueryClient();
  const userId = useAuthStore((s) => s.user?.id || s.user?._id);
  const logout = useAuthStore((s) => s.logout);
  const { data: status, isError, refetch } = useConsent();
  const [confirm, setConfirm] = useState(null);

  const update = useMutation({
    mutationFn: ({ withdraw, purposes, ageConfirmed }) => {
      const payload = { purposes, ageConfirmed, revision: status.revision, versions: status.versions };
      return withdraw ? api.withdrawConsent(payload) : api.acceptConsent(payload);
    },
    onSuccess: (next, { withdraw }) => {
      if (!next.optional.location_awareness) clearLocationPreferences(userId);
      cache.setQueryData(["consent", userId], next);
      if (!withdraw && status && !status.coreAccepted && next.coreAccepted) navigate("/", { replace: true });
    },
    onError: (error) => {
      if (error.code === "CONSENT_CHANGED") refetch();
    },
  });

  const leave = async () => {
    try {
      await logout();
    } finally {
      cache.clear();
      navigate("/login", { replace: true });
    }
  };

  const exit = useMutation({ mutationFn: leave });

  const busy = update.isPending || exit.isPending;

  return (
    <PrivacyLayout title={status?.coreAccepted ? "Privacy and consent" : "Review your privacy choices"}>
      <div className="space-y-6">
        <PolicyLinks />
        {status && (
          <p className="text-xs text-[var(--text-secondary)]">
            Privacy Policy {status.versions.privacyPolicy} · Terms {status.versions.terms} · Consent {status.versions.consent}
          </p>
        )}

        {!status ? (
          isError ? <Button variant="outline" onClick={() => refetch()}>Retry loading consent</Button> : <p role="status">Loading your choices…</p>
        ) : (
          <div key={status.revision + JSON.stringify(status.versions)}>
            <form className="space-y-6" onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              if (form.get("core") !== "on" || form.get("age") !== "on") return;
              update.mutate({
                purposes: [...status.requiredPurposes, ...form.getAll("optional")],
                ageConfirmed: true,
              });
            }}>
              <section className="settings-section space-y-3">
                <AccountDataDisclosure />
                <h2>Core service</h2>
                <CoreDisclosure />
                {status.needsReview && <p role="alert">Your consent record needs review. Visit Settings for the privacy contact.</p>}
                {status.ageBlocked && <p role="alert">This account does not meet the {status.versions.minimumAge}+ beta age requirement.</p>}
                {!status.coreAccepted && !status.ageBlocked && !status.needsReview && (
                  <div className="space-y-3 pt-2 text-sm">
                    <label className="flex items-start gap-3"><input className="mt-1" type="checkbox" name="core" required /> <span>I have read the Privacy Policy. I accept the Terms of Service and agree to the core processing described above.</span></label>
                    <label className="flex items-start gap-3"><input className="mt-1" type="checkbox" name="age" required /> <span>I confirm that I am {status.versions.minimumAge} or older. This is my own declaration.</span></label>
                  </div>
                )}
              </section>
              {!status.ageBlocked && !status.needsReview && (
                <fieldset disabled={busy} className="space-y-3">
                  <legend className="text-lg font-semibold">Optional permissions</legend>
                  {optionalPurposes.map((item) => (
                    <div key={item.id} className="rounded-lg border border-[var(--border-color)] bg-[var(--field)] p-4">
                      {status.coreAccepted ? (
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <span className="text-sm font-semibold">{item.label} · {status.optional[item.id] ? "Allowed" : "Off"}</span>
                          <Button variant="outline" onClick={() => update.mutate({ purposes: [item.id], withdraw: Boolean(status.optional[item.id]) })}>
                            {status.optional[item.id] ? "Withdraw" : "Allow"} {item.label.toLowerCase()}
                          </Button>
                        </div>
                      ) : (
                        <label className="flex items-center gap-3 text-sm font-semibold">
                          <input type="checkbox" name="optional" value={item.id} aria-describedby={item.id} /> {item.label}
                        </label>
                      )}
                      <p id={item.id} className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">{item.description}</p>
                    </div>
                  ))}
                </fieldset>
              )}
              {!status.coreAccepted && !status.ageBlocked && !status.needsReview && <Button size="lg" type="submit" disabled={busy}>Save choices and continue</Button>}
            </form>
          </div>
        )}
        {(update.error || exit.error) && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{(update.error || exit.error).message}</p>}
        <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border-color)] pt-5">
          {status?.coreAccepted ? (
            <>
              <Link className="mr-1 text-sm font-medium underline" to="/">Back to workspace</Link>
              <Button variant="outline" disabled={busy} onClick={() => setConfirm("withdraw")}>Withdraw core consent</Button>
            </>
          ) : (
            <Button variant="outline" disabled={busy} onClick={() => exit.mutate()}>Decline and sign out</Button>
          )}
          <Button variant="ghost" disabled={busy} onClick={() => exit.mutate()}>Sign out</Button>
          <Link to="/settings#privacy" className="text-sm underline">Manage account data</Link>
        </div>
      </div>
      <Dialog
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        title="Withdraw core consent?"
        description="AI features and optional permissions will be disabled. Your existing chats remain stored."
      >
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setConfirm(null)}>Cancel</Button>
          <Button variant="danger" disabled={busy} onClick={() => {
            update.mutate({ withdraw: true, purposes: status.requiredPurposes });
            setConfirm(null);
          }}>Withdraw consent</Button>
        </div>
      </Dialog>
    </PrivacyLayout>
  );
}
