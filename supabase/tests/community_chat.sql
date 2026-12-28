begin;

do $$
declare
  target_table_name text;
  target_column_name text;
  grantee_name text;
  required_tables text[] := array[
    'community_channels',
    'community_channel_members',
    'community_messages',
    'community_message_reactions',
    'community_message_reports',
    'community_channel_reads',
    'community_chat_notifications'
  ];
  required_functions text[] := array[
    'public.can_access_community_channel(uuid)',
    'public.can_moderate_community_channel(uuid)',
    'public.can_write_community_channel(uuid)',
    'public.create_community_channel(uuid,text,text,boolean)',
    'public.update_community_channel(uuid,text,text,boolean,integer)',
    'public.archive_community_channel(uuid)',
    'public.manage_community_channel_member(uuid,uuid,boolean)',
    'public.send_community_message(uuid,text,uuid,text,text,text,bigint)',
    'public.edit_community_message(uuid,text)',
    'public.delete_community_message(uuid)',
    'public.set_community_message_reaction(uuid,text,boolean)',
    'public.pin_community_message(uuid,boolean)',
    'public.mark_community_channel_read(uuid)'
  ];
  function_signature text;
begin
  foreach target_table_name in array required_tables loop
    if to_regclass('public.' || target_table_name) is null then
      raise exception 'Required community chat table public.% is missing.', target_table_name;
    end if;
    if not exists (
      select 1 from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = target_table_name and c.relrowsecurity
    ) then
      raise exception 'Row Level Security is not enabled for public.%.', target_table_name;
    end if;
  end loop;

  foreach function_signature in array required_functions loop
    if to_regprocedure(function_signature) is null
      or not has_function_privilege('authenticated', function_signature, 'EXECUTE') then
      raise exception 'Required community chat function % is missing or not executable.', function_signature;
    end if;
    if has_function_privilege('public', function_signature, 'EXECUTE')
      or has_function_privilege('anon', function_signature, 'EXECUTE') then
      raise exception 'Community chat function % is executable by PUBLIC or anon.', function_signature;
    end if;
  end loop;

  if exists (
    select 1
    from public.communities c
    cross join (values ('general'), ('introductions'), ('help'), ('announcements')) as expected(name)
    where not exists (
      select 1 from public.community_channels ch
      where ch.community_id = c.id and ch.name = expected.name
    )
  ) then
    raise exception 'An existing community is missing one or more default chat channels.';
  end if;

  if not exists (
    select 1 from storage.buckets
    where id = 'community-chat-files'
      and not public
      and file_size_limit = 10485760
      and allowed_mime_types = array[
        'image/jpeg', 'image/png', 'image/webp', 'image/gif',
        'application/pdf', 'text/plain', 'application/zip'
      ]
  ) then
    raise exception 'The private community-chat-files bucket is missing or misconfigured.';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and information_schema.columns.table_name = 'community_messages'
      and column_name = 'search_vector'
      and udt_name = 'tsvector'
  ) or to_regclass('public.community_messages_search_vector_idx') is null then
    raise exception 'The indexed message search vector is missing.';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'community_messages'
    and policyname = 'Community members read accessible messages'
  ) or not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'Members upload own community chat files'
      and with_check like '%auth.uid()%'
    and with_check like '%can_write_community_channel%'
  ) or not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
    and policyname = 'Community chat attachment insert boundary'
    and permissive = 'RESTRICTIVE'
    and with_check like '%can_write_community_channel%'
    and with_check like '%community-uploads%'
    and with_check like '%community-chat-files%'
  ) or not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
    and policyname = 'Community chat attachment update boundary'
    and permissive = 'RESTRICTIVE'
    and qual like '%can_write_community_channel%'
    and with_check like '%can_write_community_channel%'
  ) or not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
    and policyname = 'Community chat attachment delete boundary'
    and permissive = 'RESTRICTIVE'
    and qual like '%can_write_community_channel%'
  ) or not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
    and policyname = 'Community chat attachment read boundary'
    and permissive = 'RESTRICTIVE'
    and qual like '%can_access_storage_channel%'
  ) or not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
    and policyname = 'Anonymous community chat attachment insert boundary'
    and permissive = 'RESTRICTIVE'
    and with_check like '%community-uploads%'
    and with_check like '%community-chat-files%'
  ) or not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
    and policyname = 'Anonymous community chat attachment update boundary'
    and permissive = 'RESTRICTIVE'
    and qual like '%community-uploads%'
    and with_check like '%community-chat-files%'
  ) or not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
    and policyname = 'Anonymous community chat attachment delete boundary'
    and permissive = 'RESTRICTIVE'
    and qual like '%community-uploads%'
    and qual like '%community-chat-files%'
  ) or not exists (
    select 1 from pg_policies
    where schemaname = 'realtime' and tablename = 'messages'
      and policyname = 'Community members authorize realtime chat topics'
  ) then
    raise exception 'Community chat RLS, Storage, or Realtime authorization is missing.';
  end if;

  foreach target_table_name in array array[
    'community_channels',
    'community_messages',
    'community_message_reactions',
    'community_channel_members',
    'community_channel_reads',
    'community_chat_notifications'
  ] loop
    if exists (
      select 1
      from information_schema.table_privileges privileges
      where privileges.table_schema = 'public'
        and privileges.table_name = target_table_name
        and privileges.grantee = 'PUBLIC'
    ) then
      raise exception 'PUBLIC table privileges remain on public.%.', target_table_name;
    end if;

    if not has_table_privilege('authenticated', format('public.%I', target_table_name), 'SELECT')
      or has_table_privilege('anon', format('public.%I', target_table_name), 'SELECT')
      or has_table_privilege('anon', format('public.%I', target_table_name), 'INSERT')
      or has_table_privilege('anon', format('public.%I', target_table_name), 'UPDATE')
      or has_table_privilege('anon', format('public.%I', target_table_name), 'DELETE')
      or has_table_privilege('authenticated', format('public.%I', target_table_name), 'INSERT')
      or has_table_privilege('authenticated', format('public.%I', target_table_name), 'UPDATE')
      or has_table_privilege('authenticated', format('public.%I', target_table_name), 'DELETE') then
      raise exception 'Direct table privileges for public.% do not match the RPC-only chat design.', target_table_name;
    end if;

    for target_column_name in
      select columns.column_name
      from information_schema.columns
      where columns.table_schema = 'public'
        and columns.table_name = target_table_name
    loop
      if exists (
        select 1
        from information_schema.column_privileges privileges
        where privileges.table_schema = 'public'
          and privileges.table_name = target_table_name
          and privileges.column_name = target_column_name
          and privileges.grantee = 'PUBLIC'
      ) then
        raise exception 'PUBLIC column privileges remain on public.%.%.', target_table_name, target_column_name;
      end if;

      foreach grantee_name in array array['anon', 'authenticated'] loop
        if has_column_privilege(grantee_name, format('public.%I', target_table_name), target_column_name, 'INSERT')
          or has_column_privilege(grantee_name, format('public.%I', target_table_name), target_column_name, 'UPDATE')
          or has_column_privilege(grantee_name, format('public.%I', target_table_name), target_column_name, 'REFERENCES') then
          raise exception 'Column-level chat write privileges remain on public.%.%.', target_table_name, target_column_name;
        end if;
      end loop;
    end loop;
  end loop;

  if exists (
    select 1
    from information_schema.table_privileges privileges
    where privileges.table_schema = 'public'
      and privileges.table_name = 'community_message_reports'
      and privileges.grantee = 'PUBLIC'
  ) or exists (
    select 1
    from information_schema.column_privileges privileges
    where privileges.table_schema = 'public'
      and privileges.table_name = 'community_message_reports'
      and privileges.grantee = 'PUBLIC'
  ) or has_table_privilege('anon', 'public.community_message_reports', 'SELECT')
    or has_table_privilege('anon', 'public.community_message_reports', 'INSERT')
    or has_table_privilege('anon', 'public.community_message_reports', 'UPDATE')
    or has_table_privilege('anon', 'public.community_message_reports', 'DELETE')
    or has_column_privilege('anon', 'public.community_message_reports', 'message_id', 'INSERT')
    or has_column_privilege('anon', 'public.community_message_reports', 'reporter_id', 'INSERT')
    or has_column_privilege('anon', 'public.community_message_reports', 'reason', 'INSERT')
    or has_column_privilege('anon', 'public.community_message_reports', 'status', 'UPDATE')
    or not has_table_privilege('authenticated', 'public.community_message_reports', 'SELECT')
    or not has_column_privilege('authenticated', 'public.community_message_reports', 'message_id', 'INSERT')
    or not has_column_privilege('authenticated', 'public.community_message_reports', 'reporter_id', 'INSERT')
    or not has_column_privilege('authenticated', 'public.community_message_reports', 'reason', 'INSERT')
    or not has_column_privilege('authenticated', 'public.community_message_reports', 'status', 'UPDATE') then
    raise exception 'Community report ACLs do not match the existing report workflow.';
  end if;

  if has_function_privilege('public', 'public.mark_community_channel_read(uuid)', 'EXECUTE')
    or has_function_privilege('anon', 'public.mark_community_channel_read(uuid)', 'EXECUTE')
    or not has_function_privilege('authenticated', 'public.mark_community_channel_read(uuid)', 'EXECUTE') then
    raise exception 'Read-receipt RPC execution privileges are incorrect.';
  end if;

  if pg_get_functiondef('public.mark_community_channel_read(uuid)'::regprocedure) not like '%archived_at%'
    or pg_get_functiondef('public.mark_community_channel_read(uuid)'::regprocedure) not like '%return%' then
    raise exception 'Read-receipt RPC does not leave archived receipts and notifications unchanged.';
  end if;

  if to_regclass('public.posts') is not null
    or to_regclass('public.user_follows') is not null
    or to_regclass('public.post_comments') is not null then
    raise exception 'A general social-network table was restored with community chat.';
  end if;
end
$$;

rollback;
