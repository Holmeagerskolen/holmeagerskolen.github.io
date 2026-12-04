-- Uses existing confirmed accounts without scores and rolls back all changes.
begin;

do $$
declare
  users uuid[];
  first_award timestamptz;
  saved_time integer;
  earned boolean;
begin
  select array_agg(id) into users
  from (
    select u.id from auth.users u
    where u.email_confirmed_at is not null
      and not exists (select 1 from public.hundred_scores s where s.player_id = u.id)
    order by u.id limit 2
  ) selected;
  if cardinality(users) <> 2 then raise exception 'Missing unused confirmed test accounts'; end if;

  perform set_config('request.jwt.claim.sub', users[1]::text, true);
  select t.earned into earned from public.my_hundred_trophy() t;
  if earned is distinct from false then raise exception 'Unplayed trophy is not locked'; end if;
  begin
    perform public.hundred_submit_score(300000);
    raise exception 'Five minutes was accepted';
  exception when raise_exception then
    if sqlerrm <> 'Ugyldig tid.' then raise; end if;
  end;
  begin
    perform public.hundred_submit_score(0);
    raise exception 'Zero time was accepted';
  exception when raise_exception then
    if sqlerrm <> 'Ugyldig tid.' then raise; end if;
  end;
  perform public.hundred_submit_score(299999);
  select t.earned, t.unlocked_at into earned, first_award from public.my_hundred_trophy() t;
  if earned is distinct from true or first_award is null then raise exception 'Trophy was not awarded'; end if;
  perform public.hundred_submit_score(299999);
  perform public.hundred_submit_score(1234);
  perform public.hundred_submit_score(2500);
  select s.milliseconds into saved_time from public.hundred_scores s where s.player_id = users[1];
  if saved_time <> 1234 then raise exception 'Best time was not preserved'; end if;
  if (select t.unlocked_at from public.my_hundred_trophy() t) is distinct from first_award then
    raise exception 'First unlock time changed';
  end if;

  perform set_config('request.jwt.claim.sub', users[2]::text, true);
  select t.earned into earned from public.my_hundred_trophy() t;
  if earned is distinct from false then raise exception 'Trophy leaked between accounts'; end if;
  perform public.hundred_submit_score(2345);
  if exists (
    select 1 from (
      select b.milliseconds, lag(b.milliseconds) over () as previous
      from public.hundred_top_five() b
    ) ranked where ranked.previous > ranked.milliseconds
  ) then raise exception 'Leaderboard is not sorted by time'; end if;
  if has_function_privilege('anon', 'public.hundred_submit_score(integer)', 'execute')
     or has_function_privilege('anon', 'public.my_hundred_trophy()', 'execute')
     or has_function_privilege('anon', 'public.hundred_top_five()', 'execute') then
    raise exception 'Anonymous execution permitted';
  end if;
end;
$$;

rollback;
