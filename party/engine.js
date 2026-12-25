// Territory: Trivia Night — rules engine.
// Risk-style conquest of the 50 states where every battle round is a sports
// trivia face-off. Pure state transitions: no DOM, JSON-serialisable state,
// seeded randomness so a saved game resumes exactly.

// Two-player games start with 25 states each, so their targets sit higher.
export const MODES = {
  quick: { label: "Quick", targets: { 2: 33, 3: 26, 4: 22, 5: 20, 6: 19 } },
  classic: { label: "Classic", targets: { 2: 43, 3: 40, 4: 38, 5: 36, 6: 35 } },
  domination: { label: "Domination", targets: { 2: 50, 3: 50, 4: 50, 5: 50, 6: 50 } },
};

export function targetFor(mode, playerCount) {
  return MODES[mode].targets[playerCount];
}

export const REGION_BONUS = {
  Pacific: 5, Mountain: 6, Southwest: 4, Plains: 7, Midwest: 5, South: 6, Southeast: 6, Northeast: 9,
};

export const CATEGORIES = {
  football: { label: "Football", sports: ["NFL", "CFB"] },
  basketball: { label: "Basketball", sports: ["NBA", "CBB"] },
  baseball: { label: "Baseball", sports: ["MLB"] },
  hockey: { label: "Hockey", sports: ["NHL"] },
  soccer: { label: "Soccer", sports: ["SOC"] },
  more: { label: "Olympics and more", sports: ["OTH"] },
};

export const CARD_TYPES = ["football", "basketball", "baseball"];
const TRADE_VALUES = [4, 6, 8, 10];
const SEAT2 = 12;
const START_BONUS = { 2: 22, 3: 16, 4: 12, 5: 9, 6: 7 };
export const BATTLES_PER_TURN = 3;
export const MAX_BATTLES_PER_TURN = 5;

export const ANSWER_MS = 20000;

export const BOT_SKILL = {
  rookie: { label: "Rookie", acc: [0.8, 0.62, 0.42], speed: [6000, 14000], margin: 0 },
  pro: { label: "Pro", acc: [0.86, 0.68, 0.48], speed: [4000, 10000], margin: 0 },
  legend: { label: "Legend", acc: [0.92, 0.78, 0.6], speed: [3000, 8000], margin: 1 },
};

const SPORT_TO_CATEGORY = {};
for (const [key, cat] of Object.entries(CATEGORIES)) for (const s of cat.sports) SPORT_TO_CATEGORY[s] = key;

// ---------------------------------------------------------------- randomness

