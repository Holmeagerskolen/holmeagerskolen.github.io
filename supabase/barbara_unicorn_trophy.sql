begin;

alter table public.trophy_unlocks
  drop constraint if exists trophy_unlocks_trophy_code_check;
alter table public.trophy_unlocks
  add constraint trophy_unlocks_trophy_code_check
  check (trophy_code in ('2048-tile', 'barbara_unicorn'));

create or replace function public.unlock_barbara_trophy(p_text text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  inserted_rows integer;
begin
  if auth.uid() is null then raise exception 'Log ind for at gemme trofæer.'; end if;
  if p_text is null or lower(btrim(p_text)) <> 'barbara' then
    raise exception 'Ugyldig trofæoplåsning.';
  end if;

  insert into public.trophy_unlocks (player_id, trophy_code)
  values (auth.uid(), 'barbara_unicorn')
  on conflict (player_id, trophy_code) do nothing;
  get diagnostics inserted_rows = row_count;
  return inserted_rows > 0;
end;
$$;
revoke all on function public.unlock_barbara_trophy(text) from public, anon;
grant execute on function public.unlock_barbara_trophy(text) to authenticated;

create or replace function public.my_barbara_trophy()
returns table (
  code text, title text, description text, game text,
  earned boolean, unlocked_at timestamptz, current_value integer, target_value integer
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Log ind for at se trofæerne.'; end if;
  return query
    select 'barbara_unicorn'::text, 'Enhjørning'::text,
      'Du fandt Barbaras hjørne.'::text, 'faellesrummet'::text,
      true, t.unlocked_at, 1, 1
    from public.trophy_unlocks t
    where t.player_id = auth.uid() and t.trophy_code = 'barbara_unicorn';
end;
$$;
revoke all on function public.my_barbara_trophy() from public, anon;
grant execute on function public.my_barbara_trophy() to authenticated;

commit;
