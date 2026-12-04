begin;

alter table public.gangeklar_matches
  add column if not exists awaiting_ready boolean not null default false;
alter table public.gangeklar_round_players
  add column if not exists ready boolean not null default false;

create or replace function public.gangeklar_start_if_ready(p_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.gangeklar_matches m
  set awaiting_ready = false, starts_at = clock_timestamp() + interval '4 seconds'
  where m.code = p_code and m.awaiting_ready and cardinality(m.players) >= 2
    and not exists (
      select 1 from unnest(m.players) as player(id)
      where not exists (
        select 1 from public.gangeklar_round_players p
        where p.match_id = m.rating_match_id and p.round_number = m.round_number
          and p.player_id = player.id and p.ready
      )
    );
end;
$$;
revoke all on function public.gangeklar_start_if_ready(text) from public, anon, authenticated;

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

  if room.awaiting_ready then
    if cardinality(remaining) = 0 then
      delete from public.gangeklar_matches where code = p_code;
    else
      update public.gangeklar_matches
      set players = remaining, scores = remaining_scores, updated_at = clock_timestamp()
      where code = p_code;
      perform public.gangeklar_start_if_ready(p_code);
    end if;
  elsif cardinality(remaining) <= 1 then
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
  player_ready boolean := false;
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
        if answer = (question / 9 + 1) * (question % 9 + 1) then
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

commit;
