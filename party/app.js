// Territory — screens and input. Rules live in engine.js.
import {
  ANSWER_MS, CHALLENGE_TURNS, COLORS, answer, bankRun, canGoAgain, challengeHash, choose, cleanName, count,
  current, goAgain, newGame, nextTurn, passRebound, readChallenge, rebound, round, standings, targets,
} from "./engine.js";
import { QUESTIONS } from "./questions.js";

// The page runs in a frame, so it can't read its own public address.
const SHARE_URL = "https://claude.ai/artifact/EneBFZFShGpD4rcwYVmmRX";
const SAVE = "territory-v2";
const SPORT = { NFL: "NFL", CFB: "College football", NBA: "NBA", CBB: "College hoops", MLB: "Baseball", NHL: "Hockey", SOC: "Soccer", OTH: "Wild card" };
const LEVEL = ["", "Warm-up", "Real fan", "Tough one"];
const YES = ["Too easy.", "Look at you.", "Show-off.", "Called it.", "Somebody watches ESPN.", "Okay, okay."];
const NO = ["Bold. Wrong, but bold.", "Oof.", "The group chat will hear about this.", "So confident, too.", "Not even close.", "We don't have to talk about it."];

const app = document.getElementById("app");
const board = await fetch("data.json").then((r) => r.json());
const bank = [...QUESTIONS, ...board.stateQuestions];
const IDS = Object.keys(board.states);

const saved = load();
let g = saved.g?.v === 2 ? saved.g : null;
const me = { name: saved.name || "", names: saved.names || ["", ""], rounds: saved.rounds || 5, played: saved.played || {} };
let versus = null;
let screen = "home";
let ui = { key: "", start: 0, buzz: null, line: "", copied: false, text: "" };

function load() {
  try { return JSON.parse(localStorage.getItem(SAVE)) || {}; } catch { return {}; }
}
function save() {
  try { localStorage.setItem(SAVE, JSON.stringify({ g, ...me })); } catch { /* play on without saving */ }
}
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const plural = (n) => `${n} ${n === 1 ? "state" : "states"}`;
const any = (list) => list[Math.floor(Math.random() * list.length)];
const dot = (c) => `<span class="dot" style="background:${c}"></span>`;

let audio;
function sound(notes, type = "triangle") {
  try {
    audio ||= new AudioContext();
    notes.forEach((f, i) => {
      const o = audio.createOscillator(), v = audio.createGain(), t = audio.currentTime + i * 0.09;
      o.type = type; o.frequency.value = f;
      v.gain.setValueAtTime(0.13, t); v.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      o.connect(v).connect(audio.destination); o.start(t); o.stop(t + 0.17);
    });
  } catch { /* silent is fine */ }
}

// ------------------------------------------------------------ home

function mapArt() {
  return `<svg viewBox="0 0 960 620" aria-hidden="true">${IDS.map((id, i) => `<path d="${board.states[id].path}" stroke="#0b4a5e" stroke-width="2" fill="${(i * 7) % 5 < 2 ? "#dfe9e4" : COLORS[(i * 5) % 4]}"/>`).join("")}</svg>`;
}
const RULE = "Answer right, take a state. Then bank it or go again. Miss, and you lose everything from that turn.";

