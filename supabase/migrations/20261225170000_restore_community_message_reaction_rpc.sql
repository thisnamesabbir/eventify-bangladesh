begin;

create or replace function public.set_community_message_reaction(
  target_message_id uuid,
  reaction_emoji text,
  should_react boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  target_channel_id uuid;
  target_archived_at timestamptz;
begin
  if auth.uid() is null
    or not coalesce(public.is_active_account(), false) then
    raise exception using
      errcode = '42501',
      message = 'An active authenticated account is required.';
  end if;

  if reaction_emoji is null
    or reaction_emoji not in ('👍', '❤️', '😂', '🎉', '👀', '🔥') then
    raise exception using
      errcode = '23514',
      message = 'This reaction is not supported.';
  end if;

  if should_react is null then
    raise exception using
      errcode = '22004',
      message = 'Reaction action is required.';
  end if;

  select m.channel_id, ch.archived_at
  into target_channel_id, target_archived_at
  from public.community_messages m
  join public.community_channels ch on ch.id = m.channel_id
  where m.id = target_message_id
    and m.deleted_at is null;

  if target_channel_id is null
    or target_archived_at is not null
    or not public.can_access_community_channel(target_channel_id) then
    raise exception using
      errcode = '42501',
      message = 'You cannot react to this message.';
  end if;

  if should_react then
    insert into public.community_message_reactions
      (message_id, user_id, emoji)
    values
      (target_message_id, auth.uid(), reaction_emoji)
    on conflict (message_id, user_id, emoji) do nothing;
  else
    delete from public.community_message_reactions
    where message_id = target_message_id
      and user_id = auth.uid()
      and emoji = reaction_emoji;
  end if;
end;
$function$;

revoke all on function
  public.set_community_message_reaction(uuid, text, boolean)
  from public, anon;

grant execute on function
  public.set_community_message_reaction(uuid, text, boolean)
  to authenticated;

notify pgrst, 'reload schema';

commit;
