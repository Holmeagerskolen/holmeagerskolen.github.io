begin;

create table if not exists public.hundred_scores (
  player_id uuid primary key references auth.users(id) on delete cascade,
  milliseconds integer not null check (milliseconds > 0 and milliseconds < 300000),
  first_completed_at timestamptz not null default now(),
  best_at timestamptz not null default now()
);

alter table public.hundred_scores enable row level security;
revoke all on public.hundred_scores from public, anon, authenticated;

create or replace function public.hundred_submit_score(p_milliseconds integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Log ind for at gemme resultatet.'; end if;
  if p_milliseconds is null or p_milliseconds <= 0 or p_milliseconds >= 300000 then
    raise exception 'Ugyldig tid.';
  end if;
  if not exists (
    select 1 from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null
  ) then
    raise exception 'En bekræftet spillerkonto er påkrævet.';
  end if;

  insert into public.hundred_scores (player_id, milliseconds)
  values (auth.uid(), p_milliseconds)
  on conflict (player_id) do update
  set milliseconds = excluded.milliseconds, best_at = now()
  where excluded.milliseconds < public.hundred_scores.milliseconds;
end;
$$;
revoke all on function public.hundred_submit_score(integer) from public, anon;
grant execute on function public.hundred_submit_score(integer) to authenticated;

create or replace function public.hundred_top_five()
returns table (username text, milliseconds integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Log ind for at se ranglisten.'; end if;
  return query
    select split_part(u.email, '@', 1), s.milliseconds
    from public.hundred_scores s
    join auth.users u on u.id = s.player_id
    order by s.milliseconds, s.best_at, s.player_id
    limit 5;
end;
$$;
revoke all on function public.hundred_top_five() from public, anon;
grant execute on function public.hundred_top_five() to authenticated;

create or replace function public.my_hundred_trophy()
returns table (
  code text, title text, description text, game text,
  earned boolean, unlocked_at timestamptz, current_value integer, target_value integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Log ind for at se trofæerne.'; end if;
  return query
    select 'hundred_under_5_min'::text, '1–100'::text,
      'Find alle tallene fra 1 til 100 på under 5 minutter.'::text, 'hundred'::text,
      s.player_id is not null, s.first_completed_at,
      case when s.player_id is not null then 1 else 0 end, 1
    from (select 1) as one
    left join public.hundred_scores s on s.player_id = auth.uid();
end;
$$;
revoke all on function public.my_hundred_trophy() from public, anon;
grant execute on function public.my_hundred_trophy() to authenticated;

commit;