function home() {
  if (versus) {
    const done = me.played[versus.seed];
    return `<div class="home"><div class="in">${mapArt()}
      <h1 style="font-size:clamp(40px,12vw,64px)">${esc(versus.name)} took ${plural(versus.score)}. Beat that.</h1>
      <p class="lead">${RULE}</p>
      <p class="soft">You get ${CHALLENGE_TURNS} turns and the same questions ${esc(versus.name)} got.</p>
      ${done ? `<div class="box"><h2>You already played this one: ${plural(done.score)}</h2><button class="btn" data-a="result">See your result</button></div>`
        : `<div class="box"><input id="me" aria-label="Your name" placeholder="Your name" maxlength="12" value="${esc(me.name)}"><button class="btn" data-a="accept">Take the challenge</button></div>`}
      <button class="link" data-a="skip">Start something else</button></div></div>`;
  }
  if (screen === "party") {
    return `<div class="home"><div class="in"><h2>Who's playing?</h2>
      ${me.names.map((n, i) => `<div class="name">${dot(COLORS[i])}<input id="n${i}" data-n="${i}" aria-label="Player ${i + 1} name" placeholder="Player ${i + 1}" maxlength="12" value="${esc(n)}">${me.names.length > 2 ? `<button class="x" data-a="drop" data-i="${i}" aria-label="Remove player ${i + 1}">×</button>` : ""}</div>`).join("")}
      ${me.names.length < 6 ? `<button class="btn alt" data-a="add">Add a friend</button>` : ""}
      <div class="seg" role="group" aria-label="Game length">${[[3, "Short"], [5, "Regular"], [8, "Long"]].map(([r, l]) => `<button data-a="len" data-i="${r}" class="${me.rounds === r ? "on" : ""}" aria-pressed="${me.rounds === r}">${l}</button>`).join("")}</div>
      <p class="soft">${me.rounds} turns each. Most states at the end wins. If someone misses, anyone else can steal it.</p>
      <button class="btn" data-a="party-go">Start</button><button class="link" data-a="home">Back</button></div></div>`;
  }
  return `<div class="home"><div class="in">${mapArt()}<h1>Territory</h1><p class="lead">${RULE}</p>
    ${g && g.phase !== "over" ? `<button class="btn gold" data-a="resume">Keep playing<small>Your game is still going</small></button>` : ""}
    <button class="btn" data-a="party">Play together<small>Pass one phone around, 2 to 6 people</small></button>
    <div class="box"><h2 style="font-size:26px">Challenge friends by text</h2><p class="soft">Play ${CHALLENGE_TURNS} quick turns, then send your score. They get the same questions.</p>
      <input id="me" aria-label="Your name" placeholder="Your name" maxlength="12" value="${esc(me.name)}"><button class="btn gold" data-a="solo">Play a challenge</button></div>
  </div></div>`;
}

// ------------------------------------------------------------ game

function buildGame() {
  const ids = IDS.map((id) => [id, board.states[id]]);
  app.innerHTML = `<div class="game"><header class="top" id="top"></header>
    <main class="board"><svg id="map" viewBox="0 20 1030 590" role="group" aria-label="Map of the states">
      ${ids.map(([id, s]) => `<path class="s" data-id="${id}" d="${s.path}"/>`).join("")}
      ${ids.map(([id, s]) => s.leader
        ? `<line class="ld" x1="${s.c[0]}" y1="${s.c[1]}" x2="970" y2="${s.leader[1]}"/><rect class="pill" data-id="${id}" x="970" y="${s.leader[1] - 19}" width="56" height="38" rx="10"/><text class="lt" x="998" y="${s.leader[1]}">${id}</text>`
        : `<text class="lt" x="${s.c[0]}" y="${s.c[1]}">${id}</text>`).join("")}
    </svg></main><section class="dock" id="dock" aria-live="polite"></section></div><div id="card"></div>`;
  document.getElementById("map").addEventListener("click", tapMap);
}

function render() {
  if (screen !== "game" || !g) { app.innerHTML = home(); return; }
  if (!document.getElementById("map")) buildGame();
  drawMap();
  document.getElementById("top").innerHTML = `<div class="chips">${g.players.map((p, i) => `<span class="chip ${i === current(g) && g.phase !== "over" ? "on" : ""}">${dot(p.color)}${esc(p.name)} ${count(g, i)}</span>`).join("")}</div>
    <span class="soft">${g.phase === "over" ? "Final" : `Turn ${round(g)} of ${g.rounds}`}</span><button class="x" data-a="home" aria-label="Leave game">×</button>`;
  document.getElementById("dock").innerHTML = dock();
  const html = card();
  document.getElementById("card").innerHTML = html ? `<div class="card" role="dialog" aria-modal="true"><div>${html}</div></div>` : "";
  timer();
}

