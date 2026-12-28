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
    or target.ends_at <= pg_catalog.now() then
    raise exception using errcode = '23514', message = 'CTF submissions are unavailable after this challenge closes.';
  end if;

  return new;
end;
$function$;

notify pgrst, 'reload schema';

commit;