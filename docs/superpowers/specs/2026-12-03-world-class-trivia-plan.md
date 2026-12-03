# Territory: plan for a world-class sports trivia game

Date: 2026-12-03. Status: proposal for owner review. Scope: product plan
covering roadmap Phases 3 to 5 and beyond. Each phase below still gets its own
spec before build, per the repo's brainstorm → spec → plan flow.

## 1. Verdict on the repo today

The engine is ahead of the game. The trivia is behind both.

**What is strong.** Server-authoritative Postgres engine with answers never
exposed to the browser, RLS, a three-layer test suite gated in CI, realtime
map, hold levels, fortify, adjacency, region and coast-to-coast bonuses,
underdog discount, twilight decay, question reporting with quarantine, PWA
shell, push for defense alerts. This is a sound base and none of it needs a
rewrite.

**What is weak, in order of how much it limits the game.**

1. **Nobody has played it for real.** Production is still on the pre-Phase-1
   schema with 20+ migrations staged and no Vercel deployment. The only
   playtest is one person driving two browser windows. Every design opinion
   in this document, including mine, is unvalidated until a real league
   finishes a real season.
2. **The question bank cannot survive one season.** 550 questions, 11 per
   state. A four-player, 30-day league spends roughly 360 actions and serves
   around 650 questions, concentrated on a handful of contested border
   states. A hot state burns its 11 questions in a few days. The no-repeat
   window is per player and only 7 days, so friends see (and group-text) the
   same questions.
3. **The sport filter is cosmetic.** There are 81 NFL questions for 50
   states and 28 NHL questions in total. A league that picks "NFL only" gets
   one or two NFL questions per state and then falls through to whatever is
   left. The largest single bucket is "OTH" (118), ahead of every named
   league.
4. **The questions are not hard, and one tier is a coin flip.** All 150
   tier-1 questions are two-option multiple choice: 50% by guessing. Tier 3
   is recall of famous names (Steve Nash, Bo Jackson). A real sports fan
   will run the table, which means the map is decided by who logs in most,
   not who knows most.
5. **Timers invite Googling.** 30 seconds for multiple choice and 45 for
   free-fill is enough to search every answer on the same phone.
6. **Knowledge is not yet strategy.** Trivia replaces Risk's dice, but the
   player makes no trivia decision: no choice of category, no read on an
   opponent's weak sport, no wager. Attacker and defender never face the
   same question, so there is no head-to-head moment.
7. **The social layer is thin.** Plain activity feed, push for defense only,
   no recap, no awards, no league history, email-and-password signup plus a
   typed eight-character code to join.

## 2. What "world-class" means here

Three tests. Every phase below serves at least one.

- **The nerd test.** The friend who knows the most about sports should feel
  challenged, and should win more often than the friend who merely plays the
  most. Questions must have range: a casual fan gets the easy tier right
  about 85% of the time, and the hardest tier stumps the group expert three
  times out of four.
- **The Risk test.** What you know and what your friends do not know should
  shape the map. "Dave is hopeless at hockey, so I am coming through
  Minnesota" is the sentence this game exists to produce.
- **The group-chat test.** The game should generate things friends talk
  about without being asked: a steal, a choke, a streak, a season trophy.

One principle underneath all three: **the question is the product.** A
beautiful map with mediocre questions is a mediocre game. A plain map with
questions people argue about afterward is a great one.

## 3. Phase 0: put it in front of friends

Goal: one real league of four to six people completes one 10 to 14 day
season on the current build.

- Owner actions already documented in `docs/HANDOFF.md`: GitHub secrets, run
  the migration deploy, connect Vercel, set auth URLs, VAPID keys.
- Add minimal instrumentation before the season starts: per-question
  attempts and correctness are already stored; add answer latency, session
  abandonment, and daily active players per league. A simple SQL view is
  enough.
- Run the two-phone realtime check that is still open in the backlog.
- Collect three things at the end: who quit and on which day, which
  questions were reported or mocked, and what people said in the group chat.

Exit: a finished season and a written list of what players complained
about. If the complaints contradict this plan, the plan changes.

This phase is small and I would not start Phase 1 build work before it is
running. Content design (section 4) can proceed in parallel because the bank
problem is arithmetic, not opinion.

## 4. Phase 1: the trivia engine

This is the largest and most important phase.

### 4.1 Loosen the tie between question and state

Today every question belongs to exactly one state. That is the game's charm
and its ceiling: Wyoming, Vermont and the Dakotas cannot supply 150 good
questions each, and forcing them to produces obscure filler.

Proposal: a question carries **tags**, and a state draws from a weighted
blend.

- Tags: sport, era (decade), type (player, team, game or moment, record or
  stat, draft and trades, venue, rules), zero or more linked states, and a
  difficulty rating.
- When a state is in play, the pool is roughly half state-linked, a quarter
  region-linked, a quarter national, with the split relaxing automatically
  for thin states.
