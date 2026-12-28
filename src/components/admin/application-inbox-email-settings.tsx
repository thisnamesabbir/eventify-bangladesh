"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, LoaderCircle, Mail, ShieldCheck } from "lucide-react";

type Settings = {
  official_notification_email: string;
  sender_name: string;
  provider: string;
  applicant_notifications_enabled: boolean;
  admin_notifications_enabled: boolean;
  updated_at: string;
};

export function ApplicationInboxEmailSettings() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [providerConfigured, setProviderConfigured] = useState(false);
  const [serviceRoleConfigured, setServiceRoleConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    void fetch("/api/admin/application-inbox/settings", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as { settings?: Settings; providerConfigured?: boolean; serviceRoleConfigured?: boolean; error?: string };
        if (!response.ok) throw new Error(result.error ?? "Could not load email settings.");
        if (!active) return;
        setSettings(result.settings ?? null);
        setProviderConfigured(result.providerConfigured === true);
        setServiceRoleConfigured(result.serviceRoleConfigured === true);
      })
      .catch((loadError: unknown) => setError(loadError instanceof Error ? loadError.message : "Could not load email settings."))
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/admin/application-inbox/settings", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          official_notification_email: String(data.get("official_notification_email") ?? ""),
          sender_name: String(data.get("sender_name") ?? ""),
          applicant_notifications_enabled: data.get("applicant_notifications_enabled") === "on",
          admin_notifications_enabled: data.get("admin_notifications_enabled") === "on",
        }),
      });
      const result = await response.json() as { settings?: Settings; error?: string };
      if (!response.ok || !result.settings) throw new Error(result.error ?? "Could not save email settings.");
      setSettings(result.settings);
      setNotice("Email preferences saved.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save email settings.");
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <div className="flex min-h-64 items-center justify-center text-sm text-[var(--muted)]"><LoaderCircle size={18} className="mr-2 animate-spin" />Loading email settings…</div>;
  if (!settings) return <p role="alert" className="border border-rose-500/30 bg-rose-500/5 p-4 text-sm text-rose-700 dark:text-rose-300">{error || "Email settings are unavailable."}</p>;

  return <div className="mx-auto max-w-3xl space-y-6">
    <header className="border-b border-[var(--line)] pb-5">
      <Link href="/admin/application-inbox" className="mb-4 inline-flex items-center gap-2 text-xs text-[var(--muted)] hover:text-[var(--foreground)]"><ArrowLeft size={14} /> Back to application inbox</Link>
      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">Application delivery</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">Email settings</h1>
      <p className="mt-2 text-sm leading-6 text-[var(--muted)]">Choose the official notification address and message preferences. Applications are stored in Supabase regardless of email availability.</p>
    </header>

    <div className="grid gap-3 sm:grid-cols-2">
      <StatusCard title="Resend provider" ready={providerConfigured} detail={providerConfigured ? "Server-side API credentials and sender are configured." : "Set RESEND_API_KEY and EMAIL_FROM in the server environment."} />
      <StatusCard title="Private delivery tracking" ready={serviceRoleConfigured} detail={serviceRoleConfigured ? "Server-side service credentials are present; never sent to the browser." : "Set SUPABASE_SERVICE_ROLE_KEY server-side to deliver and persist submission statuses."} />
    </div>

    <form onSubmit={save} className="space-y-5 border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-7">
      <div>
        <label htmlFor="official_notification_email" className="text-xs font-semibold">Official Notification Email</label>
        <p className="mt-1 text-[11px] leading-5 text-[var(--muted)]">New submission alerts are sent here. Use an inbox your review team monitors.</p>
        <input id="official_notification_email" name="official_notification_email" type="email" maxLength={320} value={settings.official_notification_email} onChange={(event) => setSettings({ ...settings, official_notification_email: event.target.value })} placeholder="applications@eventify.example" className="mt-2 min-h-11 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-sm outline-none focus:border-[var(--accent)]" />
      </div>
      <div>
        <label htmlFor="sender_name" className="text-xs font-semibold">Sender Name</label>
        <input id="sender_name" name="sender_name" required minLength={2} maxLength={120} value={settings.sender_name} onChange={(event) => setSettings({ ...settings, sender_name: event.target.value })} className="mt-2 min-h-11 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-sm outline-none focus:border-[var(--accent)]" />
      </div>
      <div className="border-y border-[var(--line)] py-4">
        <p className="text-xs font-semibold">Email Notification Preferences</p>
        <div className="mt-3 space-y-3">
          <label className="flex items-start gap-3 text-xs"><input type="checkbox" name="applicant_notifications_enabled" checked={settings.applicant_notifications_enabled} onChange={(event) => setSettings({ ...settings, applicant_notifications_enabled: event.target.checked })} className="mt-0.5" /><span><span className="font-medium">Applicant confirmation</span><span className="mt-1 block text-[11px] leading-5 text-[var(--muted)]">Send a reference and confirmation after their application is saved.</span></span></label>
          <label className="flex items-start gap-3 text-xs"><input type="checkbox" name="admin_notifications_enabled" checked={settings.admin_notifications_enabled} onChange={(event) => setSettings({ ...settings, admin_notifications_enabled: event.target.checked })} className="mt-0.5" /><span><span className="font-medium">Admin notification</span><span className="mt-1 block text-[11px] leading-5 text-[var(--muted)]">Notify the official address when a website submission arrives.</span></span></label>
        </div>
      </div>
      <div className="border border-amber-500/25 bg-amber-500/5 p-4">
        <div className="flex gap-3"><ShieldCheck size={16} className="mt-0.5 shrink-0 text-amber-700 dark:text-amber-300" /><div><p className="text-xs font-semibold">Provider secrets stay server-side</p><p className="mt-1 text-[11px] leading-5 text-[var(--muted)]">The provider is Resend. Configure its API key and verified sender through deployment environment variables; this admin page never reads or returns the API key.</p></div></div>
      </div>
      {error ? <p role="alert" className="text-xs text-rose-700 dark:text-rose-300">{error}</p> : null}
      {notice ? <p role="status" className="inline-flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300"><CheckCircle2 size={14} />{notice}</p> : null}
      <button type="submit" disabled={busy} className="inline-flex min-h-11 items-center gap-2 bg-[var(--foreground)] px-5 text-xs font-semibold text-[var(--background)] disabled:opacity-60">{busy ? <LoaderCircle size={14} className="animate-spin" /> : <Mail size={14} />}Save email settings</button>
    </form>
  </div>;
}

function StatusCard({ title, ready, detail }: { title: string; ready: boolean; detail: string }) {
  return <section className="border border-[var(--line)] bg-[var(--surface)] p-4">
    <p className="flex items-center gap-2 text-xs font-semibold"><span className={`size-2 rounded-full ${ready ? "bg-emerald-500" : "bg-amber-500"}`} />{title}</p>
    <p className="mt-2 text-[11px] leading-5 text-[var(--muted)]">{detail}</p>
  </section>;
}
