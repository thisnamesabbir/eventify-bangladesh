begin;

select set_config('eventify.rls.owner', gen_random_uuid()::text, true);
select set_config('eventify.rls.member', gen_random_uuid()::text, true);
select set_config('eventify.rls.private_member', gen_random_uuid()::text, true);
select set_config('eventify.rls.moderator', gen_random_uuid()::text, true);
select set_config('eventify.rls.admin', gen_random_uuid()::text, true);
select set_config('eventify.rls.outsider', gen_random_uuid()::text, true);
select set_config('eventify.rls.super_admin', gen_random_uuid()::text, true);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select user_id, 'authenticated', 'authenticated',
  'community-rls-' || left(user_id::text, 8) || '@example.test',
  '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
  jsonb_build_object(
    'username', 'community_rls_' || replace(left(user_id::text, 11), '-', ''),
    'full_name', 'Community RLS Test User',
    'terms_accepted', true
  ),
  now(), now()
from unnest(array[
  current_setting('eventify.rls.owner')::uuid,
  current_setting('eventify.rls.member')::uuid,
  current_setting('eventify.rls.private_member')::uuid,
  current_setting('eventify.rls.moderator')::uuid,
  current_setting('eventify.rls.admin')::uuid,
  current_setting('eventify.rls.outsider')::uuid,
  current_setting('eventify.rls.super_admin')::uuid
]) as users(user_id);

insert into public.user_roles (user_id, role)
values (current_setting('eventify.rls.super_admin')::uuid, 'super_admin');

insert into public.communities (
  name, slug, description, short_description, is_private, owner_id,
  visibility, is_active, status
)
values
  (
    'Community RLS Public ' || left(current_setting('eventify.rls.owner'), 8),
    'community-rls-public-' || left(current_setting('eventify.rls.owner'), 8),
    'Temporary fixture for community chat authorization tests.',
    'Temporary RLS test public community.',
    false,
    current_setting('eventify.rls.owner')::uuid,
    'public', true, 'active'
  ),
  (
    'Community RLS Private ' || left(current_setting('eventify.rls.owner'), 8),
    'community-rls-private-' || left(current_setting('eventify.rls.owner'), 8),
    'Temporary fixture for private community authorization tests.',
    'Temporary RLS test private community.',
    true,
    current_setting('eventify.rls.owner')::uuid,
    'private', true, 'active'
  );

select set_config(
  'eventify.rls.public_community',
  (select id::text from public.communities where slug = 'community-rls-public-' || left(current_setting('eventify.rls.owner'), 8)),
  true
);
select set_config(
  'eventify.rls.private_community',
  (select id::text from public.communities where slug = 'community-rls-private-' || left(current_setting('eventify.rls.owner'), 8)),
  true
);

insert into public.community_members (community_id, user_id, role)
values
  (current_setting('eventify.rls.public_community')::uuid, current_setting('eventify.rls.member')::uuid, 'member'),
  (current_setting('eventify.rls.public_community')::uuid, current_setting('eventify.rls.private_member')::uuid, 'member'),
  (current_setting('eventify.rls.public_community')::uuid, current_setting('eventify.rls.moderator')::uuid, 'moderator'),
  (current_setting('eventify.rls.public_community')::uuid, current_setting('eventify.rls.admin')::uuid, 'admin'),
  (current_setting('eventify.rls.private_community')::uuid, current_setting('eventify.rls.private_member')::uuid, 'member');

insert into public.community_channels (community_id, name, description, is_private, position)
values
  (current_setting('eventify.rls.public_community')::uuid, 'private-one', 'Authorized private channel.', true, 10),
  (current_setting('eventify.rls.public_community')::uuid, 'private-two', 'Unauthorized private channel.', true, 11),
  (current_setting('eventify.rls.public_community')::uuid, 'archive-test', 'Archived history fixture.', false, 12);

