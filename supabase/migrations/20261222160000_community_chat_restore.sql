begin;

create table if not exists public.community_channels (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities (id) on delete cascade,
  name text not null check (name ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  description text not null default '' check (char_length(description) <= 300),
  is_private boolean not null default false,
  position integer not null default 0,
  archived_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (community_id, name)
);

alter table public.community_channels
  add column if not exists is_private boolean not null default false,
  add column if not exists archived_at timestamptz,
  add column if not exists created_by uuid references auth.users (id) on delete set null,
  add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'community_channels' and column_name = 'is_restricted'
  ) then
    execute 'update public.community_channels set is_private = is_restricted where is_restricted and not is_private';
  end if;
end
$$;

create index if not exists community_channels_community_idx
  on public.community_channels (community_id, position, created_at);
create index if not exists community_channels_active_idx
  on public.community_channels (community_id, position, created_at)
  where archived_at is null;

create table if not exists public.community_channel_members (
  channel_id uuid not null references public.community_channels (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  granted_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (channel_id, user_id)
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
  deleted_at timestamptz,
  is_pinned boolean not null default false,
  updated_at timestamptz not null default now(),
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

alter table public.community_messages
  add column if not exists deleted_at timestamptz,
  add column if not exists is_pinned boolean not null default false,
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists search_vector tsvector
    generated always as (to_tsvector('simple', body)) stored;

create index if not exists community_messages_channel_idx
  on public.community_messages (channel_id, created_at desc, id desc);
create index if not exists community_messages_search_idx
  on public.community_messages using gin (to_tsvector('simple', body))
  where deleted_at is null;
create index if not exists community_messages_search_vector_idx
  on public.community_messages using gin (search_vector)
  where deleted_at is null;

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

create or replace function public.touch_community_message_after_reaction()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_message_id uuid;
begin
  if tg_op = 'DELETE' then
    target_message_id := old.message_id;
  else
    target_message_id := new.message_id;
  end if;
  update public.community_messages
  set updated_at = pg_catalog.now()
  where id = target_message_id;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists touch_community_message_after_reaction on public.community_message_reactions;
create trigger touch_community_message_after_reaction
  after insert or delete on public.community_message_reactions
  for each row execute function public.touch_community_message_after_reaction();

create table if not exists public.community_channel_reads (
  channel_id uuid not null references public.community_channels (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (channel_id, user_id)
);

create table if not exists public.community_chat_notifications (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities (id) on delete cascade,
  channel_id uuid not null references public.community_channels (id) on delete cascade,
  message_id uuid not null references public.community_messages (id) on delete cascade,
  recipient_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique (message_id, recipient_id)
);

create index if not exists community_chat_notifications_unread_idx
  on public.community_chat_notifications (recipient_id, created_at desc)
  where read_at is null;

create or replace function public.cleanup_community_chat_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.community_channel_members ccm
  using public.community_channels ch
  where ccm.channel_id = ch.id
    and ch.community_id = old.community_id
    and ccm.user_id = old.user_id;
  delete from public.community_channel_reads cr
  using public.community_channels ch
  where cr.channel_id = ch.id
    and ch.community_id = old.community_id
    and cr.user_id = old.user_id;
  delete from public.community_chat_notifications
  where community_id = old.community_id and recipient_id = old.user_id;
  return old;
end;
$$;

drop trigger if exists cleanup_community_chat_membership on public.community_members;
create trigger cleanup_community_chat_membership
  after delete on public.community_members
  for each row execute function public.cleanup_community_chat_membership();

create or replace function public.can_access_community_channel(target_channel_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and public.is_active_account()
    and exists (
      select 1
      from public.community_channels ch
      join public.community_members cm
        on cm.community_id = ch.community_id and cm.user_id = auth.uid()
      where ch.id = target_channel_id
        and (
          not ch.is_private
          or cm.role in ('owner', 'admin', 'moderator')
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
    select 1 from public.community_channels ch
    where ch.id = target_channel_id
      and public.is_community_moderator(ch.community_id)
  );
$$;

create or replace function public.can_write_community_channel(target_channel_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
set row_security = off
as $$
  select public.can_access_community_channel(target_channel_id)
    and exists (
      select 1
      from public.community_channels ch
      where ch.id = target_channel_id
        and ch.archived_at is null
    );
$$;

create or replace function public.can_access_storage_channel(storage_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when pg_catalog.split_part(storage_path, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then public.can_access_community_channel(pg_catalog.split_part(storage_path, '/', 1)::uuid)
    else false
  end;
$$;

create or replace function public.create_community_chat_defaults()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.community_channels (community_id, name, description, position)
  values
    (new.id, 'general', 'Everyday conversation and questions.', 0),
    (new.id, 'introductions', 'Say hello and meet the community.', 1),
    (new.id, 'help', 'Ask for help and share what you know.', 2),
    (new.id, 'announcements', 'Official community updates.', 3)
  on conflict (community_id, name) do nothing;
  return new;
end;
$$;

create or replace function public.create_community_defaults()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.community_members (community_id, user_id, role)
  values (new.id, new.owner_id, 'owner')
  on conflict (community_id, user_id) do nothing;

  insert into public.community_channels (community_id, name, description, position)
  values
    (new.id, 'general', 'A place for everyday conversation.', 0),
    (new.id, 'announcements', 'Important community updates.', 3)
  on conflict (community_id, name) do nothing;

  return new;
end;
$$;

drop trigger if exists create_community_chat_defaults on public.communities;
create trigger create_community_chat_defaults
  after insert on public.communities
  for each row execute function public.create_community_chat_defaults();

insert into public.community_channels (community_id, name, description, position)
select c.id, defaults.name, defaults.description, defaults.position
from public.communities c
cross join (values
  ('general', 'Everyday conversation and questions.', 0),
  ('introductions', 'Say hello and meet the community.', 1),
  ('help', 'Ask for help and share what you know.', 2),
  ('announcements', 'Official community updates.', 3)
) as defaults(name, description, position)
on conflict (community_id, name) do nothing;

create or replace function public.create_community_channel(
  target_community_id uuid,
  channel_name text,
  channel_description text default '',
  channel_is_private boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  created_channel_id uuid;
begin
  if not public.is_community_admin(target_community_id) then
    raise exception using errcode = '42501', message = 'Only community owners and admins can create channels.';
  end if;
  if coalesce(channel_name, '') !~ '^[a-z0-9][a-z0-9-]{0,39}$'
    or char_length(coalesce(channel_description, '')) > 300 then
    raise exception using errcode = '23514', message = 'Channel name or description is invalid.';
  end if;

  insert into public.community_channels (community_id, name, description, is_private, created_by)
  values (target_community_id, channel_name, coalesce(channel_description, ''), coalesce(channel_is_private, false), auth.uid())
  returning id into created_channel_id;
  return created_channel_id;
end;
$$;

create or replace function public.update_community_channel(
  target_channel_id uuid,
  channel_name text,
  channel_description text,
  channel_is_private boolean,
  channel_position integer default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_community_id uuid;
  target_archived_at timestamptz;
begin
  select community_id, archived_at
  into target_community_id, target_archived_at
  from public.community_channels
  where id = target_channel_id;
  if target_community_id is null
    or target_archived_at is not null
    or not public.is_community_admin(target_community_id) then
    raise exception using errcode = '42501', message = 'Only community owners and admins can update channels.';
  end if;
  if coalesce(channel_name, '') !~ '^[a-z0-9][a-z0-9-]{0,39}$'
    or char_length(coalesce(channel_description, '')) > 300 then
    raise exception using errcode = '23514', message = 'Channel name or description is invalid.';
  end if;
  update public.community_channels
  set name = channel_name,
      description = coalesce(channel_description, ''),
      is_private = coalesce(channel_is_private, false),
      position = coalesce(channel_position, position),
      updated_at = pg_catalog.now()
  where id = target_channel_id;
end;
$$;

create or replace function public.archive_community_channel(target_channel_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_community_id uuid;
  target_archived_at timestamptz;
begin
  select community_id, archived_at
  into target_community_id, target_archived_at
  from public.community_channels
  where id = target_channel_id;
  if target_community_id is null or not public.is_community_admin(target_community_id) then
    raise exception using errcode = '42501', message = 'Only community owners and admins can archive channels.';
  end if;
  if target_archived_at is null then
    update public.community_channels
    set archived_at = pg_catalog.now(),
        updated_at = pg_catalog.now()
    where id = target_channel_id;
  end if;
end;
$$;

create or replace function public.manage_community_channel_member(
  target_channel_id uuid,
  target_user_id uuid,
  grant_access boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_community_id uuid;
  target_archived_at timestamptz;
begin
  select community_id, archived_at
  into target_community_id, target_archived_at
  from public.community_channels
  where id = target_channel_id;
  if target_community_id is null
    or target_archived_at is not null
    or not public.is_community_admin(target_community_id) then
    raise exception using errcode = '42501', message = 'Only community owners and admins can manage private-channel access.';
  end if;
  if not exists (
    select 1 from public.community_members
    where community_id = target_community_id and user_id = target_user_id
  ) then
    raise exception using errcode = '23514', message = 'Private-channel access can only be granted to community members.';
  end if;
  if grant_access then
    insert into public.community_channel_members (channel_id, user_id, granted_by)
    values (target_channel_id, target_user_id, auth.uid())
    on conflict (channel_id, user_id) do nothing;
  else
    delete from public.community_channel_members
    where channel_id = target_channel_id and user_id = target_user_id;
  end if;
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
  new_message_id uuid;
  target_community_id uuid;
  target_channel_name text;
  target_archived_at timestamptz;
begin
  if auth.uid() is null or not public.is_active_account() then
    raise exception using errcode = '28000', message = 'An active account is required to send messages.';
  end if;
  select community_id, name, archived_at
  into target_community_id, target_channel_name, target_archived_at
  from public.community_channels where id = target_channel_id;
  if target_community_id is null
    or target_archived_at is not null
    or not public.can_access_community_channel(target_channel_id) then
    raise exception using errcode = '42501', message = 'You cannot access this channel.';
  end if;
  if exists (
    select 1 from public.community_members
    where community_id = target_community_id and user_id = auth.uid() and muted_until > pg_catalog.now()
  ) then
    raise exception using errcode = '42501', message = 'You are muted in this community.';
  end if;
  if target_channel_name = 'announcements'
    and not public.is_community_moderator(target_community_id) then
    raise exception using errcode = '42501', message = 'Only community moderators can post official announcements.';
  end if;
  if char_length(coalesce(message_body, '')) > 4000
    or (char_length(btrim(coalesce(message_body, ''))) = 0 and file_path is null) then
    raise exception using errcode = '23514', message = 'Write a message or attach a file.';
  end if;
  if file_path is not null and (
    pg_catalog.split_part(file_path, '/', 1) <> target_channel_id::text
    or pg_catalog.split_part(file_path, '/', 2) <> auth.uid()::text
    or file_size is null or file_size < 1 or file_size > 10485760
    or file_mime is null or file_mime not in (
      'image/jpeg', 'image/png', 'image/webp', 'image/gif',
      'application/pdf', 'text/plain', 'application/zip'
    )
    or char_length(coalesce(file_name, '')) not between 1 and 255
  ) then
    raise exception using errcode = '23514', message = 'The attachment is invalid.';
  end if;
  if reply_message_id is not null and not exists (
    select 1 from public.community_messages
    where id = reply_message_id and channel_id = target_channel_id and deleted_at is null
  ) then
    raise exception using errcode = '23514', message = 'The reply target is not in this channel.';
  end if;

  insert into public.community_messages (
    channel_id, author_id, reply_to, body,
    attachment_path, attachment_name, attachment_mime, attachment_size
  )
  values (
    target_channel_id, auth.uid(), reply_message_id, coalesce(message_body, ''),
    file_path, file_name, file_mime, file_size
  )
  returning id into new_message_id;
  return new_message_id;
end;
$$;

create or replace function public.edit_community_message(target_message_id uuid, message_body text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_channel_id uuid;
  target_archived_at timestamptz;
begin
  if char_length(btrim(coalesce(message_body, ''))) not between 1 and 4000 then
    raise exception using errcode = '23514', message = 'Message text must be between 1 and 4000 characters.';
  end if;
  select m.channel_id, ch.archived_at
  into target_channel_id, target_archived_at
  from public.community_messages m
  join public.community_channels ch on ch.id = m.channel_id
  where m.id = target_message_id and m.deleted_at is null;
  if target_channel_id is null
    or target_archived_at is not null
    or not public.can_access_community_channel(target_channel_id) then
    raise exception using errcode = '42501', message = 'You cannot edit this message.';
  end if;
  update public.community_messages
  set body = message_body, edited_at = pg_catalog.now()
  where id = target_message_id
    and (author_id = auth.uid() or public.can_moderate_community_channel(target_channel_id));
  if not found then
    raise exception using errcode = '42501', message = 'Only the author or a community moderator can edit this message.';
  end if;
end;
$$;

create or replace function public.delete_community_message(target_message_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_channel_id uuid;
  target_archived_at timestamptz;
begin
  select m.channel_id, ch.archived_at
  into target_channel_id, target_archived_at
  from public.community_messages m
  join public.community_channels ch on ch.id = m.channel_id
  where m.id = target_message_id and m.deleted_at is null;
  if target_channel_id is null
    or target_archived_at is not null
    or not public.can_access_community_channel(target_channel_id) then
    raise exception using errcode = '42501', message = 'You cannot delete this message.';
  end if;
  update public.community_messages
  set body = '[Message deleted]',
      attachment_path = null,
      attachment_name = null,
      attachment_mime = null,
      attachment_size = null,
      deleted_at = pg_catalog.now(),
      is_pinned = false
  where id = target_message_id
    and (author_id = auth.uid() or public.can_moderate_community_channel(target_channel_id));
  if not found then
    raise exception using errcode = '42501', message = 'Only the author or a community moderator can delete this message.';
  end if;
  delete from public.community_message_reactions where message_id = target_message_id;
end;
$$;

create or replace function public.set_community_message_reaction(
  target_message_id uuid,
  reaction_emoji text,
  should_react boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_channel_id uuid;
  target_archived_at timestamptz;
begin
  if reaction_emoji not in ('👍', '❤️', '😂', '🎉', '👀', '🔥') then
    raise exception using errcode = '23514', message = 'This reaction is not supported.';
  end if;
  select m.channel_id, ch.archived_at
  into target_channel_id, target_archived_at
  from public.community_messages m
  join public.community_channels ch on ch.id = m.channel_id
  where m.id = target_message_id and m.deleted_at is null;
  if target_channel_id is null
    or target_archived_at is not null
    or not public.can_access_community_channel(target_channel_id) then
    raise exception using errcode = '42501', message = 'You cannot react to this message.';
  end if;
  if should_react then
    insert into public.community_message_reactions (message_id, user_id, emoji)
    values (target_message_id, auth.uid(), reaction_emoji)
    on conflict (message_id, user_id, emoji) do nothing;
  else
    delete from public.community_message_reactions
    where message_id = target_message_id and user_id = auth.uid() and emoji = reaction_emoji;
  end if;
end;
$$;

create or replace function public.pin_community_message(target_message_id uuid, should_pin boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_channel_id uuid;
  target_archived_at timestamptz;
begin
  select m.channel_id, ch.archived_at
  into target_channel_id, target_archived_at
  from public.community_messages m
  join public.community_channels ch on ch.id = m.channel_id
  where m.id = target_message_id and m.deleted_at is null;
  if target_channel_id is null
    or target_archived_at is not null
    or not public.can_moderate_community_channel(target_channel_id) then
    raise exception using errcode = '42501', message = 'Only community moderators can pin messages.';
  end if;
  update public.community_messages set is_pinned = should_pin where id = target_message_id;
end;
$$;

create or replace function public.mark_community_channel_read(target_channel_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.can_access_community_channel(target_channel_id) then
    raise exception using errcode = '42501', message = 'You cannot access this channel.';
  end if;
  if exists (
    select 1
    from public.community_channels
    where id = target_channel_id and archived_at is not null
  ) then
    return;
  end if;
  insert into public.community_channel_reads (channel_id, user_id, last_read_at)
  values (target_channel_id, auth.uid(), pg_catalog.now())
  on conflict (channel_id, user_id)
  do update set last_read_at = excluded.last_read_at;
  update public.community_chat_notifications
  set read_at = pg_catalog.now()
  where channel_id = target_channel_id and recipient_id = auth.uid() and read_at is null;
end;
$$;

create or replace function public.create_community_chat_notifications()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_community_id uuid;
begin
  select community_id into target_community_id
  from public.community_channels where id = new.channel_id;

  insert into public.community_chat_notifications (community_id, channel_id, message_id, recipient_id)
  select target_community_id, new.channel_id, new.id, cm.user_id
  from public.community_members cm
  join public.community_channels ch on ch.id = new.channel_id and ch.community_id = cm.community_id
  where cm.community_id = target_community_id
    and cm.user_id <> new.author_id
    and (
      not ch.is_private
      or cm.role in ('owner', 'admin', 'moderator')
      or exists (
        select 1 from public.community_channel_members ccm
        where ccm.channel_id = ch.id and ccm.user_id = cm.user_id
      )
    )
  on conflict (message_id, recipient_id) do nothing;
  return new;
end;
$$;

drop trigger if exists community_chat_message_notifications on public.community_messages;
create trigger community_chat_message_notifications
  after insert on public.community_messages
  for each row execute function public.create_community_chat_notifications();

alter table public.community_channels enable row level security;
alter table public.community_channel_members enable row level security;
alter table public.community_messages enable row level security;
alter table public.community_message_reactions enable row level security;
alter table public.community_message_reports enable row level security;
alter table public.community_channel_reads enable row level security;
alter table public.community_chat_notifications enable row level security;

revoke select, insert, update, delete, truncate, references, trigger
  on public.community_channels, public.community_channel_members,
  public.community_messages, public.community_message_reactions,
  public.community_channel_reads, public.community_chat_notifications
  from public, anon;
revoke insert, update, delete, truncate, references, trigger
  on public.community_channels, public.community_channel_members,
  public.community_messages, public.community_message_reactions,
  public.community_channel_reads, public.community_chat_notifications
  from authenticated;
do $$
declare
  column_grant record;
  target_role text;
begin
  for column_grant in
    select table_name, column_name, grantee, privilege_type
    from information_schema.column_privileges
    where table_schema = 'public'
      and table_name = any (array[
        'community_channels',
        'community_channel_members',
        'community_messages',
        'community_message_reactions',
        'community_channel_reads',
        'community_chat_notifications'
      ])
      and grantee in ('PUBLIC', 'anon', 'authenticated')
  loop
    target_role := case
      when column_grant.grantee = 'PUBLIC' then 'PUBLIC'
      else pg_catalog.quote_ident(column_grant.grantee)
    end;
    execute pg_catalog.format(
      'revoke %s (%I) on table public.%I from %s',
      column_grant.privilege_type,
      column_grant.column_name,
      column_grant.table_name,
      target_role
    );
  end loop;
end
$$;
grant select on public.community_channels, public.community_channel_members,
  public.community_messages, public.community_message_reactions,
  public.community_channel_reads, public.community_chat_notifications to authenticated;
grant select on public.community_message_reports to authenticated;
grant insert (message_id, reporter_id, reason) on public.community_message_reports to authenticated;
grant update (status) on public.community_message_reports to authenticated;

drop policy if exists "Members read accessible community chat channels" on public.community_channels;
create policy "Members read accessible community chat channels"
  on public.community_channels for select to authenticated
  using (public.can_access_community_channel(id));

drop policy if exists "Community admins manage chat channels" on public.community_channels;
create policy "Community admins manage chat channels"
  on public.community_channels for all to authenticated
  using (public.is_community_admin(community_id))
  with check (public.is_community_admin(community_id));

drop policy if exists "Members read private channel grants" on public.community_channel_members;
create policy "Members read private channel grants"
  on public.community_channel_members for select to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.community_channels ch
      where ch.id = channel_id and public.is_community_admin(ch.community_id)
    )
  );

drop policy if exists "Members read messages in accessible channels" on public.community_messages;
create policy "Members read messages in accessible channels"
  on public.community_messages for select to authenticated
  using (public.can_access_community_channel(channel_id));

drop policy if exists "Members read reactions in accessible channels" on public.community_message_reactions;
create policy "Members read reactions in accessible channels"
  on public.community_message_reactions for select to authenticated
  using (
    exists (
      select 1 from public.community_messages m
      where m.id = message_id and public.can_access_community_channel(m.channel_id)
    )
  );

drop policy if exists "Members read their channel receipts" on public.community_channel_reads;
create policy "Members read their channel receipts"
  on public.community_channel_reads for select to authenticated
  using (user_id = auth.uid() and public.can_access_community_channel(channel_id));

drop policy if exists "Members read their chat notifications" on public.community_chat_notifications;
create policy "Members read their chat notifications"
  on public.community_chat_notifications for select to authenticated
  using (recipient_id = auth.uid() and public.can_access_community_channel(channel_id));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'community-chat-files',
  'community-chat-files',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf', 'text/plain', 'application/zip']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Community chat attachment read boundary" on storage.objects;
create policy "Community chat attachment read boundary"
  on storage.objects as restrictive for select to authenticated
  using (
    coalesce(bucket_id not in ('community-uploads', 'community-chat-files'), true)
    or public.can_access_storage_channel(name)
  );

drop policy if exists "Anonymous community chat attachment read boundary" on storage.objects;
create policy "Anonymous community chat attachment read boundary"
  on storage.objects as restrictive for select to anon
  using (coalesce(bucket_id not in ('community-uploads', 'community-chat-files'), true));

drop policy if exists "Community chat attachment insert boundary" on storage.objects;
create policy "Community chat attachment insert boundary"
  on storage.objects as restrictive for insert to authenticated
  with check (
    coalesce(bucket_id not in ('community-uploads', 'community-chat-files'), true)
    or (
      public.can_write_community_channel(
        case
          when pg_catalog.split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            then pg_catalog.split_part(name, '/', 1)::uuid
          else null
        end
      )
      and pg_catalog.split_part(name, '/', 2) = auth.uid()::text
    )
  );

drop policy if exists "Anonymous community chat attachment insert boundary" on storage.objects;
create policy "Anonymous community chat attachment insert boundary"
  on storage.objects as restrictive for insert to anon
  with check (coalesce(bucket_id not in ('community-uploads', 'community-chat-files'), true));

drop policy if exists "Community chat attachment update boundary" on storage.objects;
create policy "Community chat attachment update boundary"
  on storage.objects as restrictive for update to authenticated
  using (
    coalesce(bucket_id not in ('community-uploads', 'community-chat-files'), true)
    or (
      public.can_write_community_channel(
        case
          when pg_catalog.split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            then pg_catalog.split_part(name, '/', 1)::uuid
          else null
        end
      )
      and pg_catalog.split_part(name, '/', 2) = auth.uid()::text
    )
  )
  with check (
    coalesce(bucket_id not in ('community-uploads', 'community-chat-files'), true)
    or (
      public.can_write_community_channel(
        case
          when pg_catalog.split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            then pg_catalog.split_part(name, '/', 1)::uuid
          else null
        end
      )
      and pg_catalog.split_part(name, '/', 2) = auth.uid()::text
    )
  );

drop policy if exists "Anonymous community chat attachment update boundary" on storage.objects;
create policy "Anonymous community chat attachment update boundary"
  on storage.objects as restrictive for update to anon
  using (coalesce(bucket_id not in ('community-uploads', 'community-chat-files'), true))
  with check (coalesce(bucket_id not in ('community-uploads', 'community-chat-files'), true));

drop policy if exists "Community chat attachment delete boundary" on storage.objects;
create policy "Community chat attachment delete boundary"
  on storage.objects as restrictive for delete to authenticated
  using (
    coalesce(bucket_id not in ('community-uploads', 'community-chat-files'), true)
    or public.can_write_community_channel(
      case
        when pg_catalog.split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          then pg_catalog.split_part(name, '/', 1)::uuid
        else null
      end
    )
  );

drop policy if exists "Anonymous community chat attachment delete boundary" on storage.objects;
create policy "Anonymous community chat attachment delete boundary"
  on storage.objects as restrictive for delete to anon
  using (coalesce(bucket_id not in ('community-uploads', 'community-chat-files'), true));

drop policy if exists "Members upload their own community attachments" on storage.objects;
create policy "Members upload their own community attachments"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'community-uploads'
    and public.can_access_storage_channel(name)
    and case
      when pg_catalog.split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then public.can_write_community_channel(pg_catalog.split_part(name, '/', 1)::uuid)
      else false
    end
    and pg_catalog.split_part(name, '/', 2) = auth.uid()::text
  );

drop policy if exists "Owners remove their own community attachments" on storage.objects;
create policy "Owners remove their own community attachments"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'community-uploads'
    and public.can_access_storage_channel(name)
    and case
      when pg_catalog.split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then public.can_write_community_channel(pg_catalog.split_part(name, '/', 1)::uuid)
      else false
    end
    and pg_catalog.split_part(name, '/', 2) = auth.uid()::text
  );

drop policy if exists "Members download accessible community chat files" on storage.objects;
create policy "Members download accessible community chat files"
  on storage.objects for select to authenticated
  using (bucket_id = 'community-chat-files' and public.can_access_storage_channel(name));

drop policy if exists "Members upload own community chat files" on storage.objects;
create policy "Members upload own community chat files"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'community-chat-files'
    and public.is_active_account()
    and pg_catalog.split_part(name, '/', 2) = auth.uid()::text
    and public.can_write_community_channel(
      case
        when pg_catalog.split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          then pg_catalog.split_part(name, '/', 1)::uuid
        else null
      end
    )
  );

drop policy if exists "Members delete own community chat files" on storage.objects;
create policy "Members delete own community chat files"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'community-chat-files'
    and public.can_access_storage_channel(name)
    and case
      when pg_catalog.split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then public.can_write_community_channel(pg_catalog.split_part(name, '/', 1)::uuid)
      else false
    end
    and (
      pg_catalog.split_part(name, '/', 2) = auth.uid()::text
      or case
        when pg_catalog.split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          then public.can_moderate_community_channel(pg_catalog.split_part(name, '/', 1)::uuid)
        else false
      end
    )
  );

drop policy if exists "Community members authorize realtime chat topics" on realtime.messages;
create policy "Community members authorize realtime chat topics" on realtime.messages
  for select to authenticated
  using (
    extension in ('broadcast', 'presence')
    and case
      when pg_catalog.split_part(topic, ':', 1) = 'channel'
        and pg_catalog.split_part(topic, ':', 2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then public.can_access_community_channel(pg_catalog.split_part(topic, ':', 2)::uuid)
      else false
    end
  );

drop policy if exists "Community members broadcast in accessible chat channels" on realtime.messages;
create policy "Community members broadcast in accessible chat channels" on realtime.messages
  for insert to authenticated
  with check (
    extension in ('broadcast', 'presence')
    and case
      when pg_catalog.split_part(topic, ':', 1) = 'channel'
        and pg_catalog.split_part(topic, ':', 2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then public.can_write_community_channel(pg_catalog.split_part(topic, ':', 2)::uuid)
      else false
    end
  );

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'community_messages'
    ) then
      alter publication supabase_realtime add table public.community_messages;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'community_chat_notifications'
    ) then
      alter publication supabase_realtime add table public.community_chat_notifications;
    end if;
  end if;
end
$$;

revoke all on function public.can_access_community_channel(uuid) from public, anon;
revoke all on function public.can_moderate_community_channel(uuid) from public, anon;
revoke all on function public.can_write_community_channel(uuid) from public, anon;
revoke all on function public.can_access_storage_channel(text) from public, anon;
revoke all on function public.create_community_chat_defaults() from public, anon, authenticated;
revoke all on function public.create_community_defaults() from public, anon, authenticated;
revoke all on function public.create_community_chat_notifications() from public, anon, authenticated;
revoke all on function public.cleanup_community_chat_membership() from public, anon, authenticated;
revoke all on function public.touch_community_message_after_reaction() from public, anon, authenticated;
revoke all on function public.create_community_channel(uuid, text, text, boolean) from public, anon;
revoke all on function public.update_community_channel(uuid, text, text, boolean, integer) from public, anon;
revoke all on function public.archive_community_channel(uuid) from public, anon;
revoke all on function public.manage_community_channel_member(uuid, uuid, boolean) from public, anon;
revoke all on function public.send_community_message(uuid, text, uuid, text, text, text, bigint) from public, anon;
revoke all on function public.edit_community_message(uuid, text) from public, anon;
revoke all on function public.delete_community_message(uuid) from public, anon;
revoke all on function public.set_community_message_reaction(uuid, text, boolean) from public, anon;
revoke all on function public.pin_community_message(uuid, boolean) from public, anon;
revoke all on function public.mark_community_channel_read(uuid) from public, anon;
grant execute on function public.can_access_community_channel(uuid) to authenticated;
grant execute on function public.can_moderate_community_channel(uuid) to authenticated;
grant execute on function public.can_write_community_channel(uuid) to authenticated;
grant execute on function public.can_access_storage_channel(text) to authenticated;
grant execute on function public.create_community_channel(uuid, text, text, boolean) to authenticated;
grant execute on function public.update_community_channel(uuid, text, text, boolean, integer) to authenticated;
grant execute on function public.archive_community_channel(uuid) to authenticated;
grant execute on function public.manage_community_channel_member(uuid, uuid, boolean) to authenticated;
grant execute on function public.send_community_message(uuid, text, uuid, text, text, text, bigint) to authenticated;
grant execute on function public.edit_community_message(uuid, text) to authenticated;
grant execute on function public.delete_community_message(uuid) to authenticated;
grant execute on function public.set_community_message_reaction(uuid, text, boolean) to authenticated;
grant execute on function public.pin_community_message(uuid, boolean) to authenticated;
grant execute on function public.mark_community_channel_read(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
