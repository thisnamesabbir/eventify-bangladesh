"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { Check, ChevronLeft, ChevronRight, Pencil, Plus, RefreshCw, Search, Trash2, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { getSupabaseConfig } from "@/lib/supabase/config";

type FieldKind = "text" | "textarea" | "url" | "email" | "number" | "date" | "datetime-local" | "boolean" | "json" | "select";
type Field = { key: string; label: string; kind?: FieldKind; required?: boolean; options?: string[]; wide?: boolean; max?: number };
type Module = {
  key: string;
  title: string;
  table: string;
  id: string;
  secondaryId?: string;
  sort: string;
  create?: boolean;
  fields: Field[];
  columns: string[];
};

const modules: Module[] = [
  { key: "homepage", title: "Homepage sections", table: "homepage_sections", id: "id", sort: "position", fields: [
    { key: "section_key", label: "Section key", required: true }, { key: "title", label: "Heading", required: true },
    { key: "description", label: "Description", kind: "textarea", wide: true }, { key: "image_url", label: "Image URL", kind: "url" },
    { key: "cta_label", label: "Button label" }, { key: "cta_href", label: "Button link" },
    { key: "content", label: "Structured content (JSON)", kind: "json", wide: true },
    { key: "position", label: "Order", kind: "number" }, { key: "enabled", label: "Enabled", kind: "boolean" },
    { key: "is_published", label: "Published", kind: "boolean" },
  ], columns: ["title", "section_key", "position", "enabled", "is_published"] },
  { key: "pages", title: "Public pages & SEO", table: "site_pages", id: "id", sort: "updated_at", fields: [
    { key: "slug", label: "Page slug", required: true }, { key: "title", label: "Page title", required: true },
    { key: "summary", label: "Summary", kind: "textarea", wide: true }, { key: "body", label: "Page content", kind: "textarea", wide: true },
    { key: "hero_image_url", label: "Hero image URL", kind: "url" }, { key: "seo_title", label: "SEO title" },
    { key: "meta_description", label: "Meta description", kind: "textarea", wide: true },
    { key: "position", label: "Order", kind: "number" }, { key: "is_published", label: "Published", kind: "boolean" },
  ], columns: ["title", "slug", "is_published", "updated_at"] },
  { key: "website", title: "Website settings", table: "website_settings", id: "id", sort: "updated_at", create: false, fields: [
    { key: "seo_title", label: "SEO title" }, { key: "meta_description", label: "Meta description", kind: "textarea", wide: true },
    { key: "footer_text", label: "Footer information", kind: "textarea", wide: true },
    { key: "cookie_notice", label: "Cookie notice", kind: "textarea", wide: true },
    { key: "privacy_page_id", label: "Privacy page ID" }, { key: "terms_page_id", label: "Terms page ID" },
  ], columns: ["seo_title", "updated_at"] },
  { key: "values", title: "About · Core values", table: "organization_values", id: "id", sort: "position", fields: [
    { key: "title", label: "Value", required: true }, { key: "body", label: "Description", kind: "textarea", required: true, wide: true },
    { key: "position", label: "Order", kind: "number" }, { key: "is_published", label: "Published", kind: "boolean" },
  ], columns: ["title", "position", "is_published"] },
  { key: "leadership", title: "About · Leadership", table: "leadership_profiles", id: "id", sort: "position", fields: [
    { key: "name", label: "Name", required: true }, { key: "title", label: "Role", required: true },
    { key: "biography", label: "Biography", kind: "textarea", wide: true }, { key: "image_url", label: "Image URL", kind: "url" },
    { key: "position", label: "Order", kind: "number" }, { key: "is_published", label: "Published", kind: "boolean" },
  ], columns: ["name", "title", "position", "is_published"] },
  { key: "milestones", title: "About · Milestones", table: "organization_milestones", id: "id", sort: "position", fields: [
    { key: "title", label: "Milestone", required: true }, { key: "description", label: "Description", kind: "textarea", wide: true },
    { key: "occurred_on", label: "Date", kind: "date" }, { key: "position", label: "Order", kind: "number" },
    { key: "is_published", label: "Published", kind: "boolean" },
  ], columns: ["title", "occurred_on", "position", "is_published"] },
  { key: "opportunities", title: "Opportunities", table: "opportunities", id: "id", sort: "created_at", fields: [
    { key: "title", label: "Title", required: true }, { key: "slug", label: "Slug", required: true },
    { key: "category_id", label: "Category ID" }, { key: "opportunity_type", label: "Type", kind: "select", options: ["scholarship", "internship", "competition", "mentorship", "grant", "volunteer", "other"] },
    { key: "summary", label: "Summary", kind: "textarea", required: true, wide: true },
    { key: "description", label: "Description", kind: "textarea", wide: true }, { key: "requirements", label: "Requirements", kind: "textarea", wide: true },
    { key: "application_url", label: "Application URL", kind: "url" }, { key: "location", label: "Location" },
    { key: "deadline", label: "Deadline", kind: "datetime-local" },
    { key: "status", label: "Status", kind: "select", options: ["draft", "published", "closed"] },
    { key: "is_published", label: "Publicly visible", kind: "boolean" },
  ], columns: ["title", "opportunity_type", "deadline", "status", "is_published"] },
  ...(["opportunity", "team"] as const).map((category) => ({
    key: `${category}-categories`, title: `${category[0].toUpperCase()}${category.slice(1)} categories`,
    table: `${category}_categories`, id: "id", sort: "name",
    fields: [{ key: "name", label: "Name", required: true }, { key: "slug", label: "Slug", required: true }, { key: "is_published", label: "Available", kind: "boolean" as const }],
    columns: ["name", "slug", "is_published"],
  })),
  { key: "event-categories", title: "Event categories", table: "event_categories", id: "id", sort: "position", fields: [
    { key: "name", label: "Name", required: true }, { key: "slug", label: "Slug", required: true },
    { key: "description", label: "Description", kind: "textarea" }, { key: "position", label: "Order", kind: "number" },
    { key: "is_published", label: "Published", kind: "boolean" },
  ], columns: ["name", "slug", "position", "is_published"] },
  { key: "sponsors", title: "Sponsor profiles", table: "sponsors", id: "id", sort: "position", fields: [
    { key: "name", label: "Organization", required: true }, { key: "slug", label: "Slug", required: true },
    { key: "description", label: "Description", kind: "textarea", wide: true }, { key: "website_url", label: "Website", kind: "url" },
    { key: "logo_url", label: "Logo URL", kind: "url" }, { key: "partnership_details", label: "Partnership information", kind: "textarea", wide: true },
    { key: "position", label: "Order", kind: "number" }, { key: "is_published", label: "Published", kind: "boolean" },
  ], columns: ["name", "website_url", "position", "is_published"] },
  { key: "packages", title: "Sponsorship packages", table: "sponsorship_packages", id: "id", sort: "position", fields: [
    { key: "name", label: "Package", required: true }, { key: "amount", label: "Amount", kind: "number" },
    { key: "currency", label: "Currency" }, { key: "description", label: "Description", kind: "textarea", wide: true },
    { key: "benefits", label: "Benefits", kind: "textarea", wide: true }, { key: "position", label: "Order", kind: "number" },
    { key: "is_published", label: "Published", kind: "boolean" },
  ], columns: ["name", "amount", "currency", "is_published"] },
  { key: "ambassadors", title: "Ambassador profiles", table: "campus_ambassadors", id: "id", sort: "created_at", fields: [
    { key: "user_id", label: "User ID (optional)" }, { key: "full_name", label: "Name", required: true }, { key: "institution", label: "Institution", required: true },
    { key: "biography", label: "Biography", kind: "textarea", wide: true }, { key: "image_url", label: "Image URL", kind: "url" },
    { key: "status", label: "Status", kind: "select", options: ["active", "paused", "alumni"] },
    { key: "is_published", label: "Public profile", kind: "boolean" },
  ], columns: ["full_name", "institution", "status", "is_published"] },
  { key: "contacts", title: "Contact submissions", table: "contact_submissions", id: "id", sort: "created_at", create: false, fields: [
    { key: "name", label: "Name" }, { key: "email", label: "Email", kind: "email" }, { key: "subject", label: "Subject" },
    { key: "message", label: "Message", kind: "textarea", wide: true },
    { key: "status", label: "Status", kind: "select", options: ["new", "in_progress", "replied", "closed"] },
    { key: "admin_reply", label: "Reply", kind: "textarea", wide: true },
  ], columns: ["name", "email", "subject", "status", "created_at"] },
  { key: "support", title: "Support requests", table: "support_requests", id: "id", sort: "created_at", create: false, fields: [
    { key: "name", label: "Name" }, { key: "email", label: "Email", kind: "email" }, { key: "subject", label: "Subject" },
    { key: "message", label: "Message", kind: "textarea", wide: true },
    { key: "status", label: "Status", kind: "select", options: ["open", "in_progress", "resolved", "closed"] },
    { key: "admin_reply", label: "Reply", kind: "textarea", wide: true },
  ], columns: ["name", "email", "subject", "status", "created_at"] },
  { key: "event-results", title: "Event results", table: "event_results", id: "id", sort: "position", fields: [
    { key: "event_id", label: "Event ID", required: true }, { key: "participant_name", label: "Participant", required: true },
    { key: "placement", label: "Placement" }, { key: "achievement", label: "Achievement", kind: "textarea", wide: true },
    { key: "position", label: "Order", kind: "number" }, { key: "is_published", label: "Published", kind: "boolean" },
  ], columns: ["event_id", "participant_name", "placement", "is_published"] },
  { key: "event-registration-fields", title: "Registration form fields", table: "event_registration_fields", id: "id", sort: "position", fields: [
    { key: "event_id", label: "Event ID", required: true }, { key: "field_key", label: "Field key", required: true },
    { key: "label", label: "Field label", required: true },
    { key: "field_type", label: "Input type", kind: "select", options: ["short_text", "paragraph", "select"] },
    { key: "is_required", label: "Required", kind: "boolean" },
    { key: "options", label: "Select options (JSON array)", kind: "json", wide: true },
    { key: "position", label: "Order", kind: "number" }, { key: "is_published", label: "Published", kind: "boolean" },
  ], columns: ["event_id", "label", "field_type", "is_required", "position", "is_published"] },
  { key: "event-registrations", title: "Participant registrations", table: "event_registrations", id: "event_id", secondaryId: "user_id", sort: "created_at", create: false, fields: [
    { key: "event_id", label: "Event ID", required: true }, { key: "user_id", label: "Participant user ID", required: true },
    { key: "status", label: "Registration status", kind: "select", options: ["confirmed", "cancelled"] },
  ], columns: ["event_id", "user_id", "status", "created_at"] },
  { key: "event-sponsors", title: "Event sponsors", table: "event_sponsors", id: "event_id", secondaryId: "sponsor_id", sort: "position", fields: [
    { key: "event_id", label: "Event ID", required: true }, { key: "sponsor_id", label: "Sponsor ID", required: true },
    { key: "sponsorship_tier", label: "Sponsorship tier" }, { key: "position", label: "Order", kind: "number" },
  ], columns: ["event_id", "sponsor_id", "sponsorship_tier", "position"] },
];