select set_config(
  'eventify.rls.public_channel',
  (select id::text from public.community_channels where community_id = current_setting('eventify.rls.public_community')::uuid and name = 'general'),
  true
);
select set_config(
  'eventify.rls.private_channel',
  (select id::text from public.community_channels where community_id = current_setting('eventify.rls.public_community')::uuid and name = 'private-one'),
  true
);
select set_config(
  'eventify.rls.other_private_channel',
  (select id::text from public.community_channels where community_id = current_setting('eventify.rls.public_community')::uuid and name = 'private-two'),
  true
);
select set_config(
  'eventify.rls.private_community_channel',
  (select id::text from public.community_channels where community_id = current_setting('eventify.rls.private_community')::uuid and name = 'general'),
  true
);
select set_config(
  'eventify.rls.archived_channel',
  (select id::text from public.community_channels where community_id = current_setting('eventify.rls.public_community')::uuid and name = 'archive-test'),
  true
);

insert into public.community_channel_members (channel_id, user_id, granted_by)
values (
  current_setting('eventify.rls.private_channel')::uuid,
  current_setting('eventify.rls.private_member')::uuid,
  current_setting('eventify.rls.owner')::uuid
);

insert into public.community_messages (channel_id, author_id, body)
values
  (current_setting('eventify.rls.public_channel')::uuid, current_setting('eventify.rls.owner')::uuid, 'Public channel fixture message.'),
  (current_setting('eventify.rls.public_channel')::uuid, current_setting('eventify.rls.member')::uuid, 'Member-owned public channel fixture message.'),
  (current_setting('eventify.rls.private_channel')::uuid, current_setting('eventify.rls.owner')::uuid, 'Private channel fixture message.'),
  (current_setting('eventify.rls.other_private_channel')::uuid, current_setting('eventify.rls.owner')::uuid, 'Different private channel fixture message.'),
  (current_setting('eventify.rls.private_community_channel')::uuid, current_setting('eventify.rls.owner')::uuid, 'Private community fixture message.'),
  (current_setting('eventify.rls.archived_channel')::uuid, current_setting('eventify.rls.owner')::uuid, 'Archived history fixture message.');

select set_config(
  'eventify.rls.public_message',
  (select id::text from public.community_messages where body = 'Member-owned public channel fixture message.'),
  true
);
select set_config(
  'eventify.rls.owner_message',
  (select id::text from public.community_messages where body = 'Public channel fixture message.'),
  true
);
select set_config(
  'eventify.rls.private_message',
  (select id::text from public.community_messages where body = 'Private channel fixture message.'),
  true
);
select set_config(
  'eventify.rls.archived_message',
  (select id::text from public.community_messages where body = 'Archived history fixture message.'),
  true
);

insert into public.community_message_reactions (message_id, user_id, emoji)
values (
  current_setting('eventify.rls.archived_message')::uuid,
  current_setting('eventify.rls.member')::uuid,
  '👍'
);

do $$
begin
  if not exists (select 1 from storage.buckets where id = 'community-uploads')
    or not exists (select 1 from storage.buckets where id = 'community-chat-files') then
    raise exception 'Both Community chat attachment buckets must exist before running this regression test.';
  end if;
end;
$$;

insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
values
  (
    'community-uploads',
    current_setting('eventify.rls.archived_channel') || '/' || current_setting('eventify.rls.owner') || '/legacy.txt',
    current_setting('eventify.rls.owner')::uuid,
    current_setting('eventify.rls.owner'),
    '{"mimetype":"text/plain","size":1}'::jsonb
  ),
  (
    'community-chat-files',
    current_setting('eventify.rls.archived_channel') || '/' || current_setting('eventify.rls.owner') || '/chat.txt',
    current_setting('eventify.rls.owner')::uuid,
    current_setting('eventify.rls.owner'),
    '{"mimetype":"text/plain","size":1}'::jsonb
  );

