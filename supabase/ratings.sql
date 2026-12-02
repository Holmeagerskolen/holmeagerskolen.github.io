begin;

create table if not exists public.game_ratings (
  game text not null check (game in ('gangeklar', 'chess')),
  player_id uuid not null references auth.users(id) on delete cascade,
  rating integer not null default 1000,
  games integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (game, player_id)
);

create table if not exists public.game_rating_matches (
  game text not null check (game in ('gangeklar', 'chess')),
  match_key text not null,
  player_ids uuid[] not null,
  ranks integer[] not null,
  played_at timestamptz not null default now(),
  primary key (game, match_key)
);

create table if not exists public.game_rating_history (
  game text not null,
  match_key text not null,
  player_id uuid not null references auth.users(id) on delete cascade,
  rating_before integer not null,
  rating_change integer not null,
  rating_after integer not null,
  primary key (game, match_key, player_id),
  foreign key (game, match_key)
    references public.game_rating_matches(game, match_key) on delete cascade
);

alter table public.game_ratings enable row level security;
alter table public.game_rating_matches enable row level security;
alter table public.game_rating_history enable row level security;
revoke all on public.game_ratings, public.game_rating_matches, public.game_rating_history
  from public, anon, authenticated;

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
  if p_game is null or p_game not in ('gangeklar', 'chess')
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
revoke all on function public.game_rating_apply(text, text, uuid[], integer[])
  from public, anon, authenticated;

create or replace function public.game_rating_board(p_game text)
returns table (username text, rating integer, games integer, is_me boolean)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Log ind for at se ratingen.'; end if;
  if p_game is null or p_game not in ('gangeklar', 'chess') then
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
revoke all on function public.game_rating_board(text) from public, anon;
grant execute on function public.game_rating_board(text) to authenticated;

alter table public.gangeklar_matches
  add column if not exists rating_match_id uuid not null default gen_random_uuid();

create or replace function public.rate_gangeklar_round()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.round_number = old.round_number + 1
     and new.last_winner is not null
     and old.starts_at is not null
     and cardinality(old.players) > 1 then
    perform public.game_rating_apply(
      'gangeklar',
      old.rating_match_id::text || ':' || old.round_number,
      old.players,
      array(
        select case when p.id = new.last_winner then 1 else 2 end
        from unnest(old.players) with ordinality as p(id, ordinality)
        order by p.ordinality
      )
    );
  end if;
  return new;
end;
$$;
drop trigger if exists gangeklar_rate_completed_round on public.gangeklar_matches;
create trigger gangeklar_rate_completed_round
after update of round_number on public.gangeklar_matches
for each row execute function public.rate_gangeklar_round();
revoke all on function public.rate_gangeklar_round() from public, anon, authenticated;

alter table public.chess_rooms
  add column if not exists result text check (result in ('white', 'black', 'draw')),
  add column if not exists result_reason text
    check (result_reason in ('checkmate', 'draw', 'timeout', 'resignation')),
  add column if not exists pending_result text
    check (pending_result in ('white', 'black', 'draw')),
  add column if not exists pending_reason text
    check (pending_reason in ('checkmate', 'draw')),
  add column if not exists pending_by text check (pending_by in ('white', 'black')),
  add column if not exists result_rejected boolean not null default false;