// While picking, zoom to the states on offer so they're big enough to tap.
function frame(open) {
  let box = [0, 20, 1030, 590];
  if (g.phase === "pick" && open.size < 30) {
    const pts = [...open].flatMap((id) => {
      const s = board.states[id], b = document.querySelector(`path[data-id="${id}"]`).getBBox();
      return [[b.x, b.y], [b.x + b.width, b.y + b.height], ...(s.leader ? [[970, s.leader[1] - 20], [1028, s.leader[1] + 20]] : [])];
    });
    const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
    const x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y;
    const W = Math.max(w + 50, 380), H = Math.max(h + 50, 260);
    box = [x + w / 2 - W / 2, y + h / 2 - H / 2, W, H];
  }
  document.getElementById("map").setAttribute("viewBox", box.map(Math.round).join(" "));
}

function drawMap() {
  const open = new Set(g.phase === "pick" ? targets(g, board) : []);
  const risk = new Set(g.run.map((r) => r.id));
  for (const el of document.querySelectorAll("#map [data-id]")) {
    const id = el.dataset.id, o = g.owner[id];
    el.style.fill = o === undefined ? "" : g.players[o].color;
    el.classList.toggle("t", open.has(id));
    el.classList.toggle("no", g.phase === "pick" && !open.has(id) && o === undefined);
    el.classList.toggle("risk", risk.has(id));
    el.classList.toggle("now", id === g.pick && g.phase !== "pick" && g.phase !== "over");
    if (open.has(id)) { el.setAttribute("tabindex", "0"); el.setAttribute("role", "button"); el.setAttribute("aria-label", board.states[id].name); }
    else for (const a of ["tabindex", "role", "aria-label"]) el.removeAttribute(a);
  }
  frame(open);
}

// Small states are hard to hit with a thumb, so a near miss counts as the
// closest state that can be taken.
function tapMap(e) {
  if (g.phase !== "pick") return;
  const open = targets(g, board);
  let id = e.target.dataset?.id;
  if (!open.includes(id)) {
    const svg = document.getElementById("map");
    const m = svg.getScreenCTM();
    const px = (s) => { const [x, y] = s.c; return Math.hypot(x * m.a + m.e - e.clientX, y * m.d + m.f - e.clientY); };
    id = open.reduce((a, b) => (px(board.states[a]) <= px(board.states[b]) ? a : b));
    if (px(board.states[id]) > 38) return;
  }
  take(id);
}
function take(id) {
  if (choose(g, board, bank, id)) { sound([440]); changed(); }
}

function dock() {
  const p = g.players[current(g)];
  const n = g.run.length;
  if (g.phase === "pick") {
    return `<h2>${g.challenge ? "Pick" : `${esc(p.name)}, pick`} ${n ? "your next state" : "a state"}</h2>
      <p class="soft">${n ? `${plural(n)} on the line.` : count(g, current(g)) ? "Tap anything outlined in gold." : "Tap any state to start."}</p>`;
  }
  if (g.phase === "decide") {
    if (!canGoAgain(g)) return `<h2 class="good">Five for five!</h2><button class="btn gold" data-a="bank">Bank all 5 states</button>`;
    return `<h2>${esc(ui.line || "Got it.")} ${esc(board.states[g.pick].name)} is yours, for now.</h2>
      <div class="two"><button class="btn gold" data-a="bank">Bank it<small>Keep ${plural(n)}</small></button>
      <button class="btn" data-a="again">Go again<small>Miss and lose ${n === 1 ? "it" : `all ${n}`}</small></button></div>`;
  }
  return `<p class="soft">${g.phase === "over" ? "Game over" : esc(board.states[g.pick]?.name || "")}</p>`;
}

