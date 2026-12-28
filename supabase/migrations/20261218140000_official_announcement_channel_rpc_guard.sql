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
    select 1
    from public.community_channels ch
    join public.communities c on c.id = ch.community_id
    where ch.id = target_channel_id
      and ch.name = 'announcements'
      and c.is_official
  ) and not public.is_super_admin() then
    raise exception using errcode = '42501', message = 'Only an active Super Admin can post in official announcements.';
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

revoke all on function public.send_community_message(uuid, text, uuid, text, text, text, bigint)
  from public, anon;
grant execute on function public.send_community_message(uuid, text, uuid, text, text, text, bigint)
  to authenticated;
