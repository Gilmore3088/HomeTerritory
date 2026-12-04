-- Production mode. Until now the app only ever created playtest leagues
-- (turn-based, with refill / end-turn / fast-forward tools) and the real
-- asynchronous league was never exercised from the UI. This migration is the
-- engine half of making the real league the default:
--
--   1. Trivia: every easy question has four options instead of a coin flip,
--      a league never repeats a question while unseen ones remain, clocks are
--      short enough that looking an answer up is not worth it, and leftover
--      legacy rows are switched off.
--   2. Fair play: fast-forward is a playtest tool only, and reporting a
--      question no longer works as an unlimited free skip.
--   3. Reliability: opening the app scores a day or ends a season that is
--      due, so a missed cron run cannot stall a league.
--   4. Scoring: the sport-diversity bonus counts the day that just ended.
--   5. Rematch: a commissioner can reopen a finished league for a new season.

-- 1a. Legacy single-subject rows must never be served.
update public.questions set active = false where validation_status = 'starter_seed' and active;

-- 1b. Tier-1 questions were all two-option multiple choice: 50% by guessing.
with extra(territory_id, correct_answer, d1, d2) as (values
  ('AK','Boston Red Sox','Arizona Diamondbacks','Philadelphia Phillies'),
  ('AK','Anchorage','Fairbanks','Sitka'),
  ('AK','Nome','Anchorage','Juneau'),
  ('AL','Mobile','Montgomery','Huntsville'),
  ('AL','Auburn University','University of Alabama','UAB'),
  ('AL','University of Alabama','Troy University','Samford University'),
  ('AR','Chicago Bulls','Houston Rockets','Portland Trail Blazers'),
  ('AR','Baltimore Orioles','Boston Red Sox','St. Louis Cardinals'),
  ('AR','University of Arkansas','University of Central Arkansas','University of Memphis'),
  ('AZ','Phoenix Suns','Denver Nuggets','San Antonio Spurs'),
  ('AZ','Arizona Cardinals','Los Angeles Rams','Indianapolis Colts'),
  ('AZ','Arizona State University','Northern Arizona University','Grand Canyon University'),
  ('CA','San Francisco 49ers','Los Angeles Rams','San Diego Chargers'),
  ('CA','Los Angeles Lakers','Golden State Warriors','Sacramento Kings'),
  ('CA','Los Angeles Dodgers','Los Angeles Angels','Oakland Athletics'),
  ('CO','Colorado Rockies','Florida Marlins','Tampa Bay Devil Rays'),
  ('CO','Denver Broncos','Dallas Cowboys','Oakland Raiders'),
  ('CO','Colorado Avalanche','Dallas Stars','Arizona Coyotes'),
  ('CT','University of Connecticut','Quinnipiac University','Fairfield University'),
  ('CT','Hartford Whalers','Hartford Wolf Pack','Springfield Indians'),
  ('CT','Connecticut Sun','Washington Mystics','Indiana Fever'),
  ('DE','Horse racing','Greyhound racing','Drag racing'),
  ('DE','The Monster Mile','The Lady in Black','The Tricky Triangle'),
  ('DE','Blue Hens','Blue Jays','Blue Raiders'),
  ('FL','NASCAR','Formula 1','NHRA'),
  ('FL','University of Florida','University of Miami','University of Central Florida'),
  ('FL','Miami Dolphins','New England Patriots','Pittsburgh Steelers'),
  ('GA','Augusta','Atlanta','Macon'),
  ('GA','Atlanta Braves','Baltimore Orioles','Minnesota Twins'),
  ('GA','University of Georgia','Georgia Southern University','Georgia State University'),
  ('HI','Rainbow Warriors','Islanders','Silverswords'),
  ('HI','Duke Kahanamoku','Johnny Weissmuller','Buster Crabbe'),
  ('HI','Aloha Stadium','Honolulu Stadium','Rose Bowl'),
  ('IA','University of Iowa','Oklahoma State','Penn State'),
  ('IA','Cleveland Indians','Detroit Tigers','Boston Red Sox'),
  ('IA','Hawkeyes','Panthers','Bulldogs'),
  ('ID','Minnesota Twins','Chicago Cubs','Detroit Tigers'),
  ('ID','Broncos','Bengals','Aggies'),
  ('ID','Picabo Street','Julia Mancuso','Hilary Lindh'),
  ('IL','Walter Payton','Red Grange','Neal Anderson'),
  ('IL','Wrigley Field','Soldier Field','Fenway Park'),
  ('IL','Chicago Bulls','Detroit Pistons','Milwaukee Bucks'),
  ('IN','Indiana Pacers','Detroit Pistons','New York Knicks'),
  ('IN','Indianapolis Motor Speedway','Talladega Superspeedway','Michigan International Speedway'),
  ('IN','Colts','Ravens','Oilers'),
  ('KS','Wildcats','Shockers','Tigers'),
  ('KS','James Naismith','Adolph Rupp','John Wooden'),
  ('KS','Oklahoma State','Oklahoma','Wichita State'),
  ('KY','Brooklyn Dodgers','St. Louis Cardinals','Cincinnati Reds'),
  ('KY','Churchill Downs','Pimlico Race Course','Belmont Park'),
  ('KY','Muhammad Ali','George Foreman','Sonny Liston'),
  ('LA','Death Valley','Between the Hedges','The Big House'),
  ('LA','Pelicans','Hornets','Zephyrs'),
  ('LA','New Orleans Saints','Indianapolis Colts','Tampa Bay Buccaneers'),
  ('MA','Foxborough','Springfield','Cambridge'),
  ('MA','Fenway Park','Yankee Stadium','Shea Stadium'),
  ('MA','Boston Celtics','Brooklyn Nets','Philadelphia 76ers'),
  ('MD','Camden Yards','Nationals Park','Three Rivers Stadium'),
  ('MD','Pimlico Race Course','Belmont Park','Churchill Downs'),
  ('MD','Michael Phelps','Ian Thorpe','Mark Spitz'),
  ('ME','Boston Red Sox','Toronto Blue Jays','New York Mets'),
  ('ME','Black Bears','Wildcats','Catamounts'),
  ('ME','Joan Benoit','Grete Waitz','Rosa Mota'),
  ('MI','Detroit Tigers','Cleveland Guardians','Minnesota Twins'),
  ('MI','Detroit Lions','Green Bay Packers','Cleveland Browns'),
  ('MI','University of Michigan','Central Michigan University','Eastern Michigan University'),
  ('MN','Minnesota Twins','Texas Rangers','Kansas City Royals'),
  ('MN','Minnesota Timberwolves','Charlotte Hornets','Orlando Magic'),
  ('MN','Minnesota Vikings','Green Bay Packers','Chicago Bears'),
  ('MO','St. Louis Cardinals','Kansas City Royals','Milwaukee Brewers'),
  ('MO','Kansas City Chiefs','Las Vegas Raiders','Dallas Cowboys'),
  ('MO','St. Louis Blues','Minnesota North Stars','Kansas City Scouts'),
  ('MS','Rebels','Bulldogs','Golden Eagles'),
  ('MS','Jerry Rice','Terrell Owens','Tim Brown'),
  ('MS','Brett Favre','Steve McNair','Eli Manning'),
  ('MT','Bobcats','Grizzlies','Cowboys'),
  ('MT','Grizzlies','Bobcats','Bison'),
  ('MT','Evel Knievel','Robbie Knievel','Bud Ekins'),
  ('NC','Basketball','Baseball','Lacrosse'),
  ('NC','Carolina Panthers','Tennessee Titans','Atlanta Falcons'),
  ('NC','Carolina Hurricanes','Nashville Predators','Tampa Bay Lightning'),
  ('ND','Bison','Jackrabbits','Bobcats'),
  ('ND','Fighting Hawks','Roughriders','Nighthawks'),
  ('ND','Fargo','Grand Forks','Minot'),
  ('NE','Memorial Stadium','Folsom Field','Arrowhead Stadium'),
  ('NE','Cornhuskers','Jayhawks','Hawkeyes'),
  ('NE','Omaha','Kearney','Grand Island'),
  ('NH','NASCAR','MotoGP','NHRA drag racing'),
  ('NH','Bode Miller','Daron Rahlves','Phil Mahre'),
  ('NH','Dartmouth','Yale','Brown'),
  ('NJ','New York Giants','Buffalo Bills','New England Patriots'),
  ('NJ','Rutgers','Stevens Tech','Monmouth'),
  ('NJ','New Jersey Devils','New York Islanders','New York Rangers'),
  ('NM','Baseball','Basketball','Soccer'),
  ('NM','The Pit','The Bunker','The Canyon'),
  ('NM','Lobos','Aggies','Coyotes'),
  ('NV','Runnin'' Rebels','Aztecs','Sun Devils'),
  ('NV','Las Vegas Raiders','San Francisco 49ers','Arizona Cardinals'),
  ('NV','Vegas Golden Knights','Seattle Kraken','Minnesota Wild'),
  ('NY','Madison Square Garden','Nassau Coliseum','Yankee Stadium'),
  ('NY','Queens','Manhattan','The Bronx'),
  ('NY','New York Yankees','Brooklyn Dodgers','Toronto Blue Jays'),
  ('OH','Akron','Columbus','Youngstown'),
  ('OH','Canton','Akron','Toledo'),
  ('OH','Ohio State','Penn State','Cincinnati'),
  ('OK','Sooners','Cowboys','Razorbacks'),
  ('OK','Oklahoma City Thunder','Memphis Grizzlies','Dallas Mavericks'),
  ('OK','Mickey Mantle','Joe DiMaggio','Roger Maris'),
  ('OR','MLS','USL Championship','Liga MX'),
  ('OR','Ducks','Beavers','Cougars'),
  ('OR','Portland Trail Blazers','Seattle SuperSonics','Utah Jazz'),
  ('PA','Pittsburgh Penguins','Hartford Whalers','New Jersey Devils'),
  ('PA','Philadelphia Phillies','Baltimore Orioles','New York Mets'),
  ('PA','Pittsburgh Steelers','Cleveland Browns','Baltimore Ravens'),
  ('RI','Newport','Providence','Pawtucket'),
  ('RI','Ice hockey','Basketball','Lacrosse'),
  ('RI','Providence College','Brown University','Bryant University'),
  ('SC','Death Valley','The Horseshoe','Between the Hedges'),
  ('SC','Darlington Raceway','Bristol Motor Speedway','Charlotte Motor Speedway'),
  ('SC','Gamecocks','Paladins','Chanticleers'),
  ('SD','New England Patriots','Indianapolis Colts','Green Bay Packers'),
  ('SD','Tokyo','Rome','Munich'),
  ('SD','Miami Heat','San Antonio Spurs','Los Angeles Lakers'),
  ('TN','Vancouver','Montreal','Winnipeg'),
  ('TN','Nashville','Memphis','Chattanooga'),
  ('TN','Neyland Stadium','Bryant-Denny Stadium','Sanford Stadium'),
  ('TX','Houston Astros','Kansas City Royals','Atlanta Braves'),
  ('TX','San Antonio Spurs','Dallas Mavericks','Oklahoma City Thunder'),
  ('TX','Houston Texans','Houston Oilers','Jacksonville Jaguars'),
  ('UT','2002','1994','2006'),
  ('UT','Provo','Logan','Salt Lake City'),
  ('UT','New Orleans','St. Louis','Buffalo'),
  ('VA','Philadelphia 76ers','Denver Nuggets','Detroit Pistons'),
  ('VA','Tennis','Boxing','Track and field'),
  ('VA','Virginia Cavaliers','Texas Tech Red Raiders','Villanova Wildcats'),
  ('VT','Snowboarding','Freestyle skiing','Alpine skiing'),
  ('VT','Montreal Canadiens','Philadelphia Flyers','Pittsburgh Penguins'),
  ('VT','Catamounts','Black Bears','Big Green'),
  ('WA','Spokane','Seattle','Pullman'),
  ('WA','Denver Broncos','San Francisco 49ers','Pittsburgh Steelers'),
  ('WA','Ken Griffey Jr.','Edgar Martinez','Ichiro Suzuki'),
  ('WI','Lambeau Field','Camp Randall Stadium','Arrowhead Stadium'),
  ('WI','Camp Randall Stadium','Lambeau Field','Kohl Center'),
  ('WI','Milwaukee Bucks','Detroit Pistons','Chicago Bulls'),
  ('WV','Gymnastics','Diving','Figure skating'),
  ('WV','Los Angeles Lakers','Philadelphia 76ers','New York Knicks'),
  ('WV','Marshall University','West Virginia State University','Fairmont State University'),
  ('WY','Rodeo','Horse racing','Stock car racing'),
  ('WY','Buffalo Bills','New York Jets','Cleveland Browns'),
  ('WY','Cowboys','Wranglers','Mustangs')

)
update public.questions q
  set options = q.options || jsonb_build_array(extra.d1, extra.d2)
