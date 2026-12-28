create table if not exists public.notification_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  friend_requests boolean not null default true,
  messages boolean not null default true,
  teams boolean not null default true,
  communities boolean not null default true,
  events boolean not null default true,
  announcements boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  kind text not null check (kind in (
    'friend_request', 'friend_request_accepted', 'direct_message',
    'team_join_request', 'team_join_accepted', 'team_invitation',
    'community_invitation', 'event_registration', 'event_update',
    'event_approved', 'event_rejected', 'official_announcement'
  )),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  body text not null default '' check (char_length(body) <= 500),
  href text check (href is null or (href ~ '^/' and href !~ '^//')),
  entity_id uuid,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists notifications_user_created_idx on public.notifications (user_id, created_at desc);
create index if not exists notifications_unread_idx on public.notifications (user_id, created_at desc) where not is_read;

alter table public.community_invitations
  add column if not exists invited_user_id uuid references auth.users (id) on delete cascade;

create table if not exists public.event_certificate_templates (
  event_id uuid primary key references public.events (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 3 and 120),
  description text not null check (char_length(btrim(description)) between 5 and 500),
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.event_certificates (
  id uuid primary key default gen_random_uuid(),
  certificate_code text not null unique check (certificate_code ~ '^EVT-[A-F0-9]{24}$'),
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  recipient_name text not null check (char_length(btrim(recipient_name)) between 2 and 80),
  title text not null check (char_length(btrim(title)) between 3 and 120),
  description text not null check (char_length(btrim(description)) between 5 and 500),
  issued_by uuid not null references auth.users (id) on delete restrict,
  issued_at timestamptz not null default now(),
  unique (event_id, user_id)
);

create index if not exists event_certificates_user_idx on public.event_certificates (user_id, issued_at desc);

create table if not exists public.team_achievements (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  event_id uuid references public.events (id) on delete set null,
  title text not null check (char_length(btrim(title)) between 3 and 120),
  description text not null check (char_length(btrim(description)) between 5 and 500),
  created_by uuid not null references auth.users (id) on delete restrict,
  awarded_at timestamptz not null default now()
);

create index if not exists team_achievements_awarded_idx on public.team_achievements (awarded_at desc);

create table if not exists public.competition_awards (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  place integer not null check (place between 1 and 100),
  award_title text not null check (char_length(btrim(award_title)) between 3 and 120),
  awarded_by uuid not null references auth.users (id) on delete restrict,
  awarded_at timestamptz not null default now(),
  unique (event_id, user_id)
);

create index if not exists competition_awards_place_idx on public.competition_awards (place, awarded_at desc);

create or replace function public.set_notification_preferences_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

drop trigger if exists set_notification_preferences_updated_at on public.notification_preferences;
create trigger set_notification_preferences_updated_at
before update on public.notification_preferences
for each row execute function public.set_notification_preferences_updated_at();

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
as $$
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
$$;

create or replace function public.initialize_notification_preferences()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notification_preferences (user_id) values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

create or replace function public.is_active_account_for(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p where p.id = target_user_id and p.account_status = 'active'
  );
$$;

drop trigger if exists initialize_notification_preferences on auth.users;
create trigger initialize_notification_preferences
after insert on auth.users
for each row execute function public.initialize_notification_preferences();

insert into public.notification_preferences (user_id)
select id from auth.users
on conflict (user_id) do nothing;

create or replace function public.notify_friend_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    perform public.create_notification(
      new.recipient_id, 'friend_request', 'New friend request',
      'Someone would like to connect with you.', '/friends?view=requests', new.id, new.sender_id
    );
  elsif tg_op = 'UPDATE' and old.status is distinct from new.status and new.status = 'accepted' then
    perform public.create_notification(
      new.sender_id, 'friend_request_accepted', 'Friend request accepted',
      'Your friend request was accepted.', '/friends', new.id, new.recipient_id
    );
  end if;
  return new;
end;
$$;

drop trigger if exists notify_friend_request on public.friend_requests;
create trigger notify_friend_request
after insert or update of status on public.friend_requests
for each row execute function public.notify_friend_request();

create or replace function public.notify_direct_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  recipient record;
  sender_name text;
begin
  select coalesce(p.full_name, 'A friend') into sender_name
  from public.profiles p where p.id = new.sender_id;
  for recipient in
    select cm.user_id
    from public.conversation_members cm
    where cm.conversation_id = new.conversation_id
      and cm.user_id <> new.sender_id
      and public.is_active_account_for(cm.user_id)
  loop
    perform public.create_notification(
      recipient.user_id, 'direct_message', 'New message from ' || coalesce(sender_name, 'a friend'),
      left(new.body, 180), '/messages', new.conversation_id, new.sender_id
    );
  end loop;
  return new;
end;
$$;

create or replace function public.is_active_account_for(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p where p.id = target_user_id and p.account_status = 'active'
  );
$$;

drop trigger if exists notify_direct_message on public.direct_messages;
create trigger notify_direct_message
after insert on public.direct_messages
for each row execute function public.notify_direct_message();

create or replace function public.notify_team_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  team_row record;
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    select t.id, t.name, t.username, t.leader_id into team_row
    from public.teams t where t.id = new.team_id;
    perform public.create_notification(
      team_row.leader_id, 'team_join_request', 'New team join request',
      'Someone requested to join ' || team_row.name || '.', '/teams/' || team_row.username, new.id, new.user_id
    );
  elsif tg_op = 'UPDATE' and old.status is distinct from new.status and new.status = 'accepted' then
    select t.name, t.username into team_row from public.teams t where t.id = new.team_id;
    perform public.create_notification(
      new.user_id, 'team_join_accepted', 'Team request accepted',
      'Your request to join ' || team_row.name || ' was accepted.', '/teams/' || team_row.username, new.id, auth.uid()
    );
  end if;
  return new;
end;
$$;

drop trigger if exists notify_team_request on public.team_join_requests;
create trigger notify_team_request
after insert or update of status on public.team_join_requests
for each row execute function public.notify_team_request();

create or replace function public.notify_team_invitation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  team_name text;
  team_username text;
  invited_user_id uuid;
begin
  if new.activity_type = 'member_joined' and new.details ->> 'invited' = 'true' then
    invited_user_id := (new.details ->> 'user_id')::uuid;
    select t.name, t.username into team_name, team_username from public.teams t where t.id = new.team_id;
    perform public.create_notification(
      invited_user_id, 'team_invitation', 'Team invitation',
      'You were added to ' || coalesce(team_name, 'a team') || '.',
      '/teams/' || team_username, new.team_id, new.actor_id
    );
  end if;
  return new;
end;
$$;

drop trigger if exists notify_team_invitation on public.team_activity;
create trigger notify_team_invitation
after insert on public.team_activity
for each row execute function public.notify_team_invitation();

create or replace function public.notify_community_invitation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  community_name text;
  community_slug text;
begin
  if new.invited_user_id is not null then
    select c.name, c.slug into community_name, community_slug
    from public.communities c where c.id = new.community_id;
    perform public.create_notification(
      new.invited_user_id, 'community_invitation', 'Community invitation',
      'You were invited to ' || coalesce(community_name, 'a community') || '.',
      '/community?invite=' || new.token::text, new.community_id, new.created_by
    );
  end if;
  return new;
end;
$$;

drop trigger if exists notify_community_invitation on public.community_invitations;
create trigger notify_community_invitation
after insert on public.community_invitations
for each row execute function public.notify_community_invitation();

create or replace function public.create_community_user_invitation(target_community_id uuid, target_username text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_user_id uuid;
  invitation_token uuid;
begin
  if not public.is_community_moderator(target_community_id) then
    raise exception using errcode = '42501', message = 'Only community moderators can invite members.';
  end if;
  if not exists (
    select 1 from public.communities c
    where c.id = target_community_id and c.status = 'active'
  ) then
    raise exception using errcode = 'P0002', message = 'This community is unavailable.';
  end if;
  select p.id into target_user_id
  from public.profiles p
  where p.username = lower(btrim(target_username)) and p.account_status = 'active';
  if target_user_id is null then
    raise exception using errcode = 'P0002', message = 'No active user was found with that username.';
  end if;
  if target_user_id = auth.uid() then
    raise exception using errcode = '23514', message = 'You cannot invite yourself.';
  end if;
  if exists (
    select 1 from public.community_members
    where community_id = target_community_id and user_id = target_user_id
  ) then
    raise exception using errcode = '23505', message = 'This user is already a community member.';
  end if;
  insert into public.community_invitations (community_id, created_by, invited_user_id, max_uses)
  values (target_community_id, auth.uid(), target_user_id, 1)
  returning token into invitation_token;
  return invitation_token;
end;
$$;

create or replace function public.accept_community_invitation(invitation_token uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  invitation public.community_invitations%rowtype;
begin
  if auth.uid() is null then
    raise exception using errcode = '28000', message = 'Authentication is required.';
  end if;

  select * into invitation
  from public.community_invitations
  where token = invitation_token
  for update;
  if not found or invitation.expires_at <= pg_catalog.now() or invitation.uses >= invitation.max_uses then
    raise exception using errcode = 'P0002', message = 'This invitation is invalid, expired, or already used.';
  end if;
  if invitation.invited_user_id is not null and invitation.invited_user_id <> auth.uid() then
    raise exception using errcode = '42501', message = 'This invitation was issued to another user.';
  end if;
  if not exists (
    select 1 from public.communities c
    where c.id = invitation.community_id and c.status = 'active'
  ) then
    raise exception using errcode = 'P0002', message = 'This community is unavailable.';
  end if;
  if exists (
    select 1 from public.community_bans
    where community_id = invitation.community_id and user_id = auth.uid()
  ) then
    raise exception using errcode = '42501', message = 'You are banned from this community.';
  end if;

  insert into public.community_members (community_id, user_id)
  values (invitation.community_id, auth.uid())
  on conflict (community_id, user_id) do nothing;
  update public.community_invitations set uses = uses + 1 where id = invitation.id;
  return invitation.community_id;
end;
$$;

create or replace function public.notify_event_registration()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  event_name text;
  event_slug text;
  should_notify boolean;
begin
  if tg_op = 'INSERT' then
    should_notify := new.status = 'confirmed';
  else
    should_notify := new.status = 'confirmed' and old.status is distinct from new.status;
  end if;
  if should_notify then
    select e.title, e.slug into event_name, event_slug from public.events e where e.id = new.event_id;
    perform public.create_notification(
      new.user_id, 'event_registration', 'Registration confirmed',
      'Your place for ' || event_name || ' is confirmed.',
      '/events/' || event_slug, new.event_id, null
    );
  end if;
  return new;
end;
$$;

drop trigger if exists notify_event_registration on public.event_registrations;
create trigger notify_event_registration
after insert or update of status on public.event_registrations
for each row execute function public.notify_event_registration();

create or replace function public.notify_event_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  recipient record;
  notification_kind text;
  notification_title text;
  notification_body text;
begin
  if old.status is distinct from new.status then
    if new.status = 'Approved' or new.status = 'Published' then
      notification_kind := 'event_approved';
      notification_title := 'Event approved';
      notification_body := 'Your event "' || new.title || '" was approved.';
    elsif new.status = 'Rejected' then
      notification_kind := 'event_rejected';
      notification_title := 'Event needs changes';
      notification_body := coalesce(new.rejection_reason, 'Your event "' || new.title || '" was not approved.');
    else
      notification_kind := 'event_update';
      notification_title := 'Event status updated';
      notification_body := '"' || new.title || '" is now ' || new.status || '.';
    end if;
    for recipient in
      select distinct eo.user_id
      from public.event_organizers eo
      where eo.event_id = new.id
      union
      select new.organizer_id
    loop
      perform public.create_notification(
        recipient.user_id, notification_kind, notification_title,
        notification_body, '/events/manage', new.id, new.reviewed_by
      );
    end loop;
  elsif old.title is distinct from new.title
    or old.starts_at is distinct from new.starts_at
    or old.ends_at is distinct from new.ends_at
    or old.venue is distinct from new.venue
    or old.description is distinct from new.description then
    for recipient in
      select r.user_id from public.event_registrations r
      where r.event_id = new.id and r.status = 'confirmed'
    loop
      perform public.create_notification(
        recipient.user_id, 'event_update', 'Event updated',
        '"' || new.title || '" has new event details.', '/events/' || new.slug, new.id, auth.uid()
      );
    end loop;
  end if;
  return new;
end;
$$;

drop trigger if exists notify_event_update on public.events;
create trigger notify_event_update
after update on public.events
for each row execute function public.notify_event_update();

create or replace function public.notify_official_announcement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  recipient record;
  should_notify boolean;
begin
  if tg_op = 'INSERT' then
    should_notify := new.is_published;
  else
    should_notify := new.is_published and not old.is_published;
  end if;
  if should_notify then
    for recipient in select p.id from public.profiles p where p.account_status = 'active' loop
      perform public.create_notification(
        recipient.id, 'official_announcement', new.title,
        new.body, '/announcements', new.id, new.created_by
      );
    end loop;
  end if;
  return new;
end;
$$;

drop trigger if exists notify_official_announcement on public.platform_announcements;
create trigger notify_official_announcement
after insert or update of is_published on public.platform_announcements
for each row execute function public.notify_official_announcement();

create or replace function public.set_notification_read(target_notification_id uuid, read_state boolean default true)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception using errcode = '28000', message = 'Authentication is required.'; end if;
  update public.notifications set is_read = read_state
  where id = target_notification_id and user_id = auth.uid();
end;
$$;

create or replace function public.set_all_notifications_read(read_state boolean default true)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed integer;
begin
  if auth.uid() is null then raise exception using errcode = '28000', message = 'Authentication is required.'; end if;
  update public.notifications set is_read = read_state
  where user_id = auth.uid() and is_read is distinct from read_state;
  get diagnostics changed = row_count;
  return changed;
end;
$$;

create or replace function public.issue_event_certificate_template(target_event_id uuid, certificate_title text, certificate_description text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_active_account() then
    raise exception using errcode = '42501', message = 'Your account is not active.';
  end if;
  if not public.is_event_manager(target_event_id) then
    raise exception using errcode = '42501', message = 'Only event organizers can create certificates.';
  end if;
  if char_length(btrim(certificate_title)) not between 3 and 120
    or char_length(btrim(certificate_description)) not between 5 and 500 then
    raise exception using errcode = '23514', message = 'Certificate title or description is invalid.';
  end if;
  insert into public.event_certificate_templates (event_id, title, description, created_by)
  values (target_event_id, btrim(certificate_title), btrim(certificate_description), auth.uid())
  on conflict (event_id) do update set
    title = excluded.title, description = excluded.description, created_by = excluded.created_by, updated_at = now();
end;
$$;

create or replace function public.issue_event_certificates(target_event_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  cert_template public.event_certificate_templates%rowtype;
  issued integer;
begin
  if not public.is_active_account() then
    raise exception using errcode = '42501', message = 'Your account is not active.';
  end if;
  if not public.is_event_manager(target_event_id) then
    raise exception using errcode = '42501', message = 'Only event organizers can issue certificates.';
  end if;
  if not exists (select 1 from public.events e where e.id = target_event_id and e.status = 'Completed') then
    raise exception using errcode = '23514', message = 'Certificates can only be issued after the event is completed.';
  end if;
  select * into cert_template from public.event_certificate_templates where event_id = target_event_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'Create a certificate template before issuing certificates.';
  end if;
  insert into public.event_certificates (certificate_code, event_id, user_id, recipient_name, title, description, issued_by)
  select
    'EVT-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 24)),
    target_event_id, p.id, p.full_name, cert_template.title, cert_template.description, auth.uid()
  from public.event_registrations r
  join public.profiles p on p.id = r.user_id and p.account_status = 'active'
  where r.event_id = target_event_id and r.status = 'confirmed'
  on conflict (event_id, user_id) do nothing;
  get diagnostics issued = row_count;
  return issued;
end;
$$;

create or replace function public.verify_event_certificate(certificate_id text)
returns table (
  certificate_code text,
  recipient_name text,
  title text,
  description text,
  event_title text,
  event_date timestamptz,
  issued_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.certificate_code, c.recipient_name, c.title, c.description, e.title, e.starts_at, c.issued_at
  from public.event_certificates c
  join public.events e on e.id = c.event_id
  where c.certificate_code = upper(btrim(certificate_id))
    and e.status in ('Completed', 'Published', 'Ongoing');
$$;

create or replace function public.award_competition_winner(target_event_id uuid, target_username text, award_place integer, award_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  winner_id uuid;
begin
  if not public.is_active_account() then
    raise exception using errcode = '42501', message = 'Your account is not active.';
  end if;
  if not public.is_event_manager(target_event_id) then
    raise exception using errcode = '42501', message = 'Only event organizers can record competition awards.';
  end if;
  if not exists (
    select 1 from public.events where id = target_event_id and status = 'Completed'
  ) then
    raise exception using errcode = '23514', message = 'Competition awards can only be recorded after the event is completed.';
  end if;
  if award_place not between 1 and 100 or char_length(btrim(award_name)) not between 3 and 120 then
    raise exception using errcode = '23514', message = 'Award place or title is invalid.';
  end if;
  select p.id into winner_id
  from public.profiles p
  join public.event_registrations r on r.user_id = p.id and r.event_id = target_event_id and r.status = 'confirmed'
  where p.username = lower(btrim(target_username)) and p.account_status = 'active';
  if winner_id is null then
    raise exception using errcode = '23514', message = 'The winner must be a confirmed event participant.';
  end if;
  insert into public.competition_awards (event_id, user_id, place, award_title, awarded_by)
  values (target_event_id, winner_id, award_place, btrim(award_name), auth.uid())
  on conflict (event_id, user_id) do update set place = excluded.place, award_title = excluded.award_title,
    awarded_by = excluded.awarded_by, awarded_at = now();
end;
$$;

create or replace function public.add_team_achievement(target_team_id uuid, achievement_title text, achievement_description text, related_event_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  achievement_id uuid;
begin
  if not public.is_active_account() then
    raise exception using errcode = '42501', message = 'Your account is not active.';
  end if;
  if not public.is_team_manager(target_team_id) then
    raise exception using errcode = '42501', message = 'Only team leaders and admins can record achievements.';
  end if;
  if char_length(btrim(achievement_title)) not between 3 and 120
    or char_length(btrim(achievement_description)) not between 5 and 500 then
    raise exception using errcode = '23514', message = 'Achievement title or description is invalid.';
  end if;
  if related_event_id is not null and not exists (
    select 1 from public.team_event_links tel where tel.team_id = target_team_id and tel.event_id = related_event_id
  ) then
    raise exception using errcode = '23514', message = 'Link the event to this team before recording its achievement.';
  end if;
  insert into public.team_achievements (team_id, event_id, title, description, created_by)
  values (target_team_id, related_event_id, btrim(achievement_title), btrim(achievement_description), auth.uid())
  returning id into achievement_id;
  return achievement_id;
end;
$$;

create or replace function public.leaderboard_data(leaderboard_kind text default 'participation')
returns table (
  rank bigint,
  subject_id uuid,
  subject_name text,
  username text,
  score bigint,
  detail text,
  href text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if leaderboard_kind = 'participation' then
    return query
    select row_number() over (order by count(*) desc, p.username), p.id, p.full_name, p.username,
      count(*)::bigint, 'Confirmed event registrations', '/users/' || p.username
    from public.event_registrations r
    join public.events e on e.id = r.event_id and e.status in ('Published', 'Ongoing', 'Completed')
    join public.profiles p on p.id = r.user_id and p.account_status = 'active'
    where r.status = 'confirmed'
    group by p.id, p.full_name, p.username
    order by count(*) desc, p.username limit 50;
  elsif leaderboard_kind = 'team-achievements' then
    return query
    select row_number() over (order by count(*) desc, t.username), t.id, t.name, t.username,
      count(*)::bigint, 'Recorded achievements', '/teams/' || t.username
    from public.team_achievements a
    join public.teams t on t.id = a.team_id and t.status = 'active' and t.visibility = 'public'
    group by t.id, t.name, t.username
    order by count(*) desc, t.username limit 50;
  elsif leaderboard_kind = 'winners' then
    return query
    select row_number() over (order by sum(101 - a.place) desc, p.username), p.id, p.full_name, p.username,
      sum(101 - a.place)::bigint, 'Competition awards · ' || count(*)::text || ' wins', '/users/' || p.username
    from public.competition_awards a
    join public.events e on e.id = a.event_id and e.status in ('Completed', 'Published')
    join public.profiles p on p.id = a.user_id and p.account_status = 'active'
    group by p.id, p.full_name, p.username
    order by sum(101 - a.place) desc, p.username limit 50;
  elsif leaderboard_kind = 'community' then
    return query
    select row_number() over (order by count(*) desc, p.username), p.id, p.full_name, p.username,
      count(*)::bigint, 'Messages in public communities', '/users/' || p.username
    from public.community_messages m
    join public.community_channels ch on ch.id = m.channel_id
    join public.communities c on c.id = ch.community_id and not c.is_private and c.status = 'active'
    join public.profiles p on p.id = m.author_id and p.account_status = 'active'
    where not ch.is_restricted
    group by p.id, p.full_name, p.username
    order by count(*) desc, p.username limit 50;
  else
    raise exception using errcode = '22023', message = 'Unknown leaderboard.';
  end if;
end;
$$;

alter table public.notification_preferences enable row level security;
alter table public.notifications enable row level security;
alter table public.event_certificate_templates enable row level security;
alter table public.event_certificates enable row level security;
alter table public.team_achievements enable row level security;
alter table public.competition_awards enable row level security;

revoke all on public.notification_preferences, public.notifications, public.event_certificate_templates,
  public.event_certificates, public.team_achievements, public.competition_awards from anon, authenticated;
grant select on public.notification_preferences, public.notifications, public.event_certificates,
  public.event_certificate_templates, public.team_achievements, public.competition_awards to authenticated;
grant update (friend_requests, messages, teams, communities, events, announcements)
  on public.notification_preferences to authenticated;
grant update (is_read) on public.notifications to authenticated;
grant delete on public.notifications to authenticated;

drop policy if exists "Active accounts access Eventify private storage" on storage.objects;
create policy "Active accounts access Eventify private storage"
  on storage.objects as restrictive for all to authenticated
  using (
    bucket_id not in ('community-uploads', 'direct-message-uploads', 'team-media')
    or public.is_active_account()
  )
  with check (
    bucket_id not in ('community-uploads', 'direct-message-uploads', 'team-media')
    or public.is_active_account()
  );

drop policy if exists "Users read own notification preferences" on public.notification_preferences;
create policy "Users read own notification preferences" on public.notification_preferences
  for select to authenticated using (user_id = auth.uid() and public.is_active_account());
drop policy if exists "Users update own notification preferences" on public.notification_preferences;
create policy "Users update own notification preferences" on public.notification_preferences
  for update to authenticated using (user_id = auth.uid() and public.is_active_account())
  with check (user_id = auth.uid() and public.is_active_account());

drop policy if exists "Users read own notifications" on public.notifications;
create policy "Users read own notifications" on public.notifications
  for select to authenticated using (user_id = auth.uid() and public.is_active_account());
drop policy if exists "Users update own notifications" on public.notifications;
create policy "Users update own notifications" on public.notifications
  for update to authenticated using (user_id = auth.uid() and public.is_active_account())
  with check (user_id = auth.uid() and public.is_active_account());
drop policy if exists "Users delete own notifications" on public.notifications;
create policy "Users delete own notifications" on public.notifications
  for delete to authenticated using (user_id = auth.uid() and public.is_active_account());

drop policy if exists "Event organizers manage certificate templates" on public.event_certificate_templates;
create policy "Event organizers manage certificate templates" on public.event_certificate_templates
  for select to authenticated using (public.is_event_manager(event_id));
drop policy if exists "Users see their issued certificates" on public.event_certificates;
create policy "Users see their issued certificates" on public.event_certificates
  for select to authenticated using (user_id = auth.uid() or public.is_event_manager(event_id));
drop policy if exists "Team members read team achievements" on public.team_achievements;
create policy "Team members read team achievements" on public.team_achievements
  for select to authenticated using (public.is_team_member(team_id) or exists (
    select 1 from public.teams t where t.id = team_id and t.visibility = 'public' and t.status = 'active'
  ));
drop policy if exists "Users read public competition awards" on public.competition_awards;
create policy "Users read public competition awards" on public.competition_awards
  for select to authenticated using (
    public.is_event_manager(event_id)
    or exists (select 1 from public.events e where e.id = event_id and e.status in ('Completed', 'Published'))
  );

drop policy if exists "Authenticated users view published platform announcements" on public.platform_announcements;
create policy "Authenticated users view published platform announcements" on public.platform_announcements
  for select to authenticated using (is_published and public.is_active_account());

revoke all on function public.create_notification(uuid, text, text, text, text, uuid, uuid) from public, anon, authenticated;
revoke all on function public.initialize_notification_preferences() from public, anon, authenticated;
revoke all on function public.notify_friend_request() from public, anon, authenticated;
revoke all on function public.notify_direct_message() from public, anon, authenticated;
revoke all on function public.notify_team_request() from public, anon, authenticated;
revoke all on function public.notify_team_invitation() from public, anon, authenticated;
revoke all on function public.notify_community_invitation() from public, anon, authenticated;
revoke all on function public.notify_event_registration() from public, anon, authenticated;
revoke all on function public.notify_event_update() from public, anon, authenticated;
revoke all on function public.notify_official_announcement() from public, anon, authenticated;
revoke all on function public.set_notification_preferences_updated_at() from public, anon, authenticated;
revoke all on function public.set_notification_read(uuid, boolean) from public, anon;
revoke all on function public.set_all_notifications_read(boolean) from public, anon;
revoke all on function public.issue_event_certificate_template(uuid, text, text) from public, anon;
revoke all on function public.issue_event_certificates(uuid) from public, anon;
revoke all on function public.verify_event_certificate(text) from public;
revoke all on function public.award_competition_winner(uuid, text, integer, text) from public, anon;
revoke all on function public.add_team_achievement(uuid, text, text, uuid) from public, anon;
revoke all on function public.leaderboard_data(text) from public, anon;
revoke all on function public.create_community_user_invitation(uuid, text) from public, anon;
revoke all on function public.accept_community_invitation(uuid) from public, anon;
revoke all on function public.is_active_account_for(uuid) from public, anon;
grant execute on function public.set_notification_read(uuid, boolean) to authenticated;
grant execute on function public.set_all_notifications_read(boolean) to authenticated;
grant execute on function public.issue_event_certificate_template(uuid, text, text) to authenticated;
grant execute on function public.issue_event_certificates(uuid) to authenticated;
grant execute on function public.verify_event_certificate(text) to anon, authenticated;
grant execute on function public.award_competition_winner(uuid, text, integer, text) to authenticated;
grant execute on function public.add_team_achievement(uuid, text, text, uuid) to authenticated;
grant execute on function public.leaderboard_data(text) to authenticated;
grant execute on function public.create_community_user_invitation(uuid, text) to authenticated;
grant execute on function public.accept_community_invitation(uuid) to authenticated;
grant execute on function public.is_active_account_for(uuid) to authenticated;

do $$
begin
  begin
    alter publication supabase_realtime add table public.notifications;
  exception
    when duplicate_object or undefined_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.team_achievements;
  exception
    when duplicate_object or undefined_object then null;
  end;
end
$$;
