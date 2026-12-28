import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { authorizeApplicationInboxAdmin } from "@/lib/application-inbox/admin";

const types = [
  "sponsorship", "partnership", "campus_ambassador", "event_registration",
  "innovation", "opportunity", "contact", "volunteer", "organizer", "general_inquiry",
] as const;

export async function GET(request: NextRequest) {
  const authorization = await authorizeApplicationInboxAdmin();
  if (!authorization.ok) return NextResponse.json({ error: authorization.message }, { status: authorization.status });

  const params = request.nextUrl.searchParams;
  const type = params.get("type") ?? "";
  const status = params.get("status") ?? "";
  const priority = params.get("priority") ?? "";
  const institution = params.get("institution")?.trim() ?? "";
  const district = params.get("district")?.trim() ?? "";
  const dateFrom = params.get("dateFrom") ?? "";
  const dateTo = params.get("dateTo") ?? "";
  const search = (params.get("q") ?? "").trim().replace(/[,%()\\]/g, "").slice(0, 100);
  const page = Math.max(0, Number.parseInt(params.get("page") ?? "0", 10) || 0);
  const pageSize = Math.min(100, Math.max(10, Number.parseInt(params.get("pageSize") ?? "25", 10) || 25));

  if (type && !types.includes(type as (typeof types)[number])) {
    return NextResponse.json({ error: "Choose a valid application type." }, { status: 400 });
  }
  if (priority && !["low", "normal", "high", "urgent"].includes(priority)) {
    return NextResponse.json({ error: "Choose a valid priority." }, { status: 400 });
  }
  if ((dateFrom && !z.iso.date().safeParse(dateFrom).success) || (dateTo && !z.iso.date().safeParse(dateTo).success)) {
    return NextResponse.json({ error: "Enter valid submission date filters." }, { status: 400 });
  }

  const { supabase } = authorization;
  let query = supabase.from("application_inbox")
    .select(
      "id,reference,application_type,source_table,source_id,applicant_name,applicant_email,institution,district,submitted_at,status,assigned_reviewer,priority,is_important,applicant_email_status,admin_email_status",
      { count: "exact" },
    )
    .order("submitted_at", { ascending: false })
    .range(page * pageSize, (page + 1) * pageSize - 1);
  if (type) query = query.eq("application_type", type);
  if (status) query = query.eq("status", status);
  if (priority) query = query.eq("priority", priority);
  if (institution) query = query.ilike("institution", `%${institution}%`);
  if (district) query = query.ilike("district", `%${district}%`);
  if (dateFrom) query = query.gte("submitted_at", `${dateFrom}T00:00:00.000+06:00`);
  if (dateTo) query = query.lte("submitted_at", `${dateTo}T23:59:59.999+06:00`);
  if (search) query = query.or(`reference.ilike.%${search}%,applicant_name.ilike.%${search}%,applicant_email.ilike.%${search}%`);

  const [{ data, count, error }, { data: roleRows, error: reviewerRoleError }] = await Promise.all([
    query,
    supabase.from("user_roles").select("user_id").in("role", ["admin", "super_admin"]),
  ]);
  if (error || reviewerRoleError) {
    console.error("Could not load the application inbox.", error ?? reviewerRoleError);
    return NextResponse.json({ error: "The application inbox could not be loaded." }, { status: 500 });
  }

  const reviewerIds = [...new Set((roleRows ?? []).map(({ user_id }) => user_id))];
  let reviewers: Array<{ id: string; name: string; username: string }> = [];
  if (reviewerIds.length) {
    const [{ data: profiles, error: profileError }, { data: activeAccounts, error: activeError }] = await Promise.all([
      supabase.from("profiles").select("id,full_name,username").in("id", reviewerIds).order("full_name"),
      supabase.from("profiles").select("id").in("id", reviewerIds).eq("account_status", "active"),
    ]);
    if (profileError || activeError) {
      console.error("Could not load application inbox reviewers.", profileError ?? activeError);
      return NextResponse.json({ error: "Reviewer information could not be loaded." }, { status: 500 });
    }
    const activeIds = new Set((activeAccounts ?? []).map(({ id }) => id));
    reviewers = (profiles ?? []).filter(({ id }) => activeIds.has(id)).map(({ id, full_name, username }) => ({
      id,
      name: full_name,
      username,
    }));
  }

  return NextResponse.json({
    applications: data ?? [],
    count: count ?? 0,
    page,
    pageSize,
    reviewers,
    types,
  }, { headers: { "cache-control": "private, no-store" } });
}