const PAGE_SIZE = 25;

function display(value: unknown) {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function formValue(field: Field, value: unknown) {
  if (value === null || value === undefined) return "";
  if (field.kind === "datetime-local" && typeof value === "string") {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }
  if (field.kind === "json" && typeof value === "object") return JSON.stringify(value, null, 2);
  return String(value);
}

export function CmsDashboard({ userId }: { userId: string }) {
  const supabase = useMemo(() => getSupabaseConfig() ? createClient() : null, []);
  const [moduleKey, setModuleKey] = useState(modules[0].key);
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const cmsModule = modules.find((item) => item.key === moduleKey) ?? modules[0];

  const loadRows = useCallback(async () => {
    if (!supabase) {
      setLoading(false);
      setError("Supabase is not configured. CMS records cannot be loaded.");
      return;
    }
    setLoading(true);
    setError("");
    const { data, error: loadError } = await supabase.rpc("admin_cms_list", {
      module_key: cmsModule.key,
      search_text: search,
      page_offset: page * PAGE_SIZE,
      page_size: PAGE_SIZE,
    });
    if (loadError) {
      setRows([]);
      setCount(0);
      setError(loadError.message);
    } else {
      const result = data as { items?: unknown; total?: unknown } | null;
      if (!result || !Array.isArray(result.items) || typeof result.total !== "number") {
        setRows([]);
        setCount(0);
        setError("The CMS list endpoint returned an invalid response.");
      } else {
        setRows(result.items as Array<Record<string, unknown>>);
        setCount(result.total);
      }
    }
    setLoading(false);
  }, [cmsModule, page, search, supabase]);

  useEffect(() => {
    const timer = setTimeout(() => { void loadRows(); }, search ? 250 : 0);
    return () => clearTimeout(timer);
  }, [loadRows, search]);

  const visibleRows = rows;

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase) return;
    const form = event.currentTarget;
    const formData = new FormData(form);
    const values: Record<string, unknown> = {};
    for (const field of cmsModule.fields) {
      if (!creating && (field.key === cmsModule.id || field.key === cmsModule.secondaryId)) continue;
      const raw = formData.get(field.key);
      if (field.kind === "boolean") values[field.key] = raw === "on";
      else if (field.kind === "number") values[field.key] = raw === "" ? null : Number(raw);
      else if (field.kind === "json") {
        try {
          values[field.key] = raw ? JSON.parse(String(raw)) : field.key === "options" ? [] : {};
        } catch {
          setError(`${field.label} must contain valid JSON.`);
          return;
        }
      } else {
        const text = String(raw ?? "").trim();
        values[field.key] = text || null;
        if (field.kind === "datetime-local" && text) values[field.key] = new Date(text).toISOString();
      }
    }
    if (cmsModule.table === "opportunities" && values.status === "published") values.is_published = true;
    if (cmsModule.table === "opportunities" && values.status !== "published") values.is_published = false;
    if (cmsModule.table === "contact_submissions" && values.admin_reply) values.replied_at = new Date().toISOString();
    if (cmsModule.table === "support_requests" && values.admin_reply) values.replied_at = new Date().toISOString();
    if (cmsModule.table === "sponsor_applications" && values.status) {
      values.reviewed_by = userId;
      values.reviewed_at = new Date().toISOString();
    }
    setBusy(true);
    setError("");
    let query = creating
      ? supabase.from(cmsModule.table).insert(values)
      : supabase.from(cmsModule.table).update(values).eq(cmsModule.id, editing?.[cmsModule.id] as string);
    if (!creating && cmsModule.secondaryId) {
      query = query.eq(cmsModule.secondaryId, editing?.[cmsModule.secondaryId] as string);
    }
    const { error: saveError } = await query;
    setBusy(false);
    if (saveError) {
      setError(saveError.message);
      return;
    }
    setNotice(`${cmsModule.title} record ${creating ? "created" : "updated"}.`);
    setCreating(false);
    setEditing(null);
    await loadRows();
  };

  const remove = async (row: Record<string, unknown>) => {
    if (!supabase || !window.confirm(`Permanently delete this ${cmsModule.title.toLowerCase()} record? This cannot be undone.`)) return;
    setBusy(true);
    setError("");
    let query = supabase.from(cmsModule.table).delete().eq(cmsModule.id, row[cmsModule.id] as string);
    if (cmsModule.secondaryId) query = query.eq(cmsModule.secondaryId, row[cmsModule.secondaryId] as string);
    const { error: deleteError } = await query;
    setBusy(false);
    if (deleteError) {
      setError(deleteError.message);
      return;
    }
    setNotice("Record deleted.");
    await loadRows();
  };

  const startCreate = () => {
    setEditing({});
    setCreating(true);
  };

  const startEdit = (row: Record<string, unknown>) => {
    setEditing(row);
    setCreating(false);
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-4 border-b border-[var(--line)] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">Public website</p>
          <h1 className="mt-1 font-serif text-3xl font-normal">Content management</h1>
          <p className="mt-2 max-w-2xl text-xs leading-5 text-[var(--muted)]">Manage published pages, opportunities, organization profiles, applications and support queues. Public views use only published records.</p>
        </div>
        <button type="button" onClick={() => void loadRows()} disabled={loading} className="inline-flex min-h-10 items-center justify-center gap-2 border border-[var(--line)] px-3 text-xs font-semibold hover:border-[var(--accent)] disabled:opacity-50"><RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh</button>
      </header>

      {notice && <div role="status" className="flex items-center justify-between border border-emerald-500/20 bg-emerald-500/5 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">{notice}<button type="button" onClick={() => setNotice("")} aria-label="Dismiss message"><X size={14} /></button></div>}
      {error && <div role="alert" className="flex items-center justify-between border border-rose-500/20 bg-rose-500/5 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">{error}<button type="button" onClick={() => setError("")} aria-label="Dismiss error"><X size={14} /></button></div>}

      <div className="grid gap-5 lg:grid-cols-[230px_minmax(0,1fr)]">
        <nav aria-label="CMS modules" className="grid grid-cols-2 gap-1 self-start border-b border-[var(--line)] pb-3 sm:grid-cols-3 lg:flex lg:flex-col lg:border-b-0 lg:border-r lg:pr-4">
          {modules.map((item) => <button key={item.key} type="button" onClick={() => { setModuleKey(item.key); setPage(0); setSearch(""); setError(""); setNotice(""); }} className={`min-h-9 px-2.5 text-left text-[11px] transition ${moduleKey === item.key ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent)]" : "text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--foreground)]"}`}>{item.title}</button>)}
          <Link href="/admin?section=events" className="min-h-9 px-2.5 py-2 text-[11px] text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--foreground)] lg:mt-3">Event approvals and management ↗</Link>
          <Link href="/admin?section=teams" className="min-h-9 px-2.5 py-2 text-[11px] text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--foreground)]">Team moderation ↗</Link>
        </nav>

        <section className="min-w-0">
          <div className="flex flex-col gap-3 border-b border-[var(--line)] pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div><h2 className="text-sm font-semibold">{cmsModule.title}</h2><p className="mt-1 text-[10px] text-[var(--muted)]">{count} database record{count === 1 ? "" : "s"} · page {page + 1} of {Math.max(1, Math.ceil(count / PAGE_SIZE))}</p></div>
            <div className="flex gap-2">
              <label className="relative min-w-0 flex-1 sm:w-56"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" /><input value={search} onChange={(event) => { setSearch(event.currentTarget.value); setPage(0); }} placeholder={`Search ${cmsModule.title.toLowerCase()}`} className="h-9 w-full border border-[var(--line)] bg-[var(--background)] pl-9 pr-3 text-xs outline-none focus:border-[var(--accent)]" /></label>
              {cmsModule.create !== false && <button type="button" onClick={startCreate} className="inline-flex h-9 shrink-0 items-center gap-1.5 bg-[var(--accent-strong)] px-3 text-xs font-semibold text-white hover:brightness-110"><Plus size={14} /> Add</button>}
            </div>
          </div>

          <div className="mt-3 overflow-x-auto border border-[var(--line)]">
            <table className="w-full min-w-[640px] border-collapse text-left text-xs">
              <thead className="bg-[var(--surface)] text-[9px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]"><tr>{cmsModule.columns.map((column) => <th key={column} className="px-3 py-2.5">{column.replaceAll("_", " ")}</th>)}<th className="px-3 py-2.5 text-right">Actions</th></tr></thead>
              <tbody>
                {loading ? <tr><td colSpan={cmsModule.columns.length + 1} className="px-4 py-12 text-center text-[var(--muted)]">Loading records…</td></tr>
                  : visibleRows.length === 0 ? <tr><td colSpan={cmsModule.columns.length + 1} className="px-4 py-12 text-center text-[var(--muted)]">{search ? "No records match your search." : `No ${cmsModule.title.toLowerCase()} have been added.`}</td></tr>
                    : visibleRows.map((row, index) => <tr key={`${String(row[cmsModule.id] ?? `${page}-${index}`)}:${String(cmsModule.secondaryId ? row[cmsModule.secondaryId] ?? "" : "")}`} className="border-t border-[var(--line)] align-top hover:bg-[var(--surface)]/60">{cmsModule.columns.map((column) => <td key={column} className="max-w-[260px] px-3 py-3"><span className="line-clamp-2 break-words">{display(row[column])}</span></td>)}<td className="px-3 py-2 text-right"><div className="inline-flex gap-1">{["contacts", "support"].includes(cmsModule.key) && typeof row.email === "string" && <a href={`mailto:${encodeURIComponent(row.email)}?subject=${encodeURIComponent(String(row.subject ?? ""))}&body=${encodeURIComponent(String(row.admin_reply ?? ""))}`} title="Open a reply draft in your email client" className="inline-flex h-8 items-center border border-[var(--line)] px-2 text-[9px] font-semibold hover:border-[var(--accent)]">Email draft</a>}<button type="button" onClick={() => startEdit(row)} className="grid size-8 place-items-center border border-[var(--line)] hover:border-[var(--accent)]" aria-label="Edit record"><Pencil size={13} /></button><button type="button" disabled={busy} onClick={() => void remove(row)} className="grid size-8 place-items-center border border-[var(--line)] text-rose-600 hover:border-rose-400 disabled:opacity-50" aria-label="Delete record"><Trash2 size={13} /></button></div></td></tr>)}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex items-center justify-between">
            <p className="text-[10px] text-[var(--muted)]">Showing {count ? page * PAGE_SIZE + 1 : 0}–{Math.min(count, (page + 1) * PAGE_SIZE)} of {count}</p>
            <div className="flex gap-1"><button type="button" disabled={page === 0 || loading} onClick={() => setPage((value) => value - 1)} className="grid size-8 place-items-center border border-[var(--line)] disabled:opacity-40" aria-label="Previous page"><ChevronLeft size={15} /></button><button type="button" disabled={(page + 1) * PAGE_SIZE >= count || loading} onClick={() => setPage((value) => value + 1)} className="grid size-8 place-items-center border border-[var(--line)] disabled:opacity-40" aria-label="Next page"><ChevronRight size={15} /></button></div>
          </div>
        </section>
      </div>

      {editing && <div className="fixed inset-0 z-[100] grid place-items-center bg-black/55 p-3 sm:p-6" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) { setEditing(null); setCreating(false); } }}>
        <section role="dialog" aria-modal="true" aria-labelledby="cms-edit-title" className="max-h-[92vh] w-full max-w-3xl overflow-y-auto border border-[var(--line)] bg-[var(--background)] p-4 shadow-2xl sm:p-6">
          <header className="mb-5 flex items-start justify-between border-b border-[var(--line)] pb-4"><div><p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">{creating ? "Create" : "Edit"} record</p><h2 id="cms-edit-title" className="mt-1 font-serif text-2xl">{cmsModule.title}</h2></div><button type="button" onClick={() => { setEditing(null); setCreating(false); }} className="grid size-8 place-items-center border border-[var(--line)]" aria-label="Close editor"><X size={15} /></button></header>
          <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
            {cmsModule.fields.map((field) => {
              const value = editing[field.key];
              const wide = field.wide ? "sm:col-span-2" : "";
              if (field.kind === "boolean") return <label key={field.key} className={`flex min-h-10 items-center gap-2 border-b border-[var(--line)] text-xs font-medium ${wide}`}><input name={field.key} type="checkbox" defaultChecked={typeof value === "boolean" ? value : value === undefined ? field.key === "is_published" || field.key === "enabled" : false} className="accent-violet-600" />{field.label}</label>;
              if (field.kind === "textarea" || field.kind === "json") return <label key={field.key} className={`text-[10px] font-semibold ${wide}`}>{field.label}<textarea name={field.key} required={field.required} maxLength={field.max} defaultValue={formValue(field, value)} rows={field.kind === "json" ? 6 : 4} className="mt-1.5 w-full resize-y border border-[var(--line)] bg-transparent px-3 py-2 text-xs leading-5 outline-none focus:border-[var(--accent)]" /></label>;
              if (field.kind === "select") return <label key={field.key} className={`text-[10px] font-semibold ${wide}`}>{field.label}<select name={field.key} required={field.required} defaultValue={formValue(field, value) || field.options?.[0]} className="mt-1.5 h-10 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-xs outline-none focus:border-[var(--accent)]">{field.options?.map((option) => <option key={option} value={option}>{option.replaceAll("_", " ")}</option>)}</select></label>;
              return <label key={field.key} className={`text-[10px] font-semibold ${wide}`}>{field.label}<input name={field.key} type={field.kind ?? "text"} required={field.required} maxLength={field.max} step={field.kind === "number" ? "any" : undefined} defaultValue={formValue(field, value)} readOnly={!creating && (field.key === cmsModule.id || field.key === cmsModule.secondaryId)} className="mt-1.5 h-10 w-full border border-[var(--line)] bg-transparent px-3 text-xs outline-none focus:border-[var(--accent)] read-only:opacity-60" /></label>;
            })}
            <div className="sticky bottom-0 flex justify-end gap-2 border-t border-[var(--line)] bg-[var(--background)] pt-4 sm:col-span-2"><button type="button" disabled={busy} onClick={() => { setEditing(null); setCreating(false); }} className="inline-flex min-h-10 items-center gap-1.5 border border-[var(--line)] px-4 text-xs font-semibold"><X size={14} /> Cancel</button><button type="submit" disabled={busy} className="inline-flex min-h-10 items-center gap-1.5 bg-[var(--accent-strong)] px-4 text-xs font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : <><Check size={14} /> Save</>}</button></div>
          </form>
        </section>
      </div>}
    </div>
  );
}
