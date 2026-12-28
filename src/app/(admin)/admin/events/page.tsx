import type { Metadata } from "next";
import { EventControlCenter, type AdminEvent, type EventParticipant } from "@/components/admin/event-control-center";
import { requireSuperAdmin } from "@/lib/auth/current-user";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Event Control Center",
  description: "Manage official Eventify events, registrations, attendance, and results.",
};

const pageSize = 50;
const eventPageSize = 50;

export default async function AdminEventsPage({
  searchParams,
}: PageProps<"/admin/events">) {
  await requireSuperAdmin();
  const { event: eventId, page: requestedPage, eventsPage: requestedEventsPage } = await searchParams;
  const page = Math.max(1, Number(requestedPage) || 1);
  const eventsPage = Math.max(1, Number(requestedEventsPage) || 1);
  const supabase = await createClient();
  const [
    { data: eventRows, error: eventError },
    { data: categories, error: categoryError },
    { count: totalEvents, error: totalEventsError },
    { count: pendingEvents, error: pendingEventsError },
    { count: liveEvents, error: liveEventsError },
    { count: confirmedRegistrations, error: confirmedError },
    { count: pendingRegistrations, error: pendingRegistrationError },
    { count: attendanceCount, error: attendanceError },
  ] = await Promise.all([
    supabase.from("events").select("*").order("created_at", { ascending: false })
      .range((eventsPage - 1) * eventPageSize, eventsPage * eventPageSize - 1),
    supabase.from("event_categories").select("id,name,slug,description").order("name"),
    supabase.from("events").select("id", { count: "exact", head: true }),
    supabase.from("events").select("id", { count: "exact", head: true }).in("status", ["Draft", "Pending Approval", "Approved", "Rejected"]),
    supabase.from("events").select("id", { count: "exact", head: true }).in("status", ["Published", "Ongoing"]),
    supabase.from("event_registrations").select("event_id", { count: "exact", head: true }).eq("status", "confirmed"),
    supabase.from("event_registrations").select("event_id", { count: "exact", head: true }).eq("status", "pending"),
    supabase.from("event_registrations").select("event_id", { count: "exact", head: true }).not("attended_at", "is", null),
  ]);
  const errors = [eventError, categoryError, totalEventsError, pendingEventsError, liveEventsError, confirmedError, pendingRegistrationError, attendanceError];
  if (errors.some(Boolean)) {
    const error = errors.find(Boolean);
    throw new Error(`Could not load Event Control Center data: ${error?.message ?? "database query failed"}`);
  }

  const events = (eventRows ?? []) as AdminEvent[];
  let selectedEvent = events.find((event) => event.id === eventId) ?? null;
  if (eventId && !selectedEvent) {
    const { data: selectedRow, error: selectedError } = await supabase.from("events")
      .select("*").eq("id", eventId).maybeSingle();
    if (selectedError) throw new Error(`Could not load the selected event: ${selectedError.message}`);
    selectedEvent = selectedRow as AdminEvent | null;
  }
  let participants: EventParticipant[] = [];
  let participantCount = 0;
  let teams: Array<{ id: string; name: string }> = [];
  let schedules: Array<{ id: string; title: string; starts_at: string; ends_at: string; location: string }> = [];
  let winners: Array<{ id: string; placement: string; achievement: string; user_id: string | null; team_id: string | null; is_published: boolean }> = [];
  let organizers: Array<{ user_id: string; organizer_role: string }> = [];
  let registrationQuestions: Array<{ id: string; field_key: string; label: string; field_type: string; is_required: boolean; options: string[] }> = [];
  let meetingUrl = "";

  if (selectedEvent) {
    const from = (page - 1) * pageSize;
    const [
      { data: registrations, count, error: registrationsError },
      { data: teamRows, error: teamsError },
      { data: scheduleRows, error: schedulesError },
      { data: winnerRows, error: winnersError },
      { data: organizerRows, error: organizersError },
      { data: questionRows, error: questionsError },
      { data: privateDetails, error: privateDetailsError },
    ] = await Promise.all([
      supabase.from("event_registrations")
        .select("event_id,user_id,status,created_at,attended_at,registration_team_id,review_notes", { count: "exact" })
        .eq("event_id", selectedEvent.id)
        .order("created_at", { ascending: false })
        .range(from, from + pageSize - 1),
      supabase.from("event_registration_teams").select("id,name").eq("event_id", selectedEvent.id).order("created_at", { ascending: false }).limit(500),
      supabase.from("event_schedule").select("id,title,starts_at,ends_at,location").eq("event_id", selectedEvent.id).order("starts_at").limit(100),
      supabase.from("event_winners").select("id,placement,achievement,user_id,team_id,is_published").eq("event_id", selectedEvent.id).order("created_at", { ascending: false }).limit(100),
      supabase.from("event_organizers").select("user_id,organizer_role").eq("event_id", selectedEvent.id).order("created_at"),
      supabase.from("event_registration_fields")
        .select("id,field_key,label,field_type,is_required,options")
        .eq("event_id", selectedEvent.id).order("position"),
      supabase.from("event_private_details").select("online_meeting_url").eq("event_id", selectedEvent.id).maybeSingle(),
    ]);
    const detailErrors = [registrationsError, teamsError, schedulesError, winnersError, organizersError, questionsError, privateDetailsError];
    if (detailErrors.some(Boolean)) {
      const error = detailErrors.find(Boolean);
      throw new Error(`Could not load event operations: ${error?.message ?? "database query failed"}`);
    }

    participantCount = count ?? 0;
    const registrationRows = registrations ?? [];
    if (registrationRows.length) {
      const userIds = [...new Set(registrationRows.map((row) => row.user_id))];
      const [
        { data: profiles, error: profilesError },
        { data: answerRows, error: answersError },
        { data: documentRows, error: documentsError },
      ] = await Promise.all([
        supabase.from("profiles").select("id,full_name,username,institution").in("id", userIds),
        supabase.from("event_registration_answers").select("user_id,field_id,answer")
          .eq("event_id", selectedEvent.id).in("user_id", userIds),
        supabase.from("event_registration_documents").select("user_id,document_key,storage_path,uploaded_at")
          .eq("event_id", selectedEvent.id).in("user_id", userIds),
      ]);
      if (profilesError || answersError || documentsError) {
        const error = profilesError ?? answersError ?? documentsError;
        throw new Error(`Could not load private application records: ${error?.message ?? "database query failed"}`);
      }
      const profileMap = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
      const questionLabelById = new Map((questionRows ?? []).map((question) => [question.id, question.label]));
      const answersByUser = new Map<string, Array<{ label: string; answer: string }>>();
      for (const answer of answerRows ?? []) {
        const answers = answersByUser.get(answer.user_id) ?? [];
        answers.push({ label: questionLabelById.get(answer.field_id) ?? "Registration answer", answer: answer.answer });
        answersByUser.set(answer.user_id, answers);
      }
      const documentsByUser = new Map<string, Array<{ key: string; uploadedAt: string; url: string }>>();
      for (const document of documentRows ?? []) {
        const { data: signedFile, error: signedFileError } = await supabase.storage
          .from("event-registration-documents")
          .createSignedUrl(document.storage_path, 300);
        if (signedFileError || !signedFile) {
          throw new Error(`Could not create a private document link: ${signedFileError?.message ?? "signed URL unavailable"}`);
        }
        const documents = documentsByUser.get(document.user_id) ?? [];
        documents.push({ key: document.document_key, uploadedAt: document.uploaded_at, url: signedFile.signedUrl });
        documentsByUser.set(document.user_id, documents);
      }
      participants = registrationRows.map((row) => {
        const profile = profileMap.get(row.user_id);
        return {
          ...row,
          full_name: profile?.full_name ?? "Profile unavailable",
          username: profile?.username ?? "",
          institution: profile?.institution ?? null,
          answers: answersByUser.get(row.user_id) ?? [],
          documents: documentsByUser.get(row.user_id) ?? [],
        };
      });
    }
    teams = teamRows ?? [];
    schedules = scheduleRows ?? [];
    winners = winnerRows ?? [];
    organizers = organizerRows ?? [];
    meetingUrl = privateDetails?.online_meeting_url ?? "";
    registrationQuestions = (questionRows ?? []).map((row) => ({
      ...row,
      id: row.id,
      options: Array.isArray(row.options) ? row.options.filter((option): option is string => typeof option === "string") : [],
    }));
  }

  return (
    <EventControlCenter
      events={events}
      eventsPage={eventsPage}
      eventsPageCount={Math.max(1, Math.ceil((totalEvents ?? 0) / eventPageSize))}
      categories={categories ?? []}
      selectedEvent={selectedEvent}
      meetingUrl={meetingUrl}
      participants={participants}
      participantCount={participantCount}
      participantPage={page}
      pageSize={pageSize}
      teams={teams}
      schedules={schedules}
      winners={winners}
      organizers={organizers}
      registrationQuestions={registrationQuestions}
      metrics={{
        totalEvents: totalEvents ?? 0,
        pendingEvents: pendingEvents ?? 0,
        liveEvents: liveEvents ?? 0,
        confirmedRegistrations: confirmedRegistrations ?? 0,
        pendingRegistrations: pendingRegistrations ?? 0,
        attendance: attendanceCount ?? 0,
      }}
    />
  );
}
