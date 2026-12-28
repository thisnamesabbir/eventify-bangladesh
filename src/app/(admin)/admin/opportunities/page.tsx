import type { Metadata } from "next";
import { OpportunityDashboard } from "@/components/admin/opportunity-dashboard";
import { requireSuperAdmin } from "@/lib/auth/current-user";
import { createClient } from "@/lib/supabase/server";

type Props = {
  searchParams: Promise<{ applicationPage?: string | string[]; applicationStatus?: string | string[] }>;
};

export const metadata: Metadata = {
  title: "Opportunity management",
  description: "Manage published opportunities and review applications.",
};

export default async function OpportunityManagementPage({ searchParams }: Props) {
  await requireSuperAdmin();
  const params = await searchParams;
  const requestedPage = Number.parseInt(typeof params.applicationPage === "string" ? params.applicationPage : "1", 10);
  const applicationPage = Number.isFinite(requestedPage) ? Math.min(10000, Math.max(1, requestedPage)) : 1;
  const applicationStatus = typeof params.applicationStatus === "string" && ["pending", "reviewing", "accepted", "rejected"].includes(params.applicationStatus)
    ? params.applicationStatus
    : "";
  const supabase = await createClient();
  let applicationsQuery = supabase
    .from("opportunity_applications")
    .select("id,applicant_id,opportunity_id,status,submitted_at,answers,document_links,admin_notes,participant_count,team_id", { count: "exact" })
    .order("submitted_at", { ascending: false })
    .range((applicationPage - 1) * 50, applicationPage * 50 - 1);
  if (applicationStatus) applicationsQuery = applicationsQuery.eq("status", applicationStatus);
  const [
    { data: opportunities, error: opportunitiesError },
    { data: categories, error: categoriesError },
    { data: applications, count: applicationCount, error: applicationsError },
  ] = await Promise.all([
    supabase.from("opportunities").select("*").order("created_at", { ascending: false }).limit(500),
    supabase.from("opportunity_categories").select("id,name").order("position").limit(100),
    applicationsQuery,
  ]);
  const applicantIds = [...new Set((applications ?? []).map((application) => application.applicant_id))];
  const { data: applicants, error: applicantsError } = applicantIds.length
    ? await supabase.from("profiles").select("id,username,full_name,institution").in("id", applicantIds)
    : { data: [], error: null };
  const error = opportunitiesError ?? categoriesError ?? applicationsError ?? applicantsError;
  if (error) console.error("Could not load Super Admin opportunity management.", error);
  return (
    <OpportunityDashboard
      opportunities={opportunities ?? []}
      categories={categories ?? []}
      applications={applications ?? []}
      applicants={applicants ?? []}
      applicationPage={applicationPage}
      applicationCount={applicationCount ?? 0}
      applicationStatus={applicationStatus}
      loadError={error ? "Opportunity management data could not be loaded. Confirm that all opportunity migrations are applied." : ""}
    />
  );
}
