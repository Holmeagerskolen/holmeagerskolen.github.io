-- Tests use existing accounts but roll back all changes.
begin;

do $$
#variable_conflict use_variable
declare
  users uuid[];
  room text;
  match_id uuid;
  result jsonb;
  history_count integer;
begin
  select array_agg(id) into users
  from (select u.id from auth.users u
    where not exists (select 1 from public.gangeklar_matches m where u.id = any(m.players))
    order by u.id limit 3) s;
  if cardinality(users) <> 3 then raise exception 'Missing test accounts'; end if;

  perform set_config('request.jwt.claim.sub', users[1]::text, true);
  result := public.gangeklar_match('create'); room := result->>'code';
  perform set_config('request.jwt.claim.sub', users[2]::text, true);
  perform public.gangeklar_match('join', room);
  perform set_config('request.jwt.claim.sub', users[3]::text, true);
  perform public.gangeklar_match('join', room);
  update public.gangeklar_matches set starts_at = clock_timestamp() - interval '1 second',
    scores[array_position(players, users[1])] = 80 where code = room;
  select rating_match_id into match_id from public.gangeklar_matches where code = room;
  perform set_config('request.jwt.claim.sub', users[1]::text, true);
  select public.gangeklar_match('answer', room, 80, (questions[81]/9+1)*(questions[81]%9+1), 1)
  into result from public.gangeklar_matches where code = room;
  if not (result->>'awaiting_ready')::boolean or (result->>'ready')::boolean
     or result->>'table' is not null then
    raise exception 'Round did not stop for a decision: %', result;
  end if;
  select count(*) into history_count from public.game_rating_history h
    where h.game = 'gangeklar' and h.match_key = match_id::text || ':1';
  if history_count <> 3 then raise exception 'Completed round was not rated'; end if;

  result := public.gangeklar_match('ready', room, round_index => 1);
  if (result->>'ready')::boolean then raise exception 'Old round accepted as ready'; end if;
  result := public.gangeklar_match('ready', room, round_index => 2);
  if not (result->>'ready')::boolean or not (result->>'awaiting_ready')::boolean then
    raise exception 'First player did not wait: %', result;
  end if;
  perform set_config('request.jwt.claim.sub', users[2]::text, true);
  result := public.gangeklar_match('ready', room, round_index => 2);
  if not (result->>'awaiting_ready')::boolean then raise exception 'Started before all players chose'; end if;
  perform set_config('request.jwt.claim.sub', users[3]::text, true);
  perform public.gangeklar_match('leave', room);
  if exists (select 1 from public.game_rating_history h
      where h.game = 'gangeklar' and h.match_key = match_id::text || ':2') then
    raise exception 'Leaving between rounds changed rating';
  end if;
  perform set_config('request.jwt.claim.sub', users[1]::text, true);
  result := public.gangeklar_match('read', room);
  if (result->>'awaiting_ready')::boolean or (result->>'countdown')::integer <= 0 then
    raise exception 'Ready remaining players did not start: %', result;
  end if;

  -- Complete another round and leave only one player, who must still get a choice.
  update public.gangeklar_matches set starts_at = clock_timestamp() - interval '1 second',
    scores[array_position(players, users[1])] = 80 where code = room;
  select public.gangeklar_match('answer', room, 80, (questions[81]/9+1)*(questions[81]%9+1), 2)
  into result from public.gangeklar_matches where code = room;
  perform set_config('request.jwt.claim.sub', users[2]::text, true);
  perform public.gangeklar_match('leave', room);
  perform set_config('request.jwt.claim.sub', users[1]::text, true);
  result := public.gangeklar_match('read', room);
  if not (result->>'awaiting_ready')::boolean or (result->>'ready')::boolean then
    raise exception 'Remaining player lost their choice: %', result;
  end if;
  result := public.gangeklar_match('ready', room, round_index => 3);
  if not (result->>'awaiting_ready')::boolean then raise exception 'A single player started a duel'; end if;
  perform set_config('request.jwt.claim.sub', users[3]::text, true);
  result := public.gangeklar_match('join', room);
  if not (result->>'awaiting_ready')::boolean or (result->>'ready')::boolean then
    raise exception 'New player skipped the choice: %', result;
  end if;
  result := public.gangeklar_match('ready', room, round_index => 3);
  if (result->>'awaiting_ready')::boolean then raise exception 'All players ready but round did not start'; end if;
end $$;

rollback;
