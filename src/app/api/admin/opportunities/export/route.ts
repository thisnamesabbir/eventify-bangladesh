import { requireSuperAdmin } from "@/lib/auth/current-user";
import { createClient } from "@/lib/supabase/server";

function csvCell(value: unknown) {
  const raw = value === null || value === undefined ? "" : typeof value === "string" ? value : JSON.stringify(value);
  const safe = /^[\t\r\n ]*[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}

export async function GET() {
  await requireSuperAdmin();
  const supabase = await createClient();
  const applications = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase
      .from("opportunity_applications")
      .select("id,applicant_id,opportunity_id,status,submitted_at,answers,document_links,admin_notes,participant_count,team_id")
      .order("submitted_at", { ascending: false })
      .range(offset, offset + 999);
    if (error) {
      console.error("Could not export opportunity applications.", error);
      return Response.json({ error: "Applicant export is unavailable." }, { status: 500 });
    }
    applications.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  const applicantIds = [...new Set(applications.map((application) => application.applicant_id))];
  const opportunityIds = [...new Set(applications.map((application) => application.opportunity_id))];
  const profiles: Array<{ id: string; username: string; full_name: string; institution: string | null }> = [];
  const opportunities: Array<{ id: string; title: string }> = [];
  for (let offset = 0; offset < applicantIds.length; offset += 500) {
    const { data, error } = await supabase.from("profiles").select("id,username,full_name,institution").in("id", applicantIds.slice(offset, offset + 500));
    if (error) {
      console.error("Could not load applicant profiles for opportunity export.", error);
      return Response.json({ error: "Applicant export is unavailable." }, { status: 500 });
    }
    profiles.push(...(data ?? []));
  }
  for (let offset = 0; offset < opportunityIds.length; offset += 500) {
    const { data, error } = await supabase.from("opportunities").select("id,title").in("id", opportunityIds.slice(offset, offset + 500));
    if (error) {
      console.error("Could not load opportunity titles for applicant export.", error);
      return Response.json({ error: "Applicant export is unavailable." }, { status: 500 });
    }
    opportunities.push(...(data ?? []));
  }
  const profileById = new Map(profiles.map((profile) => [profile.id, profile]));
  const opportunityById = new Map(opportunities.map((opportunity) => [opportunity.id, opportunity]));
  const header = ["application_id", "applicant_id", "applicant_name", "username", "institution", "opportunity_id", "opportunity_title", "status", "submitted_at", "participant_count", "team_id", "answers", "document_links", "admin_notes"];
  const rows = applications.map((application) => {
    const profile = profileById.get(application.applicant_id);
    const opportunity = opportunityById.get(application.opportunity_id);
    return [
      application.id, application.applicant_id, profile?.full_name, profile?.username, profile?.institution,
      application.opportunity_id, opportunity?.title, application.status, application.submitted_at,
      application.participant_count, application.team_id, application.answers, application.document_links, application.admin_notes,
    ].map(csvCell).join(",");
  });
  return new Response([header.map(csvCell).join(","), ...rows].join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="eventify-opportunity-applicants.csv"',
      "Cache-Control": "no-store",
    },
  });
}
