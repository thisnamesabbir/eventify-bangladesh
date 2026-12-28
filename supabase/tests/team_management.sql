begin;

do $$
declare
  detail_column record;
begin
  for detail_column in
    select expected.column_name, expected.data_type, expected.udt_name, expected.column_default
    from (values
      ('application_reason', 'text', 'text', $default$''::text$default$),
      ('applicant_skills', 'ARRAY', '_text', $default$'{}'::text[]$default$),
      ('experience_level', 'text', 'text', $default$'any'::text$default$)
    ) as expected(column_name, data_type, udt_name, column_default)
  loop
    if not exists (
      select 1 from information_schema.columns actual
      where actual.table_schema = 'public'
        and actual.table_name = 'team_join_requests'
        and actual.column_name = detail_column.column_name
        and actual.data_type = detail_column.data_type
        and actual.udt_name = detail_column.udt_name
        and actual.is_nullable = 'NO'
        and actual.column_default = detail_column.column_default
    ) then
      raise exception 'team_join_requests.% does not match the required type/default/not-null schema.', detail_column.column_name;
    end if;
  end loop;

  if not exists (
    select 1 from pg_constraint
    where conname = 'team_join_requests_details_check'
      and conrelid = 'public.team_join_requests'::regclass
      and convalidated
  ) then
    raise exception 'team_join_requests_details_check is missing or not validated.';
  end if;
end;
$$;

select set_config('eventify.test.leader', gen_random_uuid()::text, true);
select set_config('eventify.test.member', gen_random_uuid()::text, true);
select set_config('eventify.test.rejected', gen_random_uuid()::text, true);
select set_config('eventify.test.waiting', gen_random_uuid()::text, true);
select set_config('eventify.test.invited', gen_random_uuid()::text, true);
select set_config('eventify.test.private_leader', gen_random_uuid()::text, true);
select set_config('eventify.test.open_leader', gen_random_uuid()::text, true);
select set_config('eventify.test.create_request_key', gen_random_uuid()::text, true);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  (
    current_setting('eventify.test.leader')::uuid, 'authenticated', 'authenticated',
    'team-leader-' || left(current_setting('eventify.test.leader'), 8) || '@example.test',
    '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('username', 'teamlead_' || left(current_setting('eventify.test.leader'), 8), 'full_name', 'Team Leader', 'terms_accepted', true),
    now(), now()
  ),
  (
    current_setting('eventify.test.member')::uuid, 'authenticated', 'authenticated',
    'team-member-' || left(current_setting('eventify.test.member'), 8) || '@example.test',
    '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('username', 'teammemb_' || left(current_setting('eventify.test.member'), 8), 'full_name', 'Team Member', 'terms_accepted', true),
    now(), now()
  ),
  (
    current_setting('eventify.test.rejected')::uuid, 'authenticated', 'authenticated',
    'team-rejected-' || left(current_setting('eventify.test.rejected'), 8) || '@example.test',
    '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('username', 'teamrej_' || left(current_setting('eventify.test.rejected'), 8), 'full_name', 'Rejected Applicant', 'terms_accepted', true),
    now(), now()
  ),
  (
    current_setting('eventify.test.waiting')::uuid, 'authenticated', 'authenticated',
    'team-waiting-' || left(current_setting('eventify.test.waiting'), 8) || '@example.test',
    '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('username', 'teamwait_' || left(current_setting('eventify.test.waiting'), 8), 'full_name', 'Waiting Applicant', 'terms_accepted', true),
    now(), now()
  ),
  (
    current_setting('eventify.test.invited')::uuid, 'authenticated', 'authenticated',
    'team-invited-' || left(current_setting('eventify.test.invited'), 8) || '@example.test',
    '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('username', 'teaminv_' || left(current_setting('eventify.test.invited'), 8), 'full_name', 'Invited Member', 'terms_accepted', true),
    now(), now()
  ),
  (
    current_setting('eventify.test.private_leader')::uuid, 'authenticated', 'authenticated',
    'team-private-leader-' || left(current_setting('eventify.test.private_leader'), 8) || '@example.test',
    '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('username', 'teampriv_' || left(current_setting('eventify.test.private_leader'), 8), 'full_name', 'Private Team Leader', 'terms_accepted', true),
    now(), now()
  ),
  (
    current_setting('eventify.test.open_leader')::uuid, 'authenticated', 'authenticated',
    'team-open-leader-' || left(current_setting('eventify.test.open_leader'), 8) || '@example.test',
    '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('username', 'teamopen_' || left(current_setting('eventify.test.open_leader'), 8), 'full_name', 'Open Team Leader', 'terms_accepted', true),
    now(), now()
  );

