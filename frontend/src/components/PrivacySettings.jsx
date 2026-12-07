import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { aiPrivacyPermission } from "../lib/aiPrivacyPermission";
import { api } from "../lib/api";
import { PRIVACY_CONTACT } from "../lib/privacyContact";
import { clearLocationPreferences } from "../lib/locationPreferences";
import { clearSearchPreferences } from "../lib/searchPreferences";
import { useConsent } from "../lib/useConsent";
import { useAuthStore } from "../store/useAuthStore";
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";
import { Input } from "./ui/Input";


export function PrivacySettings() {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const navigate = useNavigate();
  const cache = useQueryClient();
  const { data: status, isError } = useConsent();
  const userId = user?.id || user?._id;
  const [name, setName] = useState(user?.name ?? "");
  const [action, setAction] = useState(null);
  const [confirmation, setConfirmation] = useState("");
  const saving = useMutation({
    mutationFn: api.correctProfile,
    onSuccess: ({ user: updated }) => {
      setUser(updated);
      setName(updated.name);
    },
  });
  const exporting = useMutation({
    mutationFn: api.exportPersonalData,
    onSuccess: (file) => {
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = "nexusai-personal-data.json";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
  });
  const broaderRouting = status?.optional[aiPrivacyPermission.id] === true;
  const routing = useMutation({
    mutationFn: () => {
      const choice = { revision: status.revision, purposes: [aiPrivacyPermission.id], versions: status.versions };
      return broaderRouting ? api.withdrawConsent(choice) : api.acceptConsent(choice);
    },
    onSuccess: (next) => cache.setQueryData(["consent", userId], next),
    onError: () => cache.invalidateQueries({ queryKey: ["consent", userId] }),
  });
  const withdrawing = useMutation({
    mutationFn: () => api.withdrawConsent({ revision: status.revision, purposes: status.requiredPurposes }),
    onSuccess: (next) => {
      clearLocationPreferences(userId);
      clearSearchPreferences(userId);
      cache.setQueryData(["consent", userId], next);
      cache.removeQueries({ predicate: (query) => query.queryKey[0] !== "consent" });
      setAction(null);
    },
    onError: () => cache.invalidateQueries({ queryKey: ["consent", userId] }),
  });
  const deleting = useMutation({
    mutationFn: () => api.deleteAccount(confirmation),
    onSuccess: () => {
      clearSearchPreferences(userId);
      clearLocationPreferences(userId);
      setUser(null);
      cache.clear();
      navigate("/signup", { replace: true });
    },
    onError: (error) => {
      if (["ACCOUNT_DELETION_PENDING", "ACCOUNT_DELETION_INCOMPLETE"].includes(error.code)) {
        setUser({ ...user, deletionPending: true });
        cache.removeQueries();
      }
    },
  });
  const busy = deleting.isPending || withdrawing.isPending || routing.isPending;
  const open = (next) => {
    deleting.reset();
    withdrawing.reset();
    setConfirmation("");
    setAction(next);
  };

  return (
    <section id="privacy" className="settings-section space-y-5" aria-labelledby="privacy-heading">
      <div className="space-y-2">
        <h2 id="privacy-heading">Privacy and data management</h2>
        {user?.deletionPending ? (
          <p role="status" className="text-sm">Account deletion is pending. Retry below to complete it.</p>
        ) : (
          <p className="text-sm text-[var(--text-secondary)]">
            Core consent: {status?.coreAccepted ? "Current" : status?.needsReview ? "Needs review" : status ? "Required" : isError ? "Unavailable" : "Loading"}
            {status && <> · Web search {status.optional.web_search ? "allowed" : "off"} · Location {status.optional.location_awareness ? "allowed" : "off"}</>}
          </p>
        )}
        <nav className="flex flex-wrap gap-x-5 gap-y-2 text-sm underline" aria-label="Privacy management">
          {!user?.deletionPending && <Link to="/consent">Manage consent and optional permissions</Link>}
          <Link to="/privacy">Privacy Policy</Link>
          <Link to="/terms">Terms</Link>
        </nav>
      </div>

      {!user?.deletionPending && (
        <>
          <section className="space-y-3 border-t border-[var(--border-color)] pt-4" aria-labelledby="ai-routing-heading">
            <div>
              <h3 id="ai-routing-heading" className="text-sm font-semibold">AI privacy and performance</h3>
              <p className="mt-1 text-sm text-[var(--text-secondary)]" role="status">
                {broaderRouting ? "Broader provider routing allowed" : "Privacy-first routing"}
              </p>
            </div>
            <p id="ai-routing-description" className="text-sm leading-relaxed text-[var(--text-secondary)]">
              {aiPrivacyPermission.description}
            </p>
            {status?.coreAccepted && (
              <Button variant="outline" disabled={busy} aria-describedby="ai-routing-description" onClick={() => routing.mutate()}>
                {broaderRouting ? "Withdraw broader routing permission" : "Allow broader provider routing"}
              </Button>
            )}
            {routing.error && <p role="alert" className="text-sm">{routing.error.message}</p>}
          </section>

          <form className="space-y-2 border-t border-[var(--border-color)] pt-4" onSubmit={(event) => {
            event.preventDefault();
            saving.mutate(name);
          }}>
            <label className="block text-sm font-medium" htmlFor="privacy-name">Display name</label>
            <div className="flex flex-wrap items-center gap-2">
              <Input id="privacy-name" className="max-w-72" value={name} onChange={(event) => setName(event.target.value)} minLength={3} maxLength={100} required />
              <Button type="submit" variant="outline" disabled={saving.isPending || name.trim() === user?.name}>Save name</Button>
            </div>
            {saving.isSuccess && <p role="status" className="text-xs">Display name saved.</p>}
            {saving.error && <p role="alert" className="text-sm">{saving.error.message}</p>}
          </form>

          <div className="space-y-2 border-t border-[var(--border-color)] pt-4">
            <Button variant="outline" onClick={() => exporting.mutate()} disabled={exporting.isPending}>
              {exporting.isPending ? "Preparing download…" : "Download personal data (JSON)"}
            </Button>
            {exporting.error && <p role="alert" className="text-sm">{exporting.error.message}</p>}
          </div>
        </>
      )}

      <p className="break-words text-sm text-[var(--text-secondary)]">
        Privacy and grievance contact <a href={`mailto:${PRIVACY_CONTACT}`} className="underline">{PRIVACY_CONTACT}</a>
      </p>

      <div className="account-actions flex flex-wrap gap-2">
        {status?.coreAccepted && !user?.deletionPending && <Button variant="outline" onClick={() => open("withdraw")}>Withdraw core consent</Button>}
        <Button variant="danger" onClick={() => open("delete")}>{user?.deletionPending ? "Retry account deletion" : "Delete account"}</Button>
      </div>

      <Dialog
        open={Boolean(action)}
        onClose={() => { if (!busy) setAction(null); }}
        title={action === "delete" ? "Permanently delete your account?" : "Withdraw core consent?"}
        description={action === "delete"
          ? "This permanently removes your account and its data from NexusAI’s active records. Copies held by providers or in backups may remain."
          : "This disables the AI workspace and optional permissions. Your existing conversations remain stored."}
      >
        <form className="space-y-4" onSubmit={(event) => {
          event.preventDefault();
          if (action === "delete") deleting.mutate();
          else withdrawing.mutate();
        }}>
          {action === "delete" && (
            <label className="block space-y-2 text-sm">
              <span>Type DELETE to confirm. You must have signed in within the last five minutes.</span>
              <Input autoComplete="off" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} required />
            </label>
          )}
          {(deleting.error || withdrawing.error) && <p role="alert" className="text-sm">{(deleting.error || withdrawing.error).message}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" disabled={busy} onClick={() => setAction(null)}>Cancel</Button>
            <Button type="submit" variant="danger" disabled={busy || (action === "delete" && confirmation !== "DELETE")}>
              {action === "delete" ? "Permanently delete" : "Withdraw consent"}
            </Button>
          </div>
        </form>
      </Dialog>
    </section>
  );
}