create or replace function public.chess_claim_result(
  room_code text, declared_result text, finish_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare room public.chess_rooms;
begin
  if declared_result is null or finish_reason is null
     or declared_result not in ('white', 'black', 'draw')
     or finish_reason not in ('checkmate', 'draw')
     or (finish_reason = 'draw' and declared_result <> 'draw')
     or (finish_reason = 'checkmate' and declared_result = 'draw') then
    raise exception 'Ugyldigt skakresultat.';
  end if;
  select * into room from public.chess_rooms
  where code = room_code and auth.uid() in (white_id, black_id)
  for update;
  if not found or room.black_id is null then raise exception 'Partiet blev ikke fundet.'; end if;
  if room.result is not null or room.pending_result is not null or room.result_rejected then
    return public.chess_clock_view(room);
  end if;
  update public.chess_rooms
  set board_finished = true, pending_result = declared_result,
    pending_reason = finish_reason,
    pending_by = case when auth.uid() = room.white_id then 'white' else 'black' end
  where code = room_code returning * into room;
  return public.chess_clock_view(room);
end;
$$;

create or replace function public.chess_confirm_result(room_code text, accepted boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  room public.chess_rooms;
  confirmed_result text;
begin
  if accepted is null then raise exception 'Vælg, om resultatet er korrekt.'; end if;
  select * into room from public.chess_rooms
  where code = room_code and auth.uid() in (white_id, black_id)
  for update;
  if not found or room.pending_result is null or room.pending_by is null
     or (auth.uid() = room.white_id and room.pending_by = 'white')
     or (auth.uid() = room.black_id and room.pending_by = 'black') then
    raise exception 'Der er intet resultat at bekræfte.';
  end if;
  confirmed_result := room.pending_result;
  if accepted then
    update public.chess_rooms
    set result = pending_result, result_reason = pending_reason,
      pending_result = null, pending_reason = null, pending_by = null,
      board_finished = true
    where code = room_code returning * into room;
    perform public.game_rating_apply(
      'chess', room.code, array[room.white_id, room.black_id],
      case confirmed_result
        when 'white' then array[1, 2]
        when 'black' then array[2, 1]
        else array[1, 1]
      end
    );
  else
    update public.chess_rooms
    set pending_result = null, pending_reason = null, pending_by = null,
      result_rejected = true, board_finished = true
    where code = room_code returning * into room;
  end if;
  return public.chess_clock_view(room);
end;
$$;

create or replace function public.chess_resign(room_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  room public.chess_rooms;
  result_text text;
begin
  select * into room from public.chess_rooms
  where code = room_code and auth.uid() in (white_id, black_id)
  for update;
  if not found or room.black_id is null or room.result is not null
     or room.board_finished or room.pending_result is not null then
    raise exception 'Partiet kan ikke opgives.';
  end if;
  result_text := case when auth.uid() = room.white_id then 'black' else 'white' end;
  update public.chess_rooms
  set result = result_text, result_reason = 'resignation', board_finished = true
  where code = room_code returning * into room;
  perform public.game_rating_apply(
    'chess', room.code, array[room.white_id, room.black_id],
    case result_text when 'white' then array[1, 2] else array[2, 1] end
  );
  return public.chess_clock_view(room);
end;
$$;

create or replace function public.chess_claim_timeout(room_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  room public.chess_rooms;
  moving_color text;
  remaining_ms bigint;
  result_text text;
begin
  select * into room from public.chess_rooms
  where code = room_code and auth.uid() in (white_id, black_id)
  for update;
  if not found or room.black_id is null or room.result is not null
     or room.board_finished or room.white_ms is null or room.turn_started_at is null then
    raise exception 'Partiet har ikke et aktivt skakur.';
  end if;
  moving_color := case when cardinality(room.moves) % 2 = 0 then 'w' else 'b' end;
  remaining_ms := case when moving_color = 'w' then room.white_ms else room.black_ms end
    - floor(extract(epoch from clock_timestamp() - room.turn_started_at) * 1000)::bigint;
  if remaining_ms > 0 then raise exception 'Tiden er ikke løbet ud.'; end if;
  result_text := case when moving_color = 'w' then 'black' else 'white' end;
  update public.chess_rooms
  set result = result_text, result_reason = 'timeout', board_finished = true
  where code = room_code returning * into room;
  perform public.game_rating_apply(
    'chess', room.code, array[room.white_id, room.black_id],
    case result_text when 'white' then array[1, 2] else array[2, 1] end
  );
  return public.chess_clock_view(room);
end;
$$;

revoke all on function public.chess_claim_result(text, text, text),
  public.chess_confirm_result(text, boolean), public.chess_resign(text),
  public.chess_claim_timeout(text) from public, anon;
grant execute on function public.chess_claim_result(text, text, text),
  public.chess_confirm_result(text, boolean), public.chess_resign(text),
  public.chess_claim_timeout(text) to authenticated;

commit;
