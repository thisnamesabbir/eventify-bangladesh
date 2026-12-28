begin;

create or replace function public.is_event_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and public.is_super_admin()
    and public.is_active_account();
$$;

revoke all on function public.is_event_admin() from public, anon;
grant execute on function public.is_event_admin() to authenticated;

-- Revoke table and separately granted column privileges before restoring the minimum set.
revoke all on table public.events from anon, authenticated;
revoke all (
  id, slug, title, banner_image_url, description, category_id,
  event_type, venue, starts_at, ends_at, registration_deadline,
  max_participants, registration_count, entry_fee, prize_information,
  rules, organizer_id, contact_information, status, rejection_reason,
  reviewed_by, reviewed_at, published_at, search_document,
  created_at, updated_at, is_featured, community_id,
  logo_url, gallery_urls, objectives, event_format, district,
  institution, registration_mode, team_min_size, team_max_size,
  registration_review_required, eligibility, required_documents
) on table public.events from anon, authenticated;

grant select on table public.events to authenticated;
grant delete on table public.events to authenticated;

grant insert (
  slug, title, banner_image_url, description, category_id,
  event_type, venue, starts_at, ends_at, registration_deadline,
  max_participants, entry_fee, prize_information, rules,
  organizer_id, contact_information, status, rejection_reason,
  reviewed_by, reviewed_at, published_at, community_id
) on table public.events to authenticated;

grant update (
  slug, title, banner_image_url, description, category_id,
  event_type, venue, starts_at, ends_at, registration_deadline,
  max_participants, entry_fee, prize_information, rules,
  contact_information, status, rejection_reason, reviewed_by,
  reviewed_at, published_at, community_id
) on table public.events to authenticated;

grant insert (
  logo_url, gallery_urls, objectives, event_format, district,
  institution, registration_mode, team_min_size, team_max_size,
  registration_review_required, eligibility, required_documents
) on table public.events to authenticated;

grant update (
  is_featured, logo_url, gallery_urls, objectives, event_format,
  district, institution, registration_mode, team_min_size,
  team_max_size, registration_review_required, eligibility,
  required_documents
) on table public.events to authenticated;

-- Remove every legacy mutation policy attached to public.events.
drop policy if exists "Users can create their own events" on public.events;
drop policy if exists "Organizers can edit their own events" on public.events;
drop policy if exists "Organizers can delete their own events" on public.events;
drop policy if exists "Event administrators create events" on public.events;
drop policy if exists "Event administrators may create events" on public.events;
drop policy if exists "Community or event administrators create events" on public.events;
drop policy if exists "Community or event administrators may create events" on public.events;
drop policy if exists "Community administrators manage community events" on public.events;
drop policy if exists "Community administrators view community events" on public.events;
drop policy if exists "Only official event administrators create Eventify events" on public.events;
drop policy if exists "Event administrators may create official events" on public.events;

create policy "Official and community event insert authorization"
  on public.events as restrictive for insert to authenticated
  with check (
    (community_id is null and public.is_event_admin())
    or
    (community_id is not null and public.is_community_admin(community_id))
  );

create policy "Official and community event insert"
  on public.events for insert to authenticated
  with check (
    (
      community_id is null
      and registration_count = 0
      and public.is_event_admin()
    )
    or
    (
      community_id is not null
      and organizer_id = auth.uid()
      and registration_count = 0
      and public.is_community_admin(community_id)
      and rejection_reason is null
      and reviewed_by is null
      and reviewed_at is null
      and published_at is null
      and status in ('Draft', 'Pending Approval')
    )
  );

create policy "Official and community event update authorization"
  on public.events as restrictive for update to authenticated
  using (
    (community_id is null and public.is_event_admin())
    or
    (community_id is not null and public.is_community_admin(community_id))
  )
  with check (
    (community_id is null and public.is_event_admin())
    or
    (
      community_id is not null
      and public.is_community_admin(community_id)
      and status in ('Draft', 'Pending Approval', 'Ongoing', 'Completed', 'Cancelled')
    )
  );

create policy "Official and community event update"
  on public.events for update to authenticated
  using (
    (community_id is null and public.is_event_admin())
    or
    (community_id is not null and public.is_community_admin(community_id))
  )
  with check (
    (community_id is null and public.is_event_admin())
    or
    (
      community_id is not null
      and public.is_community_admin(community_id)
      and status in ('Draft', 'Pending Approval', 'Ongoing', 'Completed', 'Cancelled')
    )
  );

