create table if not exists public.communities (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 3 and 80),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 90),
  description text not null default '' check (char_length(description) <= 1000),
  is_private boolean not null default false,
  owner_id uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists communities_discovery_idx
  on public.communities (is_private, created_at desc);

create table if not exists public.community_bans (
  community_id uuid not null references public.communities (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  banned_by uuid not null references auth.users (id) on delete restrict,
  reason text not null default '' check (char_length(reason) <= 500),
  created_at timestamptz not null default now(),
  primary key (community_id, user_id)
);

create table if not exists public.community_members (
  community_id uuid not null references public.communities (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'moderator', 'member')),
  muted_until timestamptz,
  joined_at timestamptz not null default now(),
  primary key (community_id, user_id)
);

create index if not exists community_members_user_idx
  on public.community_members (user_id, joined_at desc);

create table if not exists public.community_channels (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities (id) on delete cascade,
  name text not null check (name ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  description text not null default '' check (char_length(description) <= 300),
  is_restricted boolean not null default false,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  unique (community_id, name)
);

create index if not exists community_channels_community_idx
  on public.community_channels (community_id, position, created_at);

create table if not exists public.community_channel_members (
  channel_id uuid not null references public.community_channels (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  granted_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (channel_id, user_id)
);

create table if not exists public.community_invitations (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities (id) on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  created_by uuid not null references auth.users (id) on delete cascade,
  expires_at timestamptz not null default (now() + interval '7 days'),
  max_uses integer not null default 1 check (max_uses between 1 and 100),
  uses integer not null default 0 check (uses >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.community_messages (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.community_channels (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete restrict,
  reply_to uuid references public.community_messages (id) on delete set null,
  body text not null default '' check (char_length(body) <= 4000),
  attachment_path text check (attachment_path is null or char_length(attachment_path) <= 500),
  attachment_name text check (attachment_name is null or char_length(attachment_name) <= 255),
  attachment_mime text check (attachment_mime is null or char_length(attachment_mime) <= 120),
  attachment_size bigint check (attachment_size is null or attachment_size between 1 and 10485760),
  edited_at timestamptz,
  created_at timestamptz not null default now(),
  check (char_length(btrim(body)) > 0 or attachment_path is not null),
  check (attachment_mime is null or attachment_mime in (
    'image/jpeg', 'image/png', 'image/webp', 'image/gif',
    'application/pdf', 'text/plain', 'application/zip'
  )),
  check (
    (attachment_path is null and attachment_name is null and attachment_mime is null and attachment_size is null)
    or (attachment_path is not null and attachment_name is not null and attachment_mime is not null and attachment_size is not null)
  )
);

create index if not exists community_messages_channel_idx
  on public.community_messages (channel_id, created_at desc, id desc);
create index if not exists community_messages_search_idx
  on public.community_messages using gin (to_tsvector('simple', body));

create table if not exists public.community_message_reactions (
  message_id uuid not null references public.community_messages (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  emoji text not null check (emoji in ('👍', '❤️', '😂', '🎉', '👀', '🔥')),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);

create table if not exists public.community_message_reports (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.community_messages (id) on delete cascade,
  reporter_id uuid not null references auth.users (id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 3 and 500),
  status text not null default 'open' check (status in ('open', 'reviewed', 'dismissed')),
  created_at timestamptz not null default now(),
  unique (message_id, reporter_id)
);

create table if not exists public.community_channel_reads (
  channel_id uuid not null references public.community_channels (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (channel_id, user_id)
);

create or replace function public.is_community_member(target_community_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.community_members cm
    where cm.community_id = target_community_id
      and cm.user_id = auth.uid()
  );
$$;

create or replace function public.is_community_moderator(target_community_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.community_members cm
    where cm.community_id = target_community_id
      and cm.user_id = auth.uid()
      and cm.role in ('owner', 'moderator')
  );
$$;

create or replace function public.can_access_community_channel(target_channel_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.community_channels ch
    join public.community_members cm on cm.community_id = ch.community_id and cm.user_id = auth.uid()
    where ch.id = target_channel_id
      and (
        not ch.is_restricted
        or cm.role in ('owner', 'moderator')
        or exists (
          select 1 from public.community_channel_members ccm
          where ccm.channel_id = ch.id and ccm.user_id = auth.uid()
        )
      )
  );
$$;

create or replace function public.can_moderate_community_channel(target_channel_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.community_channels ch
    where ch.id = target_channel_id
      and public.is_community_moderator(ch.community_id)
  );
$$;

create or replace function public.create_community_defaults()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.community_members (community_id, user_id, role)
  values (new.id, new.owner_id, 'owner');

  insert into public.community_channels (community_id, name, description, position)
  values
    (new.id, 'general', 'A place for everyday conversation.', 0),
    (new.id, 'announcements', 'Important updates from community moderators.', 1);

  return new;
end;
$$;

drop trigger if exists create_community_defaults on public.communities;
create trigger create_community_defaults
  after insert on public.communities
  for each row execute function public.create_community_defaults();

create or replace function public.join_public_community(target_community_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception using errcode = '28000', message = 'Authentication is required.';
  end if;
  if not exists (
    select 1 from public.communities c
    where c.id = target_community_id and not c.is_private
  ) then
    raise exception using errcode = '42501', message = 'This community is private or unavailable.';
  end if;
  if exists (
    select 1 from public.community_bans b
    where b.community_id = target_community_id and b.user_id = auth.uid()
  ) then
    raise exception using errcode = '42501', message = 'You are banned from this community.';
  end if;

  insert into public.community_members (community_id, user_id)
  values (target_community_id, auth.uid())
  on conflict (community_id, user_id) do nothing;
end;
$$;

create or replace function public.leave_community(target_community_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.community_members
  where community_id = target_community_id
    and user_id = auth.uid()
    and role <> 'owner';
  if not found and exists (
    select 1 from public.community_members
    where community_id = target_community_id and user_id = auth.uid() and role = 'owner'
  ) then
    raise exception using errcode = '23514', message = 'Transfer ownership or delete the community before leaving.';
  end if;
end;
$$;

create or replace function public.create_community_invitation(
  target_community_id uuid,
  invitation_max_uses integer default 1
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  invitation_token uuid;
begin
  if not public.is_community_moderator(target_community_id) then
    raise exception using errcode = '42501', message = 'Only community moderators can invite members.';
  end if;
  if invitation_max_uses < 1 or invitation_max_uses > 100 then
    raise exception using errcode = '23514', message = 'Invitation use limit must be between 1 and 100.';
  end if;

  insert into public.community_invitations (community_id, created_by, max_uses)
  values (target_community_id, auth.uid(), invitation_max_uses)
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

create or replace function public.set_community_member_role(
  target_community_id uuid,
  target_user_id uuid,
  target_role text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.communities
    where id = target_community_id and owner_id = auth.uid()
  ) then
    raise exception using errcode = '42501', message = 'Only the owner can manage moderator roles.';
  end if;
  if target_role not in ('moderator', 'member') or target_user_id = auth.uid() then
    raise exception using errcode = '23514', message = 'Invalid role change.';
  end if;
  update public.community_members
  set role = target_role
  where community_id = target_community_id and user_id = target_user_id and role <> 'owner';
  if not found then
    raise exception using errcode = 'P0002', message = 'Community member not found.';
  end if;
end;
$$;

create or replace function public.moderate_community_member(
  target_community_id uuid,
  target_user_id uuid,
  action text,
  duration_minutes integer default null,
  ban_reason text default ''
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_community_moderator(target_community_id) then
    raise exception using errcode = '42501', message = 'You do not have moderation permission.';
  end if;
  if target_user_id = auth.uid() or exists (
    select 1 from public.community_members
    where community_id = target_community_id and user_id = target_user_id and role = 'owner'
  ) then
    raise exception using errcode = '42501', message = 'The owner or your own membership cannot be moderated.';
  end if;

  if action = 'mute' then
    if duration_minutes is null or duration_minutes < 1 or duration_minutes > 10080 then
      raise exception using errcode = '23514', message = 'Mute duration must be from 1 minute to 7 days.';
    end if;
    update public.community_members
    set muted_until = pg_catalog.now() + pg_catalog.make_interval(mins => duration_minutes)
    where community_id = target_community_id and user_id = target_user_id;
    if not found then
      raise exception using errcode = 'P0002', message = 'Community member not found.';
    end if;
  elsif action = 'remove' then
    delete from public.community_members
    where community_id = target_community_id and user_id = target_user_id;
  elsif action = 'ban' then
    delete from public.community_members
    where community_id = target_community_id and user_id = target_user_id;
    insert into public.community_bans (community_id, user_id, banned_by, reason)
    values (target_community_id, target_user_id, auth.uid(), coalesce(ban_reason, ''))
    on conflict (community_id, user_id) do update
      set banned_by = excluded.banned_by, reason = excluded.reason, created_at = pg_catalog.now();
  else
    raise exception using errcode = '23514', message = 'Unknown moderation action.';
  end if;
end;
$$;

create or replace function public.grant_community_channel_access(target_channel_id uuid, target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_community_id uuid;
begin
  select community_id into target_community_id from public.community_channels where id = target_channel_id;
  if target_community_id is null or not public.is_community_moderator(target_community_id) then
    raise exception using errcode = '42501', message = 'You do not have permission to manage this channel.';
  end if;
  if not exists (
    select 1 from public.community_members
    where community_id = target_community_id and user_id = target_user_id
  ) then
    raise exception using errcode = '23514', message = 'Channel access can only be granted to community members.';
  end if;
  insert into public.community_channel_members (channel_id, user_id, granted_by)
  values (target_channel_id, target_user_id, auth.uid())
  on conflict do nothing;
end;
$$;

create or replace function public.revoke_community_channel_access(target_channel_id uuid, target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_community_id uuid;
begin
  select community_id into target_community_id from public.community_channels where id = target_channel_id;
  if target_community_id is null or not public.is_community_moderator(target_community_id) then
    raise exception using errcode = '42501', message = 'You do not have permission to manage this channel.';
  end if;
  delete from public.community_channel_members
  where channel_id = target_channel_id and user_id = target_user_id;
end;
$$;

create or replace function public.send_community_message(
  target_channel_id uuid,
  message_body text,
  reply_message_id uuid default null,
  file_path text default null,
  file_name text default null,
  file_mime text default null,
  file_size bigint default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  message_id uuid;
  target_community_id uuid;
begin
  select community_id into target_community_id
  from public.community_channels where id = target_channel_id;
  if target_community_id is null or not public.can_access_community_channel(target_channel_id) then
    raise exception using errcode = '42501', message = 'You cannot access this channel.';
  end if;
  if exists (
    select 1 from public.community_members
    where community_id = target_community_id and user_id = auth.uid() and muted_until > pg_catalog.now()
  ) then
    raise exception using errcode = '42501', message = 'You are muted in this community.';
  end if;
  if file_path is not null and (
    pg_catalog.split_part(file_path, '/', 1) <> target_channel_id::text
    or pg_catalog.split_part(file_path, '/', 2) <> auth.uid()::text
    or file_size is null or file_size < 1 or file_size > 10485760
  ) then
    raise exception using errcode = '23514', message = 'Invalid attachment.';
  end if;
  if reply_message_id is not null and not exists (
    select 1 from public.community_messages
    where id = reply_message_id and channel_id = target_channel_id
  ) then
    raise exception using errcode = '23514', message = 'Reply target is not in this channel.';
  end if;

  insert into public.community_messages (
    channel_id, author_id, reply_to, body, attachment_path, attachment_name, attachment_mime, attachment_size
  )
  values (
    target_channel_id, auth.uid(), reply_message_id, coalesce(message_body, ''),
    file_path, file_name, file_mime, file_size
  )
  returning id into message_id;
  return message_id;
end;
$$;

create or replace function public.set_community_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

create or replace function public.set_community_message_edited_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.body is distinct from old.body then
    new.edited_at := pg_catalog.now();
  end if;
  return new;
end;
$$;

drop trigger if exists set_community_message_edited_at on public.community_messages;
create trigger set_community_message_edited_at
  before update on public.community_messages
  for each row execute function public.set_community_message_edited_at();

drop trigger if exists set_community_updated_at on public.communities;
create trigger set_community_updated_at
  before update on public.communities
  for each row execute function public.set_community_updated_at();

alter table public.communities enable row level security;
alter table public.community_bans enable row level security;
alter table public.community_members enable row level security;
alter table public.community_channels enable row level security;
alter table public.community_channel_members enable row level security;
alter table public.community_invitations enable row level security;
alter table public.community_messages enable row level security;
alter table public.community_message_reactions enable row level security;
alter table public.community_message_reports enable row level security;
alter table public.community_channel_reads enable row level security;

revoke all on public.communities, public.community_bans, public.community_members,
  public.community_channels, public.community_channel_members, public.community_invitations,
  public.community_messages, public.community_message_reactions, public.community_message_reports,
  public.community_channel_reads from anon, authenticated;
grant select, insert, delete on public.communities to authenticated;
grant update (name, slug, description, is_private) on public.communities to authenticated;
grant select on public.community_bans to authenticated;
grant select, delete on public.community_members to authenticated;
grant select, insert, delete on public.community_channels to authenticated;
grant update (name, description, is_restricted, position) on public.community_channels to authenticated;
grant select on public.community_channel_members to authenticated;
grant select on public.community_invitations to authenticated;
grant select, delete on public.community_messages to authenticated;
grant update (body) on public.community_messages to authenticated;
grant select, insert, delete on public.community_message_reactions to authenticated;
grant select on public.community_message_reports to authenticated;
grant insert (message_id, reporter_id, reason) on public.community_message_reports to authenticated;
grant update (status) on public.community_message_reports to authenticated;
grant select, insert, update on public.community_channel_reads to authenticated;

drop policy if exists "Community discovery respects visibility" on public.communities;
create policy "Community discovery respects visibility" on public.communities
  for select to authenticated
  using (not is_private or public.is_community_member(id));
drop policy if exists "Users create communities they own" on public.communities;
create policy "Users create communities they own" on public.communities
  for insert to authenticated with check (owner_id = auth.uid());
drop policy if exists "Owners and moderators edit communities" on public.communities;
create policy "Owners and moderators edit communities" on public.communities
  for update to authenticated
  using (public.is_community_moderator(id))
  with check (public.is_community_moderator(id));
drop policy if exists "Owners delete communities" on public.communities;
create policy "Owners delete communities" on public.communities
  for delete to authenticated using (owner_id = auth.uid());

drop policy if exists "Members can see community members" on public.community_members;
create policy "Members can see community members" on public.community_members
  for select to authenticated
  using (public.is_community_member(community_id) or exists (
    select 1 from public.communities c where c.id = community_id and not c.is_private
  ));
drop policy if exists "Members leave their communities" on public.community_members;
create policy "Members leave their communities" on public.community_members
  for delete to authenticated
  using (user_id = auth.uid() and role <> 'owner');
drop policy if exists "Community moderators remove members" on public.community_members;
create policy "Community moderators remove members" on public.community_members
  for delete to authenticated using (public.is_community_moderator(community_id) and role <> 'owner');

drop policy if exists "Community members can see available channels" on public.community_channels;
create policy "Community members can see available channels" on public.community_channels
  for select to authenticated using (public.can_access_community_channel(id));
drop policy if exists "Moderators manage channels" on public.community_channels;
create policy "Moderators manage channels" on public.community_channels
  for all to authenticated
  using (public.is_community_moderator(community_id))
  with check (public.is_community_moderator(community_id));

drop policy if exists "Users can see their channel grants" on public.community_channel_members;
create policy "Users can see their channel grants" on public.community_channel_members
  for select to authenticated using (
    user_id = auth.uid()
    or exists (
      select 1 from public.community_channels ch
      where ch.id = channel_id and public.is_community_moderator(ch.community_id)
    )
  );

drop policy if exists "Moderators can inspect invitation records" on public.community_invitations;
create policy "Moderators can inspect invitation records" on public.community_invitations
  for select to authenticated using (created_by = auth.uid() or public.is_community_moderator(community_id));

drop policy if exists "Members read accessible channel messages" on public.community_messages;
create policy "Members read accessible channel messages" on public.community_messages
  for select to authenticated using (public.can_access_community_channel(channel_id));
drop policy if exists "Members send messages to accessible channels" on public.community_messages;
create policy "Members send messages to accessible channels" on public.community_messages
  for insert to authenticated
  with check (
    author_id = auth.uid()
    and public.can_access_community_channel(channel_id)
    and not exists (
      select 1
      from public.community_channels ch
      join public.community_members cm on cm.community_id = ch.community_id
      where ch.id = channel_id and cm.user_id = auth.uid() and cm.muted_until > now()
    )
  );
drop policy if exists "Authors edit their own messages" on public.community_messages;
create policy "Authors edit their own messages" on public.community_messages
  for update to authenticated
  using (author_id = auth.uid() and public.can_access_community_channel(channel_id))
  with check (author_id = auth.uid() and public.can_access_community_channel(channel_id));
drop policy if exists "Authors and moderators delete messages" on public.community_messages;
create policy "Authors and moderators delete messages" on public.community_messages
  for delete to authenticated
  using (
    (author_id = auth.uid() and public.can_access_community_channel(channel_id))
    or public.can_moderate_community_channel(channel_id)
  );

drop policy if exists "Members read reactions in accessible channels" on public.community_message_reactions;
create policy "Members read reactions in accessible channels" on public.community_message_reactions
  for select to authenticated using (exists (
    select 1 from public.community_messages m
    where m.id = message_id and public.can_access_community_channel(m.channel_id)
  ));
drop policy if exists "Members add their own reactions" on public.community_message_reactions;
create policy "Members add their own reactions" on public.community_message_reactions
  for insert to authenticated with check (
    user_id = auth.uid()
    and exists (select 1 from public.community_messages m where m.id = message_id and public.can_access_community_channel(m.channel_id))
  );
drop policy if exists "Members remove their own reactions" on public.community_message_reactions;
create policy "Members remove their own reactions" on public.community_message_reactions
  for delete to authenticated using (
    user_id = auth.uid()
    and exists (
      select 1 from public.community_messages m
      where m.id = message_id and public.can_access_community_channel(m.channel_id)
    )
  );

drop policy if exists "Members report messages in accessible channels" on public.community_message_reports;
create policy "Members report messages in accessible channels" on public.community_message_reports
  for insert to authenticated with check (
    reporter_id = auth.uid()
    and exists (select 1 from public.community_messages m where m.id = message_id and public.can_access_community_channel(m.channel_id))
  );
drop policy if exists "Moderators review message reports" on public.community_message_reports;
create policy "Moderators review message reports" on public.community_message_reports
  for select to authenticated using (exists (
    select 1 from public.community_messages m where m.id = message_id and public.can_moderate_community_channel(m.channel_id)
  ));
drop policy if exists "Moderators update message reports" on public.community_message_reports;
create policy "Moderators update message reports" on public.community_message_reports
  for update to authenticated using (exists (
    select 1 from public.community_messages m where m.id = message_id and public.can_moderate_community_channel(m.channel_id)
  )) with check (exists (
    select 1 from public.community_messages m where m.id = message_id and public.can_moderate_community_channel(m.channel_id)
  ));

drop policy if exists "Users read own channel receipts" on public.community_channel_reads;
create policy "Users read own channel receipts" on public.community_channel_reads
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "Users update own channel receipts" on public.community_channel_reads;
create policy "Users update own channel receipts" on public.community_channel_reads
  for insert to authenticated with check (user_id = auth.uid() and public.can_access_community_channel(channel_id));
drop policy if exists "Users advance own channel receipts" on public.community_channel_reads;
create policy "Users advance own channel receipts" on public.community_channel_reads
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.can_access_storage_channel(storage_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when pg_catalog.split_part(storage_path, '/', 1) ~* '^[0-9a-f-]{36}$'
    then public.can_access_community_channel(pg_catalog.split_part(storage_path, '/', 1)::uuid)
    else false
  end;
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'community-uploads', 'community-uploads', false, 10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf', 'text/plain', 'application/zip']
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Members download accessible community attachments" on storage.objects;
create policy "Members download accessible community attachments" on storage.objects
  for select to authenticated
  using (bucket_id = 'community-uploads' and public.can_access_storage_channel(name));
drop policy if exists "Members upload their own community attachments" on storage.objects;
create policy "Members upload their own community attachments" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'community-uploads'
    and public.can_access_storage_channel(name)
    and pg_catalog.split_part(name, '/', 2) = auth.uid()::text
  );
drop policy if exists "Owners remove their own community attachments" on storage.objects;
create policy "Owners remove their own community attachments" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'community-uploads'
    and pg_catalog.split_part(name, '/', 2) = auth.uid()::text
    and public.can_access_storage_channel(name)
  );

drop policy if exists "Community members authorize realtime topics" on realtime.messages;
create policy "Community members authorize realtime topics" on realtime.messages
  for select to authenticated
  using (
    extension in ('broadcast', 'presence')
    and case
      when pg_catalog.split_part(topic, ':', 1) = 'channel'
        and pg_catalog.split_part(topic, ':', 2) ~* '^[0-9a-f-]{36}$'
      then public.can_access_community_channel(pg_catalog.split_part(topic, ':', 2)::uuid)
      else false
    end
  );
drop policy if exists "Community members broadcast in accessible channels" on realtime.messages;
create policy "Community members broadcast in accessible channels" on realtime.messages
  for insert to authenticated
  with check (
    extension in ('broadcast', 'presence')
    and case
      when pg_catalog.split_part(topic, ':', 1) = 'channel'
        and pg_catalog.split_part(topic, ':', 2) ~* '^[0-9a-f-]{36}$'
      then public.can_access_community_channel(pg_catalog.split_part(topic, ':', 2)::uuid)
      else false
    end
  );

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'community_messages'
  ) then
    alter publication supabase_realtime add table public.community_messages;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'community_message_reactions'
  ) then
    alter publication supabase_realtime add table public.community_message_reactions;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'community_members'
  ) then
    alter publication supabase_realtime add table public.community_members;
  end if;
end;
$$;

revoke all on function public.is_community_member(uuid) from public, anon;
revoke all on function public.is_community_moderator(uuid) from public, anon;
revoke all on function public.can_access_community_channel(uuid) from public, anon;
revoke all on function public.can_moderate_community_channel(uuid) from public, anon;
revoke all on function public.can_access_storage_channel(text) from public, anon;
revoke all on function public.create_community_defaults() from public, anon, authenticated;
revoke all on function public.set_community_updated_at() from public, anon, authenticated;
revoke all on function public.set_community_message_edited_at() from public, anon, authenticated;
revoke all on function public.join_public_community(uuid) from public, anon;
revoke all on function public.leave_community(uuid) from public, anon;
revoke all on function public.create_community_invitation(uuid, integer) from public, anon;
revoke all on function public.accept_community_invitation(uuid) from public, anon;
revoke all on function public.set_community_member_role(uuid, uuid, text) from public, anon;
revoke all on function public.moderate_community_member(uuid, uuid, text, integer, text) from public, anon;
revoke all on function public.grant_community_channel_access(uuid, uuid) from public, anon;
revoke all on function public.revoke_community_channel_access(uuid, uuid) from public, anon;
revoke all on function public.send_community_message(uuid, text, uuid, text, text, text, bigint) from public, anon;
grant execute on function public.is_community_member(uuid) to authenticated;
grant execute on function public.is_community_moderator(uuid) to authenticated;
grant execute on function public.can_access_community_channel(uuid) to authenticated;
grant execute on function public.can_moderate_community_channel(uuid) to authenticated;
grant execute on function public.can_access_storage_channel(text) to authenticated;
grant execute on function public.join_public_community(uuid) to authenticated;
grant execute on function public.leave_community(uuid) to authenticated;
grant execute on function public.create_community_invitation(uuid, integer) to authenticated;
grant execute on function public.accept_community_invitation(uuid) to authenticated;
grant execute on function public.set_community_member_role(uuid, uuid, text) to authenticated;
grant execute on function public.moderate_community_member(uuid, uuid, text, integer, text) to authenticated;
grant execute on function public.grant_community_channel_access(uuid, uuid) to authenticated;
grant execute on function public.revoke_community_channel_access(uuid, uuid) to authenticated;
grant execute on function public.send_community_message(uuid, text, uuid, text, text, text, bigint) to authenticated;