export function rand(g) {
  let t = (g.rng = (g.rng + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pickOne = (g, list) => list[Math.floor(rand(g) * list.length)];
function shuffle(g, list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand(g) * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// ---------------------------------------------------------------- helpers

export const current = (g) => g.players[g.cur];
export const ownedBy = (g, pid) => Object.keys(g.owner).filter((id) => g.owner[id] === pid);
export const isBot = (g, pid) => Boolean(g.players[pid]?.bot);
const enemyNeighbors = (g, board, id) => board.states[id].adj.filter((n) => g.owner[n] !== g.owner[id]);

function log(g, text, kind = "info") {
  g.log.unshift({ n: g.logSeq = (g.logSeq || 0) + 1, round: g.round, text, kind });
  g.log.length = Math.min(g.log.length, 60);
}

export function regionsHeld(g, board, pid) {
  return Object.entries(board.regions)
    .filter(([, ids]) => ids.every((id) => g.owner[id] === pid))
    .map(([name]) => name);
}

export function reinforcementsFor(g, board, pid) {
  const base = Math.max(3, Math.floor(ownedBy(g, pid).length / 3));
  const bonus = regionsHeld(g, board, pid).reduce((sum, r) => sum + REGION_BONUS[r], 0);
  return { base, bonus, total: base + bonus };
}

export function armiesOf(g, pid) {
  return ownedBy(g, pid).reduce((sum, id) => sum + g.armies[id], 0);
}

// ---------------------------------------------------------------- setup

export function newGame({ board, players, mode = "quick", sports = Object.keys(CATEGORIES), seed = Date.now() }) {
  if (players.length < 2 || players.length > 6) throw new Error("Territory needs 2 to 6 players");
  const g = {
    v: 1,
    rng: seed >>> 0,
    mode,
    target: targetFor(mode, players.length),
    sports,
    players: players.map((p, i) => ({
      id: i,
      name: p.name,
      color: p.color,
      bot: p.bot || null,
      alive: true,
      cards: [],
      streak: 0,
      stats: { asked: 0, right: 0, battlesWon: 0, battlesLost: 0, taken: 0 },
    })),
    owner: {},
    armies: {},
    round: 1,
    cur: 0,
    phase: "draft",
    reinf: 0,
    draft: null,
    placed: [],
    conquered: false,
    trades: 0,
    battlesLeft: BATTLES_PER_TURN,
    battlesFought: 0,
    seen: [],
    log: [],
    battle: null,
    move: null,
    winner: null,
  };

  const ids = shuffle(g, Object.keys(board.states));
  ids.forEach((id, i) => {
    g.owner[id] = i % players.length;
    g.armies[id] = 1;
  });
  for (const p of g.players) {
    // Later seats get extra starting armies to offset moving after the leader.
    const extra = START_BONUS[players.length] + (players.length === 2 ? SEAT2 * p.id : Math.floor((p.id * (players.length === 4 ? 4 : 6)) / (players.length - 1)));
    const mine = ownedBy(g, p.id);
    for (let k = 0; k < extra; k++) {
      const border = mine.filter((id) => enemyNeighbors(g, board, id).length);
      g.armies[pickOne(g, border.length && rand(g) < 0.75 ? border : mine)] += 1;
    }
  }
  log(g, "The map is dealt. Every border is a front.");
  startTurn(g, board);
  return g;
}

// ---------------------------------------------------------------- questions

export function questionCategory(sport) {
  return SPORT_TO_CATEGORY[sport] || "more";
}

// `unseen` questions are ones no person reads (bot against bot), so they must
// not use up the pool people draw from.
export function pickQuestion(g, bank, { state = null, difficulty = 2, unseen = false } = {}) {
  const enabled = new Set(g.sports);
  const usable = bank.filter((q) => enabled.has(questionCategory(q.s)));
  const pool0 = usable.length ? usable : bank;
  let seen = new Set(g.seen);
  let pick = null;

  if (state) {
    const local = pool0.filter((q) => q.st === state && !seen.has(q.id));
    if (local.length && rand(g) < 0.55) pick = pickOne(g, local);
  }
  if (!pick) {
    let pool = pool0.filter((q) => !seen.has(q.id));
    if (pool.length < 8) {
      // Nearly out: bring back the older half, never the recent questions.
      const ids = new Set(pool0.map((q) => q.id));
      const used = g.seen.filter((id) => ids.has(id));
      const back = new Set(used.slice(0, Math.ceil(used.length / 2)));
      g.seen = g.seen.filter((id) => !back.has(id));
      seen = new Set(g.seen);
      pool = pool0.filter((q) => !seen.has(q.id));
    }
    const exact = pool.filter((q) => q.d === difficulty);
    pick = pickOne(g, exact.length ? exact : pool);
  }
  if (!unseen) g.seen.push(pick.id);
  const opts = shuffle(g, [pick.a, ...pick.w]);
  return { id: pick.id, s: pick.s, d: pick.d, st: pick.st || null, text: pick.q, opts, ans: opts.indexOf(pick.a) };
}

export function battleDifficulty(g, defenders) {
  if (defenders >= 8) return 3;
  if (defenders >= 4) return rand(g) < 0.7 ? 2 : 3;
  return rand(g) < 0.5 ? 1 : 2;
}

export function botAnswer(g, skill, question) {
  const s = BOT_SKILL[skill] || BOT_SKILL.pro;
  const correct = rand(g) < s.acc[question.d - 1];
  const wrong = question.opts.map((_, i) => i).filter((i) => i !== question.ans);
  const choice = correct ? question.ans : pickOne(g, wrong);
  const ms = Math.round(s.speed[0] + rand(g) * (s.speed[1] - s.speed[0]));
  return { choice, ms, correct };
}

function record(g, pid, correct) {
  const st = g.players[pid].stats;
  st.asked += 1;
  if (correct) st.right += 1;
}

// ---------------------------------------------------------------- turn flow

function startTurn(g, board) {
  const p = current(g);
  g.phase = "draft";
  g.conquered = false;
  g.placed = [];
  g.battle = null;
  g.move = null;
  g.battlesLeft = BATTLES_PER_TURN;
  g.battlesFought = 0;
  const r = reinforcementsFor(g, board, p.id);
  g.reinf = r.total;
  g.draft = { base: r.base, regionBonus: r.bonus, cards: 0, pick: 0, q: null, answer: null };
  while (p.cards.length >= 5) tradeCards(g);
  log(g, `${p.name}'s turn: ${r.total} armies to draft${r.bonus ? ` (+${r.bonus} region bonus)` : ""}.`, "turn");
}

export function startDraftPick(g, bank) {
  if (g.phase !== "draft" || g.draft.q || g.draft.answer) return g.draft.q;
  g.draft.q = pickQuestion(g, bank, { difficulty: rand(g) < 0.5 ? 2 : 3, unseen: isBot(g, g.cur) });
  return g.draft.q;
}

export function draftPickBonus(streak) {
  return 2 + Math.min(streak, 2);
}

export function answerDraftPick(g, choice, ms = 0) {
  const d = g.draft;
  if (!d.q || d.answer) return;
  const p = current(g);
  const correct = choice === d.q.ans;
  record(g, p.id, correct);
  if (correct) {
    d.pick = draftPickBonus(p.streak);
    p.streak += 1;
    g.reinf += d.pick;
    log(g, `${p.name} nailed the draft pick: +${d.pick} armies.`, "good");
  } else {
    p.streak = 0;
    log(g, `${p.name} whiffed the draft pick.`, "bad");
  }
  d.answer = { choice, ms, correct };
}

export function cardSet(cards) {
  for (const t of CARD_TYPES) {
    const idx = cards.map((c, i) => (c === t ? i : -1)).filter((i) => i >= 0);
    if (idx.length >= 3) return idx.slice(0, 3);
  }
  const each = CARD_TYPES.map((t) => cards.indexOf(t));
  return each.every((i) => i >= 0) ? each : null;
}

export function nextTradeValue(g) {
  return TRADE_VALUES[Math.min(g.trades, TRADE_VALUES.length - 1)];
}

export function tradeCards(g) {
  const p = current(g);
  const set = cardSet(p.cards);
  if (g.phase !== "draft" || !set) return 0;
  const value = nextTradeValue(g);
  p.cards = p.cards.filter((_, i) => !set.includes(i));
  g.trades += 1;
  g.reinf += value;
  g.draft.cards += value;
  log(g, `${p.name} cashed in trophies for ${value} armies.`, "good");
  return value;
}

export function place(g, id, n = 1) {
  if (g.phase !== "draft" || g.owner[id] !== g.cur) return 0;
  const k = Math.max(0, Math.min(n, g.reinf));
  if (!k) return 0;
  g.armies[id] += k;
  g.reinf -= k;
  g.placed.push([id, k]);
  return k;
}

export function undoPlace(g) {
  const last = g.placed.pop();
  if (!last || g.phase !== "draft") return;
  g.armies[last[0]] -= last[1];
  g.reinf += last[1];
}

export function finishDraft(g) {
  if (g.phase !== "draft" || g.reinf > 0) return false;
  g.phase = "attack";
  return true;
}

// ---------------------------------------------------------------- battles

export function canAttackFrom(g, board, id) {
  return g.phase === "attack" && g.battlesLeft > 0 && g.owner[id] === g.cur && g.armies[id] >= 2 && enemyNeighbors(g, board, id).length > 0;
}

export function attackTargets(g, board, id) {
  return canAttackFrom(g, board, id) ? enemyNeighbors(g, board, id) : [];
}

export function startBattle(g, board, bank, from, to) {
  if (g.battle || !attackTargets(g, board, from).includes(to)) return null;
  g.battlesLeft -= 1;
  g.battlesFought += 1;
  g.battle = { from, to, att: g.cur, def: g.owner[to], round: 0, q: null, a: null, d: null, last: null, seen: false, over: null };
  log(g, `${current(g).name} attacks ${board.states[to].name} from ${board.states[from].name}.`, "battle");
  nextQuestion(g, board, bank);
  return g.battle;
}

export function nextQuestion(g, board, bank) {
  const b = g.battle;
  if (!b || b.over || b.q) return null;
  b.last = null;
  b.seen = false;
  b.round += 1;
  b.q = pickQuestion(g, bank, { state: b.to, difficulty: battleDifficulty(g, g.armies[b.to]), unseen: isBot(g, b.att) && isBot(g, b.def) });
  b.a = isBot(g, b.att) ? botAnswer(g, g.players[b.att].bot, b.q) : null;
  b.d = isBot(g, b.def) ? botAnswer(g, g.players[b.def].bot, b.q) : null;
  const q = b.q;
  if (b.a && b.d) resolveRound(g, board);
  return q;
}

export function answerBattle(g, board, side, choice, ms) {
  const b = g.battle;
  if (!b || !b.q || b[side]) return;
  b[side] = { choice, ms: Math.min(ms, ANSWER_MS), correct: choice === b.q.ans };
  if (b.a && b.d) resolveRound(g, board);
}

// Hits scale with the size of the side landing them, so a big stack settles a
// battle in a few questions instead of a long grind.
export const strike = (stack) => Math.max(2, stack);
export const edge = (stack) => Math.max(1, Math.ceil(stack / 2));

// Round outcome: a lone correct answer lands a full strike; when both are
// right the faster answer lands a glancing edge; when both miss nobody falls.
// aStack is the attacker's armies in play (all but one), dStack the defenders.
export function roundOutcome(a, d, aStack = 2, dStack = 2) {
  if (a.correct && !d.correct) return { verdict: "attacker", aLoss: 0, dLoss: strike(aStack) };
  if (!a.correct && d.correct) return { verdict: "defender", aLoss: strike(dStack), dLoss: 0 };
  if (a.correct && d.correct) {
    return a.ms < d.ms
      ? { verdict: "attacker-speed", aLoss: 0, dLoss: edge(aStack) }
      : { verdict: "defender-speed", aLoss: edge(dStack), dLoss: 0 };
  }
  return { verdict: "miss", aLoss: 0, dLoss: 0 };
}

function resolveRound(g, board) {
  const b = g.battle;
  const { verdict, aLoss: a0, dLoss: d0 } = roundOutcome(b.a, b.d, g.armies[b.from] - 1, g.armies[b.to]);
  const aLoss = Math.min(a0, g.armies[b.from] - 1);
  const dLoss = Math.min(d0, g.armies[b.to]);
  g.armies[b.from] -= aLoss;
  g.armies[b.to] -= dLoss;
  record(g, b.att, b.a.correct);
  record(g, b.def, b.d.correct);
  b.last = { q: b.q, a: b.a, d: b.d, verdict, aLoss, dLoss };
  b.q = null;
  b.a = null;
  b.d = null;

  if (g.armies[b.to] === 0) {
    b.over = "won";
    conquer(g, board);
  } else if (g.armies[b.from] <= 1) {
    b.over = "stalled";
    g.players[b.att].stats.battlesLost += 1;
    g.players[b.def].stats.battlesWon += 1;
    log(g, `${g.players[b.def].name} held ${board.states[b.to].name}.`, "battle");
  }
}

function conquer(g, board) {
  const b = g.battle;
  const att = g.players[b.att];
  const def = g.players[b.def];
  g.owner[b.to] = b.att;
  g.conquered = true;
  // A conquest earns its battle back, up to the per-turn ceiling.
  if (g.battlesFought < MAX_BATTLES_PER_TURN) g.battlesLeft += 1;
  att.stats.taken += 1;
  att.stats.battlesWon += 1;
  def.stats.battlesLost += 1;
  g.move = { from: b.from, to: b.to, min: 1, max: g.armies[b.from] - 1 };
  log(g, `${att.name} took ${board.states[b.to].name} from ${def.name}.`, "take");

  if (ownedBy(g, def.id).length === 0) {
    def.alive = false;
    att.cards.push(...def.cards);
    def.cards = [];
    log(g, `${def.name} has been knocked out of the game.`, "take");
  }
  checkWinner(g);
}

export function moveIn(g, n) {
  const m = g.move;
  if (!m) return;
  const k = Math.max(m.min, Math.min(m.max, Math.round(n)));
  g.armies[m.from] -= k;
  g.armies[m.to] = k;
  g.move = null;
  if (g.battle && g.battle.over) g.battle = null;
}

// A human has looked at the round result. The attacker still owes a move-in
// after a conquest, and a bot attacker carries on from botStep.
export function acknowledgeRound(g) {
  const b = g.battle;
  if (!b || !b.last) return;
  b.seen = true;
  if (isBot(g, b.att)) return;
  if (b.over === "won" && g.move) return;
  if (b.over) g.battle = null;
  else b.last = null;
}

export function retreat(g, board) {
  const b = g.battle;
  if (!b || b.over === "won") return;
  log(g, `${g.players[b.att].name} pulled back from ${board.states[b.to].name}.`, "battle");
  g.battle = null;
}

export function endAttacks(g) {
  if (g.phase !== "attack" || g.battle || g.move) return false;
  g.phase = "fortify";
  return true;
}

// ---------------------------------------------------------------- fortify and end

export function fortifyTargets(g, board, from) {
  if (g.phase !== "fortify" || g.owner[from] !== g.cur || g.armies[from] < 2) return [];
  const seen = new Set([from]);
  const queue = [from];
  while (queue.length) {
    const id = queue.shift();
    for (const n of board.states[id].adj) {
      if (!seen.has(n) && g.owner[n] === g.cur) {
        seen.add(n);
        queue.push(n);
      }
    }
  }
  seen.delete(from);
  return [...seen];
}

export function fortify(g, board, from, to, n) {
  if (!fortifyTargets(g, board, from).includes(to)) return false;
  const k = Math.max(1, Math.min(g.armies[from] - 1, Math.round(n)));
  g.armies[from] -= k;
  g.armies[to] += k;
  log(g, `${current(g).name} moved ${k} into ${board.states[to].name}.`);
  endTurn(g, board);
  return true;
}

export function endTurn(g, board) {
  if (g.phase === "over" || g.battle || g.move) return;
  const p = current(g);
  if (g.conquered) {
    p.cards.push(pickOne(g, CARD_TYPES));
    log(g, `${p.name} earned a trophy card.`);
  }
  let next = g.cur;
  do {
    next = (next + 1) % g.players.length;
    if (next === 0) g.round += 1;
  } while (!g.players[next].alive);
  g.cur = next;
  startTurn(g, board);
}

function checkWinner(g) {
  const alive = g.players.filter((p) => p.alive);
  const leader = g.players.find((p) => p.alive && ownedBy(g, p.id).length >= g.target);
  const winner = alive.length === 1 ? alive[0] : leader;
  if (!winner) return;
  g.phase = "over";
  g.winner = winner.id;
  log(g, `${winner.name} wins Territory with ${ownedBy(g, winner.id).length} states.`, "win");
}

// ---------------------------------------------------------------- bots

function regionValue(g, board, pid, target) {
  const region = board.states[target].region;
  const ids = board.regions[region];
  const others = ids.filter((id) => id !== target);
  let v = 0;
  if (others.every((id) => g.owner[id] === pid)) v += REGION_BONUS[region] * 2;
  const holder = g.owner[target];
  if (ids.every((id) => g.owner[id] === holder)) v += REGION_BONUS[region];
  return v;
}

function bestAttack(g, board, pid, extra = 0) {
  const skill = BOT_SKILL[g.players[pid].bot] || BOT_SKILL.pro;
  let best = null;
  for (const from of ownedBy(g, pid)) {
    const mine = g.armies[from] + (extra ? extra : 0);
    if (mine < 2) continue;
    for (const to of enemyNeighbors(g, board, from)) {
      const edge = mine - 1 - g.armies[to];
      if (edge < skill.margin) continue;
      const score = edge + regionValue(g, board, pid, to) + (g.armies[to] === 1 ? 1 : 0);
      if (!best || score > best.score) best = { from, to, score };
    }
  }
  return best;
}

function botPlace(g, board) {
  const p = current(g);
  if (p.bot === "rookie") {
    const border = ownedBy(g, p.id).filter((id) => enemyNeighbors(g, board, id).length);
    while (g.reinf > 0) place(g, pickOne(g, border.length ? border : ownedBy(g, p.id)), 1);
    return;
  }
  const plan = bestAttack(g, board, p.id, g.reinf);
  if (plan) {
    place(g, plan.from, g.reinf);
    return;
  }
  const border = ownedBy(g, p.id).filter((id) => enemyNeighbors(g, board, id).length);
  const threatened = border.sort((x, y) => threat(g, board, y) - g.armies[y] - (threat(g, board, x) - g.armies[x]));
  place(g, threatened[0] || ownedBy(g, p.id)[0], g.reinf);
}

function threat(g, board, id) {
  return enemyNeighbors(g, board, id).reduce((sum, n) => sum + g.armies[n], 0);
}

// Push the stack forward, keeping back only what the source needs to match
// the strongest enemy still next to it.
function botMoveIn(g, board) {
  const m = g.move;
  const risk = Math.max(0, ...enemyNeighbors(g, board, m.from).filter((n) => n !== m.to).map((n) => g.armies[n]));
  const keep = g.players[g.cur].bot === "rookie" ? Math.ceil(m.max / 2) : Math.min(m.max - 1, Math.max(0, risk - 1));
  moveIn(g, m.max - keep);
}

function botFortify(g, board) {
  const p = current(g);
  const mine = ownedBy(g, p.id);
  const interior = mine
    .filter((id) => g.armies[id] > 1 && enemyNeighbors(g, board, id).length === 0)
    .sort((x, y) => g.armies[y] - g.armies[x]);
  for (const from of interior) {
    const targets = fortifyTargets(g, board, from).filter((id) => enemyNeighbors(g, board, id).length);
    if (targets.length) {
      targets.sort((x, y) => threat(g, board, y) - threat(g, board, x));
      return fortify(g, board, from, targets[0], g.armies[from] - 1);
    }
  }
  endTurn(g, board);
  return false;
}

function botWantsToContinue(g) {
  const b = g.battle;
  const mine = g.armies[b.from];
  const theirs = g.armies[b.to];
  if (mine < 2) return false;
  return theirs <= 2 || mine - 1 >= theirs;
}

// Advances the current bot by one visible step. Returns "wait" when a human
// has to answer (defending against the bot) before the bot can go on, "done"
// when it is no longer a bot's turn, and "step" otherwise.
export function botStep(g, board, bank) {
  if (g.phase === "over") return "done";
  const p = current(g);
  if (!p.bot) return "done";

  if (g.phase === "draft") {
    if (!g.draft.answer) {
      startDraftPick(g, bank);
      const ans = botAnswer(g, p.bot, g.draft.q);
      answerDraftPick(g, ans.choice, ans.ms);
      return "step";
    }
    if (cardSet(p.cards) && (p.bot !== "rookie" || p.cards.length >= 4)) {
      tradeCards(g);
      return "step";
    }
    if (g.reinf > 0) {
      botPlace(g, board);
      return "step";
    }
    finishDraft(g);
    return "step";
  }

  if (g.phase === "attack") {
    const b = g.battle;
    if (b) {
      if (b.last && !b.seen && !isBot(g, b.def)) return "wait";
      if (g.move) {
        botMoveIn(g, board);
        return "step";
      }
      if (b.over) {
        g.battle = null;
        return "step";
      }
      if (b.last) b.last = null;
      if (b.q) return "wait";
      if (botWantsToContinue(g)) nextQuestion(g, board, bank);
      else retreat(g, board);
      return "step";
    }
    const plan = g.battlesLeft > 0 ? bestAttack(g, board, p.id) : null;
    if (plan) {
      startBattle(g, board, bank, plan.from, plan.to);
      return "step";
    }
    endAttacks(g);
    return "step";
  }

  if (g.phase === "fortify") {
    botFortify(g, board);
    return "step";
  }
  return "done";
}