from extra
where q.territory_id = extra.territory_id
  and q.correct_answer = extra.correct_answer
  and q.tier = 1
  and q.validation_status = 'starter_seed_v2'
  and jsonb_array_length(q.options) = 2;

do $$
begin
  if exists (
    select 1 from public.questions
    where active and format = 'multiple_choice' and jsonb_array_length(options) < 4
  ) then
    raise exception 'Every active multiple-choice question must offer four options';
  end if;
end;
$$;

-- 1c. One clock per format. Fifteen seconds reads a four-option question
-- comfortably and twenty-five covers typing a name on a phone; neither leaves
-- time to search for the answer.
create or replace function public.question_time_limit(p_format text)
returns integer
language sql
immutable
set search_path = pg_catalog
as $$
  select case when p_format = 'free_fill' then 25 else 15 end;
$$;
revoke all on function public.question_time_limit(text) from public, anon, authenticated;

-- 1d. Picker: unseen by this player for the whole season (was a 7-day
-- window), and unseen by anyone in the league first, so friends comparing
-- notes do not hand each other answers. The stored deadline carries a
-- 2-second grace for the round trip; the client is told the real one.
create or replace function public.pick_next_question(p_session_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
as $$
declare
  v_session public.game_sessions;
  v_question public.questions;
  v_attempt uuid;
  v_expires timestamptz;
  v_tier integer;
  v_sports text[];
  v_limit integer;
begin
  select gs.* into v_session from public.game_sessions gs where gs.id = p_session_id for update;
  if not found then raise exception 'Game session not found'; end if;

  select g.sports into v_sports
  from public.seasons s
  join public.groups g on g.id = s.group_id
  where s.id = v_session.season_id;

  select q.* into v_question
  from public.questions q
  where q.territory_id = v_session.territory_id
    and q.active
    and not exists (
      select 1
      from public.season_question_seen sqs
      where sqs.season_id = v_session.season_id
        and sqs.question_id = q.id
        and sqs.served_to = v_session.user_id
    )
  order by
    case when exists (
      select 1 from public.season_question_seen league
      where league.season_id = v_session.season_id and league.question_id = q.id
    ) then 1 else 0 end,
    case when q.sport = any(v_sports) then 0 else 1 end,
    abs(public.adaptive_tier(q.tier, q.attempt_count, q.correct_count) - v_session.tier),
    random()
  limit 1;

  -- Pool exhausted for this player. Fall back to the closest-tier,
  -- least-used question that this session has not already served, so a
  -- streak can never be handed the answer it just gave.
  if not found then
    select q.* into v_question
    from public.questions q
    where q.territory_id = v_session.territory_id and q.active
      and not exists (
        select 1 from public.question_attempts qa
        where qa.session_id = p_session_id and qa.question_id = q.id
      )
    order by
      abs(public.adaptive_tier(q.tier, q.attempt_count, q.correct_count) - v_session.tier),
      q.attempt_count asc,
      random()
    limit 1;
  end if;

  -- Last resort: the territory has fewer active questions than this streak needs
  -- answers. Repeating beats stranding the player mid-streak with an error that
  -- would roll back the answer they just got right.
  if not found then
    select q.* into v_question
    from public.questions q
    where q.territory_id = v_session.territory_id and q.active
    order by q.attempt_count asc, random()
    limit 1;
  end if;

  if not found then raise exception 'This state has no active questions'; end if;

  insert into public.season_question_seen(season_id, question_id, served_to, served_at)
  values (v_session.season_id, v_question.id, v_session.user_id, now())
  on conflict (season_id, question_id, served_to)
  do update set served_at = excluded.served_at;

  v_tier := public.adaptive_tier(v_question.tier, v_question.attempt_count, v_question.correct_count);
  v_limit := public.question_time_limit(v_question.format);
  v_expires := now() + make_interval(secs => v_limit);

  insert into public.question_attempts(session_id, question_id, user_id, expires_at, served_tier)
  values (p_session_id, v_question.id, v_session.user_id, v_expires + interval '2 seconds', v_tier)
  returning id into v_attempt;

  update public.game_sessions set current_attempt_id = v_attempt where id = p_session_id;

  return jsonb_build_object(
    'attempt_id', v_attempt,
    'text', v_question.question_text,
    'format', v_question.format,
    'options', public.shuffle_options(v_question.options, v_attempt),
    'tier', v_tier,
    'sport', v_question.sport,
    'link_type', v_question.link_type,
    'expires_at', v_expires,
    'time_limit', v_limit
  );
end;
$$;

create or replace function public.get_my_active_session(p_group_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
as $$
declare
  v_season uuid;
  v_session public.game_sessions;
  v_attempt public.question_attempts;
  v_question public.questions;
begin
  if not public.is_group_member(p_group_id, auth.uid()) then raise exception 'Group access denied'; end if;

  select id into v_season
  from public.seasons
  where group_id = p_group_id and status = 'active'
  order by created_at desc
  limit 1;
  if v_season is null then return null; end if;

  perform public.resolve_expired_sessions(v_season);

  select * into v_session
  from public.game_sessions
  where season_id = v_season and user_id = auth.uid() and status = 'active'
  order by created_at desc
  limit 1;
  if not found then return null; end if;

  select * into v_attempt from public.question_attempts where id = v_session.current_attempt_id and answered_at is null;
  if not found then return null; end if;

  select * into v_question from public.questions where id = v_attempt.question_id;

  return jsonb_build_object(
    'session_id', v_session.id,
    'action_type', v_session.action_type,
    'territory_id', v_session.territory_id,
    'required_correct', v_session.required_correct,
    'correct_count', v_session.correct_count,
    'question', jsonb_build_object(
      'attempt_id', v_attempt.id,
      'text', v_question.question_text,
      'format', v_question.format,
      'options', public.shuffle_options(v_question.options, v_attempt.id),
      'tier', coalesce(v_attempt.served_tier, public.adaptive_tier(v_question.tier, v_question.attempt_count, v_question.correct_count)),
      'sport', v_question.sport,
      'link_type', v_question.link_type,
      'expires_at', v_attempt.expires_at - interval '2 seconds',
      'time_limit', public.question_time_limit(v_question.format)
    )
  );
end;
$$;

-- 2a. Fast-forward moves scoring and the season end, so in a real league it
-- would let a commissioner end the season on demand.
create or replace function public.advance_group_day(p_group_id uuid, p_days integer DEFAULT 1)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_commish uuid;
  v_test boolean;
  v_season_id uuid;
  v_status text;
  v_scored date;
  v_advanced integer := 0;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;
  if p_days is null or p_days < 1 or p_days > 60 then
    raise exception 'Advance between 1 and 60 days';
  end if;
  select commissioner_id, test_mode into v_commish, v_test from public.groups where id = p_group_id;
  if v_commish is null then
    raise exception 'Group not found';
  end if;
  if v_commish <> v_uid then
    raise exception 'Only the commissioner can advance the day';
  end if;
  if not coalesce(v_test, false) then
    raise exception 'Fast-forward is only available in playtest leagues';
  end if;
  select id into v_season_id from public.seasons
    where group_id = p_group_id and status = 'active' limit 1;
  if v_season_id is null then
    raise exception 'No active season';
  end if;

  for i in 1..p_days loop
    select status, last_scored_on into v_status, v_scored
    from public.seasons where id = v_season_id;
    exit when v_status <> 'active';

    if v_scored >= public.group_local_date(p_group_id) then
      update public.groups set day_offset = day_offset + 1 where id = p_group_id;
    end if;

    perform public.advance_season(v_season_id);
    v_advanced := v_advanced + 1;
  end loop;

  return jsonb_build_object('ok', true, 'season_id', v_season_id, 'days_advanced', v_advanced);
end;
$$;

-- 2b. Report refunds are capped at three per rolling day.
create or replace function public.report_question(p_attempt_id uuid, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
as $$
declare
  c_quarantine_threshold constant integer := 3;
  v_attempt public.question_attempts;
  v_session public.game_sessions;
  v_reporters integer;
  v_refunds_today integer;
  v_refund boolean;
begin
  select * into v_attempt from public.question_attempts where id = p_attempt_id for update;
  if not found or v_attempt.user_id <> auth.uid() then raise exception 'Attempt not found'; end if;
  select * into v_session from public.game_sessions where id = v_attempt.session_id for update;
  if v_session.status <> 'active' then raise exception 'This session is already resolved'; end if;

  -- A report hands the move back, which made "report" a free skip button for
  -- any question a player did not know. The report itself is always kept;
  -- only the first three in a rolling day return the move.
  select count(*) into v_refunds_today
  from public.question_reports
  where reported_by = auth.uid() and created_at > now() - interval '24 hours';
  v_refund := v_refunds_today < 3;

  insert into public.question_reports(question_id, attempt_id, reported_by, reason)
  values (v_attempt.question_id, v_attempt.id, auth.uid(), left(coalesce(p_reason, 'Question reported'), 500))
  on conflict (question_id, reported_by) do nothing;

  select count(distinct reported_by) into v_reporters
  from public.question_reports
  where question_id = v_attempt.question_id;

  if v_reporters >= c_quarantine_threshold then
    update public.questions set active = false where id = v_attempt.question_id;
  end if;

  update public.question_attempts set answered_at = now(), answer_text = '[reported]' where id = v_attempt.id;
  update public.game_sessions set status = 'void' where id = v_session.id;

  -- Fortify spends a move too (finding 4), so it is refunded like the rest. The
  -- old `delete from fortify_log` branch is gone: since finding 8 the log row is
  -- written by the winning answer, so an active fortify session never has one.
  if v_refund and v_session.action_type in ('claim', 'attack', 'fortify') then
    update public.player_actions set actions_remaining = least(5, actions_remaining + 1), updated_at = now()
    where season_id = v_session.season_id and user_id = auth.uid();
  end if;

  return jsonb_build_object(
    'status', 'void',
    'message', case
      when not v_refund then 'Report filed. You have used today''s three refunds, so the move was not returned.'
      when v_reporters >= c_quarantine_threshold then 'Question quarantined and move refunded.'
      else 'Report filed and move refunded. Thanks.' end,
    'refunded', v_refund,
    'reports', v_reporters
  );
end;
$$;

-- 4. The sport-diversity bonus compared answer dates with the scoring date.
-- Scoring runs just after local midnight, so it only ever saw the first
-- minutes of the new day. It now counts answers since the previous scoring.
create or replace function public.advance_season(p_season_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
as $$
declare
  v_season public.seasons;
  v_group public.groups;
  v_member record;
  v_state_points integer;
  v_level_points integer;
  v_region_points integer;
  v_coast_points integer;
  v_sport_points integer;
  v_total integer;
  v_today date;
  v_day integer;
begin
  select * into v_season from public.seasons where id = p_season_id for update;
  if not found then
    return;
  end if;

  select * into v_group from public.groups where id = v_season.group_id;
  v_today := public.group_local_date(v_group.id);
  v_day := greatest(1, least(v_group.season_length, v_today - v_season.started_at::date + 1));

  perform public.resolve_expired_sessions(v_season.id);
  perform public.resolve_expired_attacks(v_season.id);

  update public.seasons set current_day = v_day where id = v_season.id and current_day is distinct from v_day;

  if v_season.last_scored_on < v_today then
    if v_day > greatest(1, v_group.season_length - 3) then
      update public.season_territories
        set hold_level = greatest(1, hold_level - 1), updated_at = now()
      where season_id = v_season.id and hold_level > 1 and contested = false;

      insert into public.activity_events(season_id, event_type, message)
      values (v_season.id, 'twilight_decay', 'Twilight phase: every fortified state lost one garrison level.');
    end if;

    for v_member in
      select user_id from public.group_members where group_id = v_season.group_id
    loop
      select count(*) into v_state_points
      from public.season_territories
      where season_id = v_season.id and owner_id = v_member.user_id;

      select count(*) into v_level_points
      from public.season_territories
      where season_id = v_season.id and owner_id = v_member.user_id and hold_level = 3;

      select count(*) * 5 into v_region_points
      from (
        select t.region
        from public.territories t
        join public.season_territories st on st.territory_id = t.id and st.season_id = v_season.id
        where st.owner_id = v_member.user_id
        group by t.region
        having count(*) = (
          select count(*)
          from public.territories t2
          join public.season_territories st2 on st2.territory_id = t2.id and st2.season_id = v_season.id
          where t2.region = t.region
        )
      ) full_regions;

      select case when
        exists (
          select 1 from public.season_territories
          where season_id = v_season.id and owner_id = v_member.user_id
            and territory_id = any(array['WA','OR','CA','AK','HI'])
        ) and exists (
          select 1 from public.season_territories
          where season_id = v_season.id and owner_id = v_member.user_id
            and territory_id = any(array['ME','NH','MA','RI','CT','NY','NJ','DE','MD','VA','NC','SC','GA','FL'])
        ) then 3 else 0 end into v_coast_points;

      select case when count(distinct q.sport) >= 3 then 2 else 0 end into v_sport_points
      from public.question_attempts qa
      join public.questions q on q.id = qa.question_id
      join public.game_sessions gs on gs.id = qa.session_id
      where gs.season_id = v_season.id
        and qa.user_id = v_member.user_id
        and qa.is_correct = true
        and qa.answered_at > coalesce((
          select max(dse.created_at) from public.daily_score_events dse
          where dse.season_id = v_season.id and dse.user_id = v_member.user_id
        ), v_season.started_at);

      v_total := coalesce(v_state_points, 0)
        + coalesce(v_level_points, 0)
        + coalesce(v_region_points, 0)
        + coalesce(v_coast_points, 0)
        + coalesce(v_sport_points, 0);

      insert into public.daily_score_events(season_id, user_id, scored_on, points)
      values (v_season.id, v_member.user_id, v_today, v_total)
      on conflict do nothing;

      if found then
        update public.player_actions
          set cumulative_score = cumulative_score + v_total, updated_at = now()
        where season_id = v_season.id and user_id = v_member.user_id;
      end if;
    end loop;

    update public.seasons set last_scored_on = v_today, current_day = v_day where id = v_season.id;
  end if;

  if v_season.ends_at <= now() + make_interval(days => coalesce(v_group.day_offset, 0)) then
    insert into public.season_recaps(season_id, recap)
    select v_season.id, jsonb_build_object(
      'winner', (
        select jsonb_build_object('user_id', pa.user_id, 'display_name', p.display_name, 'score', pa.cumulative_score)
        from public.player_actions pa
        join public.profiles p on p.id = pa.user_id
        where pa.season_id = v_season.id
        order by pa.cumulative_score desc
        limit 1
      ),
      'most_states', (
        select jsonb_build_object('user_id', st.owner_id, 'display_name', p.display_name, 'states', count(*))
        from public.season_territories st
        join public.profiles p on p.id = st.owner_id
        where st.season_id = v_season.id and st.owner_id is not null
        group by st.owner_id, p.display_name
        order by count(*) desc
        limit 1
      ),
      'ended_at', now()
    )
    on conflict (season_id) do nothing;

    update public.seasons set status = 'ended', current_day = v_group.season_length where id = v_season.id;
    update public.groups set status = 'ended' where id = v_season.group_id;
    insert into public.activity_events(season_id, event_type, message)
    values (v_season.id, 'season_ended', 'The season ended. Final scores are locked.');
  end if;
end;
$$;

-- 3. Lazy day boundary, plus the recap and league settings the client needs
-- for the season-over screen.
create or replace function public.group_snapshot(p_group_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
as $$
declare
  v_group public.groups; v_season public.seasons; v_members jsonb; v_territories jsonb:='[]'::jsonb; v_attacks jsonb:='[]'::jsonb;
  v_scores jsonb:='[]'::jsonb; v_activity jsonb:='[]'::jsonb; v_actions integer:=0; v_turn_name text; v_recap jsonb;
begin
  if not public.is_group_member(p_group_id,auth.uid()) then raise exception 'Group access denied'; end if;
  select * into v_group from public.groups where id=p_group_id;
  select * into v_season from public.seasons where group_id=p_group_id order by created_at desc limit 1;
  select coalesce(jsonb_agg(jsonb_build_object('user_id',gm.user_id,'display_name',p.display_name,'color_index',gm.color_index,'home_state',gm.home_state,'home_completed',gm.home_completed) order by gm.color_index),'[]'::jsonb)
    into v_members from public.group_members gm join public.profiles p on p.id=gm.user_id where gm.group_id=p_group_id;
  -- Self-healing day boundary: the cron tick is a backstop, not the only thing
  -- that scores a day or ends a season. The check is two comparisons, so the
  -- 20-second poll only pays for advance_season when a day has actually turned.
  if v_season.id is not null and v_season.status = 'active' and (
    v_season.last_scored_on < public.group_local_date(p_group_id)
    or v_season.ends_at <= now() + make_interval(days => coalesce(v_group.day_offset, 0))
  ) then
    perform public.advance_season(v_season.id);
    select * into v_group from public.groups where id=p_group_id;
    select * into v_season from public.seasons where id=v_season.id;
  end if;
  if v_season.id is not null then
    select recap into v_recap from public.season_recaps where season_id=v_season.id;
    perform public.resolve_expired_sessions(v_season.id); perform public.resolve_expired_attacks(v_season.id); if v_season.status='active' then v_actions:=public.refresh_player_actions(v_season.id,auth.uid()); end if;
    select display_name into v_turn_name from public.profiles where id=v_season.current_turn_user_id;
    select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,'region',t.region,'adjacent',t.adjacent,'owner_id',st.owner_id,'hold_level',st.hold_level,'contested',st.contested) order by t.name),'[]'::jsonb)
      into v_territories from public.territories t join public.season_territories st on st.territory_id=t.id where st.season_id=v_season.id;
    select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'territory_id',a.territory_id,'attacker_id',a.attacker_id,'defender_id',a.defender_id,'status',a.status,'defense_deadline',a.defense_deadline,'tier',a.tier) order by a.created_at desc),'[]'::jsonb)
      into v_attacks from public.attacks a where a.season_id=v_season.id and a.status='contested';
    select coalesce(jsonb_agg(jsonb_build_object('user_id',gm.user_id,'display_name',p.display_name,'color_index',gm.color_index,'cumulative_score',coalesce(pa.cumulative_score,0),'state_count',(select count(*) from public.season_territories st where st.season_id=v_season.id and st.owner_id=gm.user_id)) order by coalesce(pa.cumulative_score,0) desc,p.display_name),'[]'::jsonb)
      into v_scores from public.group_members gm join public.profiles p on p.id=gm.user_id left join public.player_actions pa on pa.season_id=v_season.id and pa.user_id=gm.user_id where gm.group_id=p_group_id;
    select coalesce(jsonb_agg(event order by event.created_at desc),'[]'::jsonb) into v_activity from (select id,message,created_at,territory_id from public.activity_events where season_id=v_season.id order by created_at desc limit 30) event;
  end if;
  return jsonb_build_object('current_user_id',auth.uid(),'group',jsonb_build_object('id',v_group.id,'name',v_group.name,'commissioner_id',v_group.commissioner_id,'invite_code',v_group.invite_code,'sports',v_group.sports,'status',v_group.status,'test_mode',v_group.test_mode,'opening_mode',v_group.opening_mode,'difficulty',v_group.difficulty,'board_scope',v_group.board_scope,'season_length',v_group.season_length,'timezone',v_group.timezone),
    'season',case when v_season.id is null then null else jsonb_build_object('id',v_season.id,'status',v_season.status,'started_at',v_season.started_at,'ends_at',v_season.ends_at,'current_day',v_season.current_day,'current_turn_user_id',v_season.current_turn_user_id,'current_turn_name',v_turn_name,'turn_number',v_season.turn_number,'turn_started_at',v_season.turn_started_at,'recap',v_recap) end,
    'members',v_members,'territories',v_territories,'attacks',v_attacks,'scores',v_scores,'activity',v_activity,'actions_remaining',v_actions,
    'is_my_turn',case when not coalesce(v_group.test_mode,false) then true else v_season.current_turn_user_id=auth.uid() end);
end;
$$;

-- 5. Rematch: reopen a finished league as a lobby. Members and home states
-- carry over (anyone may change theirs), new players can join by invite, and
-- start_season then creates the next season as usual.
create or replace function public.reopen_league(p_group_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_group public.groups;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into v_group from public.groups where id = p_group_id for update;
  if not found then raise exception 'Group not found'; end if;
  if v_group.commissioner_id <> auth.uid() then raise exception 'Only the commissioner can start a new season'; end if;
  if v_group.status <> 'ended' then raise exception 'The current season has not ended'; end if;

  update public.groups set status = 'lobby', day_offset = 0 where id = p_group_id;
  update public.group_members set home_completed = false where group_id = p_group_id;
end;
$$;
revoke all on function public.reopen_league(uuid) from public, anon;
grant execute on function public.reopen_league(uuid) to authenticated, service_role;
