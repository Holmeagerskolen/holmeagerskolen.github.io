-- Tests use existing accounts but roll back all changes.
begin;

do $$
#variable_conflict use_variable
declare
  users uuid[];
  room text;
  match_id uuid;
  result jsonb;
  change_a integer;
  change_b integer;
  change_c integer;
  change_d integer;
begin
  select array_agg(id) into users
  from (select u.id from auth.users u
    where not exists (select 1 from public.gangeklar_matches m where u.id = any(m.players))
    order by u.id limit 4) s;
  if cardinality(users) <> 4 then raise exception 'Missing test accounts'; end if;

  perform set_config('request.jwt.claim.sub', users[1]::text, true);
  result := public.gangeklar_match('create'); room := result->>'code';
  perform set_config('request.jwt.claim.sub', users[2]::text, true);
  perform public.gangeklar_match('join', room);
  update public.gangeklar_matches set starts_at = clock_timestamp() - interval '1 second' where code = room;
  perform set_config('request.jwt.claim.sub', users[3]::text, true);
  perform public.gangeklar_match('join', room);
  perform set_config('request.jwt.claim.sub', users[4]::text, true);
  perform public.gangeklar_match('join', room);
  select rating_match_id into match_id from public.gangeklar_matches where code = room;
  perform set_config('request.jwt.claim.sub', users[1]::text, true);
  perform public.gangeklar_match('leave', room);
  if exists(select 1 from public.game_rating_matches m
      where m.game = 'gangeklar' and m.match_key = match_id::text || ':1') then
    raise exception 'Round rated before finish';
  end if;
  begin
    perform public.gangeklar_match('join', room);
    raise exception 'Forfeiting player rejoined the same round';
  exception when raise_exception then
    if sqlerrm <> 'Du har forladt runden og kan deltage igen i næste runde.' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub', users[4]::text, true);
  perform public.gangeklar_match('leave', room);
  update public.gangeklar_matches set scores[array_position(players, users[3])] = 80 where code = room;
  perform set_config('request.jwt.claim.sub', users[3]::text, true);
  select public.gangeklar_match('answer', room, 80, (questions[81]/9+1)*(questions[81]%9+1), 1)
  into result from public.gangeklar_matches where code = room;
  select h.rating_change into change_a from public.game_rating_history h
    where h.game = 'gangeklar' and h.match_key = match_id::text || ':1' and h.player_id = users[1];
  select h.rating_change into change_c from public.game_rating_history h
    where h.game = 'gangeklar' and h.match_key = match_id::text || ':1' and h.player_id = users[3];
  select h.rating_change into change_d from public.game_rating_history h
    where h.game = 'gangeklar' and h.match_key = match_id::text || ':1' and h.player_id = users[4];
  if change_a is null or change_a >= 0 or change_c is null or change_c <= 0 or change_d is distinct from 0 then
    raise exception 'Incorrect forfeit or late ratings: %, %, %', change_a, change_c, change_d;
  end if;
  perform set_config('request.jwt.claim.sub', users[1]::text, true);
  perform public.gangeklar_match('join', room);
  if not exists (select 1 from public.gangeklar_round_players p
      where p.match_id = match_id and p.round_number = 2 and p.player_id = users[1] and not p.joined_late) then
    raise exception 'Rejoining the next round failed';
  end if;

  perform set_config('request.jwt.claim.sub', users[1]::text, true);
  result := public.gangeklar_match('create'); room := result->>'code';
  perform set_config('request.jwt.claim.sub', users[2]::text, true);
  perform public.gangeklar_match('join', room);
  select rating_match_id into match_id from public.gangeklar_matches where code = room;
  perform public.gangeklar_match('leave', room);
  if exists(select 1 from public.game_rating_matches m
      where m.game = 'gangeklar' and m.match_key = match_id::text || ':1') then
    raise exception 'Leaving before start changed rating';
  end if;
  perform public.gangeklar_match('join', room);
  update public.gangeklar_matches set starts_at = clock_timestamp() - interval '1 second' where code = room;
  update public.gangeklar_round_players set last_seen = clock_timestamp() - interval '21 seconds'
    where gangeklar_round_players.match_id = match_id and player_id = users[2];
  perform public.gangeklar_expire_players(room);
  select h.rating_change into change_a from public.game_rating_history h
    where h.game = 'gangeklar' and h.match_key = match_id::text || ':2' and h.player_id = users[1];
  select h.rating_change into change_b from public.game_rating_history h
    where h.game = 'gangeklar' and h.match_key = match_id::text || ':2' and h.player_id = users[2];
  if change_a is null or change_a <= 0 or change_b is null or change_b >= 0 then
    raise exception 'Disconnected player did not lose: %, %', change_a, change_b;
  end if;

  perform set_config('request.jwt.claim.sub', users[1]::text, true);
  result := public.gangeklar_match('create'); room := result->>'code';
  perform set_config('request.jwt.claim.sub', users[2]::text, true);
  perform public.gangeklar_match('join', room);
  update public.gangeklar_matches set starts_at = clock_timestamp() - interval '1 second' where code = room;
  select rating_match_id into match_id from public.gangeklar_matches where code = room;
  update public.gangeklar_round_players set last_seen = clock_timestamp() - interval '21 seconds'
    where gangeklar_round_players.match_id = match_id;
  perform public.gangeklar_expire_players(room);
  select h.rating_change into change_a from public.game_rating_history h
    where h.game = 'gangeklar' and h.match_key = match_id::text || ':1' and h.player_id = users[1];
  select h.rating_change into change_b from public.game_rating_history h
    where h.game = 'gangeklar' and h.match_key = match_id::text || ':1' and h.player_id = users[2];
  if change_a is null or change_a >= 0 or change_b is null or change_b >= 0 then
    raise exception 'Both disconnected players should lose: %, %', change_a, change_b;
  end if;

  perform set_config('request.jwt.claim.sub', users[1]::text, true);
  result := public.gangeklar_match('create'); room := result->>'code';
  perform set_config('request.jwt.claim.sub', users[2]::text, true);
  perform public.gangeklar_match('join', room);
  update public.gangeklar_matches set starts_at = clock_timestamp() - interval '1 second' where code = room;
  perform set_config('request.jwt.claim.sub', users[3]::text, true);
  perform public.gangeklar_match('join', room);
  select rating_match_id into match_id from public.gangeklar_matches where code = room;
  update public.gangeklar_matches set scores[array_position(players, users[1])] = 80 where code = room;
  perform set_config('request.jwt.claim.sub', users[1]::text, true);
  select public.gangeklar_match('answer', room, 80, (questions[81]/9+1)*(questions[81]%9+1), 1)
  into result from public.gangeklar_matches where code = room;
  select h.rating_change into change_c from public.game_rating_history h
    where h.game = 'gangeklar' and h.match_key = match_id::text || ':1' and h.player_id = users[3];
  if change_c is distinct from 0 then raise exception 'Late loser lost points: %', change_c; end if;

  update public.gangeklar_matches set starts_at = clock_timestamp() - interval '1 second',
    scores[array_position(players, users[1])] = 80 where code = room;
  select public.gangeklar_match('answer', room, 80, (questions[81]/9+1)*(questions[81]%9+1), 2)
  into result from public.gangeklar_matches where code = room;
  select h.rating_change into change_c from public.game_rating_history h
    where h.game = 'gangeklar' and h.match_key = match_id::text || ':2' and h.player_id = users[3];
  if change_c is null or change_c >= 0 then
    raise exception 'Late-join protection persisted into the next round: %', change_c;
  end if;
end $$;

rollback;