create policy "Official and community event delete authorization"
  on public.events as restrictive for delete to authenticated
  using (
    (community_id is null and public.is_event_admin())
    or
    (community_id is not null and public.is_community_admin(community_id))
  );

create policy "Official and community event delete"
  on public.events for delete to authenticated
  using (
    (community_id is null and public.is_event_admin())
    or
    (community_id is not null and public.is_community_admin(community_id))
  );

create policy "Community administrators view community events"
  on public.events for select to authenticated
  using (community_id is not null and public.is_community_admin(community_id));

create or replace function public.guard_event_community_id_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.community_id is distinct from new.community_id then
    raise exception using
      errcode = '42501',
      message = 'Event community assignment cannot be changed through event updates.';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_event_community_id_change()
  from public, anon, authenticated;

drop trigger if exists guard_event_community_id_change on public.events;
create trigger guard_event_community_id_change
  before update of community_id on public.events
  for each row execute function public.guard_event_community_id_change();

-- Preserve the existing function signature, all unrelated branches, audit logging,
-- return contract, and grants while restricting the four event mutation branches.
create or replace function public.admin_manage(
  action_name text,
  entity_name text,
  target_id text default null,
  action_value jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_uuid uuid;
  result jsonb := '{}'::jsonb;
  new_announcement_id uuid;
  setting_key text;
begin
  if not public.is_super_admin() or not public.is_active_account() then
    raise exception using errcode = '42501', message = 'Super administrator access is required.';
  end if;
  if action_name not in (
    'verify', 'account_status', 'role', 'event_status', 'edit_event', 'feature_event',
    'delete_event', 'organizer_role', 'team_status', 'delete_team', 'team_leader',
    'community_status', 'community_owner', 'community_moderator',
    'message_report_status', 'user_report_status', 'community_report_status',
    'delete_reported_message', 'publish_announcement', 'delete_announcement',
    'platform_setting'
  ) then
    raise exception using errcode = '22023', message = 'Unsupported administrative action.';
  end if;

  if action_name not in ('publish_announcement', 'platform_setting') then
    begin
      target_uuid := target_id::uuid;
    exception when invalid_text_representation then
      raise exception using errcode = '22023', message = 'A valid target ID is required.';
    end;
  end if;

  if action_name = 'verify' and entity_name = 'user' then
    update public.profiles set is_verified = coalesce((action_value ->> 'verified')::boolean, false)
    where id = target_uuid;
    if not found then raise exception using errcode = 'P0002', message = 'User not found.'; end if;
  elsif action_name = 'account_status' and entity_name = 'user' then
    if action_value ->> 'status' not in ('active', 'suspended', 'banned') then
      raise exception using errcode = '22023', message = 'Invalid account status.';
    end if;
    update public.profiles set account_status = action_value ->> 'status' where id = target_uuid;
    if not found then raise exception using errcode = 'P0002', message = 'User not found.'; end if;
  elsif action_name = 'role' and entity_name = 'user' then
    if action_value ->> 'role' not in ('admin', 'super_admin', 'organizer', 'moderator')
      or target_uuid = auth.uid() then
      raise exception using errcode = '22023', message = 'Invalid role or self-role changes are not allowed.';
    end if;
    if coalesce((action_value ->> 'enabled')::boolean, true) then
      insert into public.user_roles (user_id, role) values (target_uuid, action_value ->> 'role') on conflict do nothing;
    else
      perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('eventify-super-admin-roles', 0));
      if action_value ->> 'role' = 'super_admin' and (
        select count(*) from public.user_roles where role = 'super_admin'
      ) <= 1 then
        raise exception using errcode = '23514', message = 'At least one super administrator must remain.';
      end if;
      delete from public.user_roles where user_id = target_uuid and role = action_value ->> 'role';
    end if;
  elsif action_name = 'event_status' and entity_name = 'event' then
    if action_value ->> 'status' not in ('Approved', 'Rejected', 'Published', 'Cancelled') then
      raise exception using errcode = '22023', message = 'Invalid event status.';
    end if;
    update public.events
    set status = action_value ->> 'status',
        rejection_reason = case when action_value ->> 'status' = 'Rejected' then left(coalesce(action_value ->> 'reason', 'Not approved by platform administration.'), 1000) else null end,
        reviewed_by = auth.uid(),
        reviewed_at = now(),
        published_at = case when action_value ->> 'status' = 'Published' then now() else published_at end
    where id = target_uuid and community_id is null;
    if not found then raise exception using errcode = 'P0002', message = 'Official event not found.'; end if;
  elsif action_name = 'edit_event' and entity_name = 'event' then
    update public.events
    set title = case when action_value ? 'title' then left(btrim(action_value ->> 'title'), 140) else title end,
        description = case when action_value ? 'description' then left(btrim(action_value ->> 'description'), 10000) else description end,
        starts_at = case when action_value ? 'starts_at' then (action_value ->> 'starts_at')::timestamptz else starts_at end,
        ends_at = case when action_value ? 'ends_at' then (action_value ->> 'ends_at')::timestamptz else ends_at end,
        registration_deadline = case when action_value ? 'registration_deadline' then (action_value ->> 'registration_deadline')::timestamptz else registration_deadline end,
        max_participants = case when action_value ? 'max_participants' then (action_value ->> 'max_participants')::integer else max_participants end,
        venue = case when action_value ? 'venue' then nullif(btrim(action_value ->> 'venue'), '') else venue end,
        entry_fee = case when action_value ? 'entry_fee' then nullif(action_value ->> 'entry_fee', '')::numeric else entry_fee end
    where id = target_uuid and community_id is null;
    if not found then raise exception using errcode = 'P0002', message = 'Official event not found.'; end if;
  elsif action_name = 'organizer_role' and entity_name = 'event_organizer' then
    if action_value ->> 'role' not in ('owner', 'manager') then
      raise exception using errcode = '22023', message = 'Invalid organizer role.';
    end if;
    update public.event_organizers set organizer_role = action_value ->> 'role'
    where event_id = target_uuid and user_id = (action_value ->> 'user_id')::uuid;
    if not found then raise exception using errcode = 'P0002', message = 'Event organizer not found.'; end if;
  elsif action_name = 'feature_event' and entity_name = 'event' then
    update public.events
    set is_featured = coalesce((action_value ->> 'featured')::boolean, false)
    where id = target_uuid and community_id is null;
    if not found then raise exception using errcode = 'P0002', message = 'Official event not found.'; end if;
  elsif action_name = 'delete_event' and entity_name = 'event' then
    delete from public.events where id = target_uuid and community_id is null;
    if not found then raise exception using errcode = 'P0002', message = 'Official event not found.'; end if;
  elsif action_name = 'team_status' and entity_name = 'team' then
    if action_value ->> 'status' not in ('active', 'suspended') then
      raise exception using errcode = '22023', message = 'Invalid team status.';
    end if;
    update public.teams set status = action_value ->> 'status' where id = target_uuid;
    if not found then raise exception using errcode = 'P0002', message = 'Team not found.'; end if;
  elsif action_name = 'delete_team' and entity_name = 'team' then
    delete from storage.objects where bucket_id = 'team-media' and split_part(name, '/', 1) = target_uuid::text;
    delete from public.teams where id = target_uuid;
    if not found then raise exception using errcode = 'P0002', message = 'Team not found.'; end if;
  elsif action_name = 'team_leader' and entity_name = 'team' then
    perform 1 from public.teams where id = target_uuid for update;
    if not found then raise exception using errcode = 'P0002', message = 'Team not found.'; end if;
    if not exists (select 1 from public.team_members where team_id = target_uuid and user_id = (action_value ->> 'user_id')::uuid) then
      raise exception using errcode = '23514', message = 'The new leader must be a team member.';
    end if;
    update public.team_members set role = 'admin' where team_id = target_uuid and role = 'leader';
    update public.team_members set role = 'leader' where team_id = target_uuid and user_id = (action_value ->> 'user_id')::uuid;
    update public.teams set leader_id = (action_value ->> 'user_id')::uuid where id = target_uuid;
  elsif action_name = 'community_status' and entity_name = 'community' then
    if action_value ->> 'status' not in ('active', 'suspended') then
      raise exception using errcode = '22023', message = 'Invalid community status.';
    end if;
    update public.communities set status = action_value ->> 'status' where id = target_uuid;
    if not found then raise exception using errcode = 'P0002', message = 'Community not found.'; end if;
  elsif action_name = 'community_owner' and entity_name = 'community' then
    if not exists (
      select 1 from public.community_members
      where community_id = target_uuid
        and user_id = (action_value ->> 'user_id')::uuid
    ) then
      raise exception using errcode = '23514', message = 'The new owner must be a community member.';
    end if;
    update public.community_members set role = 'moderator'
    where community_id = target_uuid and role = 'owner';
    update public.community_members set role = 'owner'
    where community_id = target_uuid and user_id = (action_value ->> 'user_id')::uuid;
    update public.communities set owner_id = (action_value ->> 'user_id')::uuid
    where id = target_uuid;
  elsif action_name = 'community_moderator' and entity_name = 'community' then
    if action_value ->> 'role' not in ('moderator', 'member') then
      raise exception using errcode = '22023', message = 'Invalid community role.';
    end if;
    update public.community_members set role = action_value ->> 'role'
    where community_id = target_uuid
      and user_id = (action_value ->> 'user_id')::uuid
      and role <> 'owner';
    if not found then
      raise exception using errcode = 'P0002', message = 'Community member not found or is the owner.';
    end if;
  elsif action_name = 'message_report_status' and entity_name = 'message_report' then
    if action_value ->> 'status' not in ('reviewed', 'dismissed') then
      raise exception using errcode = '22023', message = 'Invalid report status.';
    end if;
    update public.message_reports
    set status = action_value ->> 'status', reviewed_by = auth.uid(), reviewed_at = now()
    where id = target_uuid;
    if not found then raise exception using errcode = 'P0002', message = 'Message report not found.'; end if;
  elsif action_name = 'user_report_status' and entity_name = 'user_report' then
    if action_value ->> 'status' not in ('reviewed', 'dismissed') then
      raise exception using errcode = '22023', message = 'Invalid report status.';
    end if;
    update public.user_reports
    set status = action_value ->> 'status', reviewed_by = auth.uid(), reviewed_at = now()
    where id = target_uuid;
    if not found then raise exception using errcode = 'P0002', message = 'User report not found.'; end if;
  elsif action_name = 'community_report_status' and entity_name = 'community_report' then
    if action_value ->> 'status' not in ('reviewed', 'dismissed') then
      raise exception using errcode = '22023', message = 'Invalid report status.';
    end if;
    update public.community_message_reports
    set status = action_value ->> 'status'
    where id = target_uuid;
    if not found then raise exception using errcode = 'P0002', message = 'Community report not found.'; end if;
  elsif action_name = 'delete_reported_message' and entity_name = 'direct_message' then
    delete from storage.objects o
    using public.message_attachments a
    where a.message_id = target_uuid
      and o.bucket_id = 'direct-message-uploads'
      and o.name = a.storage_path;
    update public.direct_messages
    set body = '[Message removed by platform administration]', edited_at = now()
    where id = target_uuid;
    if not found then raise exception using errcode = 'P0002', message = 'Direct message not found.'; end if;
    delete from public.message_attachments where message_id = target_uuid;
  elsif action_name = 'delete_reported_message' and entity_name = 'community_message' then
    delete from storage.objects o
    using public.community_messages m
    where m.id = target_uuid
      and o.bucket_id = 'community-uploads'
      and o.name = m.attachment_path;
    update public.community_messages
    set body = '[Message removed by platform administration]',
      attachment_path = null,
      attachment_name = null,
      attachment_mime = null,
      attachment_size = null
    where id = target_uuid;
    if not found then raise exception using errcode = 'P0002', message = 'Community message not found.'; end if;
  elsif action_name = 'publish_announcement' then
    insert into public.platform_announcements (title, body, is_published, published_at, created_by)
    values (
      left(btrim(action_value ->> 'title'), 140),
      left(btrim(action_value ->> 'body'), 5000),
      coalesce((action_value ->> 'published')::boolean, true),
      case when coalesce((action_value ->> 'published')::boolean, true) then now() else null end,
      auth.uid()
    ) returning id into new_announcement_id;
    result := jsonb_build_object('id', new_announcement_id);
  elsif action_name = 'delete_announcement' then
    delete from public.platform_announcements where id = target_uuid;
    if not found then raise exception using errcode = 'P0002', message = 'Announcement not found.'; end if;
  elsif action_name = 'platform_setting' then
    setting_key := action_value ->> 'key';
    if setting_key not in ('platform_name', 'logo_url', 'homepage_announcement', 'maintenance_mode', 'registration_enabled', 'platform_policies') then
      raise exception using errcode = '22023', message = 'Unsupported platform setting.';
    end if;
    if setting_key in ('maintenance_mode', 'registration_enabled')
      and jsonb_typeof(action_value -> 'value') <> 'boolean' then
      raise exception using errcode = '22023', message = 'Boolean platform settings require a boolean value.';
    end if;
    if setting_key in ('platform_name', 'logo_url', 'homepage_announcement', 'platform_policies')
      and jsonb_typeof(action_value -> 'value') <> 'string' then
      raise exception using errcode = '22023', message = 'Text platform settings require a string value.';
    end if;
    if setting_key = 'platform_name' and char_length(btrim(action_value ->> 'value')) not between 1 and 120 then
      raise exception using errcode = '22023', message = 'Platform name must be between 1 and 120 characters.';
    end if;
    if setting_key = 'logo_url' and char_length(action_value ->> 'value') > 2048 then
      raise exception using errcode = '22023', message = 'Logo URL exceeds the 2048 character limit.';
    end if;
    if setting_key = 'homepage_announcement' and char_length(action_value ->> 'value') > 2000 then
      raise exception using errcode = '22023', message = 'Homepage announcement exceeds the 2000 character limit.';
    end if;
    if setting_key = 'platform_policies' and char_length(action_value ->> 'value') > 8000 then
      raise exception using errcode = '22023', message = 'Platform policies exceed the 8000 character limit.';
    end if;
    insert into public.platform_settings (key, value, updated_by)
    values (setting_key, action_value -> 'value', auth.uid())
    on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
  else
    raise exception using errcode = '22023', message = 'Action does not match an administrative entity.';
  end if;

  insert into public.admin_audit_logs (actor_id, action, entity, entity_id, details)
  values (auth.uid(), action_name, entity_name, coalesce(target_id, result ->> 'id'), action_value);
  return result;