- State-linked questions keep the local flavor and give a genuine home-field
  edge to the player who actually follows that state's teams.

### 4.2 Volume and coverage targets

| Measure | Today | Launch target | One year |
| --- | --- | --- | --- |
| Active questions | 550 | 5,000 | 15,000+ |
| Per named sport (NFL, NBA, MLB, NHL, CFB, CBB) | 28 to 116 | 600+ each | 2,000+ each |
| Difficulty tiers | 3 | 5 | 5 |
| Formats | 2 | 4 | 7+ |
| Repeat within a league season | likely | never | never |

The no-repeat rule becomes league-wide per season, not per player per week.
The sport filter becomes a hard filter once each sport has the depth to
support it.

### 4.3 Formats that reward knowing, not recognizing

Launch set:

- **Four-option multiple choice** with plausible distractors (same era, same
  position, same division). Retire two-option questions entirely.
- **Free-fill** with alias lists (already supported).
- **Closest number.** "How many career rushing yards did Barry Sanders
  finish with?" Scored by distance. Never ties, hard to guess, and perfect
  for head-to-head duels.
- **Put in order.** Rank four players by career home runs, four Super Bowls
  by year. Partial credit possible.

Later set (Phase 4): progressive clues ("Who am I?", fewer clues used means
a bigger reward), career path ("Seattle → Cincinnati → Seattle → Chicago"),
name-as-many-as-you-can against a clock, odd one out, stat-line
recognition.

Avoid for now: player photos, team logos, broadcast clips. Facts are free
to use; imagery and marks are licensing questions that should wait until
there is a reason to pay for the answer.

### 4.4 Difficulty that is measured, not guessed

- Move from three authored tiers to five, and treat the authored tier as a
  starting estimate only.
- Give every question a rating that updates with each answer (an Elo-style
  update is enough; the existing `adaptive_tier` with `attempt_count` and
  `correct_count` is the seed of this).
- Give every player a rating per sport. This powers matchmaking of question
  to player, and it is the data behind the scouting feature in Phase 2.
- Target accuracy by tier: 85%, 65%, 45%, 25%, 10%. A question that drifts
  far from its tier is re-tiered automatically; one that everyone or no one
  gets right is flagged for review.

### 4.5 Content pipeline

The earlier roadmap says "AI-generated (Claude API)". I agree with the tool
and disagree with the framing. A model asked to write sports trivia from
memory will produce confident errors, and one wrong answer in a friends'
league costs more trust than fifty good questions earn. The pipeline should
be **data first, model second**:

1. **Fact seeds from structured sources.** Open datasets where they exist
   (Wikidata, the Lahman baseball database, nflverse, similar) and cited
   reference pages elsewhere. Check each source's terms before ingesting;
   some well-known stats sites prohibit scraping.
2. **Draft.** The model writes the question, the answer, aliases, and
   distractors from the seed, and proposes tags and a tier.
3. **Verify independently.** A second pass, without the draft's reasoning,
   answers the question from the source and must match. It also asks: is
   there another defensible answer? Does this fact have an expiry (active
   records, "most recent", current team)? Time-sensitive questions get an
   `as_of` date and a review-by date, or are rewritten to be permanent
   ("as of the end of the 2025 season").
4. **Deduplicate** by answer and by meaning, so one state or one league
   season never leans on the same fact twice.
5. **Human review.** A small reviewer screen (the missing queue noted in the
   backlog) for sampling new batches and handling player reports. The owner
   and one or two trusted friends are enough at this scale.
6. **Shadow calibration.** New questions enter at low weight until they have
   enough answers to trust their rating.

Schema work: multi-tag and multi-state links, rating fields, `as_of` and
`review_by`, source citation required (the `source_url` column exists and is
empty), format-specific answer payloads for numeric and ordering questions.

### 4.6 Fair play

A friends' game cannot and should not police cheating heavily, but the
design should make looking things up not worth it.

- Shorter clocks: about 12 seconds for multiple choice, 20 for free-fill and
  ordering.
- Speed as a tiebreaker in duels.
- Formats that do not search well: closest number, ordering, progressive
  clues.
- A visible "left the app" marker on an answer, shown to the league rather
  than punished. Social pressure does the rest.

Exit for Phase 1: 5,000 verified questions live, report rate under 0.5% of
serves, measured accuracy within ten points of target on each tier, zero
repeats in a test season.

## 5. Phase 2: make knowledge the strategy

### 5.1 Duels

Replace "attacker answers a streak, defender later answers one unrelated
question" with a duel on the **same questions**.

- An attack is best of three. The attacker plays immediately; the defender
  gets the same three within the defense window.
- Most correct wins; speed breaks ties; a closest-number question guarantees
  a decisive result when needed.
- Hold level and fortification convert into defender advantages (an extra
  second, a free miss, a fourth question) rather than more questions for the
  attacker to grind through.

This fixes the action asymmetry the August playtest found, and it creates
the head-to-head result card people will screenshot.

