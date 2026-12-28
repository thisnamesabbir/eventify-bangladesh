begin;

create or replace function public.enforce_challenge_ctf_attempt_window()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  target public.challenges%rowtype;
begin
  select * into target
  from public.challenges
  where id = new.challenge_id
  for share;

  if not found or target.challenge_type <> 'ctf'
    or target.status in ('draft', 'cancelled', 'completed')
    or target.starts_at > pg_catalog.now()
    or target.ends_at <= pg_catalog.now() then
    raise exception using errcode = '23514', message = 'CTF submissions are only available during an active challenge.';
  end if;

  return new;
end;
$function$;

create trigger enforce_challenge_ctf_attempt_window
before insert or update on public.challenge_ctf_attempts
for each row execute function public.enforce_challenge_ctf_attempt_window();

create or replace function public.prevent_scheduled_chess_result()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if old.status = 'scheduled' and new.proposed_result is not null then
    raise exception using errcode = '23514', message = 'Start the chess match before reporting its result.';
  end if;

  return new;
end;
$function$;

create trigger prevent_scheduled_chess_result
before update on public.challenge_chess_matches
for each row execute function public.prevent_scheduled_chess_result();

revoke all on function public.enforce_challenge_ctf_attempt_window() from public, anon, authenticated;
revoke all on function public.prevent_scheduled_chess_result() from public, anon, authenticated;

notify pgrst, 'reload schema';

commit;