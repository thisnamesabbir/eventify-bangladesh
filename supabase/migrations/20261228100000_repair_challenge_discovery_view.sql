begin;

do $function$
begin
  if pg_catalog.to_regclass('public.challenges') is null then
    raise exception 'Apply 20261226100000_challenges_platform.sql before repairing challenge_discovery.';
  end if;
end;
$function$;

create or replace view public.challenge_discovery
with (security_invoker = true)
as
select c.*,
  case
    when c.status in ('draft', 'cancelled') then c.status
    when c.ends_at <= pg_catalog.now() then 'completed'
    when c.starts_at <= pg_catalog.now() then 'ongoing'
    when c.entry_count >= c.max_entries then 'full'
    else 'open'
  end as effective_status
from public.challenges c;

grant select on public.challenge_discovery to authenticated;
notify pgrst, 'reload schema';

commit;