### 5.2 Category choice and scouting

- Before attacking, the attacker picks from three offered categories (sport
  plus era, for example "NHL, 1990s").
- The defender of a fortified state picks one of the three questions'
  categories: home-field advantage.
- Each player has a public scouting card showing accuracy by sport, built
  from the per-sport ratings in 4.4.

This is the piece that turns trivia into Risk. Dice are replaced not by
random questions but by a matchup you chose.

### 5.3 Risk and reward

- **Go for it.** Opt into a harder tier for a bigger prize: capture at hold
  level 2, or keep the action on a win.
- **Power plays.** A very small set (three or four) earned by streaks or
  region control, never bought: swap the category, scout the first question,
  double down. Risk's cards, kept minimal so the game stays about knowing
  things.
- **Shorter default seasons.** 10 to 14 days. Async games die of length;
  a rematch is better than a long tail.

Things to test before committing: whether duels slow the game down too much
when a defender is slow to respond (the timeout rules already exist and
should carry over), and whether category choice lets one-sport specialists
dominate. If it does, limit how often a category can be repeated per day.

## 6. Phase 3: friends, rituals, and getting in the door

- **Frictionless join.** A tappable invite link that lands in the league,
  with magic-link or Apple and Google sign-in. Typing an email, a password,
  and an eight-character code on a phone will lose invitees.
- **Notifications that matter.** Your turn or your moves are back, you are
  under attack (exists), you lost or held a state, and a daily league recap.
  Note that web push on iPhone only works once the app is added to the home
  screen; onboarding has to walk people through that.
- **A feed worth reading.** Duel result cards with the question shown after
  both sides have played, reactions, short taunts.
- **Season awards.** Champion plus knowledge awards generated from the data:
  Hockey Guru, Biggest Steal, Iron Curtain, Biggest Choke.
- **League history.** Trophy case, all-time head-to-head records, one-tap
  rematch with the same group.
- **Shareable cards** for steals and season results, sized for a group chat.

## 7. Phase 4: depth

- The later question formats from 4.3.
- **Daily Gauntlet.** The same five questions for everyone in the league
  each day, with a small in-game reward. This gives players something to do
  when they are out of moves, a reason to open the app daily, and a fair
  solo mode that does not need bots.
- **Live finale.** An optional synchronous last night of the season where
  duels resolve in real time.
- **Theme packs and seasonal content**: playoffs, draft, March Madness,
  questions about last week's games.
- **More maps** only after the US map is clearly working: conference maps,
  a world map for soccer.

## 8. Phase 5: platform and scale

- Stay a PWA through the friends beta. Wrap it for the app stores once a
  league has renewed for a second season, mainly for reliable push and
  discoverability.
- Public or matched leagues only after private leagues retain. They bring
  moderation and real anti-cheat costs.
- If the game is ever monetized: cosmetics and themed packs, never anything
  that affects who wins. Get a legal read on team and league names before
  charging money.

## 9. How we will know it is working

| Signal | Target |
| --- | --- |
| Season completion: share of players active in the final two days | 70%+ |
| Leagues that start a second season | 50%+ |
| Invite tap to first question answered | under 60 seconds |
| Question report rate | under 0.5% of serves |
| Tier accuracy | within 10 points of 85 / 65 / 45 / 25 / 10 |
| Repeats within a league season | 0 |
| Win rate correlates with accuracy more than with action count | yes |

The last row is the nerd test, measured.

## 10. Riskiest assumptions and the cheapest tests

| Assumption | Cheapest test |
| --- | --- |
| The async territory loop holds a friend group for two weeks | Phase 0. Nothing else substitutes. |
| A grounded pipeline can produce hard, correct, unambiguous questions at volume | Generate 200 for one sport, have two knowledgeable friends grade them blind for accuracy and fun before building the full pipeline |
| Loosening the state link does not kill the "home territory" feel | Run one season with blended pools and ask |
| Same-question duels are more fun than streaks and do not stall | Prototype behind a league setting; compare completion |
| Shorter clocks feel tense rather than unfair | Try 12 and 20 seconds in the Phase 0 league's second week |

## 11. Decisions for the owner

1. **Deploy first, or build the trivia engine first?** Recommendation:
   deploy now and run Phase 0 while Phase 1 is specified.
2. **Loosen the one-state-per-question rule?** Recommendation: yes, blended
   pools. This is the biggest design change in the plan.
3. **Replace streak attacks with same-question duels?** Recommendation: yes,
   after Phase 1, behind a league setting at first.
4. **Who reviews questions?** Recommendation: the owner plus one or two
   friends through a small review screen. Someone has to own accuracy.

## 12. Set aside on purpose

Bots (already removed, correctly), public matchmaking, native apps before
retention is proven, photo and logo questions, non-US maps, monetization,
alliances and formal diplomacy. All are reasonable later; none helps pass
the three tests in section 2 sooner than the work above.
