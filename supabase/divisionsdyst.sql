-- Run after gangeklar_round_choice.sql.
begin;

alter table public.gangeklar_matches
  add column if not exists game text not null default 'gangeklar'
    check (game in ('gangeklar', 'divisionsdyst'));
create index if not exists gangeklar_matches_game_updated
  on public.gangeklar_matches (game, updated_at desc);
create index if not exists gangeklar_matches_rating_match_id
  on public.gangeklar_matches (rating_match_id);

alter table public.game_ratings drop constraint if exists game_ratings_game_check;
alter table public.game_ratings add constraint game_ratings_game_check
  check (game in ('gangeklar', 'chess', 'divisionsdyst'));
alter table public.game_rating_matches drop constraint if exists game_rating_matches_game_check;
alter table public.game_rating_matches add constraint game_rating_matches_game_check
  check (game in ('gangeklar', 'chess', 'divisionsdyst'));

create or replace function public.game_rating_apply(
  p_game text, p_match_key text, p_players uuid[], p_ranks integer[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  player_count integer := coalesce(array_length(p_players, 1), 0);
  unique_players integer;
  ratings integer[];
  deltas numeric[];
  expected numeric;
  actual numeric;
  next_rating integer;
  current_player uuid;
  i integer;
  j integer;
begin
  if p_game is null or p_game not in ('gangeklar', 'chess', 'divisionsdyst')
     or p_match_key is null or p_match_key = '' then
    raise exception 'Ugyldig ratingkamp.';
  end if;
  if player_count < 2 or coalesce(array_length(p_ranks, 1), 0) <> player_count
     or exists (select 1 from unnest(p_players) as p(id) where p.id is null)
     or exists (
       select 1 from unnest(p_ranks) as r(rank_value)
       where r.rank_value is null or r.rank_value < 1
     ) then
    raise exception 'Ugyldigt ratingresultat.';
  end if;
  select count(distinct p.id) into unique_players from unnest(p_players) as p(id);
  if unique_players <> player_count then
    raise exception 'En spiller kan kun optræde én gang i en ratingkamp.';
  end if;

  insert into public.game_rating_matches (game, match_key, player_ids, ranks)
  values (p_game, p_match_key, p_players, p_ranks)
  on conflict (game, match_key) do nothing;
  if not found then return; end if;

  insert into public.game_ratings (game, player_id)
  select p_game, p.id from unnest(p_players) as p(id)
  on conflict (game, player_id) do nothing;

  for current_player in
    select p.id from unnest(p_players) as p(id) order by p.id
  loop
    perform 1 from public.game_ratings r
    where r.game = p_game and r.player_id = current_player
    for update;
  end loop;

  select array_agg(r.rating order by p.ordinality)
  into ratings
  from unnest(p_players) with ordinality as p(id, ordinality)
  join public.game_ratings r on r.game = p_game and r.player_id = p.id;
  deltas := array_fill(0::numeric, array[player_count]);

  for i in 1..player_count - 1 loop
    for j in i + 1..player_count loop
      expected := 1 / (
        1 + power(10::numeric, (ratings[j] - ratings[i])::numeric / 400)
      );
      actual := case
        when p_ranks[i] < p_ranks[j] then 1
        when p_ranks[i] > p_ranks[j] then 0
        else 0.5
      end;
      deltas[i] := deltas[i] + 32::numeric / (player_count - 1) * (actual - expected);
      deltas[j] := deltas[j] - 32::numeric / (player_count - 1) * (actual - expected);
    end loop;
  end loop;

  for i in 1..player_count loop
    next_rating := round(ratings[i] + deltas[i])::integer;
    update public.game_ratings
    set rating = next_rating, games = games + 1, updated_at = now()
    where game = p_game and player_id = p_players[i];
    insert into public.game_rating_history (
      game, match_key, player_id, rating_before, rating_change, rating_after
    ) values (
      p_game, p_match_key, p_players[i], ratings[i], next_rating - ratings[i], next_rating
    );
  end loop;
end;
$$;

create or replace function public.game_rating_board(p_game text)
returns table (username text, rating integer, games integer, is_me boolean)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Log ind for at se ratingen.'; end if;
  if p_game is null or p_game not in ('gangeklar', 'chess', 'divisionsdyst') then
    raise exception 'Ukendt spil.';
  end if;

  insert into public.game_ratings (game, player_id)
  values (p_game, auth.uid())
  on conflict (game, player_id) do nothing;

  return query
  with top_entries as (
    select r.player_id, coalesce(split_part(u.email, '@', 1), 'Spiller') as username,
      r.rating, r.games
    from public.game_ratings r
    join auth.users u on u.id = r.player_id
    where r.game = p_game
    order by r.rating desc, r.games desc, split_part(u.email, '@', 1)
    limit 10
  )
  select entries.username, entries.rating, entries.games, entries.player_id = auth.uid()
  from (
    select top_entries.player_id, top_entries.username, top_entries.rating, top_entries.games
    from top_entries
    union all
    select r.player_id, coalesce(split_part(u.email, '@', 1), 'Spiller'),
      r.rating, r.games
    from public.game_ratings r
    join auth.users u on u.id = r.player_id
    where r.game = p_game and r.player_id = auth.uid()
      and not exists (select 1 from top_entries t where t.player_id = r.player_id)
  ) as entries
  order by entries.rating desc, entries.games desc, entries.username;
end;
$$;

create or replace function public.gangeklar_rate_round(
  p_match_id uuid, p_round integer, p_winner uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_match_key text := p_match_id::text || ':' || p_round;
  v_game text;
  player_ids uuid[];
  player_ranks integer[];
  player_count integer;
begin
  select m.game into v_game
  from public.gangeklar_matches m
  where m.rating_match_id = p_match_id;
  if not found then return; end if;

  select array_agg(p.player_id order by p.player_id),
    array_agg(case when p.player_id = p_winner then 1 when p.forfeited then 3 else 2 end
      order by p.player_id)
  into player_ids, player_ranks
  from public.gangeklar_round_players p
  where p.match_id = p_match_id and p.round_number = p_round;

  player_count := coalesce(cardinality(player_ids), 0);
  if player_count < 2 then return; end if;
  if exists (select 1 from public.game_rating_matches m
    where m.game = v_game and m.match_key = v_match_key) then return; end if;

  perform public.game_rating_apply(v_game, v_match_key, player_ids, player_ranks);

  with adjustments as (
    select h.player_id, h.rating_change,
      case
        when p.joined_late then greatest(h.rating_change, 0)
        when p.forfeited then -greatest(1, round((
          select sum(32::numeric / (player_count - 1) /
            (1 + power(10::numeric, (other.rating_before - h.rating_before)::numeric / 400)))
          from public.game_rating_history other
          where other.game = v_game and other.match_key = v_match_key
            and other.player_id <> h.player_id
        ))::integer)
        else h.rating_change
      end as corrected_change
    from public.game_rating_history h
    join public.gangeklar_round_players p
      on p.player_id = h.player_id and p.match_id = p_match_id and p.round_number = p_round
    where h.game = v_game and h.match_key = v_match_key
  )
  update public.game_ratings r
  set rating = r.rating + a.corrected_change - a.rating_change
  from adjustments a
  where r.game = v_game and r.player_id = a.player_id;

  update public.game_rating_history h
  set rating_change = r.rating - h.rating_before, rating_after = r.rating
  from public.game_ratings r
  where h.game = v_game and h.match_key = v_match_key
    and r.game = h.game and r.player_id = h.player_id;
end;
$$;

create or replace function public.arithmetic_match(
  p_game text, action text, room_code text, question_index integer,
  answer integer, round_index integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  player uuid := auth.uid();
  room public.gangeklar_matches;
  slot integer;
  question integer;
  accepted boolean := false;
  player_ready boolean := false;
begin
  if player is null then raise exception 'Log ind for at spille duel.'; end if;
  if action in ('create', 'create_open') then
    for attempt in 1..16 loop
      insert into public.gangeklar_matches (code, players, scores, questions, is_open, game)
      values (upper(left(replace(gen_random_uuid()::text, '-', ''), 4)), array[player], array[0],
        array(select n from generate_series(0, 80) as n order by random()), action = 'create_open', p_game)
      on conflict (code) do nothing returning * into room;
      exit when found;
    end loop;
    if room.code is null then raise exception 'Kunne ikke oprette duellen. Prøv igen.'; end if;
    insert into public.gangeklar_round_players (match_id, round_number, player_id)
    values (room.rating_match_id, room.round_number, player);
  else
    perform 1 from public.gangeklar_matches m
    where m.code = room_code and m.game = p_game for update;
    if not found then raise exception 'Spillet blev ikke fundet, eller koden er udløbet.'; end if;
    perform public.gangeklar_expire_players(room_code);
    select * into room from public.gangeklar_matches
    where code = room_code and game = p_game and (action = 'leave' or updated_at > now() - interval '30 minutes') for update;
    if not found then raise exception 'Spillet blev ikke fundet, eller koden er udløbet.'; end if;
    slot := array_position(room.players, player);
    if action in ('join','join_open') and slot is null then
      if action = 'join_open' and not room.is_open then raise exception 'Udfordringen er lukket.'; end if;
      if cardinality(room.players) = 4 then raise exception 'Spillet er fyldt.'; end if;
      if exists (select 1 from public.gangeklar_round_players p
        where p.match_id = room.rating_match_id and p.round_number = room.round_number
          and p.player_id = player and p.forfeited) then
        raise exception 'Du har forladt runden og kan deltage igen i næste runde.';
      end if;
      insert into public.gangeklar_round_players (match_id, round_number, player_id, joined_late)
      values (room.rating_match_id, room.round_number, player,
        room.starts_at is not null and room.starts_at <= clock_timestamp());
      update public.gangeklar_matches set players = array_append(players, player),
        scores = array_append(scores, 0), updated_at = now(),
        starts_at = case when awaiting_ready then null
          else coalesce(starts_at, clock_timestamp() + interval '4 seconds') end
      where code = room_code returning * into room;
    elsif slot is null then
      raise exception 'Du deltager ikke i dette spil.';
    elsif action = 'leave' then
      perform public.gangeklar_remove_players(room_code, array[player]);
      return null;
    else
      update public.gangeklar_round_players set last_seen = clock_timestamp()
      where match_id = room.rating_match_id and round_number = room.round_number and player_id = player;
      if action = 'ready' and room.awaiting_ready and round_index = room.round_number then
        update public.gangeklar_round_players set ready = true
        where match_id = room.rating_match_id and round_number = room.round_number and player_id = player;
        perform public.gangeklar_start_if_ready(room_code);
        select * into room from public.gangeklar_matches where code = room_code;
      elsif action = 'answer' and round_index = room.round_number and room.starts_at <= clock_timestamp()
        and question_index = room.scores[slot] then
        question := room.questions[question_index + 1];
        if answer = (case when p_game = 'divisionsdyst' then question % 9 + 1
          else (question / 9 + 1) * (question % 9 + 1) end) then
          accepted := true;
          if question_index + 1 = cardinality(room.questions) then
            update public.gangeklar_matches set scores = array_fill(0, array[cardinality(players)]),
              questions = array(select n from generate_series(0, 80) as n order by random()),
              round_number = round_number + 1, last_winner = player,
              starts_at = null, awaiting_ready = true, updated_at = now()
            where code = room_code returning * into room;
          else
            update public.gangeklar_matches set scores[slot] = scores[slot] + 1, updated_at = now()
            where code = room_code returning * into room;
          end if;
        end if;
      end if;
    end if;
  end if;
  slot := array_position(room.players, player);
  select p.ready into player_ready from public.gangeklar_round_players p
  where p.match_id = room.rating_match_id and p.round_number = room.round_number and p.player_id = player;
  question := case when room.starts_at <= clock_timestamp() then room.questions[room.scores[slot] + 1] end;
  return public.gangeklar_match_view(room) || jsonb_build_object(
    'accepted', accepted, 'waiting', room.starts_at is null and not room.awaiting_ready,
    'awaiting_ready', room.awaiting_ready, 'ready', coalesce(player_ready, false),
    'mine', room.scores[slot], 'solved', room.questions[1:room.scores[slot]],
    'total', cardinality(room.questions), 'table', question / 9 + 1, 'factor', question % 9 + 1
  );
end;
$$;

create or replace function public.arithmetic_match_list(p_game text, list_type text, watched_code text)
returns setof jsonb language sql stable security definer set search_path = '' as $$
  select public.gangeklar_match_view(m)
  from public.gangeklar_matches m
  where auth.uid() is not null and m.game = p_game and m.updated_at > now() - interval '30 minutes' and (
    (list_type = 'open' and m.is_open and cardinality(m.players) < 4 and not (auth.uid() = any(m.players)))
    or (list_type = 'watch' and m.starts_at is not null)
  )
  order by (m.code is not distinct from watched_code) desc, m.updated_at desc
  limit 30;
$$;

revoke all on function public.arithmetic_match(text, text, text, integer, integer, integer) from public, anon, authenticated;
revoke all on function public.arithmetic_match_list(text, text, text) from public, anon, authenticated;

create or replace function public.gangeklar_match(
  action text, room_code text default null, question_index integer default null,
  answer integer default null, round_index integer default null
)
returns jsonb language sql security definer set search_path = '' as $$
  select public.arithmetic_match('gangeklar', action, room_code, question_index, answer, round_index);
$$;
revoke all on function public.gangeklar_match(text, text, integer, integer, integer) from public, anon;
grant execute on function public.gangeklar_match(text, text, integer, integer, integer) to authenticated;

create or replace function public.gangeklar_match_list(list_type text, watched_code text default null)
returns setof jsonb language sql stable security definer set search_path = '' as $$
  select public.arithmetic_match_list('gangeklar', list_type, watched_code);
$$;
revoke all on function public.gangeklar_match_list(text, text) from public, anon;
grant execute on function public.gangeklar_match_list(text, text) to authenticated;

create or replace function public.divisionsdyst_match(
  action text, room_code text default null, question_index integer default null,
  answer integer default null, round_index integer default null
)
returns jsonb language sql security definer set search_path = '' as $$
  select public.arithmetic_match('divisionsdyst', action, room_code, question_index, answer, round_index);
$$;
revoke all on function public.divisionsdyst_match(text, text, integer, integer, integer) from public, anon;
grant execute on function public.divisionsdyst_match(text, text, integer, integer, integer) to authenticated;

create or replace function public.divisionsdyst_match_list(list_type text, watched_code text default null)
returns setof jsonb language sql stable security definer set search_path = '' as $$
  select public.arithmetic_match_list('divisionsdyst', list_type, watched_code);
$$;
revoke all on function public.divisionsdyst_match_list(text, text) from public, anon;
grant execute on function public.divisionsdyst_match_list(text, text) to authenticated;

create table if not exists public.divisionsdyst_scores (
  player_id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  milliseconds integer not null check (milliseconds > 0),
  errors integer not null check (errors >= 0)
);

alter table public.divisionsdyst_scores enable row level security;
revoke all on public.divisionsdyst_scores from anon, authenticated;

create or replace function public.divisionsdyst_submit_score(p_milliseconds integer, p_errors integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.divisionsdyst_scores (player_id, username, milliseconds, errors)
  select id, split_part(email, '@', 1), p_milliseconds, p_errors
  from auth.users
  where id = (select auth.uid()) and email_confirmed_at is not null
  on conflict (player_id) do update
  set milliseconds = excluded.milliseconds, errors = excluded.errors
  where (excluded.errors, excluded.milliseconds) < (divisionsdyst_scores.errors, divisionsdyst_scores.milliseconds);

  if not found and not exists (
    select 1 from public.divisionsdyst_scores where player_id = (select auth.uid())
  ) then
    raise exception 'En bekræftet spillerkonto er påkrævet.';
  end if;
end;
$$;

create or replace function public.divisionsdyst_top_five()
returns table (username text, milliseconds integer, errors integer)
language sql
stable
security definer
set search_path = ''
as $$
  select s.username, s.milliseconds, s.errors
  from public.divisionsdyst_scores s
  order by s.errors, s.milliseconds, s.username
  limit 5;
$$;

revoke all on function public.divisionsdyst_submit_score(integer, integer) from public, anon;
revoke all on function public.divisionsdyst_top_five() from public, anon;
grant execute on function public.divisionsdyst_submit_score(integer, integer) to authenticated;
grant execute on function public.divisionsdyst_top_five() to authenticated;

commit;