select set_config(
  'eventify.rls.archived_legacy_file',
  current_setting('eventify.rls.archived_channel') || '/' || current_setting('eventify.rls.owner') || '/legacy.txt',
  true
);
select set_config(
  'eventify.rls.archived_chat_file',
  current_setting('eventify.rls.archived_channel') || '/' || current_setting('eventify.rls.owner') || '/chat.txt',
  true
);

update public.community_channels
set archived_at = now()
where id = current_setting('eventify.rls.archived_channel')::uuid;

insert into public.community_message_reports (message_id, reporter_id, reason)
values (
  current_setting('eventify.rls.private_message')::uuid,
  current_setting('eventify.rls.owner')::uuid,
  'Test report used to cover the super-admin policy recursion path.'
);
select set_config(
  'eventify.rls.existing_report',
  (select id::text from public.community_message_reports
    where message_id = current_setting('eventify.rls.private_message')::uuid
      and reporter_id = current_setting('eventify.rls.owner')::uuid),
  true
);

set local role anon;
do $$
begin
  begin
    perform 1 from public.community_message_reports;
    raise exception 'An anonymous user read community message reports.';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.community_message_reports (message_id, reporter_id, reason)
    values (
      current_setting('eventify.rls.owner_message')::uuid,
      current_setting('eventify.rls.outsider')::uuid,
      'Anonymous report write must fail.'
    );
    raise exception 'An anonymous user inserted a community message report.';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.community_message_reports
    set status = 'reviewed'
    where id = current_setting('eventify.rls.existing_report')::uuid;
    raise exception 'An anonymous user updated a community message report.';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.community_message_reports
    where id = current_setting('eventify.rls.existing_report')::uuid;
    raise exception 'An anonymous user deleted a community message report.';
  exception when insufficient_privilege then null;
  end;
  begin
    execute 'truncate table public.community_message_reports';
    raise exception 'An anonymous user truncated community message reports.';
  exception when insufficient_privilege then null;
  end;
end;
$$;

reset role;

do $$
begin
  begin
    update public.community_messages
    set author_id = current_setting('eventify.rls.member')::uuid
    where id = current_setting('eventify.rls.owner_message')::uuid;
    raise exception 'The message identity trigger allowed changing the sender.';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.community_messages
    set channel_id = current_setting('eventify.rls.private_channel')::uuid
    where id = current_setting('eventify.rls.owner_message')::uuid;
    raise exception 'The message identity trigger allowed changing the channel.';
  exception when insufficient_privilege then null;
  end;
end;
$$;

set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', current_setting('eventify.rls.member'), true);

do $$
declare
  submitted_report_id uuid;
  affected_rows integer;
begin
  insert into public.community_message_reports (message_id, reporter_id, reason)
  values (
    current_setting('eventify.rls.owner_message')::uuid,
    auth.uid(),
    'Valid authenticated report from a community member.'
  );

  if exists (
    select 1 from public.community_message_reports
    where id = submitted_report_id
  ) then
    raise exception 'A regular member read a report without moderation access.';
  end if;

  perform set_config('request.jwt.claim.sub', current_setting('eventify.rls.outsider'), true);
  if exists (
    select 1 from public.community_message_reports
    where id = submitted_report_id
  ) then
    raise exception 'A non-member read a community message report.';
  end if;

  perform set_config('request.jwt.claim.sub', current_setting('eventify.rls.moderator'), true);
  select id into submitted_report_id
  from public.community_message_reports
  where message_id = current_setting('eventify.rls.owner_message')::uuid
    and reporter_id = current_setting('eventify.rls.member')::uuid;

  if submitted_report_id is null then
    raise exception 'An authorized community moderator could not read a report.';
  end if;
  update public.community_message_reports
  set status = 'reviewed'
  where id = submitted_report_id;
  get diagnostics affected_rows = row_count;
  if affected_rows <> 1 then
    raise exception 'An authorized community moderator could not update a report status.';
  end if;

  perform set_config('request.jwt.claim.sub', current_setting('eventify.rls.admin'), true);
  if not exists (
    select 1 from public.community_message_reports
    where id = submitted_report_id
  ) then
    raise exception 'An authorized community administrator could not read a report.';
  end if;

  perform set_config('request.jwt.claim.sub', current_setting('eventify.rls.super_admin'), true);
  if not exists (
    select 1 from public.community_message_reports
    where id = submitted_report_id
  ) then
    raise exception 'A super administrator could not read a community message report.';
  end if;
  perform public.admin_manage(
    'community_report_status',
    'community_report',
    submitted_report_id::text,
    jsonb_build_object('status', 'dismissed')
  );
  if not exists (
    select 1 from public.community_message_reports
    where id = submitted_report_id and status = 'dismissed'
  ) then
    raise exception 'The super-admin report moderation RPC did not update report status.';
  end if;

  perform set_config('request.jwt.claim.sub', current_setting('eventify.rls.member'), true);