set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', current_setting('eventify.test.leader'), true);

select set_config(
  'eventify.test.team_id',
  public.create_team_idempotent(
    current_setting('eventify.test.create_request_key')::uuid,
    'Eventify Smoke Team',
    'smoke-' || left(current_setting('eventify.test.leader'), 8),
    (select id from public.team_categories where slug = 'technology'),
    'A temporary team used for team-management database tests.',
    array['PostgreSQL', 'TypeScript'],
    'Be kind and build together.',
    'public',
    2
  )::text,
  true
);
select set_config('request.jwt.claim.sub', current_setting('eventify.test.private_leader'), true);
select set_config(
  'eventify.test.private_team_id',
  public.create_team(
    'Private Smoke Team',
    'private-' || left(current_setting('eventify.test.leader'), 8),
    (select id from public.team_categories where slug = 'technology'),
    'A private team for RLS verification.',
    '{}', '', 'private', 5
  )::text,
  true
);
select set_config('request.jwt.claim.sub', current_setting('eventify.test.leader'), true);

do $$
begin
  if not exists (
    select 1
    from public.teams t
    join public.team_members tm on tm.team_id = t.id
    where t.id = current_setting('eventify.test.team_id')::uuid
      and t.leader_id = current_setting('eventify.test.leader')::uuid
      and tm.user_id = current_setting('eventify.test.leader')::uuid
      and tm.role = 'leader'
  ) then
    raise exception 'The team creator was not added as the team leader.';
  end if;
end;
$$;

do $$
begin
  begin
    perform public.create_team(
      'Second Smoke Team',
      'second-' || left(current_setting('eventify.test.leader'), 8),
      (select id from public.team_categories where slug = 'technology'),
      'A second team that should be refused.',
      '{}', '', 'public', 3
    );
    raise exception 'A user created a second team while already leading one.';
  exception
    when unique_violation then null;
  end;
end;
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.private_leader'), true);

do $$
begin
  if not exists (
    select 1
    from public.teams t
    join public.team_members tm on tm.team_id = t.id
    where t.id = current_setting('eventify.test.private_team_id')::uuid
      and t.leader_id = current_setting('eventify.test.private_leader')::uuid
      and tm.user_id = current_setting('eventify.test.private_leader')::uuid
      and tm.role = 'leader'
  ) then
    raise exception 'The creator could not read their private team or leader membership under RLS.';
  end if;
end;
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.leader'), true);

do $$
begin
  if not exists (
    select 1
    from public.discover_public_teams_by_members(
      (select category_id from public.teams where id = current_setting('eventify.test.team_id')::uuid),
      'smoke',
      array['PostgreSQL'],
      false,
      0,
      25
    ) discovery
    where discovery.team_id = current_setting('eventify.test.team_id')::uuid
      and discovery.member_count = 1
  ) then
    raise exception 'Member-count discovery did not return the matching public team and count.';
  end if;
  if exists (
    select 1
    from public.discover_public_teams_by_members(null, '', '{}', false, 0, 25) discovery
    where discovery.team_id = current_setting('eventify.test.private_team_id')::uuid
  ) then
    raise exception 'Member-count discovery exposed a private team.';
  end if;
end;
$$;

do $$
declare
  retry_team_id uuid;
begin
  retry_team_id := public.create_team_idempotent(
    current_setting('eventify.test.create_request_key')::uuid,
    'Eventify Smoke Team',
    'smoke-' || left(current_setting('eventify.test.leader'), 8),
    (select id from public.team_categories where slug = 'technology'),
    'A temporary team used for team-management database tests.',
    array['PostgreSQL', 'TypeScript'],
    'Be kind and build together.',
    'public',
    3
  );
  if retry_team_id <> current_setting('eventify.test.team_id')::uuid
    or (select count(*) from public.teams where leader_id = current_setting('eventify.test.leader')::uuid
      and creation_request_id = current_setting('eventify.test.create_request_key')::uuid) <> 1 then
    raise exception 'Retrying the same team creation request created a duplicate team.';
  end if;
end;
$$;

do $$
begin
  if not exists (
    select 1
    from public.teams
    where id = current_setting('eventify.test.team_id')::uuid
      and search_document @@ plainto_tsquery('simple', 'PostgreSQL')
      and search_document @@ plainto_tsquery('simple', 'temporary')
  ) then
    raise exception 'Team search document was not initialized on insert.';
  end if;