function card() {
  const p = g.players[current(g)];
  if (g.phase === "ask") {
    return `<div class="meta"><span>${esc(board.states[g.pick].name)}</span><span>${SPORT[g.q.s]} · ${LEVEL[g.q.d]}</span></div>
      <div class="bar"><i id="t"></i></div><p class="q">${esc(g.q.text)}</p>
      <div class="opts">${g.q.opts.map((o, i) => `<button class="opt" data-a="ans" data-i="${i}">${esc(o)}</button>`).join("")}</div>
      ${g.run.length ? `<p class="soft">${plural(g.run.length)} on the line</p>` : ""}`;
  }
  if (g.phase === "rebound") {
    const others = g.players.map((o, i) => ({ ...o, i })).filter((o) => o.i !== current(g));
    if (ui.buzz === null) {
      return `<p class="big bad">${esc(ui.line || "Miss!")}</p>
        <p class="lead">${esc(p.name)} ${g.last.choice < 0 ? "ran out of time" : `said ${esc(g.q.opts[g.last.choice])}`}${g.last.lost ? ` and lost ${plural(g.last.lost)}` : ""}.</p>
        <p class="q">${esc(g.q.text)}</p><p class="lead">Know it? First to tap can steal ${esc(board.states[g.pick].name)}.</p>
        <div class="opts">${others.map((o) => `<button class="btn" style="background:${o.color}" data-a="buzz" data-i="${o.i}">${esc(o.name)}</button>`).join("")}</div>
        <button class="link" data-a="pass">Nobody knows</button>`;
    }
    return `<div class="meta"><span>${esc(g.players[ui.buzz].name)} for the steal</span><span>${esc(board.states[g.pick].name)}</span></div><p class="q">${esc(g.q.text)}</p>
      <div class="opts">${g.q.opts.map((o, i) => `<button class="opt ${i === g.last.choice ? "dead" : ""}" data-a="steal" data-i="${i}" ${i === g.last.choice ? "disabled" : ""}>${esc(o)}</button>`).join("")}</div>`;
  }
  if (g.phase === "missed") {
    const l = g.last;
    const head = l.by === null ? `<p class="big bad">${esc(g.challenge ? ui.line || "Miss!" : "Nobody got it.")}</p>`
      : l.got ? `<p class="big good">${esc(g.players[l.by].name)} steals ${esc(board.states[g.pick].name)}!</p>` : `<p class="big bad">${esc(g.players[l.by].name)} missed too.</p>`;
    return `${head}<p class="q">${esc(g.q.text)}</p><p class="lead">It's <span class="good">${esc(g.q.opts[g.q.ans])}</span>.</p>
      ${g.challenge && l.lost ? `<p class="soft">That cost you ${plural(l.lost)}.</p>` : ""}
      <button class="btn" data-a="next">${g.turn + 1 >= g.rounds * g.players.length ? "See the final score" : g.challenge ? "Next turn" : `${esc(g.players[(g.turn + 1) % g.players.length].name)}'s turn`}</button>`;
  }
  if (g.phase === "over") return g.challenge ? soloEnd() : partyEnd();
  return "";
}

// ------------------------------------------------------------ endings

const squares = (grid) => `<div class="grid" role="img" aria-label="Your five turns">${grid.map((t) => `<div>${`<i class="${t.bust ? "f" : ""}"></i>`.repeat(t.got)}${t.bust ? `<i class="b"></i>` : ""}</div>`).join("")}</div>`;
const emoji = (grid) => grid.map((t) => (t.bust ? "⬜" : "🟩").repeat(t.got) + (t.bust ? "🟥" : "")).join("\n");