end;
$$;

do $$
declare
  result_id uuid;
begin
  if not exists (
    select 1 from public.community_messages
    where id = current_setting('eventify.rls.public_message')::uuid
  ) then
    raise exception 'An authorized public-channel member could not read messages.';
  end if;

  if exists (
    select 1 from public.community_messages
    where channel_id = current_setting('eventify.rls.private_channel')::uuid
  ) then
    raise exception 'A channel member without a private-channel grant read private messages.';
  end if;

  if exists (
    select 1 from public.community_messages
    where channel_id = current_setting('eventify.rls.private_community_channel')::uuid
  ) then
    raise exception 'A non-member read private-community messages.';
  end if;

  if not exists (
    select 1 from public.community_messages
    where id = current_setting('eventify.rls.archived_message')::uuid
  ) or not exists (
    select 1 from public.community_message_reactions
    where message_id = current_setting('eventify.rls.archived_message')::uuid
      and emoji = '👍'
  ) then
    raise exception 'An authorized member could not read archived message and reaction history.';
  end if;

  if not exists (
    select 1 from storage.objects
    where bucket_id = 'community-uploads'
      and name = current_setting('eventify.rls.archived_legacy_file')
  ) or not exists (
    select 1 from storage.objects
    where bucket_id = 'community-chat-files'
      and name = current_setting('eventify.rls.archived_chat_file')
  ) then
    raise exception 'An authorized member could not read archived attachment objects.';
  end if;

  perform public.mark_community_channel_read(current_setting('eventify.rls.archived_channel')::uuid);
  if exists (
    select 1 from public.community_channel_reads
    where channel_id = current_setting('eventify.rls.archived_channel')::uuid
      and user_id = auth.uid()
  ) or exists (
    select 1 from public.community_chat_notifications
    where message_id = current_setting('eventify.rls.archived_message')::uuid
      and recipient_id = auth.uid()
      and read_at is not null
  ) then
    raise exception 'Reading archived history created or changed a read receipt or notification.';
  end if;

  perform public.mark_community_channel_read(current_setting('eventify.rls.public_channel')::uuid);
  if not exists (
    select 1 from public.community_channel_reads
    where channel_id = current_setting('eventify.rls.public_channel')::uuid
      and user_id = auth.uid()
  ) or not exists (
    select 1 from public.community_chat_notifications
    where channel_id = current_setting('eventify.rls.public_channel')::uuid
      and recipient_id = auth.uid()
      and read_at is not null
  ) then
    raise exception 'Reading an active channel did not update its receipt and notifications.';
  end if;

  result_id := public.send_community_message(
    current_setting('eventify.rls.public_channel')::uuid,
    'Authorized member send test.'
  );
  if not exists (select 1 from public.community_messages where id = result_id and author_id = auth.uid()) then
    raise exception 'An authorized member could not send as themselves.';
  end if;

  begin
    perform public.send_community_message(
      current_setting('eventify.rls.private_channel')::uuid,
      'Unauthorized channel send test.'
    );
    raise exception 'A member sent a message to a private channel without access.';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into public.community_messages (channel_id, author_id, body)
    values (
      current_setting('eventify.rls.public_channel')::uuid,
      current_setting('eventify.rls.owner')::uuid,
      'Sender impersonation test.'
    );
    raise exception 'An authenticated user directly inserted a message as another sender.';
  exception when insufficient_privilege then null;
  end;

  begin
    perform public.edit_community_message(
      current_setting('eventify.rls.owner_message')::uuid,
      'Unauthorized edit test.'
    );
    raise exception 'A member edited another user''s message.';
  exception when insufficient_privilege then null;
  end;