end;
$$;

select public.update_team(
  current_setting('eventify.test.team_id')::uuid,
  'Eventify Smoke Team',
  'smoke-' || left(current_setting('eventify.test.leader'), 8),
  (select id from public.team_categories where slug = 'technology'),
  'An updated team description used to verify search synchronization.',
  array['PostgreSQL', 'TypeScript', 'Rust'],
  'Be kind and build together.',
  'public',
  2
);

select public.update_team_profile(
  current_setting('eventify.test.team_id')::uuid,
  'An updated team description used to verify search synchronization.',
  'Build open-source student projects.',
  '',
  array['Hackathons', 'Software projects'],
  'Learn by building together.',
  'https://eventify.example.test',
  '{"discord":"https://discord.gg/example"}'::jsonb,
  'any',
  true,
  true,
  'request'
);

do $$
begin
  if not exists (
    select 1
    from public.teams
    where id = current_setting('eventify.test.team_id')::uuid
      and search_document @@ plainto_tsquery('simple', 'Rust')
      and search_document @@ plainto_tsquery('simple', 'updated')
      and search_document @@ plainto_tsquery('simple', 'student')
      and search_document @@ plainto_tsquery('simple', 'Hackathons')
      and purpose = 'Build open-source student projects.'
      and focus_areas @> array['Hackathons', 'Software projects']
      and joining_mode = 'request'
  ) then
    raise exception 'Team search or extended profile settings were not saved.';
  end if;
end;
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.member'), true);
select set_config(
  'eventify.test.member_request',
  public.request_to_join_team_details(
    current_setting('eventify.test.team_id')::uuid,
    'I want to contribute to the project.',
    array['PostgreSQL', 'TypeScript'],
    'intermediate',
    'I would like to help build this.'
  )::text,
  true
);

select set_config('request.jwt.claim.sub', current_setting('eventify.test.rejected'), true);
select set_config(
  'eventify.test.rejected_request',
  public.request_to_join_team(current_setting('eventify.test.team_id')::uuid, 'Please consider my application.')::text,
  true
);

select set_config('request.jwt.claim.sub', current_setting('eventify.test.leader'), true);
do $$
begin
  if not exists (
    select 1 from public.team_join_requests
    where id = current_setting('eventify.test.member_request')::uuid
      and application_reason = 'I want to contribute to the project.'
      and applicant_skills @> array['PostgreSQL', 'TypeScript']
      and experience_level = 'intermediate'
  ) then
    raise exception 'Detailed team join application fields were not saved.';
  end if;
end;
$$;

reset role;
do $$
begin
  begin
    update public.team_join_requests
    set application_reason = pg_catalog.repeat('x', 1001)
    where id = current_setting('eventify.test.member_request')::uuid;
    raise exception 'The application_reason length check did not reject an invalid value.';
  exception when check_violation then null;
  end;

  begin
    update public.team_join_requests
    set applicant_skills = pg_catalog.array_fill('skill'::text, array[31])
    where id = current_setting('eventify.test.member_request')::uuid;
    raise exception 'The applicant_skills cardinality check did not reject an invalid value.';
  exception when check_violation then null;
  end;

  begin
    update public.team_join_requests
    set applicant_skills = array['skill', null]::text[]
    where id = current_setting('eventify.test.member_request')::uuid;
    raise exception 'The applicant_skills null-element check did not reject an invalid value.';
  exception when check_violation then null;
  end;

  begin
    update public.team_join_requests
    set experience_level = 'expert'
    where id = current_setting('eventify.test.member_request')::uuid;
    raise exception 'The experience_level check did not reject an invalid value.';
  exception when check_violation then null;
  end;
end;
$$;
set local role authenticated;
select set_config('request.jwt.claim.sub', current_setting('eventify.test.leader'), true);
select public.respond_to_team_join_request(current_setting('eventify.test.member_request')::uuid, true);
select public.respond_to_team_join_request(current_setting('eventify.test.rejected_request')::uuid, false);

select set_config('request.jwt.claim.sub', current_setting('eventify.test.waiting'), true);
select set_config(
  'eventify.test.waiting_request',
  public.request_to_join_team_details(
    current_setting('eventify.test.team_id')::uuid,
    'I am waiting for an available seat.',
    array['Testing'],
    'beginner',
    ''
  )::text,
  true
);

