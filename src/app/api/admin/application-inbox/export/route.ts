import { NextResponse, type NextRequest } from "next/server";
import { authorizeApplicationInboxAdmin } from "@/lib/application-inbox/admin";

function csvCell(value: unknown) {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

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
  const header = [
    "Application Reference", "Application Type", "Applicant Name", "Email", "Submission Date",
    "Status", "Assigned Reviewer", "Priority", "Institution", "District", "Important",
    "Applicant Email Status", "Admin Email Status", "Submitted Details", "Attachments",
  ];
  const { supabase } = authorization;
  const rows: Array<Record<string, unknown>> = [];
  const batchSize = 1000;
  for (let offset = 0; ; offset += batchSize) {
    let query = supabase.from("application_inbox")
      .select("reference,application_type,applicant_name,applicant_email,submitted_at,status,assigned_reviewer,priority,institution,district,is_important,applicant_email_status,admin_email_status,payload,attachments")
      .order("submitted_at", { ascending: false })
      .range(offset, offset + batchSize - 1);
    if (type) query = query.eq("application_type", type);
    if (status) query = query.eq("status", status);
    if (priority) query = query.eq("priority", priority);
    if (institution) query = query.ilike("institution", `%${institution}%`);
    if (district) query = query.ilike("district", `%${district}%`);
    if (dateFrom) query = query.gte("submitted_at", `${dateFrom}T00:00:00.000+06:00`);
    if (dateTo) query = query.lte("submitted_at", `${dateTo}T23:59:59.999+06:00`);
    if (search) query = query.or(`reference.ilike.%${search}%,applicant_name.ilike.%${search}%,applicant_email.ilike.%${search}%`);
    const { data, error } = await query;
    if (error) {
      console.error("Could not export application inbox records.", error);
      return NextResponse.json({ error: "Application export could not be generated." }, { status: 500 });
    }
    rows.push(...(data ?? []) as Array<Record<string, unknown>>);
    if (!data || data.length < batchSize) break;
  }

  const reviewerIds = [...new Set(rows.map(({ assigned_reviewer }) => assigned_reviewer).filter((value): value is string => typeof value === "string"))];
  const { data: profiles, error: profileError } = reviewerIds.length
    ? await supabase.from("profiles").select("id,full_name").in("id", reviewerIds)
    : { data: [], error: null };
  if (profileError) {
    console.error("Could not resolve application export reviewers.", profileError);
    return NextResponse.json({ error: "Reviewer names could not be loaded for export." }, { status: 500 });
  }
  const reviewerNames = new Map((profiles ?? []).map((profile) => [profile.id, profile.full_name]));
  const csv = [
    header.map(csvCell).join(","),
    ...rows.map((row) => [
      row.reference,
      row.application_type,
      row.applicant_name,
      row.applicant_email,
      row.submitted_at,
      row.status,
      typeof row.assigned_reviewer === "string" ? reviewerNames.get(row.assigned_reviewer) ?? row.assigned_reviewer : "",
      row.priority,
      row.institution,
      row.district,
      row.is_important ? "Yes" : "No",
      row.applicant_email_status,
      row.admin_email_status,
      JSON.stringify(row.payload ?? {}),
      JSON.stringify(row.attachments ?? []),
    ].map(csvCell).join(",")),
  ].join("\r\n");
  return new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="eventify-application-inbox-${new Date().toISOString().slice(0, 10)}.csv"`,
      "cache-control": "private, no-store",
    },
  });
}
