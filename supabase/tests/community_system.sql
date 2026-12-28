begin;

do $$
declare
  table_to_check text;
  required_tables text[] := array[
    'communities',
    'community_members',
    'community_join_requests',
    'community_announcements',
    'community_activities',
    'community_activity_participants'
  ];
  required_functions text[] := array[
    'public.join_community(uuid,text)',
    'public.leave_community(uuid)',
    'public.review_community_join_request(uuid,boolean)',
    'public.manage_community_member(uuid,uuid,text)',
    'public.transfer_community_ownership(uuid,uuid)',
    'public.join_community_activity(uuid)',
    'public.is_community_admin_for_event(uuid)'
  ];
  function_signature text;
begin
  foreach table_to_check in array required_tables loop
    if to_regclass('public.' || table_to_check) is null then
      raise exception 'Required community table public.% is missing.', table_to_check;
    end if;
    if not exists (
      select 1
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relname = table_to_check
        and c.relrowsecurity
    ) then
      raise exception 'Row Level Security is not enabled for public.%.', table_to_check;
    end if;
  end loop;

  foreach function_signature in array required_functions loop
    if to_regprocedure(function_signature) is null then
      raise exception 'Required community function % is missing.', function_signature;
    end if;
    if not has_function_privilege('authenticated', function_signature, 'EXECUTE') then
      raise exception 'Authenticated users cannot execute required community function %.', function_signature;
    end if;
  end loop;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'events' and column_name = 'community_id'
  ) or to_regclass('public.events_community_schedule_idx') is null then
    raise exception 'Community event linkage or its schedule index is missing.';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'communities'
      and column_name = 'short_description'
      and is_nullable = 'NO'
  ) or exists (
    select 1 from public.communities where char_length(btrim(short_description)) not between 10 and 240
  ) then
    raise exception 'Community short descriptions are missing or invalid.';
  end if;

  if exists (
    select required.column_name
    from unnest(array[
      'logo_url', 'cover_image_url', 'category', 'rules', 'visibility',
      'location', 'website_url', 'discord_url', 'is_active'
    ]) as required(column_name)
    except
    select column_name
    from information_schema.columns
    where table_schema = 'public' and table_name = 'communities'
  ) then
    raise exception 'One or more Community discovery columns are missing.';
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.events'::regclass
      and conname = 'events_community_id_fkey'
      and confrelid = 'public.communities'::regclass
  ) then
    raise exception 'The event-to-community foreign key is missing.';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.community_members'::regclass
      and contype = 'p'
  ) or not exists (
    select 1 from pg_constraint
    where conrelid = 'public.community_members'::regclass
      and conname = 'community_members_role_check'
      and pg_get_constraintdef(oid) like '%admin%'
  ) or not exists (
    select 1 from pg_constraint
    where conrelid = 'public.community_join_requests'::regclass
      and contype = 'u'
  ) then
    raise exception 'Membership or join-request uniqueness constraints are missing.';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.communities'::regclass
      and conname = 'communities_name_check'
      and pg_get_constraintdef(oid) like '%100%'
  ) or not exists (
    select 1 from pg_constraint
    where conrelid = 'public.communities'::regclass
      and conname = 'communities_description_check'
      and pg_get_constraintdef(oid) like '%8000%'
  ) then
    raise exception 'Community name or description limits do not match application validation.';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'community_members'
      and policyname = 'Community viewers can see member directory'
  ) or not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'community_activities'
      and policyname = 'Community moderators update activities'
  ) then
    raise exception 'Expected community membership or moderator policies are missing.';
  end if;

  if not exists (
    select 1 from storage.buckets
    where id = 'community-assets'
      and public
      and file_size_limit = 10485760
      and allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/avif']
  ) then
    raise exception 'The community-assets Storage bucket is not configured.';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Public reads community assets'
      and cmd = 'SELECT'
      and 'anon' = any(roles)
  ) or not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Users upload community assets to their own folder'
      and cmd = 'INSERT'
      and with_check like '%auth.uid()%'
      and with_check like '%is_active_account()%'
  ) or not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Users delete community assets in their own folder'
      and cmd = 'DELETE'
      and qual like '%auth.uid()%'
  ) then
    raise exception 'Community asset Storage access policies are missing or unsafe.';
  end if;

  if to_regclass('public.posts') is not null
    or to_regclass('public.user_follows') is not null then
    raise exception 'A general social posts or follows table was reintroduced.';
  end if;
end
$$;

rollback;
