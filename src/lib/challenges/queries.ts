import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { ChallengeFilters, ChallengeGame, ChallengeOpponent, ChallengeProfile, ChallengeRecord, ChallengeTeam } from "./types";

const PAGE_SIZE = 12;
const MAX_SEARCH_CANDIDATES = 200;

function safeSearch(value: string) {
  return value
    .slice(0, 80)
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function errorText(error: { message: string } | null, label: string) {
  if (error) throw new Error(`${label}: ${error.message}`);
}

async function hydrateChallenges(rows: Record<string, unknown>[], userId: string): Promise<ChallengeRecord[]> {
  if (!rows.length) return [];
  const supabase = await createClient();
  const challengeIds = rows.map((row) => String(row.id));
  const creatorIds = [...new Set(rows.map((row) => String(row.creator_id)))];
  const gameIds = [...new Set(rows.map((row) => row.game_id).filter((id): id is string => typeof id === "string"))];
  const [profilesResult, gamesResult, participantsResult] = await Promise.all([
    creatorIds.length
      ? supabase.from("profiles").select("id,username,full_name,avatar_url").in("id", creatorIds)
      : Promise.resolve({ data: [], error: null }),
    gameIds.length
      ? supabase.from("challenge_games").select("id,name,is_custom").in("id", gameIds)
      : Promise.resolve({ data: [], error: null }),
    challengeIds.length
      ? supabase.from("challenge_participants").select("challenge_id").eq("user_id", userId).in("challenge_id", challengeIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  errorText(profilesResult.error, "Could not load challenge creators");
  errorText(gamesResult.error, "Could not load challenge games");
  errorText(participantsResult.error, "Could not load your participation state");
  const profiles = new Map((profilesResult.data ?? []).map((profile) => [profile.id, profile as ChallengeProfile]));
  const games = new Map((gamesResult.data ?? []).map((game) => [game.id, game as ChallengeGame]));
  const participating = new Set((participantsResult.data ?? []).map((item) => item.challenge_id as string));
  return rows.map((row) => ({
    ...row,
    creator: profiles.get(String(row.creator_id)) ?? null,
    game: typeof row.game_id === "string" ? games.get(row.game_id) ?? null : null,
    is_participant: participating.has(String(row.id)),
  } as ChallengeRecord));
}

export async function getChallengeGames() {
  const supabase = await createClient();
  const { data, error } = await supabase.from("challenge_games").select("id,name,is_custom").order("name");
  errorText(error, "Could not load games");
  return (data ?? []) as ChallengeGame[];
}

export async function getChallengeWorkspace(userId: string, filters: ChallengeFilters = {}) {
  const supabase = await createClient();
  const page = Math.max(1, filters.page ?? 1);
  const search = safeSearch(filters.search ?? "");
  const baseQuery = () => {
    let query = supabase.from("challenge_discovery").select("*", { count: "exact" });
    if (filters.category) query = query.eq("category", filters.category);
    if (filters.format) query = query.eq("format", filters.format);
    if (filters.participation) query = query.eq("participation_mode", filters.participation);
    if (filters.status) query = query.eq("effective_status", filters.status);
    if (filters.game) query = query.eq("game_name", filters.game);
    return query;
  };

  let rows: Record<string, unknown>[] = [];
  let total = 0;
  if (filters.mine) {
    const { data: joined, error: joinedError } = await supabase.from("challenge_participants")
      .select("challenge_id").eq("user_id", userId).limit(1000);
    errorText(joinedError, "Could not load your joined challenges");
    const joinedIds = (joined ?? []).map((item) => item.challenge_id as string);
    let query = baseQuery();
    const ownerFilter = `creator_id.eq.${userId}`;
    query = joinedIds.length
      ? query.or(`${ownerFilter},id.in.(${joinedIds.join(",")})`)
      : query.eq("creator_id", userId);
    query = query.order(filters.sort === "newest" ? "created_at" : "starts_at", { ascending: filters.sort !== "newest" }).limit(200);
    const { data, error } = await query;
    errorText(error, "Could not load your challenges");
    rows = (data ?? []) as Record<string, unknown>[];
    total = rows.length;
    rows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  } else if (search) {
    const profilePattern = `%${search}%`;
    const { data: profiles, error: profileError } = await supabase.from("profiles").select("id")
      .or(`username.ilike.${profilePattern},full_name.ilike.${profilePattern}`)
      .eq("account_status", "active").eq("profile_visibility", "public").limit(100);
    errorText(profileError, "Could not search challenge creators");
    const creatorIds = (profiles ?? []).map((profile) => profile.id as string);
    const textQuery = baseQuery().textSearch("search_document", search, { config: "simple", type: "websearch" })
      .order(filters.sort === "newest" ? "created_at" : "starts_at", { ascending: filters.sort !== "newest" })
      .limit(MAX_SEARCH_CANDIDATES);
    const [textResult, creatorResult] = await Promise.all([
      textQuery,
      creatorIds.length
        ? baseQuery().in("creator_id", creatorIds)
          .order(filters.sort === "newest" ? "created_at" : "starts_at", { ascending: filters.sort !== "newest" })
          .limit(MAX_SEARCH_CANDIDATES)
        : Promise.resolve({ data: [], error: null }),
    ]);
    errorText(textResult.error, "Could not search challenges");
    errorText(creatorResult.error, "Could not search creator challenges");
    const unique = new Map<string, Record<string, unknown>>();
    for (const row of [...(textResult.data ?? []), ...(creatorResult.data ?? [])]) unique.set(row.id, row);
    rows = [...unique.values()].sort((left, right) => {
      const field = filters.sort === "newest" ? "created_at" : "starts_at";
      const order = String(left[field]).localeCompare(String(right[field]));
      return filters.sort === "newest" ? -order : order;
    });
    total = rows.length;
    rows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  } else {
    let query = baseQuery().order(filters.sort === "newest" ? "created_at" : "starts_at", {
      ascending: filters.sort !== "newest",
    });
    query = query.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
    const { data, count, error } = await query;
    errorText(error, "Could not load challenges");
    rows = (data ?? []) as Record<string, unknown>[];
    total = count ?? rows.length;
  }

  const { data: memberships, error: membershipsError } = await supabase.from("team_members")
    .select("team_id").eq("user_id", userId).in("role", ["leader", "admin"]).limit(100);
  errorText(membershipsError, "Could not load teams you manage");
  const managedTeamIds = (memberships ?? []).map((membership) => membership.team_id as string);
  const { data: managedTeams, error: teamsError } = managedTeamIds.length
    ? await supabase.from("teams").select("id,name").in("id", managedTeamIds).eq("status", "active").order("name")
    : { data: [], error: null };
  errorText(teamsError, "Could not load teams you manage");
  const { data: opponents, error: opponentsError } = await supabase.from("profiles")
    .select("id,username,full_name").eq("account_status", "active").eq("profile_visibility", "public")
    .neq("id", userId).order("full_name").limit(100);
  errorText(opponentsError, "Could not load public chess opponents");

  return {
    challenges: await hydrateChallenges(rows, userId),
    games: await getChallengeGames(),
    managedTeams: (managedTeams ?? []) as ChallengeTeam[],
    chessOpponents: (opponents ?? []) as ChallengeOpponent[],
    serverNow: new Date().toISOString(),
    page,
    pageSize: PAGE_SIZE,
    total,
    hasMore: page * PAGE_SIZE < total,
    error: "",
  };
}

export async function getChallengeDetail(challengeId: string, userId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.from("challenge_discovery")
    .select("*").eq("id", challengeId).maybeSingle();
  errorText(error, "Could not load challenge");
  if (!data) return null;
  const [challenge] = await hydrateChallenges([data as Record<string, unknown>], userId);
  const [adminResult, membershipsResult, ownEntryResult] = await Promise.all([
    supabase.rpc("is_event_admin"),
    supabase.from("team_members").select("team_id").eq("user_id", userId).in("role", ["leader", "admin"]).limit(100),
    challenge.is_participant
      ? supabase.from("challenge_participants").select("team_id").eq("challenge_id", challengeId).eq("user_id", userId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  errorText(adminResult.error, "Could not verify challenge administration access");
  errorText(membershipsResult.error, "Could not load teams you manage");
  errorText(ownEntryResult.error, "Could not load your challenge entry");
  const teamIds = (membershipsResult.data ?? []).map((membership) => membership.team_id as string);
  const { data: teams, error: teamsError } = teamIds.length
    ? await supabase.from("teams").select("id,name").in("id", teamIds).eq("status", "active").order("name")
    : { data: [], error: null };
  errorText(teamsError, "Could not load teams you manage");
  const canViewParticipants = challenge.creator_id === userId || challenge.is_participant || adminResult.data === true;
  const [participantsResult, matchResult, attemptResult] = await Promise.all([
    canViewParticipants
      ? supabase.rpc("get_challenge_participants", { target_challenge_id: challengeId })
      : Promise.resolve({ data: [], error: null }),
    challenge.challenge_type === "chess"
      ? supabase.from("challenge_chess_matches").select("id,player_one_id,player_two_id,status,proposed_result,proposed_by,result,winner_id")
        .eq("challenge_id", challengeId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    challenge.challenge_type === "ctf" && challenge.is_participant
      ? (() => {
        const query = supabase.from("challenge_ctf_attempts").select("attempt_count,solved_at").eq("challenge_id", challengeId);
        return ownEntryResult.data?.team_id
          ? query.eq("team_id", ownEntryResult.data.team_id).maybeSingle()
          : query.eq("user_id", userId).is("team_id", null).maybeSingle();
      })()
      : Promise.resolve({ data: null, error: null }),
  ]);
  errorText(participantsResult.error, "Could not load challenge participants");
  errorText(matchResult.error, "Could not load chess match");
  errorText(attemptResult.error, "Could not load your CTF attempt state");
  return {
    challenge,
    participants: participantsResult.data ?? [],
    managedTeams: (teams ?? []) as ChallengeTeam[],
    canViewParticipants,
    chessMatch: matchResult.data,
    ctfAttempt: attemptResult.data,
    serverNow: new Date().toISOString(),
  };
}