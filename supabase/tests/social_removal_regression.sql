begin;

do $$
declare
  social_table text;
  social_tables text[] := array[
    'user_follows', 'posts', 'post_attachments', 'post_likes', 'post_comments',
    'saved_posts', 'post_reports',
    'friend_requests', 'friendships', 'blocked_users',
    'conversations', 'conversation_members', 'direct_messages',
    'message_attachments', 'message_reactions', 'message_reports', 'user_reports',
    'platform_announcement_comments', 'platform_announcement_reactions',
    'community_categories'
  ];
  required_table text;
  required_tables text[] := array[
    'profiles', 'user_roles', 'events', 'event_registrations', 'teams',
    'team_members', 'team_messages', 'notifications', 'notification_preferences',
    'communities', 'community_members', 'community_join_requests',
    'community_announcements', 'community_activities', 'community_activity_participants',
    'platform_announcements', 'event_certificates'
  ];
begin
  foreach social_table in array social_tables loop
    if to_regclass('public.' || social_table) is not null then
      raise exception 'Social table public.% still exists.', social_table;
    end if;
  end loop;

  foreach required_table in array required_tables loop
    if to_regclass('public.' || required_table) is null then
      raise exception 'Required Eventify table public.% is missing.', required_table;
    end if;
  end loop;

  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = any (array[
        'are_friends', 'is_conversation_member', 'is_conversation_blocked',
        'send_friend_request', 'respond_to_friend_request', 'cancel_friend_request',
        'remove_friend', 'block_user', 'create_direct_conversation',
        'create_group_conversation', 'send_direct_message', 'suggested_connections',
        'can_access_message_storage', 'can_access_social_post',
        'protect_social_content_updates',
        'search_public_people',
        'moderate_social_content', 'notify_friend_request', 'notify_direct_message',
        'notify_community_invitation', 'notify_social_activity'
      ])
  ) then
    raise exception 'A social-only database function remains exposed.';
  end if;

  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and (
        (table_name = 'profiles' and column_name = 'social_links')
        or (table_name = 'profiles' and column_name in ('github_url', 'linkedin_url'))
        or (table_name = 'leadership_profiles' and column_name = 'social_links')
        or (table_name = 'campus_ambassador_applications' and column_name in ('facebook_url', 'linkedin_url'))
        or (table_name in ('site_pages', 'website_settings') and column_name = 'social_image_url')
        or (table_name = 'notification_preferences' and column_name in ('friend_requests', 'messages', 'communities'))
      )
  ) then
    raise exception 'A social-only profile or notification preference column remains.';
  end if;

  if exists (select 1 from public.profiles where profile_visibility = 'followers') then
    raise exception 'A follower-only profile was not converted to private.';
  end if;

  if exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and (
        coalesce(qual, '') ilike '%user_follows%'
        or coalesce(with_check, '') ilike '%user_follows%'
        or coalesce(qual, '') ilike '%post-attachments%'
        or coalesce(with_check, '') ilike '%post-attachments%'
        or coalesce(qual, '') ilike '%direct-message-uploads%'
        or coalesce(with_check, '') ilike '%direct-message-uploads%'
      )
  ) then
    raise exception 'A social Storage policy remains.';
  end if;

  if exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'profiles'
      and (
        coalesce(qual, '') ilike '%user_follows%'
        or coalesce(qual, '') ilike '%blocked_users%'
        or coalesce(with_check, '') ilike '%user_follows%'
        or coalesce(with_check, '') ilike '%blocked_users%'
      )
  ) then
    raise exception 'A profile policy still depends on removed social relationship tables.';
  end if;

  if exists (
    select 1
    from storage.buckets b
    where b.id in ('post-attachments', 'direct-message-uploads')
      and not exists (select 1 from storage.objects o where o.bucket_id = b.id)
  ) then
    raise exception 'An empty social Storage bucket was not removed.';
  end if;

  if to_regprocedure('public.admin_manage(text,text,text,jsonb)') is null
    or to_regprocedure('public.admin_dashboard_stats()') is null
    or to_regprocedure('public.admin_analytics()') is null
    or to_regprocedure('public.leaderboard_data(text)') is null
    or to_regprocedure('public.create_notification(uuid,text,text,text,text,uuid,uuid)') is null then
    raise exception 'A core administration, leaderboard, or notification routine is missing.';
  end if;
end
$$;

rollback;