end;
$$;

revoke all on function public.admin_manage(text, text, text, jsonb) from public, anon;
grant execute on function public.admin_manage(text, text, text, jsonb) to authenticated;

create or replace function public.add_community_calendar_event(
  target_community_id uuid,
  target_event_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
set row_security = off
as $$
begin
  if auth.uid() is null or not public.is_active_account() then
    raise exception using errcode = '28000', message = 'An active authenticated account is required.';
  end if;
  if not public.is_community_moderator(target_community_id) then
    raise exception using errcode = '42501', message = 'Only community owners, administrators, and moderators may manage calendar links.';
  end if;
  if not exists (
    select 1
    from public.events e
    where e.id = target_event_id
      and e.community_id is null
      and e.status in ('Published', 'Ongoing')
  ) then
    raise exception using errcode = '42501', message = 'Only currently published or ongoing official Eventify events may be linked.';
  end if;

  insert into public.community_calendar_events (community_id, event_id, added_by)
  values (target_community_id, target_event_id, auth.uid())
  on conflict (community_id, event_id) do nothing;
end;
$$;

create or replace function public.remove_community_calendar_event(
  target_community_id uuid,
  target_event_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
set row_security = off
as $$
begin
  if auth.uid() is null or not public.is_active_account() then
    raise exception using errcode = '28000', message = 'An active authenticated account is required.';
  end if;
  if not public.is_community_moderator(target_community_id) then
    raise exception using errcode = '42501', message = 'Only community owners, administrators, and moderators may manage calendar links.';
  end if;

  delete from public.community_calendar_events
  where community_id = target_community_id
    and event_id = target_event_id;
end;
$$;

revoke all on function public.add_community_calendar_event(uuid, uuid) from public, anon;
revoke all on function public.remove_community_calendar_event(uuid, uuid) from public, anon;
grant execute on function public.add_community_calendar_event(uuid, uuid) to authenticated;
grant execute on function public.remove_community_calendar_event(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