reset role;
update public.teams
set max_members = 5
where id = current_setting('eventify.test.team_id')::uuid;
set local role authenticated;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.leader'), true);
select public.invite_team_member(
  current_setting('eventify.test.team_id')::uuid,
  (select username from public.profiles where id = current_setting('eventify.test.invited')::uuid)
);
select set_config(
  'eventify.test.invitation_id',
  (select id::text from public.team_invitations
   where team_id = current_setting('eventify.test.team_id')::uuid
     and invited_user_id = current_setting('eventify.test.invited')::uuid
     and status = 'pending'),
  true
);
select public.invite_team_member(
  current_setting('eventify.test.team_id')::uuid,
  (select username from public.profiles where id = current_setting('eventify.test.rejected')::uuid)
);
select set_config(
  'eventify.test.expired_invitation_id',
  (select id::text from public.team_invitations
   where team_id = current_setting('eventify.test.team_id')::uuid
     and invited_user_id = current_setting('eventify.test.rejected')::uuid
     and status = 'pending'),
  true
);
reset role;
update public.team_invitations
set expires_at = now() - interval '1 second'
where id = current_setting('eventify.test.expired_invitation_id')::uuid;
set local role authenticated;
select public.invite_team_member(
  current_setting('eventify.test.team_id')::uuid,
  (select username from public.profiles where id = current_setting('eventify.test.rejected')::uuid)
);
select set_config(
  'eventify.test.cancelled_invitation_id',
  (select id::text from public.team_invitations
   where team_id = current_setting('eventify.test.team_id')::uuid
     and invited_user_id = current_setting('eventify.test.rejected')::uuid
     and status = 'pending'),
  true
);

reset role;
update public.teams
set max_members = 2
where id = current_setting('eventify.test.team_id')::uuid;
set local role authenticated;

do $$
begin
  if not exists (
    select 1 from public.team_members
    where team_id = current_setting('eventify.test.team_id')::uuid
      and user_id = current_setting('eventify.test.member')::uuid
      and role = 'member'
  ) then
    raise exception 'Accepted applicant was not added to the team.';
  end if;
  if exists (
    select 1 from public.team_members
    where team_id = current_setting('eventify.test.team_id')::uuid
      and user_id = current_setting('eventify.test.rejected')::uuid
  ) then
    raise exception 'Rejected applicant unexpectedly joined the team.';
  end if;
  if exists (
    select 1 from public.team_members
    where team_id = current_setting('eventify.test.team_id')::uuid
      and user_id = current_setting('eventify.test.invited')::uuid
  ) then
    raise exception 'Sending an invitation immediately added the invitee as a member.';
  end if;
  begin
    perform public.respond_to_team_join_request(current_setting('eventify.test.rejected_request')::uuid, true);
    raise exception 'A rejected request was automatically accepted.';
  exception
    when no_data_found then null;
  end;
  begin
    perform public.respond_to_team_join_request(current_setting('eventify.test.waiting_request')::uuid, true);
    raise exception 'Team capacity did not prevent an additional member.';
  exception
    when check_violation then null;
  end;
end;
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.leader'), true);
select public.remove_team_member(
  current_setting('eventify.test.team_id')::uuid,
  current_setting('eventify.test.member')::uuid
);

select set_config('request.jwt.claim.sub', current_setting('eventify.test.invited'), true);
select public.respond_to_team_invitation(current_setting('eventify.test.invitation_id')::uuid, true);
select set_config('request.jwt.claim.sub', current_setting('eventify.test.leader'), true);
select public.cancel_team_invitation(current_setting('eventify.test.cancelled_invitation_id')::uuid);

select set_config('request.jwt.claim.sub', current_setting('eventify.test.open_leader'), true);
select set_config(
  'eventify.test.open_team_id',
  public.create_team(
    'Open Join Smoke Team',
    'open-' || left(current_setting('eventify.test.open_leader'), 8),
    (select id from public.team_categories where slug = 'technology'),
    'A temporary team for direct-join regression coverage.',
    '{}', '', 'public', 3
  )::text,
  true
);
select set_config('request.jwt.claim.sub', current_setting('eventify.test.open_leader'), true);
select public.update_team_profile(
  current_setting('eventify.test.open_team_id')::uuid,
  'A team for open joining regression tests.',
  'Practice and learn by building.',
  '',
  array['Student projects'],
  '',
  '',
  '{}'::jsonb,
  'any',
  true,
  true,
  'open'
);

