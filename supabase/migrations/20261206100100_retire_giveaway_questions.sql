-- Playtest finding: some multiple-choice questions name their own answer.
-- "Which NBA team plays its home games in Oklahoma City?" lists
-- "Oklahoma City Thunder" beside three teams from other cities.
--
-- Rule: retire a multiple-choice question when a distinctive word of the
-- correct answer appears in the question text and in no other option.
-- Generic words (arena, university, ...) do not count as distinctive.
-- Questions are deactivated, not deleted, so attempt history stays intact and
-- a rewritten version can be reactivated later.
with words as (
  select q.id, q.question_text, q.options, lower(word) as word
  from public.questions q,
       regexp_split_to_table(q.correct_answer, '[^A-Za-z]+') as word
  where q.active
    and q.format = 'multiple_choice'
    and length(word) >= 4
    and lower(word) not in ('arena', 'stadium', 'field', 'park', 'center', 'university', 'college', 'state', 'city', 'team', 'bowl', 'north', 'south', 'east', 'west', 'saint')
), giveaways as (
  select distinct w.id
  from words w
  where w.question_text ~* ('\m' || w.word || '\M')
    and (
      select count(*) from jsonb_array_elements_text(w.options) as o
      where o ~* ('\m' || w.word || '\M')
    ) = 1
)
update public.questions q
set active = false
from giveaways g
where q.id = g.id;
