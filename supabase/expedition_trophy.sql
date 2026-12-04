begin;

create table if not exists public.expedition_completions (
  player_id uuid primary key references auth.users(id) on delete cascade,
  completed_at timestamptz not null default now()
);

alter table public.expedition_completions enable row level security;
revoke all on public.expedition_completions from public, anon, authenticated;

create or replace function public.complete_expedition()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Log ind for at gemme trofæet.'; end if;
  insert into public.expedition_completions (player_id)
  values (auth.uid())
  on conflict (player_id) do nothing;
end;
$$;

create or replace function public.my_expedition_trophy()
returns table (
  code text, title text, description text, game text,
  earned boolean, unlocked_at timestamptz, current_value integer, target_value integer
)
language sql stable security definer set search_path = '' as $$
  select 'expedition_completed', 'The Expedition',
    'Løs alle 49 gåder i The Expedition.', 'expedition',
    c.player_id is not null, c.completed_at,
    case when c.player_id is null then 0 else 49 end, 49
  from (select auth.uid() as player_id) me
  left join public.expedition_completions c on c.player_id = me.player_id
  where me.player_id is not null;
$$;

revoke all on function public.complete_expedition() from public, anon;
revoke all on function public.my_expedition_trophy() from public, anon;
grant execute on function public.complete_expedition() to authenticated;
grant execute on function public.my_expedition_trophy() to authenticated;

commit;
