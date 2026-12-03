begin;

do $$
begin
  if to_regclass('public.gangeklar_round_players') is null and exists (
    select 1 from public.gangeklar_matches
    where starts_at is not null and updated_at > now() - interval '30 minutes'
  ) then
    raise exception 'Vent med migreringen, til der ikke er aktive Gangeklar-dueller.';
  end if;
end;
$$;

create table if not exists public.gangeklar_round_players (
  match_id uuid not null,
  round_number integer not null,
  player_id uuid not null references auth.users(id) on delete cascade,
  joined_late boolean not null default false,
  forfeited boolean not null default false,
  last_seen timestamptz not null default clock_timestamp(),
  primary key (match_id, round_number, player_id)
);

alter table public.gangeklar_round_players enable row level security;
revoke all on public.gangeklar_round_players from public, anon, authenticated;

insert into public.gangeklar_round_players (match_id, round_number, player_id, joined_late)
select m.rating_match_id, m.round_number, p.player_id,
  coalesce(m.starts_at <= clock_timestamp(), false)
from public.gangeklar_matches m
cross join lateral unnest(m.players) as p(player_id)
where m.updated_at > now() - interval '30 minutes'
on conflict do nothing;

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
  player_ids uuid[];
  player_ranks integer[];
  player_count integer;
begin
  select array_agg(p.player_id order by p.player_id),
    array_agg(case when p.player_id = p_winner then 1 when p.forfeited then 3 else 2 end
      order by p.player_id)
  into player_ids, player_ranks
  from public.gangeklar_round_players p
  where p.match_id = p_match_id and p.round_number = p_round;

  player_count := coalesce(cardinality(player_ids), 0);
  if player_count < 2 then return; end if;
  if exists (select 1 from public.game_rating_matches m
    where m.game = 'gangeklar' and m.match_key = v_match_key) then return; end if;

  perform public.game_rating_apply('gangeklar', v_match_key, player_ids, player_ranks);

  with adjustments as (
    select h.player_id, h.rating_change,
      case
        when p.joined_late then greatest(h.rating_change, 0)
        when p.forfeited then -greatest(1, round((
          select sum(32::numeric / (player_count - 1) /
            (1 + power(10::numeric, (other.rating_before - h.rating_before)::numeric / 400)))
          from public.game_rating_history other
          where other.game = 'gangeklar' and other.match_key = v_match_key
            and other.player_id <> h.player_id
        ))::integer)
        else h.rating_change
      end as corrected_change
    from public.game_rating_history h
    join public.gangeklar_round_players p
      on p.player_id = h.player_id and p.match_id = p_match_id and p.round_number = p_round
    where h.game = 'gangeklar' and h.match_key = v_match_key
  )
  update public.game_ratings r
  set rating = r.rating + a.corrected_change - a.rating_change
  from adjustments a
  where r.game = 'gangeklar' and r.player_id = a.player_id;

  update public.game_rating_history h
  set rating_change = r.rating - h.rating_before, rating_after = r.rating
  from public.game_ratings r
  where h.game = 'gangeklar' and h.match_key = v_match_key
    and r.game = h.game and r.player_id = h.player_id;
end;
$$;
revoke all on function public.gangeklar_rate_round(uuid, integer, uuid) from public, anon, authenticated;

create or replace function public.rate_gangeklar_round()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.round_number = old.round_number + 1 and new.last_winner is not null
     and old.starts_at is not null and cardinality(old.players) > 1 then
    perform public.gangeklar_rate_round(old.rating_match_id, old.round_number, new.last_winner);
    delete from public.gangeklar_round_players
    where match_id = old.rating_match_id and round_number = old.round_number;
    insert into public.gangeklar_round_players (match_id, round_number, player_id)
    select new.rating_match_id, new.round_number, p.player_id
    from unnest(new.players) as p(player_id)
    on conflict do nothing;
  end if;
  return new;
end;
$$;
revoke all on function public.rate_gangeklar_round() from public, anon, authenticated;