do $$
begin
  begin
    perform public.invite_team_member(
      current_setting('eventify.test.open_team_id')::uuid,
      (select username from public.profiles where id = current_setting('eventify.test.invited')::uuid)
    );
    raise exception 'A team invited a user who already belongs to another team.';
  exception
    when unique_violation then null;
  end;
end;
$$;

reset role;
update public.teams
set joining_mode = 'request'
where id = current_setting('eventify.test.open_team_id')::uuid;
set local role authenticated;
select set_config('request.jwt.claim.sub', current_setting('eventify.test.invited'), true);
do $$
begin
  begin
    perform public.request_to_join_team_details(
      current_setting('eventify.test.open_team_id')::uuid,
      'I would like to join this team.',
      '{}',
      'any',
      ''
    );
    raise exception 'A team member applied to join a second team.';
  exception
    when unique_violation then null;
  end;
end;
$$;
reset role;
update public.teams
set joining_mode = 'open'
where id = current_setting('eventify.test.open_team_id')::uuid;
set local role authenticated;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.invited'), true);
do $$
begin
  begin
    perform public.join_open_team(current_setting('eventify.test.open_team_id')::uuid);
    raise exception 'A member joined a second team.';
  exception
    when unique_violation then null;
  end;
end;
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.rejected'), true);
select public.join_open_team(current_setting('eventify.test.open_team_id')::uuid);
select set_config('request.jwt.claim.sub', current_setting('eventify.test.invited'), true);

do $$
begin
  if not exists (
    select 1 from public.notifications
    where user_id = auth.uid()
      and kind = 'team_invitation'
      and entity_id = current_setting('eventify.test.invitation_id')::uuid
  ) then
    raise exception 'Sending a team invitation did not notify the invitee.';
  end if;
end;
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.leader'), true);

do $$
begin
  if not exists (
    select 1 from public.team_members
    where team_id = current_setting('eventify.test.open_team_id')::uuid
      and user_id = current_setting('eventify.test.rejected')::uuid
      and role = 'member'
  ) then
    raise exception 'Open joining did not create a team membership.';
  end if;
  if not exists (
    select 1 from public.team_invitations
    where id = current_setting('eventify.test.cancelled_invitation_id')::uuid
      and status = 'cancelled'
  ) then
    raise exception 'A team manager could not cancel a pending invitation.';
  end if;
  if not exists (
    select 1 from public.team_invitations
    where id = current_setting('eventify.test.expired_invitation_id')::uuid
      and status = 'expired'
  ) then
    raise exception 'Expired invitations were not marked before sending a replacement.';
  end if;
end;
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.member'), true);

do $$
begin
  begin
    perform public.remove_team_member(
      current_setting('eventify.test.team_id')::uuid,
      current_setting('eventify.test.leader')::uuid
    );
    raise exception 'A team member removed the team leader.';
  exception
    when insufficient_privilege then null;
  end;
  if exists (
    select 1 from public.teams
    where id = current_setting('eventify.test.private_team_id')::uuid
  ) then
    raise exception 'A non-member read private team details.';
  end if;
end;
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.leader'), true);
select public.remove_team_member(
  current_setting('eventify.test.team_id')::uuid,
  current_setting('eventify.test.invited')::uuid
);
select public.respond_to_team_join_request(current_setting('eventify.test.waiting_request')::uuid, true);

do $$
begin
  if exists (
    select 1 from public.team_members
    where team_id = current_setting('eventify.test.team_id')::uuid
      and user_id = current_setting('eventify.test.member')::uuid
  ) then
    raise exception 'Leader could not remove a team member.';
  end if;
  if not exists (
    select 1 from public.team_members
    where team_id = current_setting('eventify.test.team_id')::uuid
      and user_id = current_setting('eventify.test.waiting')::uuid
  ) then
    raise exception 'Pending applicant was not accepted after capacity became available.';
  end if;
end;
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.member'), true);
select public.join_open_team(current_setting('eventify.test.open_team_id')::uuid);
select set_config('request.jwt.claim.sub', current_setting('eventify.test.leader'), true);

do $$
begin
  if (select count(*) from public.team_members where user_id = current_setting('eventify.test.member')::uuid) <> 1
    or not exists (
      select 1 from public.team_members
      where team_id = current_setting('eventify.test.open_team_id')::uuid
        and user_id = current_setting('eventify.test.member')::uuid
    ) then
    raise exception 'A user could not switch teams after leaving their previous team.';
  end if;
end;
$$;

reset role;
rollback;
