create table if not exists public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users (id) on delete cascade,
  recipient_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected', 'cancelled')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  check (sender_id <> recipient_id),
  unique (sender_id, recipient_id)
);

create index if not exists friend_requests_recipient_idx
  on public.friend_requests (recipient_id, created_at desc) where status = 'pending';
create index if not exists friend_requests_sender_idx
  on public.friend_requests (sender_id, created_at desc) where status = 'pending';

create table if not exists public.friendships (
  user_a uuid not null references auth.users (id) on delete cascade,
  user_b uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_a, user_b),
  check (user_a < user_b)
);

create index if not exists friendships_user_b_idx on public.friendships (user_b, created_at desc);
create unique index if not exists friend_requests_one_pending_per_pair_idx
  on public.friend_requests (least(sender_id, recipient_id), greatest(sender_id, recipient_id))
  where status = 'pending';

create table if not exists public.blocked_users (
  blocker_id uuid not null references auth.users (id) on delete cascade,
  blocked_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('direct', 'group')),
  name text check (name is null or char_length(btrim(name)) between 1 and 80),
  direct_key text unique,
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((kind = 'direct' and direct_key is not null and name is null)
    or (kind = 'group' and direct_key is null))
);

create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  last_read_at timestamptz not null default now(),
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create index if not exists conversation_members_user_idx
  on public.conversation_members (user_id, joined_at desc);

create table if not exists public.direct_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete restrict,
  reply_to uuid references public.direct_messages (id) on delete set null,
  body text not null default '' check (char_length(body) <= 4000),
  edited_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists direct_messages_conversation_idx
  on public.direct_messages (conversation_id, created_at desc, id desc);
create index if not exists direct_messages_search_idx
  on public.direct_messages using gin (to_tsvector('simple', body));

create table if not exists public.message_attachments (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.direct_messages (id) on delete cascade,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  uploader_id uuid not null references auth.users (id) on delete restrict,
  storage_path text not null unique check (char_length(storage_path) <= 500),
  file_name text not null check (char_length(file_name) between 1 and 255),
  mime_type text not null check (mime_type in (
    'image/jpeg', 'image/png', 'image/webp', 'image/gif',
    'application/pdf', 'text/plain', 'application/zip'
  )),
  file_size bigint not null check (file_size between 1 and 10485760),
  created_at timestamptz not null default now(),
  unique (message_id, id)
);

create index if not exists message_attachments_conversation_idx
  on public.message_attachments (conversation_id, created_at desc);

