begin;

select set_config('eventify.test.creator', gen_random_uuid()::text, true);
select set_config('eventify.test.participant', gen_random_uuid()::text, true);
select set_config('eventify.test.other', gen_random_uuid()::text, true);
select set_config('eventify.test.inactive_member', gen_random_uuid()::text, true);
select set_config('eventify.test.admin', gen_random_uuid()::text, true);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  (current_setting('eventify.test.creator')::uuid, 'authenticated', 'authenticated',
    'challenge-creator-' || left(current_setting('eventify.test.creator'), 8) || '@example.test',
    '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('username', 'ch_creator_' || left(current_setting('eventify.test.creator'), 8), 'full_name', 'Challenge Creator', 'terms_accepted', true), now(), now()),
  (current_setting('eventify.test.participant')::uuid, 'authenticated', 'authenticated',
    'challenge-participant-' || left(current_setting('eventify.test.participant'), 8) || '@example.test',
    '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('username', 'ch_participant_' || left(current_setting('eventify.test.participant'), 8), 'full_name', 'Challenge Participant', 'terms_accepted', true), now(), now()),
  (current_setting('eventify.test.other')::uuid, 'authenticated', 'authenticated',
    'challenge-other-' || left(current_setting('eventify.test.other'), 8) || '@example.test',
    '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('username', 'ch_other_' || left(current_setting('eventify.test.other'), 8), 'full_name', 'Another Participant', 'terms_accepted', true), now(), now()),
  (current_setting('eventify.test.inactive_member')::uuid, 'authenticated', 'authenticated',
    'challenge-inactive-' || left(current_setting('eventify.test.inactive_member'), 8) || '@example.test',
    '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('username', 'ch_inactive_' || left(current_setting('eventify.test.inactive_member'), 8), 'full_name', 'Inactive Team Member', 'terms_accepted', true), now(), now()),
  (current_setting('eventify.test.admin')::uuid, 'authenticated', 'authenticated',
    'challenge-admin-' || left(current_setting('eventify.test.admin'), 8) || '@example.test',
    '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('username', 'ch_admin_' || left(current_setting('eventify.test.admin'), 8), 'full_name', 'Challenge Administrator', 'terms_accepted', true), now(), now());

insert into public.user_roles (user_id, role)
values (current_setting('eventify.test.admin')::uuid, 'super_admin');

update public.profiles set account_status = 'suspended'
where id = current_setting('eventify.test.inactive_member')::uuid;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.participant'), true);
select set_config('eventify.test.team_id', public.create_team(
  'Challenge Regression Team',
  'challenge-team-' || left(current_setting('eventify.test.participant'), 8),
  (select id from public.team_categories where slug = 'gaming'),
  'Database test team for challenge access validation.',
  '{}', '', 'public', 5
)::text, true);
select set_config('request.jwt.claim.sub', current_setting('eventify.test.creator'), true);
select set_config('eventify.test.suspended_team_id', public.create_team(
  'Suspended Challenge Team',
  'suspended-team-' || left(current_setting('eventify.test.participant'), 8),
  (select id from public.team_categories where slug = 'gaming'),
  'Suspended team fixture for challenge access validation.',
  '{}', '', 'public', 5
)::text, true);
select set_config('request.jwt.claim.sub', current_setting('eventify.test.participant'), true);
update public.teams set status = 'suspended'
where id = current_setting('eventify.test.suspended_team_id')::uuid;
insert into public.team_members (team_id, user_id, role)
values
  (current_setting('eventify.test.team_id')::uuid, current_setting('eventify.test.other')::uuid, 'member'),
  (current_setting('eventify.test.team_id')::uuid, current_setting('eventify.test.inactive_member')::uuid, 'member');

select set_config('request.jwt.claim.sub', current_setting('eventify.test.creator'), true);

set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', current_setting('eventify.test.creator'), true);

do $$
declare
  capacity_challenge uuid;
  ctf_challenge uuid;
  chess_challenge uuid;
  editable_challenge uuid;
  team_challenge uuid;
  team_ctf_challenge uuid;
  chess_match uuid;
  pending_chess_challenge uuid;
  pending_chess_match uuid;
  result jsonb;
  outcome text;
  challenge_status text;
  join_challenge_definition text := pg_catalog.regexp_replace(pg_catalog.lower(
    pg_catalog.pg_get_functiondef('public.join_challenge(uuid,uuid)'::regprocedure)
  ), '\s+', ' ', 'g');
  submit_flag_definition text := pg_catalog.regexp_replace(pg_catalog.lower(
    pg_catalog.pg_get_functiondef('public.submit_ctf_flag(uuid,text)'::regprocedure)
  ), '\s+', ' ', 'g');
  join_team_lock_position integer;
  join_challenge_lock_position integer;
  join_manager_check_position integer;
  join_profile_lock_position integer;
  join_active_count_position integer;
  submit_team_lock_position integer;
  submit_challenge_lock_position integer;
  submit_participant_recheck_position integer;
  submit_manager_check_position integer;
  submit_profile_lock_position integer;
  submit_active_count_position integer;
begin
  join_team_lock_position := pg_catalog.strpos(join_challenge_definition,
    'from public.teams where id = target_team_id for update');
  join_challenge_lock_position := pg_catalog.strpos(join_challenge_definition,
    'from public.challenges c where c.id = target_challenge_id for update');
  join_manager_check_position := pg_catalog.strpos(join_challenge_definition,
    'public.is_team_manager(target_team_id)');
  join_profile_lock_position := pg_catalog.strpos(join_challenge_definition,
    'for share of profile');
  join_active_count_position := pg_catalog.strpos(join_challenge_definition,
    'select count(*), count(*) filter (where profile.account_status = ''active'')');

  if join_team_lock_position = 0 or join_challenge_lock_position = 0
    or join_manager_check_position = 0 or join_profile_lock_position = 0
    or join_active_count_position = 0 then
    raise exception 'join_challenge is missing an expected team, challenge, manager, or roster-profile check.';
  end if;
  if join_team_lock_position >= join_challenge_lock_position
    or join_challenge_lock_position >= join_manager_check_position
    or join_profile_lock_position >= join_active_count_position then
    raise exception 'join_challenge lock order must be team, challenge, then manager/roster validation.';
  end if;

  submit_team_lock_position := pg_catalog.strpos(submit_flag_definition,
    'from public.teams where id = submitting_team_id for update');
  submit_challenge_lock_position := pg_catalog.strpos(submit_flag_definition,
    'from public.challenges where id = target_challenge_id for update');
  submit_participant_recheck_position := pg_catalog.strpos(submit_flag_definition,
    'from public.challenge_participants participant where participant.challenge_id = target_challenge_id and participant.user_id = auth.uid() for update');
  submit_manager_check_position := pg_catalog.strpos(submit_flag_definition,
    'public.is_team_manager(submitting_team_id)');
  submit_profile_lock_position := pg_catalog.strpos(submit_flag_definition,
    'for share of profile');
  submit_active_count_position := pg_catalog.strpos(submit_flag_definition,
    'select count(*), count(*) filter (where profile.account_status = ''active'')');

  if submit_team_lock_position = 0 or submit_challenge_lock_position = 0
    or submit_participant_recheck_position = 0 or submit_manager_check_position = 0
    or submit_profile_lock_position = 0 or submit_active_count_position = 0 then
    raise exception 'submit_ctf_flag is missing an expected team, challenge, participant, manager, or roster-profile check.';
  end if;
  if submit_team_lock_position >= submit_challenge_lock_position
    or submit_challenge_lock_position >= submit_participant_recheck_position
    or submit_participant_recheck_position >= submit_manager_check_position
    or submit_profile_lock_position >= submit_active_count_position then
    raise exception 'submit_ctf_flag lock order must be team, challenge, participant, then manager/roster validation.';
  end if;

  if not has_function_privilege('authenticated', 'public.create_challenge(jsonb)', 'EXECUTE')
    or has_function_privilege('anon', 'public.create_challenge(jsonb)', 'EXECUTE') then
    raise exception 'Challenge create RPC grants are incorrect.';
  end if;
  if not (select relrowsecurity from pg_catalog.pg_class where oid = 'public.challenge_ctf_secrets'::regclass) then
    raise exception 'CTF secret table must have RLS enabled.';
  end if;

  capacity_challenge := public.create_challenge(jsonb_build_object(
    'title', 'Database challenge capacity test',
    'description', 'A database-level test for unique and capacity-safe challenge entries.',
    'category', 'Gaming', 'challenge_type', 'competition', 'game_name', '  Community   Game  ',
    'participation_mode', 'individual', 'format', 'online',
    'starts_at', now() + interval '3 days', 'ends_at', now() + interval '4 days',
    'registration_deadline', now() + interval '2 days', 'max_entries', 2, 'status', 'open'
  ));

  if (select count(*) from public.challenge_games
      where normalized_name = 'community game' and is_custom) <> 1 then
    raise exception 'Custom game names were not normalized and saved.';
  end if;

  begin
    perform public.create_challenge(jsonb_build_object(
      'title', 'Database CTF missing flag test',
      'description', 'A CTF challenge without a flag must not be created.',
      'category', 'CTF', 'challenge_type', 'ctf',
      'participation_mode', 'individual', 'format', 'online',
      'starts_at', now() + interval '5 days', 'ends_at', now() + interval '6 days',
      'registration_deadline', now() + interval '4 days', 'max_entries', 3,
      'ctf_category', 'Web', 'ctf_instructions', 'Inspect the supplied test endpoint.',
      'ctf_max_attempts', 1
    ));
    raise exception 'CTF challenge without a required flag unexpectedly succeeded.';
  exception when sqlstate '23514' then null;
  end;

  begin
    perform public.join_challenge(capacity_challenge, null);
    raise exception 'Challenge creator unexpectedly joined their own challenge.';
  exception when sqlstate '42501' then null;
  end;

  perform set_config('request.jwt.claim.sub', current_setting('eventify.test.participant'), true);
  perform public.join_challenge(capacity_challenge, null);
  begin
    perform public.join_challenge(capacity_challenge, null);
    raise exception 'Duplicate challenge participation unexpectedly succeeded.';
  exception when sqlstate '23505' then null;
  end;

  perform set_config('request.jwt.claim.sub', current_setting('eventify.test.other'), true);
  perform public.join_challenge(capacity_challenge, null);

  select effective_status into challenge_status from public.challenge_discovery where id = capacity_challenge;
  if challenge_status <> 'full' then
    raise exception 'Challenge status did not become full after its last slot was taken.';
  end if;

  perform set_config('request.jwt.claim.sub', current_setting('eventify.test.admin'), true);
  begin
    perform public.join_challenge(capacity_challenge, null);
    raise exception 'An additional participant joined a full challenge.';
  exception when sqlstate '23514' then null;
  end;

  perform set_config('request.jwt.claim.sub', current_setting('eventify.test.creator'), true);
  if not exists (select 1 from public.notifications
      where user_id = auth.uid() and kind = 'challenge_join' and entity_id = capacity_challenge) then
    raise exception 'Challenge creator did not receive a join notification.';
  end if;

  ctf_challenge := public.create_challenge(jsonb_build_object(
    'title', 'Database CTF secret test',
    'description', 'A database-level CTF test for flag privacy and limited attempts.',
    'category', 'CTF', 'challenge_type', 'ctf',
    'participation_mode', 'individual', 'format', 'online',
    'starts_at', now() + interval '5 days', 'ends_at', now() + interval '6 days',
    'registration_deadline', now() + interval '4 days', 'max_entries', 3,
    'ctf_category', 'Web', 'ctf_instructions', 'Inspect the supplied test endpoint.',
    'ctf_flag', 'flag{database_test_only}', 'ctf_max_attempts', 1
  ));
  begin
    perform expected_flag from public.challenge_ctf_secrets where challenge_id = ctf_challenge;
    raise exception 'Authenticated users can read an expected CTF flag.';
  exception when sqlstate '42501' then null;
  end;

  perform set_config('request.jwt.claim.sub', current_setting('eventify.test.participant'), true);
  perform public.join_challenge(ctf_challenge, null);
  result := public.submit_ctf_flag(ctf_challenge, 'wrong{database_test_only}');
  if result->>'correct' <> 'false' or result->>'attempts_remaining' <> '0'
    or result::text like '%flag{database_test_only}%' then
    raise exception 'CTF submission feedback is incorrect or exposed the expected flag.';
  end if;
  begin
    perform public.submit_ctf_flag(ctf_challenge, 'flag{database_test_only}');
    raise exception 'CTF attempt limit was not enforced.';
  exception when sqlstate '23514' then null;
  end;

  perform set_config('request.jwt.claim.sub', current_setting('eventify.test.creator'), true);
  chess_challenge := public.create_challenge(jsonb_build_object(
    'title', 'Database chess match test',
    'description', 'A database-level test for opponent selection and match result confirmation.',
    'category', 'Chess', 'challenge_type', 'chess',
    'participation_mode', 'individual', 'format', 'online',
    'starts_at', now() + interval '7 days', 'ends_at', now() + interval '8 days',
    'registration_deadline', now() + interval '6 days', 'max_entries', 1,
    'chess_format', 'friendly',
    'target_opponent_id', current_setting('eventify.test.participant')
  ));
  perform set_config('request.jwt.claim.sub', current_setting('eventify.test.other'), true);
  begin
    perform public.join_challenge(chess_challenge, null);
    raise exception 'An uninvited user joined a targeted chess challenge.';
  exception when sqlstate '42501' then null;
  end;
  perform set_config('request.jwt.claim.sub', current_setting('eventify.test.participant'), true);
  perform public.join_challenge(chess_challenge, null);
  select id into chess_match from public.challenge_chess_matches where challenge_id = chess_challenge;
  perform set_config('request.jwt.claim.sub', current_setting('eventify.test.creator'), true);
  perform public.start_chess_match(chess_match);
  perform set_config('request.jwt.claim.sub', current_setting('eventify.test.participant'), true);
  outcome := public.report_challenge_result(chess_match, 'draw');
  if outcome <> 'awaiting_confirmation' then raise exception 'Chess result was not sent for confirmation.'; end if;
  perform set_config('request.jwt.claim.sub', current_setting('eventify.test.creator'), true);
  outcome := public.report_challenge_result(chess_match, 'draw');
  if outcome <> 'completed' then raise exception 'Mutually confirmed chess result did not complete.'; end if;
  if (select status from public.challenges where id = chess_challenge) <> 'completed' then
    raise exception 'Completed chess match did not complete its challenge.';
  end if;

  perform set_config('request.jwt.claim.sub', current_setting('eventify.test.creator'), true);
  pending_chess_challenge := public.create_challenge(jsonb_build_object(
    'title', 'Database chess cancellation test',
    'description', 'A database-level test for pending chess match cancellation.',
    'category', 'Chess', 'challenge_type', 'chess',
    'participation_mode', 'individual', 'format', 'online',
    'starts_at', now() + interval '11 days', 'ends_at', now() + interval '12 days',
    'registration_deadline', now() + interval '10 days', 'max_entries', 1,
    'chess_format', 'friendly'
  ));
  perform set_config('request.jwt.claim.sub', current_setting('eventify.test.participant'), true);
  perform public.join_challenge(pending_chess_challenge, null);
  select id into pending_chess_match from public.challenge_chess_matches
  where challenge_id = pending_chess_challenge;
  perform public.start_chess_match(pending_chess_match);
  outcome := public.report_challenge_result(pending_chess_match, 'draw');
  if outcome <> 'awaiting_confirmation' then
    raise exception 'Chess match did not reach awaiting-confirmation status.';
  end if;
  perform set_config('request.jwt.claim.sub', current_setting('eventify.test.creator'), true);
  perform public.cancel_challenge(pending_chess_challenge);
  if not exists (
    select 1 from public.challenge_chess_matches
    where id = pending_chess_match and status = 'cancelled'
      and proposed_result is null and proposed_by is null
  ) then
    raise exception 'Cancelling a chess challenge did not clear and cancel its pending match.';
  end if;

  team_challenge := public.create_challenge(jsonb_build_object(
    'title', 'Database active team membership test',
    'description', 'A team entry requires every counted member to have an active profile.',
    'category', 'Gaming', 'challenge_type', 'competition',
    'participation_mode', 'team', 'format', 'online',
    'starts_at', now() + interval '13 days', 'ends_at', now() + interval '14 days',
    'registration_deadline', now() + interval '12 days', 'max_entries', 2,
    'team_size_min', 2, 'team_size_max', 3
  ));
  perform set_config('request.jwt.claim.sub', current_setting('eventify.test.participant'), true);
  begin
    perform public.join_challenge(team_challenge, current_setting('eventify.test.suspended_team_id')::uuid);
    raise exception 'Suspended team unexpectedly joined a challenge.';
  exception when sqlstate '23514' then null;
  end;
  begin
    perform public.join_challenge(team_challenge, current_setting('eventify.test.team_id')::uuid);
    raise exception 'Team with a suspended member unexpectedly joined a challenge.';
  exception when sqlstate '23514' then null;
  end;
  perform public.remove_team_member(
    current_setting('eventify.test.team_id')::uuid,
    current_setting('eventify.test.inactive_member')::uuid
  );
  perform public.join_challenge(team_challenge, current_setting('eventify.test.team_id')::uuid);

  perform set_config('request.jwt.claim.sub', current_setting('eventify.test.creator'), true);
  team_ctf_challenge := public.create_challenge(jsonb_build_object(
    'title', 'Database team CTF manager test',
    'description', 'A team CTF flag can only be submitted by the current team manager.',
    'category', 'CTF', 'challenge_type', 'ctf',
    'participation_mode', 'team', 'format', 'online',
    'starts_at', now() + interval '15 days', 'ends_at', now() + interval '16 days',
    'registration_deadline', now() + interval '14 days', 'max_entries', 2,
    'team_size_min', 2, 'team_size_max', 3,
    'ctf_category', 'Web', 'ctf_instructions', 'Inspect the supplied test endpoint.',
    'ctf_flag', 'flag{team_manager_only}', 'ctf_max_attempts', 3
  ));
  perform set_config('request.jwt.claim.sub', current_setting('eventify.test.participant'), true);
  perform public.set_team_member_role(
    current_setting('eventify.test.team_id')::uuid,
    current_setting('eventify.test.other')::uuid,
    'admin'
  );
  perform set_config('request.jwt.claim.sub', current_setting('eventify.test.other'), true);
  perform public.join_challenge(team_ctf_challenge, current_setting('eventify.test.team_id')::uuid);
  result := public.submit_ctf_flag(team_ctf_challenge, 'wrong{team_manager_only}');
  if result->>'correct' <> 'false' or result->>'attempts_remaining' <> '2' then
    raise exception 'Initial team CTF attempt count is incorrect.';
  end if;
  perform set_config('request.jwt.claim.sub', current_setting('eventify.test.participant'), true);
  perform public.set_team_member_role(
    current_setting('eventify.test.team_id')::uuid,
    current_setting('eventify.test.other')::uuid,
    'member'
  );
  perform set_config('request.jwt.claim.sub', current_setting('eventify.test.other'), true);
  begin
    perform public.submit_ctf_flag(team_ctf_challenge, 'flag{team_manager_only}');
    raise exception 'A team participant who is no longer its manager submitted a CTF flag.';
  exception when sqlstate '42501' then null;
  end;
  if (select count(*) from public.challenge_ctf_attempts
      where challenge_id = team_ctf_challenge
        and team_id = current_setting('eventify.test.team_id')::uuid) <> 0 then
    raise exception 'Former team manager can still read team-scoped CTF attempt totals.';
  end if;
  perform set_config('request.jwt.claim.sub', current_setting('eventify.test.other'), true);
  perform public.leave_challenge(team_ctf_challenge);
  perform set_config('request.jwt.claim.sub', current_setting('eventify.test.participant'), true);
  perform public.join_challenge(team_ctf_challenge, current_setting('eventify.test.team_id')::uuid);
  perform pg_catalog.pg_sleep(2.1);
  result := public.submit_ctf_flag(team_ctf_challenge, 'wrong{team_manager_only}');
  if result->>'correct' <> 'false' or result->>'attempts_remaining' <> '1' then
    raise exception 'Team CTF attempt budget reset after a manager handoff.';
  end if;

  editable_challenge := public.create_challenge(jsonb_build_object(
    'title', 'Database ownership test challenge',
    'description', 'A database-level test for creator-only challenge changes.',
    'category', 'Programming', 'challenge_type', 'programming',
    'participation_mode', 'individual', 'format', 'online',
    'starts_at', now() + interval '9 days', 'ends_at', now() + interval '10 days',
    'registration_deadline', now() + interval '8 days', 'max_entries', 4
  ));
  perform set_config('request.jwt.claim.sub', current_setting('eventify.test.other'), true);
  begin
    perform public.update_challenge(editable_challenge, jsonb_build_object(
      'title', 'Unauthorized edit attempt', 'description', 'This update must be rejected.',
      'starts_at', now() + interval '9 days', 'ends_at', now() + interval '10 days',
      'registration_deadline', now() + interval '8 days', 'max_entries', 4,
      'status', 'open'
    ));
    raise exception 'Unauthorized user edited a challenge.';
  exception when sqlstate '42501' then null;
  end;

  perform set_config('request.jwt.claim.sub', current_setting('eventify.test.participant'), true);
  perform public.report_challenge(capacity_challenge, 'creator', 'fraudulent_prize', 'The listed prize appears misleading.');
  begin
    perform public.report_challenge(capacity_challenge, 'creator', 'fraudulent_prize', 'Submitting the duplicate report.');
    raise exception 'Duplicate creator report unexpectedly succeeded.';
  exception when sqlstate '23505' then null;
  end;
  perform set_config('request.jwt.claim.sub', current_setting('eventify.test.admin'), true);
  perform public.review_challenge_report(
    (select id from public.challenge_reports where challenge_id = capacity_challenge and report_target = 'creator'),
    'reviewed', true
  );
  if (select status from public.challenges where id = capacity_challenge) <> 'cancelled' then
    raise exception 'Administrator report action did not cancel the challenge.';
  end if;
  perform set_config('request.jwt.claim.sub', current_setting('eventify.test.other'), true);
  begin
    perform public.join_challenge(capacity_challenge, null);
    raise exception 'A cancelled challenge accepted a new participant.';
  exception when sqlstate 'P0002' then null;
  end;
end;
$$;

rollback;