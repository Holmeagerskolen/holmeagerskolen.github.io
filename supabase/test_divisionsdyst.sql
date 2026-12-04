-- Use existing confirmed test accounts and roll back all changes.
begin;

do $$
declare
  users uuid[];
  multiplication_room text;
  division_room text;
  match_id uuid;
  result jsonb;
begin
  select array_agg(id) into users
  from (select id from auth.users where email_confirmed_at is not null order by id limit 2) accounts;
  if coalesce(cardinality(users), 0) <> 2 then raise exception 'Missing test accounts'; end if;

  perform set_config('request.jwt.claim.sub', users[1]::text, true);
  multiplication_room := public.gangeklar_match('create_open')->>'code';
  division_room := public.divisionsdyst_match('create_open')->>'code';

  perform set_config('request.jwt.claim.sub', users[2]::text, true);
  if exists (select 1 from public.gangeklar_match_list('open', division_room) entry
     where entry->>'code' = division_room)
     or not exists (select 1 from public.divisionsdyst_match_list('open', division_room) entry
     where entry->>'code' = division_room)
     or exists (select 1 from public.divisionsdyst_match_list('open', multiplication_room) entry
     where entry->>'code' = multiplication_room) then
    raise exception 'Division and multiplication rooms were mixed';
  end if;
  begin
    perform public.gangeklar_match('join', division_room);
    raise exception 'Gangeklar joined a division room';
  exception when raise_exception then
    if sqlerrm <> 'Spillet blev ikke fundet, eller koden er udløbet.' then raise; end if;
  end;

  perform public.divisionsdyst_match('join', division_room);
  update public.gangeklar_matches
  set starts_at = clock_timestamp() - interval '1 second', questions[1] = 61
  where code = division_room returning rating_match_id into match_id;

  perform set_config('request.jwt.claim.sub', users[1]::text, true);
  result := public.divisionsdyst_match('answer', division_room, 0, 56, 1);
  if (result->>'accepted')::boolean then raise exception 'Accepted a product as quotient'; end if;
  result := public.divisionsdyst_match('answer', division_room, 0, 8, 1);
  if not (result->>'accepted')::boolean then raise exception 'Rejected the correct quotient'; end if;
  if not exists (select 1 from public.divisionsdyst_match_list('watch', division_room) entry
     where entry->>'code' = division_room and entry #> '{players,0,solved}' = '[61]'::jsonb) then
    raise exception 'Live view did not show the solved field';
  end if;

  update public.gangeklar_matches set scores[1] = 80, questions[81] = 61 where code = division_room;
  result := public.divisionsdyst_match('answer', division_room, 80, 8, 1);
  if not (result->>'awaiting_ready')::boolean or
     (select count(*) from public.game_rating_history
      where game = 'divisionsdyst' and match_key = match_id::text || ':1') <> 2 or
     exists (select 1 from public.game_rating_history where game <> 'divisionsdyst'
      and match_key = match_id::text || ':1') then
    raise exception 'Division round did not finish and rate independently';
  end if;
end;
$$;

rollback;