end;
$$;

do $$
declare
  test_user record;
  test_bucket text;
  file_name text;
  affected_rows integer;
  error_message text;
begin
  for test_user in
    select * from (values
      ('owner', current_setting('eventify.rls.owner')::uuid, true),
      ('admin', current_setting('eventify.rls.admin')::uuid, true),
      ('moderator', current_setting('eventify.rls.moderator')::uuid, true),
      ('member', current_setting('eventify.rls.member')::uuid, true),
      ('non-member', current_setting('eventify.rls.outsider')::uuid, false),
      ('super-admin', current_setting('eventify.rls.super_admin')::uuid, false)
    ) as users(role_name, user_id, can_read)
  loop
    perform set_config('request.jwt.claim.sub', test_user.user_id::text, true);

    if exists (
      select 1 from storage.objects
      where bucket_id = 'community-uploads'
        and name = current_setting('eventify.rls.archived_legacy_file')
    ) is distinct from test_user.can_read
      or exists (
        select 1 from storage.objects
        where bucket_id = 'community-chat-files'
          and name = current_setting('eventify.rls.archived_chat_file')
      ) is distinct from test_user.can_read then
      raise exception 'Archived attachment read policy is incorrect for %.', test_user.role_name;
    end if;

    foreach test_bucket in array array['community-uploads', 'community-chat-files'] loop
      file_name := current_setting('eventify.rls.archived_channel') || '/'
        || test_user.user_id::text || '/denied-' || test_bucket || '.txt';
      begin
        insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
        values (
          test_bucket,
          file_name,
          test_user.user_id,
          test_user.user_id::text,
          '{"mimetype":"text/plain","size":1}'::jsonb
        );
        raise exception 'Archived channel upload was allowed for % in %.', test_user.role_name, test_bucket;
      exception when insufficient_privilege then
        null;
      end;
    end loop;
  end loop;

  perform set_config('request.jwt.claim.sub', current_setting('eventify.rls.owner'), true);
  foreach test_bucket in array array['community-uploads', 'community-chat-files'] loop
    file_name := case
      when test_bucket = 'community-uploads' then current_setting('eventify.rls.archived_legacy_file')
      else current_setting('eventify.rls.archived_chat_file')
    end;

    update storage.objects
    set name = name || '.renamed'
    where bucket_id = test_bucket and name = file_name;
    get diagnostics affected_rows = row_count;
    if affected_rows <> 0 then
      raise exception 'An archived attachment could be updated in %.', test_bucket;
    end if;

    begin
      delete from storage.objects
      where bucket_id = test_bucket and name = file_name;
      get diagnostics affected_rows = row_count;
      if affected_rows <> 0 then
        raise exception 'An archived attachment could be deleted in %.', test_bucket;
      end if;
    exception
      when insufficient_privilege then
        get stacked diagnostics error_message = message_text;
        if error_message <> 'Direct deletion from storage tables is not allowed. Use the Storage API instead.' then
          raise;
        end if;
    end;
  end loop;
end;
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.rls.outsider'), true);
do $$
begin
  if exists (
    select 1 from public.community_messages
    where channel_id = current_setting('eventify.rls.private_community_channel')::uuid
  ) then
    raise exception 'A non-member read private-community messages.';
  end if;
