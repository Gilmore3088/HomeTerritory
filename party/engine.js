// Territory rules. Answer right, take a state. Then bank it or go again.
// Miss, and you lose everything you grabbed this turn.
// Pure state transitions: no DOM, JSON-serialisable, seeded.

export const MAX_RUN = 5;
export const ANSWER_MS = 20000;
export const CHALLENGE_TURNS = 5;
export const COLORS = ["#ff5b3a", "#3a86ff", "#ffc42e", "#2bb673", "#b15cff", "#ff7ac0"];

export function rand(g) {
  let t = (g.rng = (g.rng + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const pickOne = (g, list) => list[Math.floor(rand(g) * list.length)];
function shuffle(g, list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand(g) * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export const current = (g) => g.turn % g.players.length;
export const round = (g) => Math.floor(g.turn / g.players.length) + 1;
export const count = (g, pid) => Object.values(g.owner).filter((o) => o === pid).length;

// The first question of a run is a warm-up, the second is for real fans, and
// everything after that is hard.
function level(g, step) {
  if (step === 0) return rand(g) < 0.5 ? 1 : 2;
  return step === 1 ? 2 : 3;
}

function draw(g, bank, d, st) {
  const fresh = bank.filter((q) => !g.seen.includes(q.id));
  const local = st ? fresh.filter((q) => q.st === st && q.d === d) : [];
  const exact = fresh.filter((q) => q.d === d && (!st || !q.st));
  if (!fresh.length) {
    g.seen = g.seen.slice(Math.ceil(g.seen.length / 2));
    return draw(g, bank, d, st);
  }
  const q = pickOne(g, local.length ? local : exact.length ? exact : fresh);
  g.seen.push(q.id);
  const opts = shuffle(g, [q.a, ...q.w]);
  return { id: q.id, s: q.s, d: q.d, text: q.q, opts, ans: opts.indexOf(q.a) };
}

export function newGame({ names, rounds = CHALLENGE_TURNS, seed, bank, challenge = false }) {
  const g = {
    v: 2, rng: seed >>> 0, seed: seed >>> 0, challenge, rounds, turn: 0, phase: "pick",
    players: names.map((name, i) => ({ name, color: COLORS[i], asked: 0, right: 0, lost: 0, rebounds: 0, best: 0 })),
    owner: {}, run: [], pick: null, q: null, last: null, seen: [], grid: [], deck: null,
  };
  // A challenge draws all its questions up front, so everyone who opens the
  // link gets the same ones in the same order whatever states they choose.
  if (challenge) {
    g.deck = Array.from({ length: rounds }, () => Array.from({ length: MAX_RUN }, (_, s) => draw(g, bank, level(g, s))));
  }
  return g;
}

export function targets(g, board) {
  const me = current(g);
  const open = Object.keys(board.states).filter((id) => g.owner[id] !== me);
  const near = open.filter((id) => board.states[id].adj.some((n) => g.owner[n] === me));
  return near.length ? near : open;
}

export function choose(g, board, bank, id) {
  if (g.phase !== "pick" || !targets(g, board).includes(id)) return false;
  g.pick = id;
  g.q = g.deck ? g.deck[g.turn][g.run.length] : draw(g, bank, level(g, g.run.length), id);
  g.phase = "ask";
  return true;
}

export function answer(g, choice) {
  if (g.phase !== "ask") return;
  const p = g.players[current(g)];
  p.asked += 1;
  if (choice === g.q.ans) {
    p.right += 1;
    g.run.push({ id: g.pick, prev: g.owner[g.pick] ?? null });
    g.owner[g.pick] = current(g);
    g.phase = "decide";
    return;
  }
  g.last = { choice, lost: g.run.length, by: null, got: false, pick: null };
  p.lost += g.run.length;
  g.grid.push({ got: g.run.length, bust: true });
  for (const r of [...g.run].reverse()) {
    if (r.prev === null) delete g.owner[r.id];
    else g.owner[r.id] = r.prev;
  }
  g.run = [];
  g.phase = g.players.length > 1 ? "rebound" : "missed";
}

export const canGoAgain = (g) => g.phase === "decide" && g.run.length < MAX_RUN;

export function goAgain(g) {
  if (canGoAgain(g)) g.phase = "pick";
}

export function bankRun(g) {
  if (g.phase !== "decide") return;
  const p = g.players[current(g)];
  p.best = Math.max(p.best, g.run.length);
  g.grid.push({ got: g.run.length, bust: false });
  nextTurn(g);
}

// After a miss, one other player may take the state with the answers left.
export function rebound(g, pid, choice) {
  if (g.phase !== "rebound" || pid === current(g)) return;
  const got = choice === g.q.ans;
  g.last = { ...g.last, by: pid, got, pick: choice };
  g.players[pid].asked += 1;
  if (got) {
    g.players[pid].right += 1;
    g.players[pid].rebounds += 1;
    g.owner[g.pick] = pid;
  }
  g.phase = "missed";
}
export function passRebound(g) {
  if (g.phase === "rebound") g.phase = "missed";
}

export function nextTurn(g) {
  g.run = [];
  g.pick = null;
  g.q = null;
  g.last = null;
  g.turn += 1;
  g.phase = g.turn >= g.rounds * g.players.length ? "over" : "pick";
}

export function standings(g) {
  return g.players.map((p, id) => ({ ...p, id, n: count(g, id) })).sort((a, b) => b.n - a.n);
}

// ---- challenge links: #vs-<seed>-<score>-<name>, plain characters only

export const cleanName = (s) => String(s).replace(/[^A-Za-z0-9]/g, "").slice(0, 12);

export function challengeHash(seed, score, name) {
  return `vs-${(seed >>> 0).toString(36)}-${score}-${cleanName(name) || "Friend"}`;
}
export function readChallenge(hash) {
  const m = /^#?vs-([0-9a-z]{1,7})-(\d{1,2})-([A-Za-z0-9]{1,12})$/.exec(hash || "");
  if (!m) return null;
  const score = Number(m[2]);
  return score > CHALLENGE_TURNS * MAX_RUN ? null : { seed: parseInt(m[1], 36) >>> 0, score, name: m[3] };
}
