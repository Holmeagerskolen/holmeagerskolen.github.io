begin;

create table if not exists public.table_practice_mastery (
  player_id uuid not null references auth.users(id) on delete cascade,
  table_number integer not null check (table_number between 1 and 9),
  mastered_at timestamptz not null default now(),
  primary key (player_id, table_number)
);

alter table public.table_practice_mastery enable row level security;
revoke all on public.table_practice_mastery from public, anon, authenticated;

create or replace function public.complete_table_practice(p_table_number integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Log ind for at gemme Tabeltræning.'; end if;
  if p_table_number is null or p_table_number not between 1 and 9 then
    raise exception 'Tabellen skal være fra 1 til 9.';
  end if;
  insert into public.table_practice_mastery (player_id, table_number)
  values (auth.uid(), p_table_number)
  on conflict (player_id, table_number) do nothing;
end;
$$;

create or replace function public.my_table_practice_mastery()
returns table (table_number integer)
language sql stable security definer set search_path = '' as $$
  select m.table_number
  from public.table_practice_mastery m
  where m.player_id = auth.uid()
  order by m.table_number;
$$;

create or replace function public.my_table_practice_trophy()
returns table (
  code text, title text, description text, game text,
  earned boolean, unlocked_at timestamptz, current_value integer, target_value integer
)
language sql stable security definer set search_path = '' as $$
  select 'table_practice_master', 'Tabelmesteren',
    'Gennemfør tre omgange i træk med skjulte svar på hver af de ni tabeller.',
    'table_practice', progress.mastered = 9,
    case when progress.mastered = 9 then progress.last_mastered_at end,
    progress.mastered, 9
  from (
    select count(*)::integer as mastered, max(m.mastered_at) as last_mastered_at
    from public.table_practice_mastery m
    where m.player_id = auth.uid()
  ) progress
  where auth.uid() is not null;
$$;

revoke all on function public.complete_table_practice(integer) from public, anon;
revoke all on function public.my_table_practice_mastery() from public, anon;
revoke all on function public.my_table_practice_trophy() from public, anon;
grant execute on function public.complete_table_practice(integer) to authenticated;
grant execute on function public.my_table_practice_mastery() to authenticated;
grant execute on function public.my_table_practice_trophy() to authenticated;

commit;