end;
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.rls.private_member'), true);
do $$
begin
  if not exists (
    select 1 from public.community_messages
    where channel_id = current_setting('eventify.rls.private_channel')::uuid
  ) then
    raise exception 'A granted private-channel member could not read messages.';
  end if;
  if exists (
    select 1 from public.community_messages
    where channel_id = current_setting('eventify.rls.other_private_channel')::uuid
  ) then
    raise exception 'A private-channel member read a different private channel.';
  end if;
  if not exists (
    select 1 from public.community_messages
    where channel_id = current_setting('eventify.rls.private_community_channel')::uuid
  ) then
    raise exception 'A private-community member could not read their own community messages.';
  end if;
end;
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.rls.member'), true);
select public.edit_community_message(
  current_setting('eventify.rls.public_message')::uuid,
  'Member edited own message.'
);

select set_config('request.jwt.claim.sub', current_setting('eventify.rls.moderator'), true);
select public.edit_community_message(
  current_setting('eventify.rls.owner_message')::uuid,
  'Moderator edited a message.'
);
select public.send_community_message(
  current_setting('eventify.rls.private_channel')::uuid,
  'Moderator can access private channel.'
);

select set_config('request.jwt.claim.sub', current_setting('eventify.rls.admin'), true);
select public.send_community_message(
  current_setting('eventify.rls.private_channel')::uuid,
  'Admin can access private channel.'
);

select set_config('request.jwt.claim.sub', current_setting('eventify.rls.owner'), true);
select public.send_community_message(
  current_setting('eventify.rls.private_channel')::uuid,
  'Owner can access private channel.'
);

select set_config('request.jwt.claim.sub', current_setting('eventify.rls.super_admin'), true);
do $$
begin
  if not exists (
    select 1 from public.community_messages
    where id = current_setting('eventify.rls.private_message')::uuid
  ) then
    raise exception 'A super admin could not inspect a reported message without policy recursion.';
  end if;
end;
$$;

reset role;

do $$
declare
  message_read_policy_count integer;
begin
  if not exists (
    select 1 from pg_catalog.pg_policies
    where schemaname = 'public'
      and tablename = 'community_messages'
      and policyname = 'Community members read accessible messages'
      and qual like '%is_super_admin_with_reported_community_message%'
  ) then
    raise exception 'The non-recursive community message read policy is missing.';
  end if;

  select count(*) into message_read_policy_count
  from pg_catalog.pg_policies
  where schemaname = 'public'
    and tablename = 'community_messages'
    and cmd in ('SELECT', 'ALL');
  if message_read_policy_count <> 1 then
    raise exception 'Expected exactly one community message SELECT/ALL policy, found %.', message_read_policy_count;
  end if;

  if exists (
    select 1 from pg_catalog.pg_policies
    where schemaname = 'public'
      and tablename = 'community_messages'
      and cmd = 'ALL'
  ) then
    raise exception 'A community message ALL policy can reintroduce SELECT policy recursion.';
  end if;

  if has_table_privilege('authenticated', 'public.community_messages', 'INSERT')
    or has_table_privilege('authenticated', 'public.community_messages', 'UPDATE')
    or has_table_privilege('authenticated', 'public.community_messages', 'DELETE') then
    raise exception 'Direct message writes are enabled; chat write RPC authorization can be bypassed.';
  end if;

  if has_function_privilege('anon', 'public.is_super_admin_with_reported_community_message(uuid)', 'EXECUTE') then
    raise exception 'Anonymous users can execute the reported-message authorization helper.';
  end if;

  if not exists (
    select 1 from pg_catalog.pg_policies
    where schemaname = 'realtime'
      and tablename = 'messages'
      and policyname = 'Community members authorize realtime chat topics'
      and qual like '%can_access_community_channel%'
  ) or not exists (
    select 1 from pg_catalog.pg_policies
    where schemaname = 'realtime'
      and tablename = 'messages'
      and policyname = 'Community members broadcast in accessible chat channels'
      and (
        with_check like '%can_access_community_channel%'
        or with_check like '%can_write_community_channel%'
      )
  ) then
    raise exception 'Realtime chat policies are missing shared channel-access authorization.';
  end if;
end;
$$;

rollback;
