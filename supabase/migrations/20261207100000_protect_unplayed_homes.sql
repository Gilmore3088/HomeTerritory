-- Playtest finding: a player's home state could be attacked, and lost, before
-- that player had made a single move, so they never saw their opening question.
--
-- Rule: on day 1, a home state cannot be attacked until its owner has answered
-- the opening question. From day 2 every home is fair game, so a player who
-- never shows up cannot hold a state hostage.
--
-- Enforced where sessions are created, beside the playtest turn guard, so the
-- 170-line game_begin_action does not have to be restated to add one check.
create or replace function public.enforce_home_protection()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_group uuid;
  v_day integer;
  v_owner uuid;
begin
  if new.action_type <> 'attack' then return new; end if;

  select s.group_id, coalesce(s.current_day, 1) into v_group, v_day
  from public.seasons s where s.id = new.season_id;
  if v_day > 1 then return new; end if;

  select st.owner_id into v_owner
  from public.season_territories st
  where st.season_id = new.season_id and st.territory_id = new.territory_id;

  if v_owner is not null and exists (
    select 1 from public.group_members gm
    where gm.group_id = v_group
      and gm.user_id = v_owner
      and gm.home_state = new.territory_id
      and not coalesce(gm.home_completed, false)
  ) then
    raise exception 'This home state is protected until its owner plays their opening question';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_home_protection() from public, anon, authenticated;

drop trigger if exists enforce_home_protection_trigger on public.game_sessions;
create trigger enforce_home_protection_trigger
before insert on public.game_sessions
for each row execute function public.enforce_home_protection();
