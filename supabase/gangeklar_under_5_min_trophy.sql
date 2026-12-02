-- Udvider den eksisterende trofæfunktion uden at ændre tidligere trofæer.
begin;
alter function public.my_trophies() rename to my_trophies_before_under_5;
revoke all on function public.my_trophies_before_under_5() from public, anon, authenticated;
create function public.my_trophies()
returns table(code text, title text, description text, game text, earned boolean, unlocked_at timestamptz, current_value integer, target_value integer)
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Log ind for at se trofæerne.'; end if;
  return query
    select old.code, old.title, old.description, old.game, old.earned, old.unlocked_at, old.current_value, old.target_value
    from public.my_trophies_before_under_5() old
    union all
    select 'gangeklar_under_5_min'::text, 'Gangetabel under 5 minutter'::text,
      'Gennemfør alle ni tabeller på under 5 minutter.'::text, 'gangeklar'::text,
      exists(select 1 from public.gangeklar_scores s where s.player_id = auth.uid() and s.milliseconds < 300000),
      null::timestamptz,
      case when exists(select 1 from public.gangeklar_scores s where s.player_id = auth.uid() and s.milliseconds < 300000) then 1 else 0 end, 1;
end;
$$;
revoke all on function public.my_trophies() from public, anon;
grant execute on function public.my_trophies() to authenticated;
commit;
