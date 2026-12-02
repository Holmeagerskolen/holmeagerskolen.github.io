begin;

create table if not exists public.trophy_unlocks (
  player_id uuid not null references auth.users(id) on delete cascade,
  trophy_code text not null check (trophy_code = '2048-tile'),
  unlocked_at timestamptz not null default now(),
  primary key (player_id, trophy_code)
);

alter table public.trophy_unlocks enable row level security;
revoke all on public.trophy_unlocks from public, anon, authenticated;

create or replace function public.unlock_2048_trophy(p_tile integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  inserted_rows integer;
begin
  if auth.uid() is null then raise exception 'Log ind for at gemme trofæer.'; end if;
  if p_tile is distinct from 2048 then raise exception 'Ugyldigt 2048-trofæ.'; end if;

  insert into public.trophy_unlocks (player_id, trophy_code)
  values (auth.uid(), '2048-tile')
  on conflict (player_id, trophy_code) do nothing;
  get diagnostics inserted_rows = row_count;
  return inserted_rows > 0;
end;
$$;
revoke all on function public.unlock_2048_trophy(integer) from public, anon;
grant execute on function public.unlock_2048_trophy(integer) to authenticated;

create or replace function public.my_trophies()
returns table (
  code text,
  title text,
  description text,
  game text,
  earned boolean,
  unlocked_at timestamptz,
  current_value integer,
  target_value integer
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Log ind for at se trofæerne.'; end if;

  return query
  with game_stats as (
    select games.game,
      coalesce(r.games, 0)::integer as games_played,
      coalesce(r.rating, 1000)::integer as current_rating,
      (
        select count(*)::integer
        from public.game_rating_matches m
        cross join lateral generate_subscripts(m.player_ids, 1) as player(idx)
        left join public.chess_rooms c on m.game = 'chess' and c.code = m.match_key
        where m.game = games.game
          and m.player_ids[player.idx] = auth.uid()
          and m.ranks[player.idx] = 1
          and (m.game = 'gangeklar' or c.result in ('white', 'black'))
      ) as wins,
      (
        select min(m.played_at)
        from public.game_rating_matches m
        cross join lateral generate_subscripts(m.player_ids, 1) as player(idx)
        where m.game = games.game and m.player_ids[player.idx] = auth.uid()
      ) as first_game_at,
      (
        select m.played_at
        from public.game_rating_matches m
        cross join lateral generate_subscripts(m.player_ids, 1) as player(idx)
        where m.game = games.game and m.player_ids[player.idx] = auth.uid()
        order by m.played_at, m.match_key
        offset 9 limit 1
      ) as tenth_game_at,
      (
        select min(m.played_at)
        from public.game_rating_matches m
        cross join lateral generate_subscripts(m.player_ids, 1) as player(idx)
        left join public.chess_rooms c on m.game = 'chess' and c.code = m.match_key
        where m.game = games.game
          and m.player_ids[player.idx] = auth.uid()
          and m.ranks[player.idx] = 1
          and (m.game = 'gangeklar' or c.result in ('white', 'black'))
      ) as first_win_at,
      (
        select min(m.played_at)
        from public.game_rating_history h
        join public.game_rating_matches m using (game, match_key)
        where h.game = games.game and h.player_id = auth.uid()
          and h.rating_after >= 1200
      ) as rating_1200_at
    from (values ('gangeklar'::text), ('chess'::text)) as games(game)
    left join public.game_ratings r
      on r.game = games.game and r.player_id = auth.uid()
  ),
  badges as (
    select 'gangeklar_first_game'::text as code, 'Første duel'::text as title,
      'Spil din første ratede Gangeklar-duel.'::text as description,
      'gangeklar'::text as game, s.games_played >= 1 as earned,
      s.first_game_at as unlocked_at, s.games_played as current_value, 1 as target_value
    from game_stats s where s.game = 'gangeklar'
    union all
    select 'gangeklar_ten_games', '10 dueller',
      'Spil 10 ratede Gangeklar-dueller.', 'gangeklar',
      s.games_played >= 10, s.tenth_game_at, s.games_played, 10
    from game_stats s where s.game = 'gangeklar'
    union all
    select 'gangeklar_first_win', 'Første sejr',
      'Vind din første ratede Gangeklar-duel.', 'gangeklar',
      s.wins >= 1, s.first_win_at, s.wins, 1
    from game_stats s where s.game = 'gangeklar'
    union all
    select 'gangeklar_1200', 'Gangeklar 1200',
      'Nå en rating på mindst 1200 i Gangeklar.', 'gangeklar',
      s.rating_1200_at is not null, s.rating_1200_at, s.current_rating, 1200
    from game_stats s where s.game = 'gangeklar'
    union all
    select 'chess_first_game', 'Første skakparti',
      'Spil dit første ratede skakparti.', 'chess',
      s.games_played >= 1, s.first_game_at, s.games_played, 1
    from game_stats s where s.game = 'chess'
    union all
    select 'chess_ten_games', '10 skakpartier',
      'Spil 10 ratede skakpartier.', 'chess',
      s.games_played >= 10, s.tenth_game_at, s.games_played, 10
    from game_stats s where s.game = 'chess'
    union all
    select 'chess_first_win', 'Første skaksejr',
      'Vind dit første ratede skakparti.', 'chess',
      s.wins >= 1, s.first_win_at, s.wins, 1
    from game_stats s where s.game = 'chess'
    union all
    select 'chess_1200', 'Skak 1200',
      'Nå en rating på mindst 1200 i skak.', 'chess',
      s.rating_1200_at is not null, s.rating_1200_at, s.current_rating, 1200
    from game_stats s where s.game = 'chess'
    union all
    select '2048-tile', '2048!',
      'Lav en brik med værdien 2048.', '2048',
      merge_trophy.unlocked_at is not null, merge_trophy.unlocked_at,
      case when merge_trophy.unlocked_at is not null then 2048 else 0 end, 2048
    from (
      select min(t.unlocked_at) as unlocked_at
      from public.trophy_unlocks t
      where t.player_id = auth.uid() and t.trophy_code = '2048-tile'
    ) as merge_trophy
  )
  select b.code, b.title, b.description, b.game, b.earned, b.unlocked_at,
    b.current_value, b.target_value
  from badges b
  order by b.game, b.code;
end;
$$;
revoke all on function public.my_trophies() from public, anon;
grant execute on function public.my_trophies() to authenticated;

commit;