function soloText(r) {
  const vs = r.vs && r.vs.name;
  const head = !vs ? `I took ${plural(r.score)} in Territory.` : r.score > r.vs.score ? `I took ${plural(r.score)} in Territory and beat ${vs} (${r.vs.score}).`
    : r.score === r.vs.score ? `${vs} and I both took ${plural(r.score)} in Territory.` : `I took ${plural(r.score)} in Territory. ${vs} took ${r.vs.score}.`;
  const top = vs && r.vs.score > r.score ? r.vs : r;
  return `${head}\n${emoji(r.grid)}\nSame questions, your turn:\n${SHARE_URL}#${challengeHash(r.seed, top.score, top.name)}`;
}
function soloEnd() {
  const r = me.played[g.seed];
  const d = r.vs ? r.score - r.vs.score : 0;
  return `${r.vs ? `<p class="big ${d < 0 ? "bad" : "good"}">${d > 0 ? `You beat ${esc(r.vs.name)}!` : d < 0 ? `${esc(r.vs.name)} wins this one.` : `Tied with ${esc(r.vs.name)}!`}</p>` : `<p class="lead">You took</p>`}
    <p><span class="score">${r.score}</span> <span class="lead">${r.score === 1 ? "state" : "states"}${r.vs ? ` to ${esc(r.vs.name)}'s ${r.vs.score}` : ""}</span></p>
    ${squares(r.grid)}${share(soloText(r), r.vs ? "Copy result to send back" : "Copy challenge for friends")}
    <button class="btn alt" data-a="solo">Play a new challenge</button><button class="link" data-a="home">Home</button>`;
}
function partyEnd() {
  const rows = standings(g);
  const tops = rows.filter((r) => r.n === rows[0].n);
  const best = (key) => { const s = [...g.players].sort((a, b) => b[key] - a[key]); return s[0][key] > (s[1]?.[key] ?? 0) ? s[0] : null; };
  const greedy = best("lost"), thief = best("rebounds"), run = best("best");
  const awards = [run && run.best > 1 && `Hot hand: ${run.name}, ${run.best} in one turn`, thief && `Biggest thief: ${thief.name}, ${thief.rebounds} stolen`, greedy && greedy.lost > 1 && `Too greedy: ${greedy.name}, threw away ${greedy.lost}`].filter(Boolean);
  const title = tops.length > 1 ? `${tops.map((t) => t.name).join(" and ")} tie!` : `${rows[0].name} wins!`;
  const text = `${title} Territory final:\n${rows.map((r) => `${r.name} ${r.n}`).join("\n")}${awards.length ? `\n${awards.join("\n")}` : ""}\n${SHARE_URL}`;
  return `<p class="big">${esc(title)}</p><div class="rows">${rows.map((r) => `<div class="r">${dot(r.color)}<span>${esc(r.name)}</span><b>${r.n}</b></div>`).join("")}</div>
    ${awards.length ? `<div>${awards.map((a) => `<p class="lead">${esc(a)}</p>`).join("")}</div>` : ""}
    <button class="btn" data-a="party-go">Run it back</button>${share(text, "Copy the score for the group chat")}<button class="link" data-a="home">Home</button>`;
}
function share(text, label) {
  ui.text = text;
  return `<button class="btn gold" data-a="copy">${ui.copied === true ? "Copied. Paste it to your friends" : label}</button>${ui.copied === "manual" ? `<textarea id="manual" readonly aria-label="Text to copy">${esc(text)}</textarea><p class="soft">Press and hold to copy this.</p>` : ""}`;
}

// ------------------------------------------------------------ flow

let raf = 0;
function timer() {
  cancelAnimationFrame(raf);
  if (g.phase !== "ask") return;
  const key = `${g.turn}:${g.q.id}`;
  if (ui.key !== key) { ui.key = key; ui.start = performance.now(); }
  const tick = () => {
    if (screen !== "game" || !g || g.phase !== "ask") return;
    const left = 1 - (performance.now() - ui.start) / ANSWER_MS;
    const bar = document.getElementById("t");
    if (bar) { bar.style.transform = `scaleX(${Math.max(0, left)})`; if (left < 0.25) bar.style.background = "var(--hot)"; }
    if (left <= 0) submit(-1);
    else raf = requestAnimationFrame(tick);
  };
  tick();
}
function submit(i) {
  answer(g, i);
  const ok = g.phase === "decide";
  ui.line = any(ok ? YES : NO);
  ui.buzz = null;
  sound(ok ? [523, 659, 784] : [220, 160], ok ? "triangle" : "sawtooth");
  changed();
}
function changed() {
  if (g?.phase === "over" && g.challenge && !me.played[g.seed]) {
    me.played[g.seed] = { seed: g.seed, score: count(g, 0), name: g.players[0].name, grid: g.grid, vs: g.vs || null };
  }
  save();
  render();
}
function begin(opts) {
  g = newGame({ bank, seed: (Math.random() * 2 ** 32) >>> 0, ...opts });
  screen = "game";
  ui = { key: "", start: 0, buzz: null, line: "", copied: false, text: "" };
}
function myName() {
  me.name = cleanName(document.getElementById("me")?.value ?? me.name);
  return me.name || "Me";
}

const act = {
  home() { screen = "home"; versus = null; render(); },
  skip() { versus = null; screen = "home"; render(); },
  party() { screen = "party"; render(); },
  resume() { screen = "game"; ui.key = ""; render(); },
  add() { me.names.push(""); save(); render(); document.getElementById(`n${me.names.length - 1}`).focus(); },
  drop(i) { me.names.splice(i, 1); save(); render(); },
  len(i) { me.rounds = i; save(); render(); },
  "party-go"() { begin({ names: me.names.map((n, i) => n.trim() || `Player ${i + 1}`), rounds: me.rounds }); changed(); },
  solo() { const name = myName(); begin({ names: [name], challenge: true }); versus = null; changed(); },
  accept() { const name = myName(); begin({ names: [name], challenge: true, seed: versus.seed }); g.vs = versus; versus = null; changed(); },
  result() { const r = me.played[versus.seed]; g = { ...newGame({ names: [r.name], bank, seed: r.seed, challenge: true }), phase: "over", turn: CHALLENGE_TURNS }; screen = "game"; versus = null; render(); },
  ans(i) { submit(i); },
  bank() { bankRun(g); sound([659, 880]); changed(); },
  again() { goAgain(g); sound([440, 554]); changed(); },
  buzz(i) { ui.buzz = i; sound([880]); render(); },
  steal(i) { rebound(g, ui.buzz, i); sound(g.last.got ? [523, 784] : [220, 160]); changed(); },
  pass() { passRebound(g); changed(); },
  next() { nextTurn(g); changed(); },
  async copy() {
    try { await navigator.clipboard.writeText(ui.text); ui.copied = true; } catch { ui.copied = "manual"; }
    render();
    const t = document.getElementById("manual");
    if (t) { t.focus(); t.select(); }
  },
};
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-a]");
  if (el && !el.disabled) act[el.dataset.a](Number(el.dataset.i));
});
document.addEventListener("input", (e) => {
  if (e.target.dataset.n !== undefined) me.names[e.target.dataset.n] = e.target.value;
  if (e.target.id === "me") me.name = e.target.value;
  save();
});
document.addEventListener("keydown", (e) => {
  const id = e.target.dataset?.id;
  if (id && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); take(id); }
});
function readLink() {
  const v = readChallenge(location.hash);
  if (v) { versus = v; screen = "home"; render(); }
}
addEventListener("hashchange", readLink);

function start(hot) {
  if (hot?.g) { g = hot.g; screen = hot.screen; }
  render();
  if (!hot?.g) readLink();
}
window.claude?.hot?.snapshot?.(() => ({ g, screen }));
if (window.claude?.hot?.ready) window.claude.hot.ready(start);
else start(window.claude?.hot?.data);
