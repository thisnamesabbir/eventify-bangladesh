begin;

alter table public.notification_preferences
  add column if not exists challenges boolean not null default true;
grant update (challenges) on public.notification_preferences to authenticated;

alter table public.notifications
  drop constraint if exists notifications_kind_check;
alter table public.notifications
  add constraint notifications_kind_check check (kind in (
    'friend_request', 'friend_request_accepted', 'direct_message',
    'team_join_request', 'team_join_accepted', 'team_invitation',
    'community_invitation', 'event_registration', 'event_update',
    'event_approved', 'event_rejected', 'official_announcement',
    'challenge_join', 'challenge_invitation', 'challenge_update',
    'challenge_cancelled', 'challenge_result'
  ));

create or replace function public.create_notification(
  target_user_id uuid,
  notification_kind text,
  notification_title text,
  notification_body text,
  notification_href text,
  notification_entity_id uuid,
  notification_actor_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  enabled boolean;
begin
  if target_user_id is null or target_user_id = notification_actor_id then
    return;
  end if;
  select case notification_kind
    when 'friend_request' then coalesce(p.friend_requests, true)
    when 'friend_request_accepted' then coalesce(p.friend_requests, true)
    when 'direct_message' then coalesce(p.messages, true)
    when 'team_join_request' then coalesce(p.teams, true)
    when 'team_join_accepted' then coalesce(p.teams, true)
    when 'team_invitation' then coalesce(p.teams, true)
    when 'community_invitation' then coalesce(p.communities, true)
    when 'event_registration' then coalesce(p.events, true)
    when 'event_update' then coalesce(p.events, true)
    when 'event_approved' then coalesce(p.events, true)
    when 'event_rejected' then coalesce(p.events, true)
    when 'official_announcement' then coalesce(p.announcements, true)
    when 'challenge_join' then coalesce(p.challenges, true)
    when 'challenge_invitation' then coalesce(p.challenges, true)
    when 'challenge_update' then coalesce(p.challenges, true)
    when 'challenge_cancelled' then coalesce(p.challenges, true)
    when 'challenge_result' then coalesce(p.challenges, true)
    else false
  end into enabled
  from public.notification_preferences p where p.user_id = target_user_id;
  enabled := coalesce(enabled, true);
  if not enabled then return; end if;

  insert into public.notifications (user_id, actor_id, kind, title, body, href, entity_id)
  values (
    target_user_id, notification_actor_id, notification_kind,
    left(btrim(notification_title), 160), left(coalesce(notification_body, ''), 500),
    case when notification_href ~ '^/' and notification_href !~ '^//' then notification_href else null end,
    notification_entity_id
  );
end;
$function$;

create table public.challenge_games (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  normalized_name text generated always as (
    lower(regexp_replace(btrim(name), '\s+', ' ', 'g'))
  ) stored unique,
  is_custom boolean not null default false,
  created_at timestamptz not null default now()
);

insert into public.challenge_games (name) values
  ('PUBG Mobile'), ('Free Fire'), ('Mobile Legends: Bang Bang'),
  ('Call of Duty: Mobile'), ('Valorant'), ('Counter-Strike 2'), ('Dota 2'),
  ('League of Legends'), ('Fortnite'), ('Minecraft'), ('Roblox'), ('eFootball'),
  ('EA SPORTS FC'), ('Rocket League'), ('Apex Legends'), ('Clash of Clans'),
  ('Clash Royale'), ('Brawl Stars'), ('Chess'), ('Among Us')
on conflict (normalized_name) do nothing;

create table public.challenges (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references auth.users (id) on delete restrict,
  title text not null check (char_length(btrim(title)) between 4 and 120),
  description text not null check (char_length(btrim(description)) between 10 and 5000),
  category text not null check (category in (
    'Gaming', 'Esports', 'Chess', 'CTF', 'Programming',
    'Hackathon', 'Robotics', 'ICT', 'Quiz', 'Other'
  )),
  challenge_type text not null check (challenge_type in (
    'competition', 'ctf', 'chess', 'programming', 'hackathon', 'quiz', 'other'
  )),
  game_id uuid references public.challenge_games (id) on delete set null,
  game_name text check (game_name is null or char_length(game_name) between 2 and 80),
  search_document tsvector generated always as (
    to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(description, '') || ' ' || coalesce(game_name, ''))
  ) stored,
  participation_mode text not null check (participation_mode in ('individual', 'team', 'either')),
  format text not null check (format in ('online', 'offline', 'hybrid')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  registration_deadline timestamptz not null,
  max_entries integer not null check (max_entries between 1 and 10000),
  entry_count integer not null default 0 check (entry_count >= 0),
  status text not null default 'open' check (status in (
    'draft', 'open', 'full', 'ongoing', 'completed', 'cancelled'
  )),
  cover_image_url text check (cover_image_url is null or char_length(cover_image_url) <= 2048),
  rules text not null default '' check (char_length(rules) <= 6000),
  requirements text not null default '' check (char_length(requirements) <= 4000),
  prize_details text not null default '' check (char_length(prize_details) <= 2000),
  difficulty text check (difficulty is null or difficulty in ('beginner', 'intermediate', 'advanced', 'expert')),
  external_url text check (external_url is null or char_length(external_url) <= 2048),
  team_size_min integer,
  team_size_max integer,
  tags text[] not null default '{}' check (
    cardinality(tags) <= 12 and array_position(tags, null) is null
  ),
  ctf_category text check (ctf_category is null or ctf_category in (
    'Web', 'Crypto', 'Forensics', 'Reverse Engineering', 'OSINT', 'Miscellaneous'
  )),
  ctf_instructions text not null default '' check (char_length(ctf_instructions) <= 8000),
  ctf_max_attempts integer not null default 10 check (ctf_max_attempts between 1 and 1000),
  chess_time_control text check (chess_time_control is null or char_length(chess_time_control) <= 80),
  chess_format text check (chess_format is null or chess_format in ('friendly', 'tournament')),
  target_opponent_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check (registration_deadline <= starts_at),
  check (max_entries >= entry_count),
  check (
    (participation_mode = 'individual' and team_size_min is null and team_size_max is null)
    or (participation_mode in ('team', 'either') and team_size_min between 1 and 100
      and team_size_max between team_size_min and 100)
  ),
  check (
    (challenge_type = 'ctf' and category = 'CTF' and ctf_category is not null
      and char_length(btrim(ctf_instructions)) >= 5)
    or (challenge_type <> 'ctf' and ctf_category is null and ctf_instructions = '')
  ),
  check (
    (challenge_type = 'chess' and category = 'Chess' and participation_mode = 'individual'
      and max_entries = 1 and chess_format is not null)
    or (challenge_type <> 'chess' and target_opponent_id is null and chess_time_control is null and chess_format is null)
  ),
  check (target_opponent_id is null or challenge_type = 'chess'),
  check (external_url is null or external_url ~* '^https?://'),
  check (cover_image_url is null or cover_image_url ~* '^https?://')
);

create index challenges_discovery_idx on public.challenges (status, starts_at, created_at desc);
create index challenges_category_idx on public.challenges (category, starts_at);
create index challenges_creator_idx on public.challenges (creator_id, created_at desc);
create index challenges_game_idx on public.challenges (game_id, starts_at);
create index challenges_search_idx on public.challenges using gin (search_document);

create table public.challenge_participants (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  team_id uuid references public.teams (id) on delete cascade,
  joined_at timestamptz not null default now(),
  unique (challenge_id, user_id)
);
create unique index challenge_participants_team_unique_idx
  on public.challenge_participants (challenge_id, team_id) where team_id is not null;
create index challenge_participants_user_idx on public.challenge_participants (user_id, joined_at desc);

create table public.challenge_ctf_secrets (
  challenge_id uuid primary key references public.challenges (id) on delete cascade,
  expected_flag text not null check (char_length(expected_flag) between 1 and 256),
  created_at timestamptz not null default now()
);

create table public.challenge_ctf_attempts (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  team_id uuid references public.teams (id) on delete cascade,
  attempt_count integer not null default 0 check (attempt_count >= 0),
  solved_at timestamptz,
  last_attempt_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (challenge_id, user_id)
);
create unique index challenge_ctf_attempts_team_idx
  on public.challenge_ctf_attempts (challenge_id, team_id) where team_id is not null;

create table public.challenge_chess_matches (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null unique references public.challenges (id) on delete cascade,
  player_one_id uuid not null references auth.users (id) on delete restrict,
  player_two_id uuid not null references auth.users (id) on delete restrict,
  status text not null default 'scheduled' check (status in (
    'scheduled', 'in_progress', 'awaiting_confirmation', 'disputed', 'completed', 'cancelled'
  )),
  proposed_result text check (proposed_result is null or proposed_result in ('player_one_win', 'player_two_win', 'draw')),
  proposed_by uuid references auth.users (id) on delete set null,
  result text check (result is null or result in ('player_one_win', 'player_two_win', 'draw')),
  winner_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (player_one_id <> player_two_id),
  check ((result is null and winner_id is null) or (result = 'draw' and winner_id is null)
    or (result = 'player_one_win' and winner_id = player_one_id)
    or (result = 'player_two_win' and winner_id = player_two_id))
);

create table public.challenge_reports (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  reporter_id uuid not null references auth.users (id) on delete cascade,
  report_target text not null default 'challenge' check (report_target in ('challenge', 'creator')),
  reason_category text not null check (reason_category in (
    'abusive_content', 'fraudulent_prize', 'cheating', 'other'
  )),
  reason text not null check (char_length(btrim(reason)) between 5 and 1000),
  status text not null default 'pending' check (status in ('pending', 'reviewed', 'dismissed')),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (challenge_id, reporter_id, report_target)
);
create index challenge_reports_pending_idx on public.challenge_reports (created_at desc) where status = 'pending';

create table public.challenge_moderation_history (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  actor_id uuid not null references auth.users (id) on delete restrict,
  action text not null check (action in ('report_reviewed', 'report_dismissed', 'challenge_cancelled', 'chess_result_resolved')),
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);
create index challenge_moderation_history_idx on public.challenge_moderation_history (challenge_id, created_at desc);

create or replace function public.is_challenge_creator(target_challenge_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.challenges c where c.id = target_challenge_id and c.creator_id = auth.uid());
$$;

create or replace function public.is_challenge_participant(target_challenge_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.challenge_participants p where p.challenge_id = target_challenge_id and p.user_id = auth.uid());
$$;

create or replace function public.get_challenge_participants(target_challenge_id uuid)
returns table (
  user_id uuid,
  team_id uuid,
  joined_at timestamptz,
  full_name text,
  username text,
  avatar_url text
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or not coalesce(public.is_active_account(), false)
    or not (public.is_challenge_creator(target_challenge_id)
      or public.is_challenge_participant(target_challenge_id)
      or public.is_event_admin()) then
    raise exception using errcode = '42501', message = 'Join this challenge to view its participant list.';
  end if;
  return query
  select participant.user_id, participant.team_id, participant.joined_at,
    case when profile.profile_visibility = 'public' or profile.id = auth.uid() then profile.full_name else null end,
    case when profile.profile_visibility = 'public' or profile.id = auth.uid() then profile.username else null end,
    case when profile.profile_visibility = 'public' or profile.id = auth.uid() then profile.avatar_url else null end
  from public.challenge_participants participant
  left join public.profiles profile on profile.id = participant.user_id
    and profile.account_status = 'active'
    and (profile.profile_visibility = 'public' or profile.id = auth.uid())
  where participant.challenge_id = target_challenge_id
  order by participant.joined_at
  limit 100;
end;
$function$;

create or replace function public.set_challenge_updated_at()
returns trigger language plpgsql set search_path = ''
as $$ begin new.updated_at := pg_catalog.now(); return new; end; $$;

create trigger set_challenge_updated_at before update on public.challenges
for each row execute function public.set_challenge_updated_at();
create trigger set_challenge_chess_updated_at before update on public.challenge_chess_matches
for each row execute function public.set_challenge_updated_at();

create or replace function public.sync_challenge_entry_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  target_id uuid;
  delta integer;
begin
  target_id := case when tg_op = 'INSERT' then new.challenge_id else old.challenge_id end;
  delta := case when tg_op = 'INSERT' then 1 else -1 end;
  update public.challenges c
  set entry_count = greatest(c.entry_count + delta, 0),
      status = case
        when c.status in ('draft', 'cancelled', 'completed') then c.status
        when c.ends_at <= pg_catalog.now() then 'completed'
        when c.starts_at <= pg_catalog.now() then 'ongoing'
        when c.entry_count + delta >= c.max_entries then 'full'
        else 'open'
      end
  where c.id = target_id;
  if tg_op = 'INSERT' then return new; end if;
  return old;
end;
$function$;

create trigger sync_challenge_entry_count_after_change
after insert or delete on public.challenge_participants
for each row execute function public.sync_challenge_entry_count();

create or replace view public.challenge_discovery
with (security_invoker = true)
as
select c.*,
  case
    when c.status in ('draft', 'cancelled') then c.status
    when c.ends_at <= pg_catalog.now() then 'completed'
    when c.starts_at <= pg_catalog.now() then 'ongoing'
    when c.entry_count >= c.max_entries then 'full'
    else 'open'
  end as effective_status
from public.challenges c;

create or replace function public.create_challenge(challenge_data jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  current_user_id uuid := auth.uid();
  challenge_id uuid;
  selected_game_id uuid;
  target_opponent uuid;
  target_type text := challenge_data->>'challenge_type';
  target_category text := challenge_data->>'category';
  target_mode text := challenge_data->>'participation_mode';
  target_start timestamptz;
  target_end timestamptz;
  target_deadline timestamptz;
  target_max integer;
  target_team_min integer;
  target_team_max integer;
  target_tags text[];
  target_game_name text := nullif(pg_catalog.btrim(challenge_data->>'game_name'), '');
  target_title text := pg_catalog.btrim(challenge_data->>'title');
  target_description text := pg_catalog.btrim(challenge_data->>'description');
  target_status text := coalesce(challenge_data->>'status', 'open');
  target_flag text := nullif(pg_catalog.btrim(challenge_data->>'ctf_flag'), '');
begin
  if current_user_id is null or not coalesce(public.is_active_account(), false) then
    raise exception using errcode = '42501', message = 'An active authenticated account is required.';
  end if;
  if jsonb_typeof(challenge_data) <> 'object' then
    raise exception using errcode = '22023', message = 'Challenge details are invalid.';
  end if;
  if char_length(target_title) not between 4 and 120
    or char_length(target_description) not between 10 and 5000 then
    raise exception using errcode = '23514', message = 'Enter a title and description within the allowed lengths.';
  end if;
  if target_category not in ('Gaming', 'Esports', 'Chess', 'CTF', 'Programming', 'Hackathon', 'Robotics', 'ICT', 'Quiz', 'Other')
    or target_type not in ('competition', 'ctf', 'chess', 'programming', 'hackathon', 'quiz', 'other')
    or target_mode not in ('individual', 'team', 'either')
    or challenge_data->>'format' not in ('online', 'offline', 'hybrid') then
    raise exception using errcode = '23514', message = 'Choose a supported category, type, participation mode, and format.';
  end if;
  if target_status not in ('draft', 'open') then
    raise exception using errcode = '23514', message = 'New challenges can only be saved as drafts or opened for registration.';
  end if;
  target_start := (challenge_data->>'starts_at')::timestamptz;
  target_end := (challenge_data->>'ends_at')::timestamptz;
  target_deadline := (challenge_data->>'registration_deadline')::timestamptz;
  target_max := (challenge_data->>'max_entries')::integer;
  if target_start <= pg_catalog.now() or target_end <= target_start
    or target_deadline > target_start or (target_status = 'open' and target_deadline <= pg_catalog.now())
    or target_max not between 1 and 10000 then
    raise exception using errcode = '23514', message = 'Check the start, end, registration deadline, and capacity values.';
  end if;
  if target_mode in ('team', 'either') then
    target_team_min := (challenge_data->>'team_size_min')::integer;
    target_team_max := (challenge_data->>'team_size_max')::integer;
    if target_team_min not between 1 and 100 or target_team_max not between target_team_min and 100 then
      raise exception using errcode = '23514', message = 'Set a valid minimum and maximum team size.';
    end if;
  end if;
  if target_type = 'ctf' then
    if target_category <> 'CTF'
      or challenge_data->>'ctf_category' not in ('Web', 'Crypto', 'Forensics', 'Reverse Engineering', 'OSINT', 'Miscellaneous')
      or char_length(pg_catalog.btrim(challenge_data->>'ctf_instructions')) not between 5 and 8000
      or coalesce((challenge_data->>'ctf_max_attempts')::integer, 10) not between 1 and 1000
      or target_flag is null or char_length(target_flag) not between 1 and 256 then
      raise exception using errcode = '23514', message = 'CTF category, instructions, required flag, or attempt limit is invalid.';
    end if;
  elsif target_flag is not null then
    raise exception using errcode = '23514', message = 'Expected flags are only supported on CTF challenges.';
  end if;
  if target_type = 'chess' then
    if target_category <> 'Chess' or target_mode <> 'individual' or target_max <> 1
      or challenge_data->>'chess_format' not in ('friendly', 'tournament') then
      raise exception using errcode = '23514', message = 'Chess challenges are individual matches for one opponent.';
    end if;
    target_opponent := nullif(challenge_data->>'target_opponent_id', '')::uuid;
    if target_opponent is not null and (target_opponent = current_user_id or not public.is_active_account_for(target_opponent)) then
      raise exception using errcode = '23514', message = 'Choose a different active opponent.';
    end if;
  elsif nullif(challenge_data->>'target_opponent_id', '') is not null then
    raise exception using errcode = '23514', message = 'A selected opponent is only supported for chess challenges.';
  end if;
  if nullif(challenge_data->>'external_url', '') is not null
    and (char_length(challenge_data->>'external_url') > 2048 or challenge_data->>'external_url' !~* '^https?://') then
    raise exception using errcode = '23514', message = 'External links must be valid HTTP or HTTPS URLs.';
  end if;
  if nullif(challenge_data->>'cover_image_url', '') is not null
    and (char_length(challenge_data->>'cover_image_url') > 2048 or challenge_data->>'cover_image_url' !~* '^https?://') then
    raise exception using errcode = '23514', message = 'Cover image links must be valid HTTP or HTTPS URLs.';
  end if;
  if char_length(coalesce(challenge_data->>'rules', '')) > 6000
    or char_length(coalesce(challenge_data->>'requirements', '')) > 4000
    or char_length(coalesce(challenge_data->>'prize_details', '')) > 2000 then
    raise exception using errcode = '23514', message = 'Rules, requirements, or prize details exceed the allowed length.';
  end if;
  if target_game_name is not null then
    if char_length(target_game_name) not between 2 and 80 then
      raise exception using errcode = '23514', message = 'Game names must be between 2 and 80 characters.';
    end if;
    insert into public.challenge_games (name, is_custom)
    values (pg_catalog.regexp_replace(target_game_name, '\s+', ' ', 'g'), true)
    on conflict (normalized_name) do update set is_custom = public.challenge_games.is_custom
    returning id into selected_game_id;
  end if;
  if jsonb_typeof(challenge_data->'tags') = 'array' then
    select coalesce(array_agg(pg_catalog.left(pg_catalog.btrim(value), 30)), '{}'::text[])
    into target_tags
    from jsonb_array_elements_text(challenge_data->'tags') as item(value)
    where char_length(pg_catalog.btrim(value)) between 1 and 30;
    if cardinality(target_tags) > 12 then
      raise exception using errcode = '23514', message = 'Use no more than 12 tags.';
    end if;
  else
    target_tags := '{}'::text[];
  end if;

  insert into public.challenges (
    creator_id, title, description, category, challenge_type, game_id, game_name,
    participation_mode, format, starts_at, ends_at, registration_deadline,
    max_entries, status, cover_image_url, rules, requirements, prize_details,
    difficulty, external_url, team_size_min, team_size_max, tags, ctf_category,
    ctf_instructions, ctf_max_attempts, chess_time_control, chess_format, target_opponent_id
  ) values (
    current_user_id, target_title, target_description, target_category, target_type, selected_game_id, target_game_name,
    target_mode, challenge_data->>'format', target_start, target_end, target_deadline,
    target_max, target_status, nullif(challenge_data->>'cover_image_url', ''),
    coalesce(challenge_data->>'rules', ''), coalesce(challenge_data->>'requirements', ''),
    coalesce(challenge_data->>'prize_details', ''), nullif(challenge_data->>'difficulty', ''),
    nullif(challenge_data->>'external_url', ''), target_team_min, target_team_max,
    target_tags, case when target_type = 'ctf' then challenge_data->>'ctf_category' end,
    case when target_type = 'ctf' then pg_catalog.btrim(challenge_data->>'ctf_instructions') else '' end,
    case when target_type = 'ctf' then coalesce((challenge_data->>'ctf_max_attempts')::integer, 10) else 10 end,
    case when target_type = 'chess' then nullif(challenge_data->>'chess_time_control', '') end,
    case when target_type = 'chess' then challenge_data->>'chess_format' end,
    target_opponent
  ) returning id into challenge_id;

  if target_type = 'ctf' and target_flag is not null then
    insert into public.challenge_ctf_secrets (challenge_id, expected_flag)
    values (challenge_id, target_flag);
  end if;
  if target_opponent is not null then
    perform public.create_notification(
      target_opponent, 'challenge_invitation', 'Chess challenge invitation',
      target_title, '/gaming/challenges/' || challenge_id::text, challenge_id, current_user_id
    );
  end if;
  return challenge_id;
end;
$function$;

create or replace function public.join_challenge(target_challenge_id uuid, target_team_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  current_user_id uuid := auth.uid();
  target public.challenges%rowtype;
  target_team public.teams%rowtype;
  participant_id uuid;
  team_size integer;
  active_team_size integer;
begin
  if current_user_id is null or not coalesce(public.is_active_account(), false) then
    raise exception using errcode = '42501', message = 'An active authenticated account is required.';
  end if;
  if target_team_id is not null then
    select * into target from public.challenges c where c.id = target_challenge_id;
    if not found or target.status in ('draft', 'cancelled', 'completed') then
      raise exception using errcode = 'P0002', message = 'This challenge is not open for participation.';
    end if;
    select * into target_team from public.teams where id = target_team_id for update;
    if not found then
      raise exception using errcode = '23514', message = 'This team is unavailable.';
    end if;
  end if;
  select * into target from public.challenges c where c.id = target_challenge_id for update;
  if not found or target.status in ('draft', 'cancelled', 'completed') then
    raise exception using errcode = 'P0002', message = 'This challenge is not open for participation.';
  end if;
  if target.creator_id = current_user_id then
    raise exception using errcode = '42501', message = 'Challenge creators cannot join their own challenge.';
  end if;
  if target.target_opponent_id is not null and target.target_opponent_id <> current_user_id then
    raise exception using errcode = '42501', message = 'This chess challenge is addressed to another player.';
  end if;
  if target.registration_deadline <= pg_catalog.now() or target.starts_at <= pg_catalog.now()
    or target.ends_at <= pg_catalog.now() then
    raise exception using errcode = '23514', message = 'Registration is closed for this challenge.';
  end if;
  if target.entry_count >= target.max_entries then
    raise exception using errcode = '23514', message = 'This challenge is full.';
  end if;
  if target_team_id is null and target.participation_mode = 'team' then
    raise exception using errcode = '23514', message = 'This challenge requires a team entry.';
  end if;
  if target_team_id is not null then
    if target.participation_mode = 'individual' or target.challenge_type = 'chess'
      or not public.is_team_manager(target_team_id) then
      raise exception using errcode = '42501', message = 'A team manager must submit an eligible team entry.';
    end if;
    if target_team.status <> 'active' then
      raise exception using errcode = '23514', message = 'Only active teams can join a challenge.';
    end if;
    perform 1
    from public.team_members tm
    join public.profiles profile on profile.id = tm.user_id
    where tm.team_id = target_team_id
    order by profile.id
    for share of profile;
    select count(*), count(*) filter (where profile.account_status = 'active')
    into team_size, active_team_size
    from public.team_members tm
    left join public.profiles profile on profile.id = tm.user_id
    where tm.team_id = target_team_id;
    if team_size = 0 or active_team_size <> team_size then
      raise exception using errcode = '23514', message = 'Every team member must have an active Eventify account.';
    end if;
    if team_size < target.team_size_min or team_size > target.team_size_max then
      raise exception using errcode = '23514', message = 'This team does not meet the challenge team-size requirements.';
    end if;
  end if;
  insert into public.challenge_participants (challenge_id, user_id, team_id)
  values (target_challenge_id, current_user_id, target_team_id)
  on conflict do nothing returning id into participant_id;
  if participant_id is null then
    raise exception using errcode = '23505', message = 'You or this team already joined the challenge.';
  end if;
  if target.challenge_type = 'chess' then
    insert into public.challenge_chess_matches (
      challenge_id, player_one_id, player_two_id
    ) values (target.id, target.creator_id, current_user_id);
  end if;
  perform public.create_notification(
    target.creator_id, 'challenge_join', 'A participant joined your challenge',
    target.title, '/gaming/challenges/' || target.id::text, target.id, current_user_id
  );
  return participant_id;
end;
$function$;

create or replace function public.update_challenge(target_challenge_id uuid, challenge_data jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  target public.challenges%rowtype;
  next_start timestamptz := (challenge_data->>'starts_at')::timestamptz;
  next_end timestamptz := (challenge_data->>'ends_at')::timestamptz;
  next_deadline timestamptz := (challenge_data->>'registration_deadline')::timestamptz;
  next_max integer := (challenge_data->>'max_entries')::integer;
begin
  if auth.uid() is null or not coalesce(public.is_active_account(), false) then
    raise exception using errcode = '42501', message = 'An active authenticated account is required.';
  end if;
  select * into target from public.challenges where id = target_challenge_id for update;
  if not found or target.creator_id <> auth.uid()
    or target.status not in ('draft', 'open', 'full') or target.starts_at <= pg_catalog.now() then
    raise exception using errcode = '42501', message = 'You cannot edit this challenge.';
  end if;
  if char_length(pg_catalog.btrim(challenge_data->>'title')) not between 4 and 120
    or char_length(pg_catalog.btrim(challenge_data->>'description')) not between 10 and 5000
    or next_start <= pg_catalog.now() or next_end <= next_start
    or next_deadline > next_start or next_deadline <= pg_catalog.now()
    or next_max not between target.entry_count and 10000 then
    raise exception using errcode = '23514', message = 'Check the title, description, dates, and capacity.';
  end if;
  if char_length(coalesce(challenge_data->>'rules', '')) > 6000
    or char_length(coalesce(challenge_data->>'requirements', '')) > 4000
    or char_length(coalesce(challenge_data->>'prize_details', '')) > 2000
    or (nullif(challenge_data->>'external_url', '') is not null
      and (challenge_data->>'external_url' !~* '^https?://' or char_length(challenge_data->>'external_url') > 2048)) then
    raise exception using errcode = '23514', message = 'Challenge details or external link are invalid.';
  end if;
  if challenge_data->>'status' = 'draft' and target.entry_count > 0 then
    raise exception using errcode = '23514', message = 'A challenge with participants cannot be returned to draft.';
  end if;
  update public.challenges set
    title = pg_catalog.btrim(challenge_data->>'title'),
    description = pg_catalog.btrim(challenge_data->>'description'),
    starts_at = next_start,
    ends_at = next_end,
    registration_deadline = next_deadline,
    max_entries = next_max,
    status = case when challenge_data->>'status' = 'draft' then 'draft'
      when entry_count >= next_max then 'full' else 'open' end,
    rules = coalesce(challenge_data->>'rules', ''),
    requirements = coalesce(challenge_data->>'requirements', ''),
    prize_details = coalesce(challenge_data->>'prize_details', ''),
    external_url = nullif(challenge_data->>'external_url', '')
  where id = target_challenge_id;
  for target in select * from public.challenges where id = target_challenge_id loop
    perform public.create_notification(
      participant.user_id, 'challenge_update', 'Challenge details updated',
      target.title, '/gaming/challenges/' || target.id::text, target.id, auth.uid()
    )
    from public.challenge_participants participant
    where participant.challenge_id = target.id;
  end loop;
end;
$function$;

create or replace function public.leave_challenge(target_challenge_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  target public.challenges%rowtype;
begin
  if auth.uid() is null or not coalesce(public.is_active_account(), false) then
    raise exception using errcode = '42501', message = 'An active authenticated account is required.';
  end if;
  select * into target from public.challenges where id = target_challenge_id for update;
  if not found or target.starts_at <= pg_catalog.now() or target.status in ('cancelled', 'completed') then
    raise exception using errcode = '23514', message = 'Participation can no longer be cancelled.';
  end if;
  delete from public.challenge_participants
  where challenge_id = target_challenge_id and user_id = auth.uid();
  if not found then
    raise exception using errcode = 'P0002', message = 'No participation was found for this account.';
  end if;
end;
$function$;

create or replace function public.cancel_challenge(target_challenge_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  target public.challenges%rowtype;
  participant record;
begin
  if auth.uid() is null or not coalesce(public.is_active_account(), false) then
    raise exception using errcode = '42501', message = 'An active authenticated account is required.';
  end if;
  select * into target from public.challenges where id = target_challenge_id for update;
  if not found or (target.creator_id <> auth.uid() and not public.is_event_admin()) then
    raise exception using errcode = '42501', message = 'You cannot cancel this challenge.';
  end if;
  if target.status in ('cancelled', 'completed') then
    raise exception using errcode = '23514', message = 'This challenge is already closed.';
  end if;
  update public.challenges set status = 'cancelled' where id = target_challenge_id;
  update public.challenge_chess_matches set
    status = 'cancelled', proposed_result = null, proposed_by = null
  where challenge_id = target_challenge_id
    and status in ('scheduled', 'in_progress', 'awaiting_confirmation', 'disputed');
  for participant in select user_id from public.challenge_participants where challenge_id = target_challenge_id loop
    perform public.create_notification(
      participant.user_id, 'challenge_cancelled', 'Challenge cancelled',
      target.title, '/gaming/challenges/' || target.id::text, target.id, auth.uid()
    );
  end loop;
  insert into public.challenge_moderation_history (challenge_id, actor_id, action, details)
  values (target_challenge_id, auth.uid(), 'challenge_cancelled', '{}'::jsonb);
end;
$function$;

create or replace function public.submit_ctf_flag(target_challenge_id uuid, submitted_flag text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  target public.challenges%rowtype;
  expected text;
  current_attempts integer;
  is_correct boolean;
  submitting_team_id uuid;
  submitting_team public.teams%rowtype;
  confirmed_team_id uuid;
  team_member_count integer;
  active_team_member_count integer;
  attempt_row public.challenge_ctf_attempts%rowtype;
begin
  if auth.uid() is null or not coalesce(public.is_active_account(), false) then
    raise exception using errcode = '42501', message = 'An active authenticated account is required.';
  end if;
  if char_length(coalesce(submitted_flag, '')) not between 1 and 256 then
    raise exception using errcode = '23514', message = 'Enter a flag between 1 and 256 characters.';
  end if;
  select participant.team_id into submitting_team_id
  from public.challenge_participants participant
  where participant.challenge_id = target_challenge_id and participant.user_id = auth.uid();
  if not found then
    raise exception using errcode = '42501', message = 'Join this challenge before submitting a flag.';
  end if;
  if submitting_team_id is not null then
    select * into submitting_team from public.teams where id = submitting_team_id for update;
    if not found then
      raise exception using errcode = '42501', message = 'The challenge team is no longer available.';
    end if;
  end if;
  select * into target from public.challenges where id = target_challenge_id for update;
  if not found or target.challenge_type <> 'ctf' or target.status in ('draft', 'cancelled', 'completed') then
    raise exception using errcode = 'P0002', message = 'This CTF challenge is unavailable.';
  end if;
  select participant.team_id into confirmed_team_id
  from public.challenge_participants participant
  where participant.challenge_id = target_challenge_id and participant.user_id = auth.uid()
  for update;
  if not found or confirmed_team_id is distinct from submitting_team_id then
    raise exception using errcode = '42501', message = 'Join this challenge before submitting a flag.';
  end if;
  if submitting_team_id is not null then
    if submitting_team.status <> 'active'
      or not public.is_team_manager(submitting_team_id) then
      raise exception using errcode = '42501', message = 'Only the current manager of an active team can submit its CTF flag.';
    end if;
    perform 1
    from public.team_members tm
    join public.profiles profile on profile.id = tm.user_id
    where tm.team_id = submitting_team_id
    order by profile.id
    for share of profile;
    select count(*), count(*) filter (where profile.account_status = 'active')
    into team_member_count, active_team_member_count
    from public.team_members tm
    left join public.profiles profile on profile.id = tm.user_id
    where tm.team_id = submitting_team_id;
    if team_member_count = 0 or active_team_member_count <> team_member_count then
      raise exception using errcode = '42501', message = 'All members of this team must have active Eventify accounts to submit a flag.';
    end if;
  elsif target.participation_mode = 'team' then
    raise exception using errcode = '42501', message = 'Team CTF submissions must be made by the team manager.';
  end if;
  select expected_flag into expected from public.challenge_ctf_secrets where challenge_id = target_challenge_id;
  if expected is null then
    raise exception using errcode = 'P0002', message = 'This challenge does not use flag submissions.';
  end if;
  if submitting_team_id is not null then
    select * into attempt_row from public.challenge_ctf_attempts
    where challenge_id = target_challenge_id and team_id = submitting_team_id for update;
  else
    select * into attempt_row from public.challenge_ctf_attempts
    where challenge_id = target_challenge_id and user_id = auth.uid() and team_id is null for update;
  end if;
  if not found then
    insert into public.challenge_ctf_attempts (challenge_id, user_id, team_id)
    values (target_challenge_id, auth.uid(), submitting_team_id)
    returning * into attempt_row;
  end if;
  current_attempts := attempt_row.attempt_count;
  if attempt_row.solved_at is not null then
    return jsonb_build_object('correct', true, 'attempts_remaining', greatest(target.ctf_max_attempts - current_attempts, 0));
  end if;
  if current_attempts >= target.ctf_max_attempts then
    raise exception using errcode = '23514', message = 'You have used all attempts for this challenge.';
  end if;
  if attempt_row.last_attempt_at > pg_catalog.now() - interval '2 seconds' then
    raise exception using errcode = 'P0001', message = 'Please wait before submitting another flag.';
  end if;
  is_correct := btrim(submitted_flag) = expected;
  current_attempts := current_attempts + 1;
  update public.challenge_ctf_attempts set
    attempt_count = current_attempts,
    solved_at = case when is_correct then pg_catalog.now() else null end,
    last_attempt_at = pg_catalog.now(),
    updated_at = pg_catalog.now()
  where id = attempt_row.id;
  return jsonb_build_object(
    'correct', is_correct,
    'attempts_remaining', greatest(target.ctf_max_attempts - current_attempts, 0)
  );
end;
$function$;

create or replace function public.report_challenge_result(target_match_id uuid, reported_result text)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  match_row public.challenge_chess_matches%rowtype;
  resolved_winner uuid;
begin
  if auth.uid() is null or not coalesce(public.is_active_account(), false) then
    raise exception using errcode = '42501', message = 'An active authenticated account is required.';
  end if;
  if reported_result not in ('player_one_win', 'player_two_win', 'draw') then
    raise exception using errcode = '23514', message = 'Choose a valid match result.';
  end if;
  select * into match_row from public.challenge_chess_matches where id = target_match_id for update;
  if not found or auth.uid() not in (match_row.player_one_id, match_row.player_two_id)
    or match_row.status in ('completed', 'cancelled') then
    raise exception using errcode = '42501', message = 'You cannot report a result for this match.';
  end if;
  if match_row.proposed_result is null then
    update public.challenge_chess_matches set
      proposed_result = reported_result, proposed_by = auth.uid(), status = 'awaiting_confirmation'
    where id = target_match_id;
    perform public.create_notification(
      case when auth.uid() = match_row.player_one_id then match_row.player_two_id else match_row.player_one_id end,
      'challenge_result', 'Chess result needs confirmation',
      'Your opponent submitted a match result.',
      '/gaming/challenges/' || match_row.challenge_id::text, match_row.challenge_id, auth.uid()
    );
    return 'awaiting_confirmation';
  end if;
  if match_row.proposed_by = auth.uid() then
    raise exception using errcode = '23514', message = 'The other player must confirm this result.';
  end if;
  if match_row.proposed_result <> reported_result then
    update public.challenge_chess_matches set status = 'disputed' where id = target_match_id;
    return 'disputed';
  end if;
  resolved_winner := case reported_result
    when 'player_one_win' then match_row.player_one_id
    when 'player_two_win' then match_row.player_two_id
    else null
  end;
  update public.challenge_chess_matches set
    status = 'completed', result = reported_result, winner_id = resolved_winner
  where id = target_match_id;
  update public.challenges set status = 'completed' where id = match_row.challenge_id;
  perform public.create_notification(
    match_row.player_one_id, 'challenge_result', 'Chess match result confirmed',
    reported_result, '/gaming/challenges/' || match_row.challenge_id::text, match_row.challenge_id, auth.uid()
  );
  perform public.create_notification(
    match_row.player_two_id, 'challenge_result', 'Chess match result confirmed',
    reported_result, '/gaming/challenges/' || match_row.challenge_id::text, match_row.challenge_id, auth.uid()
  );
  return 'completed';
end;
$function$;

create or replace function public.start_chess_match(target_match_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  match_row public.challenge_chess_matches%rowtype;
begin
  if auth.uid() is null or not coalesce(public.is_active_account(), false) then
    raise exception using errcode = '42501', message = 'An active authenticated account is required.';
  end if;
  select * into match_row from public.challenge_chess_matches where id = target_match_id for update;
  if not found or auth.uid() not in (match_row.player_one_id, match_row.player_two_id)
    or match_row.status <> 'scheduled' then
    raise exception using errcode = '42501', message = 'You cannot start this chess match.';
  end if;
  update public.challenge_chess_matches set status = 'in_progress' where id = target_match_id;
  perform public.create_notification(
    case when auth.uid() = match_row.player_one_id then match_row.player_two_id else match_row.player_one_id end,
    'challenge_update', 'Chess match started',
    'Your opponent started the match.',
    '/gaming/challenges/' || match_row.challenge_id::text, match_row.challenge_id, auth.uid()
  );
end;
$function$;

create or replace function public.resolve_chess_match(target_match_id uuid, resolved_result text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  match_row public.challenge_chess_matches%rowtype;
  resolved_winner uuid;
begin
  if auth.uid() is null or not public.is_event_admin() then
    raise exception using errcode = '42501', message = 'Administrator access is required.';
  end if;
  if resolved_result not in ('player_one_win', 'player_two_win', 'draw') then
    raise exception using errcode = '23514', message = 'Choose a valid match result.';
  end if;
  select * into match_row from public.challenge_chess_matches where id = target_match_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Chess match not found.'; end if;
  resolved_winner := case resolved_result
    when 'player_one_win' then match_row.player_one_id
    when 'player_two_win' then match_row.player_two_id
    else null
  end;
  update public.challenge_chess_matches set
    status = 'completed', result = resolved_result, winner_id = resolved_winner
  where id = target_match_id;
  update public.challenges set status = 'completed' where id = match_row.challenge_id;
  perform public.create_notification(
    match_row.player_one_id, 'challenge_result', 'Chess match result resolved',
    resolved_result, '/gaming/challenges/' || match_row.challenge_id::text, match_row.challenge_id, auth.uid()
  );
  perform public.create_notification(
    match_row.player_two_id, 'challenge_result', 'Chess match result resolved',
    resolved_result, '/gaming/challenges/' || match_row.challenge_id::text, match_row.challenge_id, auth.uid()
  );
  insert into public.challenge_moderation_history (challenge_id, actor_id, action, details)
  values (match_row.challenge_id, auth.uid(), 'chess_result_resolved', jsonb_build_object('result', resolved_result));
end;
$function$;

create or replace function public.report_challenge(
  target_challenge_id uuid,
  report_target text,
  report_category text,
  report_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  report_id uuid;
  reportable boolean;
begin
  if auth.uid() is null or not coalesce(public.is_active_account(), false) then
    raise exception using errcode = '42501', message = 'An active authenticated account is required.';
  end if;
  if report_target not in ('challenge', 'creator')
    or report_category not in ('abusive_content', 'fraudulent_prize', 'cheating', 'other')
    or char_length(btrim(coalesce(report_reason, ''))) not between 5 and 1000 then
    raise exception using errcode = '23514', message = 'Choose a report reason and provide 5 to 1,000 characters of detail.';
  end if;
  if public.is_challenge_creator(target_challenge_id) then
    raise exception using errcode = '42501', message = 'You cannot report your own challenge.';
  end if;
  select exists (
    select 1 from public.challenges c
    where c.id = target_challenge_id
      and (c.status <> 'draft' or c.creator_id = auth.uid() or public.is_event_admin())
      and (c.target_opponent_id is null or c.target_opponent_id = auth.uid()
        or c.creator_id = auth.uid() or public.is_event_admin())
  ) into reportable;
  if not reportable then
    raise exception using errcode = '42501', message = 'This challenge is unavailable for reporting.';
  end if;
  insert into public.challenge_reports (challenge_id, reporter_id, report_target, reason_category, reason)
  values (target_challenge_id, auth.uid(), report_target, report_category, btrim(report_reason))
  returning id into report_id;
  return report_id;
end;
$function$;

create or replace function public.review_challenge_report(
  target_report_id uuid,
  new_status text,
  cancel_reported_challenge boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  report_row public.challenge_reports%rowtype;
  participant record;
begin
  if auth.uid() is null or not public.is_event_admin() then
    raise exception using errcode = '42501', message = 'Administrator access is required.';
  end if;
  if new_status not in ('reviewed', 'dismissed') then
    raise exception using errcode = '23514', message = 'Choose a supported report status.';
  end if;
  select * into report_row from public.challenge_reports where id = target_report_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Challenge report not found.'; end if;
  update public.challenge_reports set status = new_status, reviewed_by = auth.uid(), reviewed_at = pg_catalog.now()
  where id = target_report_id;
  if cancel_reported_challenge then
    perform public.cancel_challenge(report_row.challenge_id);
  end if;
  insert into public.challenge_moderation_history (challenge_id, actor_id, action, details)
  values (
    report_row.challenge_id, auth.uid(),
    case when new_status = 'reviewed' then 'report_reviewed' else 'report_dismissed' end,
    jsonb_build_object('report_id', target_report_id, 'cancelled', cancel_reported_challenge)
  );
end;
$function$;

alter table public.challenge_games enable row level security;
alter table public.challenges enable row level security;
alter table public.challenge_participants enable row level security;
alter table public.challenge_ctf_secrets enable row level security;
alter table public.challenge_ctf_attempts enable row level security;
alter table public.challenge_chess_matches enable row level security;
alter table public.challenge_reports enable row level security;
alter table public.challenge_moderation_history enable row level security;

do $function$
begin
  if exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_catalog.pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'challenges') then
      alter publication supabase_realtime add table public.challenges;
    end if;
    if not exists (select 1 from pg_catalog.pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'challenge_participants') then
      alter publication supabase_realtime add table public.challenge_participants;
    end if;
    if not exists (select 1 from pg_catalog.pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'challenge_chess_matches') then
      alter publication supabase_realtime add table public.challenge_chess_matches;
    end if;
  end if;
end;
$function$;

revoke all on public.challenge_games, public.challenges, public.challenge_participants,
  public.challenge_ctf_secrets, public.challenge_ctf_attempts,
  public.challenge_chess_matches, public.challenge_reports,
  public.challenge_moderation_history from anon, authenticated;
grant select on public.challenge_games, public.challenges, public.challenge_participants,
  public.challenge_ctf_attempts, public.challenge_chess_matches,
  public.challenge_reports, public.challenge_moderation_history to authenticated;
grant select on public.challenge_discovery to authenticated;
drop policy if exists "Active users read challenge games" on public.challenge_games;
create policy "Active users read challenge games" on public.challenge_games
  for select to authenticated using (public.is_active_account());
drop policy if exists "Active users read discoverable challenges" on public.challenges;
create policy "Active users read discoverable challenges" on public.challenges
  for select to authenticated using (
    public.is_active_account()
    and (status <> 'draft' or creator_id = auth.uid() or public.is_event_admin())
    and (target_opponent_id is null or target_opponent_id = auth.uid()
      or creator_id = auth.uid() or public.is_event_admin())
  );
drop policy if exists "Creators update their eligible challenges" on public.challenges;
create policy "Creators update their eligible challenges" on public.challenges
  for update to authenticated using (
    creator_id = auth.uid() and status in ('draft', 'open', 'full') and starts_at > pg_catalog.now()
    and public.is_active_account()
  ) with check (
    creator_id = auth.uid() and status in ('draft', 'open', 'full') and starts_at > pg_catalog.now()
    and public.is_active_account()
  );
drop policy if exists "Users and managers read challenge entries" on public.challenge_participants;
create policy "Users and managers read challenge entries" on public.challenge_participants
  for select to authenticated using (
    user_id = auth.uid() or public.is_challenge_creator(challenge_id) or public.is_event_admin()
  );
drop policy if exists "Users read own CTF attempt totals" on public.challenge_ctf_attempts;
create policy "Users read own CTF attempt totals" on public.challenge_ctf_attempts
  for select to authenticated using (
    public.is_active_account()
    and (
      (user_id = auth.uid() and team_id is null)
      or public.is_challenge_creator(challenge_id) or public.is_event_admin()
      or (team_id is not null and public.is_team_manager(team_id))
    )
  );
drop policy if exists "Players and challenge managers read chess matches" on public.challenge_chess_matches;
create policy "Players and challenge managers read chess matches" on public.challenge_chess_matches
  for select to authenticated using (
    auth.uid() in (player_one_id, player_two_id)
    or public.is_challenge_creator(challenge_id) or public.is_event_admin()
  );
drop policy if exists "Administrators review challenge reports" on public.challenge_reports;
create policy "Administrators review challenge reports" on public.challenge_reports
  for select to authenticated using (public.is_event_admin());
drop policy if exists "Administrators read challenge moderation history" on public.challenge_moderation_history;
create policy "Administrators read challenge moderation history" on public.challenge_moderation_history
  for select to authenticated using (public.is_event_admin());

drop policy if exists "Challenge viewers authorize private realtime topics" on realtime.messages;
create policy "Challenge viewers authorize private realtime topics" on realtime.messages
  for select to authenticated using (
    case
      when pg_catalog.split_part(topic, ':', 1) = 'challenge'
        and pg_catalog.split_part(topic, ':', 2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and topic = 'challenge:' || pg_catalog.split_part(topic, ':', 2)
      then public.is_active_account()
        and exists (
          select 1 from public.challenges c
          where c.id = pg_catalog.split_part(topic, ':', 2)::uuid
            and (c.status <> 'draft' or c.creator_id = auth.uid() or public.is_event_admin())
            and (c.target_opponent_id is null or c.target_opponent_id = auth.uid()
              or c.creator_id = auth.uid() or public.is_event_admin())
        )
      else false
    end
  );

revoke all on function public.is_challenge_creator(uuid) from public, anon;
revoke all on function public.is_challenge_participant(uuid) from public, anon;
revoke all on function public.get_challenge_participants(uuid) from public, anon;
revoke all on function public.set_challenge_updated_at() from public, anon, authenticated;
revoke all on function public.sync_challenge_entry_count() from public, anon, authenticated;
revoke all on function public.create_challenge(jsonb) from public, anon;
revoke all on function public.update_challenge(uuid, jsonb) from public, anon;
revoke all on function public.join_challenge(uuid, uuid) from public, anon;
revoke all on function public.leave_challenge(uuid) from public, anon;
revoke all on function public.cancel_challenge(uuid) from public, anon;
revoke all on function public.submit_ctf_flag(uuid, text) from public, anon;
revoke all on function public.report_challenge_result(uuid, text) from public, anon;
revoke all on function public.start_chess_match(uuid) from public, anon;
revoke all on function public.resolve_chess_match(uuid, text) from public, anon;
revoke all on function public.report_challenge(uuid, text, text, text) from public, anon;
revoke all on function public.review_challenge_report(uuid, text, boolean) from public, anon;
grant execute on function public.is_challenge_creator(uuid) to authenticated;
grant execute on function public.is_challenge_participant(uuid) to authenticated;
grant execute on function public.get_challenge_participants(uuid) to authenticated;
grant execute on function public.create_challenge(jsonb) to authenticated;
grant execute on function public.update_challenge(uuid, jsonb) to authenticated;
grant execute on function public.join_challenge(uuid, uuid) to authenticated;
grant execute on function public.leave_challenge(uuid) to authenticated;
grant execute on function public.cancel_challenge(uuid) to authenticated;
grant execute on function public.submit_ctf_flag(uuid, text) to authenticated;
grant execute on function public.report_challenge_result(uuid, text) to authenticated;
grant execute on function public.start_chess_match(uuid) to authenticated;
grant execute on function public.resolve_chess_match(uuid, text) to authenticated;
grant execute on function public.report_challenge(uuid, text, text, text) to authenticated;
grant execute on function public.review_challenge_report(uuid, text, boolean) to authenticated;

notify pgrst, 'reload schema';

commit;