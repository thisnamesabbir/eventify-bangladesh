begin;

create or replace function public.resolve_chess_match(target_match_id uuid, resolved_result text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  match_row public.challenge_chess_matches%rowtype;
  resolved_winner uuid;
begin
  if auth.uid() is null or not public.is_event_admin() then
    raise exception using errcode = '42501', message = 'Administrator access is required.';
  end if;
  if resolved_result not in ('player_one_win', 'player_two_win', 'draw') then
    raise exception using errcode = '23514', message = 'Choose a valid match result.';
  end if;
  select * into match_row from public.challenge_chess_matches where id = target_match_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Chess match not found.'; end if;
  if match_row.status not in ('in_progress', 'awaiting_confirmation', 'disputed') then
    raise exception using errcode = '23514', message = 'This chess match cannot be resolved in its current state.';
  end if;

  resolved_winner := case resolved_result
    when 'player_one_win' then match_row.player_one_id
    when 'player_two_win' then match_row.player_two_id
    else null
  end;
  update public.challenge_chess_matches set
    status = 'completed', result = resolved_result, winner_id = resolved_winner
  where id = target_match_id;
  update public.challenges set status = 'completed' where id = match_row.challenge_id;
  perform public.create_notification(
    match_row.player_one_id, 'challenge_result', 'Chess match result resolved',
    resolved_result, '/gaming/challenges/' || match_row.challenge_id::text, match_row.challenge_id, auth.uid()
  );
  perform public.create_notification(
    match_row.player_two_id, 'challenge_result', 'Chess match result resolved',
    resolved_result, '/gaming/challenges/' || match_row.challenge_id::text, match_row.challenge_id, auth.uid()
  );
  insert into public.challenge_moderation_history (challenge_id, actor_id, action, details)
  values (match_row.challenge_id, auth.uid(), 'chess_result_resolved', jsonb_build_object('result', resolved_result));
end;
$function$;

notify pgrst, 'reload schema';

commit;