create table if not exists public.message_reactions (
  message_id uuid not null references public.direct_messages (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  emoji text not null check (emoji in ('👍', '❤️', '😂', '🎉', '👀', '🔥')),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);

create index if not exists message_reactions_message_idx on public.message_reactions (message_id);

create or replace function public.are_friends(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.friendships f
    where f.user_a = least(auth.uid(), target_user_id)
      and f.user_b = greatest(auth.uid(), target_user_id)
  );
$$;

create or replace function public.is_conversation_member(target_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = target_conversation_id and cm.user_id = auth.uid()
  );
$$;

create or replace function public.is_conversation_blocked(target_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.conversations c
    join public.conversation_members cm on cm.conversation_id = c.id and cm.user_id <> auth.uid()
    join public.blocked_users b
      on (b.blocker_id = auth.uid() and b.blocked_id = cm.user_id)
      or (b.blocker_id = cm.user_id and b.blocked_id = auth.uid())
    where c.id = target_conversation_id and c.kind = 'direct'
  );
$$;

create or replace function public.send_friend_request(target_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  request_id uuid;
begin
  if auth.uid() is null or target_user_id is null or target_user_id = auth.uid() then
    raise exception using errcode = '23514', message = 'Choose another user to send a friend request.';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(least(auth.uid(), target_user_id)::text || greatest(auth.uid(), target_user_id)::text, 0)
  );
  if not exists (select 1 from public.profiles where id = target_user_id) then
    raise exception using errcode = 'P0002', message = 'This user is unavailable.';
  end if;
  if public.are_friends(target_user_id) then
    raise exception using errcode = '23505', message = 'You are already friends.';
  end if;
  if exists (
    select 1 from public.blocked_users b
    where (b.blocker_id = auth.uid() and b.blocked_id = target_user_id)
       or (b.blocker_id = target_user_id and b.blocked_id = auth.uid())
  ) then
    raise exception using errcode = '42501', message = 'Friend requests are unavailable for this user.';
  end if;
  if exists (
    select 1 from public.friend_requests r
    where r.sender_id = target_user_id and r.recipient_id = auth.uid() and r.status = 'pending'
  ) then
    raise exception using errcode = '23505', message = 'This user already sent you a request. Accept it from Pending requests.';
  end if;

  insert into public.friend_requests (sender_id, recipient_id, status, created_at, responded_at)
  values (auth.uid(), target_user_id, 'pending', pg_catalog.now(), null)
  on conflict (sender_id, recipient_id) do update
    set status = 'pending', created_at = pg_catalog.now(), responded_at = null
    where public.friend_requests.status <> 'pending'
  returning id into request_id;

  if request_id is null then
    raise exception using errcode = '23505', message = 'A friend request is already pending.';
  end if;
  return request_id;
end;
$$;

create or replace function public.respond_to_friend_request(target_request_id uuid, accept_request boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  request_row public.friend_requests%rowtype;
begin
  select * into request_row from public.friend_requests
  where id = target_request_id and recipient_id = auth.uid() and status = 'pending'
  for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'This pending request is unavailable.';
  end if;
  if exists (
    select 1 from public.blocked_users b
    where (b.blocker_id = auth.uid() and b.blocked_id = request_row.sender_id)
       or (b.blocker_id = request_row.sender_id and b.blocked_id = auth.uid())
  ) then
    raise exception using errcode = '42501', message = 'This request is unavailable.';
  end if;

  update public.friend_requests
  set status = case when accept_request then 'accepted' else 'rejected' end,
      responded_at = pg_catalog.now()
  where id = target_request_id;

  if accept_request then
    insert into public.friendships (user_a, user_b)
    values (least(auth.uid(), request_row.sender_id), greatest(auth.uid(), request_row.sender_id))
    on conflict do nothing;
  end if;
end;
$$;

create or replace function public.cancel_friend_request(target_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.friend_requests
  set status = 'cancelled', responded_at = pg_catalog.now()
  where id = target_request_id and sender_id = auth.uid() and status = 'pending';
  if not found then
    raise exception using errcode = 'P0002', message = 'This pending request is unavailable.';
  end if;
end;
$$;

create or replace function public.remove_friend(target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.friendships
  where user_a = least(auth.uid(), target_user_id)
    and user_b = greatest(auth.uid(), target_user_id);
  if not found then
    raise exception using errcode = 'P0002', message = 'Friendship not found.';
  end if;
end;
$$;

create or replace function public.block_user(target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or target_user_id is null or target_user_id = auth.uid() then
    raise exception using errcode = '23514', message = 'You cannot block this user.';
  end if;
  if not exists (select 1 from public.profiles where id = target_user_id) then
    raise exception using errcode = 'P0002', message = 'This user is unavailable.';
  end if;

  insert into public.blocked_users (blocker_id, blocked_id)
  values (auth.uid(), target_user_id)
  on conflict do nothing;
  delete from public.friendships
  where user_a = least(auth.uid(), target_user_id)
    and user_b = greatest(auth.uid(), target_user_id);
  update public.friend_requests
  set status = 'cancelled', responded_at = pg_catalog.now()
  where status = 'pending'
    and ((sender_id = auth.uid() and recipient_id = target_user_id)
      or (sender_id = target_user_id and recipient_id = auth.uid()));
end;
$$;

create or replace function public.create_direct_conversation(target_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  conversation_id uuid;
  key text;
begin
  if auth.uid() is null or target_user_id is null or target_user_id = auth.uid() then
    raise exception using errcode = '23514', message = 'Choose another user to start a conversation.';
  end if;
  if not public.are_friends(target_user_id) then
    raise exception using errcode = '42501', message = 'You can start a direct conversation with friends only.';
  end if;
  if exists (
    select 1 from public.blocked_users b
    where (b.blocker_id = auth.uid() and b.blocked_id = target_user_id)
       or (b.blocker_id = target_user_id and b.blocked_id = auth.uid())
  ) then
    raise exception using errcode = '42501', message = 'You cannot message this user.';
  end if;

  key := least(auth.uid(), target_user_id)::text || ':' || greatest(auth.uid(), target_user_id)::text;
  insert into public.conversations (kind, direct_key, created_by)
  values ('direct', key, auth.uid())
  on conflict (direct_key) do nothing
  returning id into conversation_id;

  if conversation_id is null then
    select id into conversation_id from public.conversations where direct_key = key;
  else
    insert into public.conversation_members (conversation_id, user_id, role)
    values (conversation_id, auth.uid(), 'owner'), (conversation_id, target_user_id, 'member');
  end if;
  return conversation_id;
end;
$$;

create or replace function public.create_group_conversation(group_name text, target_user_ids uuid[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  conversation_id uuid;
  participants uuid[];
  invalid_count integer;
begin
  if auth.uid() is null or char_length(btrim(coalesce(group_name, ''))) not between 1 and 80 then
    raise exception using errcode = '23514', message = 'Group name must contain 1 to 80 characters.';
  end if;
  if coalesce(cardinality(target_user_ids), 0) < 2 or cardinality(target_user_ids) > 49 then
    raise exception using errcode = '23514', message = 'Choose 2 to 49 friends for a group conversation.';
  end if;

  select array_agg(distinct target.participant_id order by target.participant_id)
  into participants
  from unnest(target_user_ids) as target(participant_id)
  where target.participant_id is not null and target.participant_id <> auth.uid();
  if coalesce(cardinality(participants), 0) < 2 then
    raise exception using errcode = '23514', message = 'A group conversation needs at least two other members.';
  end if;

  select count(*) into invalid_count
  from unnest(participants) as target(participant_id)
  where not public.are_friends(target.participant_id)
     or exists (
       select 1 from public.blocked_users b
       where (b.blocker_id = auth.uid() and b.blocked_id = target.participant_id)
          or (b.blocker_id = target.participant_id and b.blocked_id = auth.uid())
     );
  if invalid_count > 0 then
    raise exception using errcode = '42501', message = 'Group conversations can include only friends you have not blocked.';
  end if;

  insert into public.conversations (kind, name, created_by)
  values ('group', btrim(group_name), auth.uid())
  returning id into conversation_id;
  insert into public.conversation_members (conversation_id, user_id, role)
  values (conversation_id, auth.uid(), 'owner');
  insert into public.conversation_members (conversation_id, user_id)
  select conversation_id, target.participant_id from unnest(participants) as target(participant_id);
  return conversation_id;
end;
$$;

create or replace function public.suggested_connections(limit_count integer default 12)
returns table (
  id uuid,
  username text,
  full_name text,
  avatar_url text,
  bio text,
  mutual_friends bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with my_friends as (
    select case when f.user_a = auth.uid() then f.user_b else f.user_a end as user_id
    from public.friendships f
    where f.user_a = auth.uid() or f.user_b = auth.uid()
  ),
  excluded_users as (
    select user_id from my_friends
    union
    select auth.uid()
    union
    select b.blocked_id from public.blocked_users b where b.blocker_id = auth.uid()
    union
    select b.blocker_id from public.blocked_users b where b.blocked_id = auth.uid()
    union
    select case when r.sender_id = auth.uid() then r.recipient_id else r.sender_id end
    from public.friend_requests r
    where r.status = 'pending' and (r.sender_id = auth.uid() or r.recipient_id = auth.uid())
  )
  select p.id, p.username, p.full_name, p.avatar_url, p.bio,
    count(distinct mutual.user_id)::bigint as mutual_friends
  from public.profiles p
  left join public.friendships mutual_friendship
    on mutual_friendship.user_a = p.id or mutual_friendship.user_b = p.id
  left join my_friends mutual
    on mutual.user_id = case
      when mutual_friendship.user_a = p.id then mutual_friendship.user_b
      else mutual_friendship.user_a
    end
  where not exists (select 1 from excluded_users e where e.user_id = p.id)
  group by p.id
  order by mutual_friends desc, p.created_at desc
  limit greatest(1, least(coalesce(limit_count, 12), 30));
$$;

create or replace function public.send_direct_message(
  target_conversation_id uuid,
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
begin
  if not public.is_conversation_member(target_conversation_id) then
    raise exception using errcode = '42501', message = 'You are not a member of this conversation.';
  end if;
  if public.is_conversation_blocked(target_conversation_id) then
    raise exception using errcode = '42501', message = 'You cannot message this user because one of you has blocked the other.';
  end if;
  if char_length(coalesce(message_body, '')) > 4000 then
    raise exception using errcode = '23514', message = 'Messages are limited to 4,000 characters.';
  end if;
  if file_path is not null and (
    pg_catalog.split_part(file_path, '/', 1) <> target_conversation_id::text
    or pg_catalog.split_part(file_path, '/', 2) <> auth.uid()::text
    or file_name is null or char_length(file_name) not between 1 and 255
    or file_mime not in (
      'image/jpeg', 'image/png', 'image/webp', 'image/gif',
      'application/pdf', 'text/plain', 'application/zip'
    )
    or file_size is null or file_size < 1 or file_size > 10485760
    or not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'direct-message-uploads'
        and o.name = file_path
        and o.owner_id = auth.uid()::text
    )
  ) then
    raise exception using errcode = '23514', message = 'Invalid message attachment.';
  end if;
  if char_length(btrim(coalesce(message_body, ''))) = 0 and file_path is null then
    raise exception using errcode = '23514', message = 'Add a message or an attachment.';
  end if;
  if reply_message_id is not null and not exists (
    select 1 from public.direct_messages
    where id = reply_message_id and conversation_id = target_conversation_id
  ) then
    raise exception using errcode = '23514', message = 'Reply target is not in this conversation.';
  end if;

  insert into public.direct_messages (conversation_id, sender_id, reply_to, body)
  values (target_conversation_id, auth.uid(), reply_message_id, coalesce(message_body, ''))
  returning id into message_id;

  if file_path is not null then
    insert into public.message_attachments (
      message_id, conversation_id, uploader_id, storage_path, file_name, mime_type, file_size
    )
    values (message_id, target_conversation_id, auth.uid(), file_path, file_name, file_mime, file_size);
  end if;

  update public.conversations set updated_at = pg_catalog.now() where id = target_conversation_id;
  return message_id;
end;
$$;

create or replace function public.set_direct_message_edited_at()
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

drop trigger if exists set_direct_message_edited_at on public.direct_messages;
create trigger set_direct_message_edited_at
  before update on public.direct_messages
  for each row execute function public.set_direct_message_edited_at();

alter table public.friend_requests enable row level security;
alter table public.friendships enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.direct_messages enable row level security;
alter table public.message_attachments enable row level security;
alter table public.message_reactions enable row level security;
alter table public.blocked_users enable row level security;

revoke all on public.friend_requests, public.friendships, public.conversations,
  public.conversation_members, public.direct_messages, public.message_attachments,
  public.message_reactions, public.blocked_users from anon, authenticated;
grant select on public.friend_requests to authenticated;
grant select on public.friendships to authenticated;
grant select on public.conversations to authenticated;
grant select on public.conversation_members to authenticated;
grant update (last_read_at) on public.conversation_members to authenticated;
grant delete on public.conversation_members to authenticated;
grant select, delete on public.direct_messages to authenticated;
grant update (body) on public.direct_messages to authenticated;
grant select on public.message_attachments to authenticated;
grant select, insert, delete on public.message_reactions to authenticated;
grant select, delete on public.blocked_users to authenticated;

drop policy if exists "Users see their friend requests" on public.friend_requests;
create policy "Users see their friend requests" on public.friend_requests
  for select to authenticated using (sender_id = auth.uid() or recipient_id = auth.uid());

drop policy if exists "Users see their friendships" on public.friendships;
create policy "Users see their friendships" on public.friendships
  for select to authenticated using (user_a = auth.uid() or user_b = auth.uid());

drop policy if exists "Conversation members can see conversations" on public.conversations;
create policy "Conversation members can see conversations" on public.conversations
  for select to authenticated using (public.is_conversation_member(id));

drop policy if exists "Members see other conversation members" on public.conversation_members;
create policy "Members see other conversation members" on public.conversation_members
  for select to authenticated using (public.is_conversation_member(conversation_id));
drop policy if exists "Members update their own read receipt" on public.conversation_members;
create policy "Members update their own read receipt" on public.conversation_members
  for update to authenticated using (
    user_id = auth.uid() and public.is_conversation_member(conversation_id)
  ) with check (user_id = auth.uid() and public.is_conversation_member(conversation_id));
drop policy if exists "Group members can leave" on public.conversation_members;
create policy "Group members can leave" on public.conversation_members
  for delete to authenticated using (
    user_id = auth.uid()
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id and c.kind = 'group'
    )
  );

drop policy if exists "Conversation members read direct messages" on public.direct_messages;
create policy "Conversation members read direct messages" on public.direct_messages
  for select to authenticated using (public.is_conversation_member(conversation_id));
drop policy if exists "Authors edit their own direct messages" on public.direct_messages;
create policy "Authors edit their own direct messages" on public.direct_messages
  for update to authenticated using (
    sender_id = auth.uid() and public.is_conversation_member(conversation_id)
  ) with check (sender_id = auth.uid() and public.is_conversation_member(conversation_id));
drop policy if exists "Authors delete their own direct messages" on public.direct_messages;
create policy "Authors delete their own direct messages" on public.direct_messages
  for delete to authenticated using (
    sender_id = auth.uid() and public.is_conversation_member(conversation_id)
  );

drop policy if exists "Conversation members read attachments" on public.message_attachments;
create policy "Conversation members read attachments" on public.message_attachments
  for select to authenticated using (
    public.is_conversation_member(conversation_id)
    and exists (
      select 1 from public.direct_messages m
      where m.id = message_attachments.message_id
        and m.conversation_id = message_attachments.conversation_id
    )
  );

drop policy if exists "Conversation members read message reactions" on public.message_reactions;
create policy "Conversation members read message reactions" on public.message_reactions
  for select to authenticated using (exists (
    select 1 from public.direct_messages m
    where m.id = message_id and public.is_conversation_member(m.conversation_id)
  ));
drop policy if exists "Members add their own message reactions" on public.message_reactions;
create policy "Members add their own message reactions" on public.message_reactions
  for insert to authenticated with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.direct_messages m
      where m.id = message_id and public.is_conversation_member(m.conversation_id)
    )
  );
drop policy if exists "Members remove their own message reactions" on public.message_reactions;
create policy "Members remove their own message reactions" on public.message_reactions
  for delete to authenticated using (
    user_id = auth.uid()
    and exists (
      select 1 from public.direct_messages m
      where m.id = message_id and public.is_conversation_member(m.conversation_id)
    )
  );

drop policy if exists "Users see blocks they created" on public.blocked_users;
create policy "Users see blocks they created" on public.blocked_users
  for select to authenticated using (blocker_id = auth.uid());
drop policy if exists "Users remove blocks they created" on public.blocked_users;
create policy "Users remove blocks they created" on public.blocked_users
  for delete to authenticated using (blocker_id = auth.uid());

create or replace function public.can_access_message_storage(storage_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when pg_catalog.split_part(storage_path, '/', 1) ~* '^[0-9a-f-]{36}$'
    then public.is_conversation_member(pg_catalog.split_part(storage_path, '/', 1)::uuid)
    else false
  end;
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'direct-message-uploads', 'direct-message-uploads', false, 10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf', 'text/plain', 'application/zip']
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Conversation members download message attachments" on storage.objects;
create policy "Conversation members download message attachments" on storage.objects
  for select to authenticated
  using (bucket_id = 'direct-message-uploads' and public.can_access_message_storage(name));
drop policy if exists "Conversation members upload their own attachments" on storage.objects;
create policy "Conversation members upload their own attachments" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'direct-message-uploads'
    and public.can_access_message_storage(name)
    and pg_catalog.split_part(name, '/', 2) = auth.uid()::text
  );
drop policy if exists "Uploaders delete their own attachments" on storage.objects;
create policy "Uploaders delete their own attachments" on storage.objects
  for delete to authenticated using (
    bucket_id = 'direct-message-uploads'
    and public.can_access_message_storage(name)
    and pg_catalog.split_part(name, '/', 2) = auth.uid()::text
  );

drop policy if exists "Conversation members authorize realtime topics" on realtime.messages;
create policy "Conversation members authorize realtime topics" on realtime.messages
  for select to authenticated using (
    extension in ('broadcast', 'presence')
    and case
      when pg_catalog.split_part(topic, ':', 1) = 'conversation'
        and pg_catalog.split_part(topic, ':', 2) ~* '^[0-9a-f-]{36}$'
      then public.is_conversation_member(pg_catalog.split_part(topic, ':', 2)::uuid)
      else false
    end
  );
drop policy if exists "Conversation members broadcast on private topics" on realtime.messages;
create policy "Conversation members broadcast on private topics" on realtime.messages
  for insert to authenticated with check (
    extension in ('broadcast', 'presence')
    and case
      when pg_catalog.split_part(topic, ':', 1) = 'conversation'
        and pg_catalog.split_part(topic, ':', 2) ~* '^[0-9a-f-]{36}$'
      then public.is_conversation_member(pg_catalog.split_part(topic, ':', 2)::uuid)
      else false
    end
  );

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'friend_requests'
  ) then
    alter publication supabase_realtime add table public.friend_requests;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'friendships'
  ) then
    alter publication supabase_realtime add table public.friendships;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'direct_messages'
  ) then
    alter publication supabase_realtime add table public.direct_messages;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'message_reactions'
  ) then
    alter publication supabase_realtime add table public.message_reactions;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'conversation_members'
  ) then
    alter publication supabase_realtime add table public.conversation_members;
  end if;
end;
$$;

revoke all on function public.are_friends(uuid) from public, anon;
revoke all on function public.is_conversation_member(uuid) from public, anon;
revoke all on function public.is_conversation_blocked(uuid) from public, anon;
revoke all on function public.can_access_message_storage(text) from public, anon;
revoke all on function public.send_friend_request(uuid) from public, anon;
revoke all on function public.respond_to_friend_request(uuid, boolean) from public, anon;
revoke all on function public.cancel_friend_request(uuid) from public, anon;
revoke all on function public.remove_friend(uuid) from public, anon;
revoke all on function public.block_user(uuid) from public, anon;
revoke all on function public.create_direct_conversation(uuid) from public, anon;
revoke all on function public.create_group_conversation(text, uuid[]) from public, anon;
revoke all on function public.suggested_connections(integer) from public, anon;
revoke all on function public.send_direct_message(uuid, text, uuid, text, text, text, bigint) from public, anon;
revoke all on function public.set_direct_message_edited_at() from public, anon, authenticated;

grant execute on function public.are_friends(uuid) to authenticated;
grant execute on function public.is_conversation_member(uuid) to authenticated;
grant execute on function public.is_conversation_blocked(uuid) to authenticated;
grant execute on function public.can_access_message_storage(text) to authenticated;
grant execute on function public.send_friend_request(uuid) to authenticated;
grant execute on function public.respond_to_friend_request(uuid, boolean) to authenticated;
grant execute on function public.cancel_friend_request(uuid) to authenticated;
grant execute on function public.remove_friend(uuid) to authenticated;
grant execute on function public.block_user(uuid) to authenticated;
grant execute on function public.create_direct_conversation(uuid) to authenticated;
grant execute on function public.create_group_conversation(text, uuid[]) to authenticated;
grant execute on function public.suggested_connections(integer) to authenticated;
grant execute on function public.send_direct_message(uuid, text, uuid, text, text, text, bigint) to authenticated;