create or replace function public.gangeklar_remove_players(p_code text, p_players uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  room public.gangeklar_matches;
  remaining uuid[];
  remaining_scores integer[];
  started boolean;
begin
  select * into room from public.gangeklar_matches where code = p_code for update;
  if not found then return; end if;
  if not exists (select 1 from unnest(room.players) as p(id) where p.id = any(p_players)) then return; end if;

  started := room.starts_at is not null and room.starts_at <= clock_timestamp();
  if started then
    update public.gangeklar_round_players
    set forfeited = true
    where match_id = room.rating_match_id and round_number = room.round_number
      and player_id = any(p_players) and player_id = any(room.players);
  else
    delete from public.gangeklar_round_players
    where match_id = room.rating_match_id and round_number = room.round_number
      and player_id = any(p_players) and player_id = any(room.players);
  end if;

  select coalesce(array_agg(p.id order by p.ordinality), array[]::uuid[]),
    coalesce(array_agg(room.scores[p.ordinality::integer] order by p.ordinality), array[]::integer[])
  into remaining, remaining_scores
  from unnest(room.players) with ordinality as p(id, ordinality)
  where not (p.id = any(p_players));

  if cardinality(remaining) <= 1 then
    if started then
      perform public.gangeklar_rate_round(room.rating_match_id, room.round_number, remaining[1]);
    end if;
    delete from public.gangeklar_round_players
    where match_id = room.rating_match_id and round_number = room.round_number;
    if cardinality(remaining) = 0 then
      delete from public.gangeklar_matches where code = p_code;
    else
      update public.gangeklar_matches
      set players = remaining, scores = array[0], starts_at = null,
        round_number = room.round_number + 1, last_winner = null, updated_at = clock_timestamp()
      where code = p_code;
      insert into public.gangeklar_round_players (match_id, round_number, player_id)
      values (room.rating_match_id, room.round_number + 1, remaining[1]);
    end if;
  else
    update public.gangeklar_matches
    set players = remaining, scores = remaining_scores, updated_at = clock_timestamp()
    where code = p_code;
  end if;
end;
$$;
revoke all on function public.gangeklar_remove_players(text, uuid[]) from public, anon, authenticated;

create or replace function public.gangeklar_expire_players(p_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  room public.gangeklar_matches;
  expired uuid[];
begin
  select * into room from public.gangeklar_matches where code = p_code for update;
  if not found then return; end if;
  select array_agg(p.player_id) into expired
  from public.gangeklar_round_players p
  where p.match_id = room.rating_match_id and p.round_number = room.round_number
    and p.player_id = any(room.players)
    and p.last_seen < clock_timestamp() - interval '20 seconds';
  if expired is not null then
    perform public.gangeklar_remove_players(p_code, expired);
  end if;
end;
$$;
revoke all on function public.gangeklar_expire_players(text) from public, anon, authenticated;

create or replace function public.gangeklar_expire_all()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  room_code text;
begin
  for room_code in
    select m.code from public.gangeklar_matches m
    where exists (
      select 1 from public.gangeklar_round_players p
      where p.match_id = m.rating_match_id and p.round_number = m.round_number
        and p.player_id = any(m.players)
        and p.last_seen < clock_timestamp() - interval '20 seconds'
    )
    order by m.code
    for update of m skip locked
  loop
    perform public.gangeklar_expire_players(room_code);
  end loop;
end;
$$;
revoke all on function public.gangeklar_expire_all() from public, anon, authenticated;

create or replace function public.gangeklar_match(
  action text, room_code text default null, question_index integer default null,
  answer integer default null, round_index integer default null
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
begin
  if player is null then raise exception 'Log ind for at spille duel.'; end if;
  if action in ('create', 'create_open') then
    for attempt in 1..16 loop
      insert into public.gangeklar_matches (code, players, scores, questions, is_open)
      values (upper(left(replace(gen_random_uuid()::text, '-', ''), 4)), array[player], array[0],
        array(select n from generate_series(0, 80) as n order by random()), action = 'create_open')
      on conflict (code) do nothing returning * into room;
      exit when found;
    end loop;
    if room.code is null then raise exception 'Kunne ikke oprette duellen. Prøv igen.'; end if;
    insert into public.gangeklar_round_players (match_id, round_number, player_id)
    values (room.rating_match_id, room.round_number, player);
  else
    perform public.gangeklar_expire_players(room_code);
    select * into room from public.gangeklar_matches
    where code = room_code and (action = 'leave' or updated_at > now() - interval '30 minutes') for update;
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
        starts_at = coalesce(starts_at, clock_timestamp() + interval '4 seconds')
      where code = room_code returning * into room;
    elsif slot is null then
      raise exception 'Du deltager ikke i dette spil.';
    elsif action = 'leave' then
      perform public.gangeklar_remove_players(room_code, array[player]);
      return null;
    else
      update public.gangeklar_round_players set last_seen = clock_timestamp()
      where match_id = room.rating_match_id and round_number = room.round_number and player_id = player;
      if action = 'answer' and round_index = room.round_number and room.starts_at <= clock_timestamp()
        and question_index = room.scores[slot] then
        question := room.questions[question_index + 1];
        if answer = (question / 9 + 1) * (question % 9 + 1) then
          accepted := true;
          if question_index + 1 = cardinality(room.questions) then
            update public.gangeklar_matches set scores = array_fill(0, array[cardinality(players)]),
              questions = array(select n from generate_series(0, 80) as n order by random()),
              round_number = round_number + 1, last_winner = player,
              starts_at = clock_timestamp() + interval '5 seconds', updated_at = now()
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
  question := case when room.starts_at <= clock_timestamp() then room.questions[room.scores[slot] + 1] end;
  return public.gangeklar_match_view(room) || jsonb_build_object(
    'accepted', accepted, 'waiting', room.starts_at is null,
    'mine', room.scores[slot], 'solved', room.questions[1:room.scores[slot]],
    'total', cardinality(room.questions), 'table', question / 9 + 1, 'factor', question % 9 + 1
  );
end;
$$;

create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('gangeklar-expire-players', '5 seconds', 'select public.gangeklar_expire_all()');
select cron.schedule('gangeklar-cleanup-cron-log', '0 3 * * *', $cleanup$
  delete from cron.job_run_details
  where jobid in (
    select jobid from cron.job
    where jobname in ('gangeklar-expire-players', 'gangeklar-cleanup-cron-log')
  ) and end_time < now() - interval '7 days'
$cleanup$);

commit;
