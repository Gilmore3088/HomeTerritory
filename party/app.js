// Territory: Trivia Night — screens and input. Game rules live in engine.js.
import {
  ANSWER_MS, BATTLES_PER_TURN, BOT_SKILL, CATEGORIES, MODES, REGION_BONUS,
  acknowledgeRound, answerBattle, answerDraftPick, armiesOf, attackTargets, botStep, canAttackFrom,
  cardSet, current, draftPickBonus, endAttacks, endTurn, finishDraft, fortify, fortifyTargets, isBot,
  moveIn, newGame, nextQuestion, nextTradeValue, ownedBy, place, regionsHeld,
  retreat, startBattle, startDraftPick, targetFor, tradeCards, undoPlace,
} from "./engine.js";
import { QUESTIONS } from "./questions.js";

const COLORS = ["#e63946", "#3a86ff", "#ffbe0b", "#2bb673", "#9d4edd", "#fb8500"];
const BOT_NAMES = ["Scout", "Rook", "Ace", "Blitz", "Coach", "Rookie"];
const SAVE_KEY = "territory-trivia-night-v1";
const PREFS_KEY = "territory-trivia-night-prefs-v1";
const SPORT_LABEL = { NFL: "NFL", CFB: "College football", NBA: "NBA", CBB: "College hoops", MLB: "MLB", NHL: "NHL", SOC: "Soccer", OTH: "Olympics and more" };
const LEVEL = ["", "Easy", "Medium", "Hard"];

const app = document.getElementById("app");
const data = await fetch("data.json").then((r) => r.json());
const board = { states: data.states, regions: data.regions };
const bank = [...QUESTIONS, ...data.stateQuestions];
const VB = data.viewBox.split(" ").map(Number);

let g = null;
let prefs = loadPrefs();
const ui = { sel: null, tgt: null, n: 1, menu: false, rules: false, toast: "", toastTimer: 0, introSeen: "", draftSeen: "", qKey: "", qStart: 0, fast: false, muted: false, confirmQuit: false };
let botTimer = 0;

// ---------------------------------------------------------------- storage

function safeGet(key) {
  try { return JSON.parse(localStorage.getItem(key) || "null"); } catch { return null; }
}
function safeSet(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ }
}
function loadPrefs() {
  const saved = safeGet(PREFS_KEY);
  return saved && Array.isArray(saved.players) ? saved : {
    players: [
      { name: "Player 1", bot: null },
      { name: "Scout", bot: "pro" },
      { name: "Rook", bot: "pro" },
    ],
    mode: "quick",
    sports: Object.keys(CATEGORIES),
  };
}
function save() {
  safeSet(SAVE_KEY, g);
  safeSet(PREFS_KEY, prefs);
}

// ---------------------------------------------------------------- helpers

const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const name = (id) => board.states[id].name;
const player = (pid) => g.players[pid];
const chip = (pid) => `<span class="dot" style="background:${player(pid).color}"></span>`;
const humans = () => g.players.filter((p) => !p.bot);
const turnKey = () => `${g.round}:${g.cur}`;

function toast(text) {
  ui.toast = text;
  clearTimeout(ui.toastTimer);
  ui.toastTimer = setTimeout(() => { ui.toast = ""; renderToast(); }, 2600);
  renderToast();
}

// ---------------------------------------------------------------- sound

let audio = null;
function tone(freqs, dur = 0.12, type = "triangle") {
  if (ui.muted) return;
  try {
    audio = audio || new AudioContext();
    let t = audio.currentTime;
    for (const f of freqs) {
      const o = audio.createOscillator();
      const v = audio.createGain();
      o.type = type;
      o.frequency.value = f;
      v.gain.setValueAtTime(0.0001, t);
      v.gain.exponentialRampToValueAtTime(0.16, t + 0.01);
      v.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(v).connect(audio.destination);
      o.start(t);
      o.stop(t + dur + 0.02);
      t += dur * 0.8;
    }
  } catch { /* audio unavailable */ }
}
const sfx = {
  right: () => tone([660, 880]),
  wrong: () => tone([220, 165], 0.18, "sawtooth"),
  take: () => tone([523, 659, 784, 1046], 0.1),
  click: () => tone([440], 0.05),
  win: () => tone([523, 659, 784, 1046, 1318], 0.16),
};

// ---------------------------------------------------------------- setup screen

function heroMap() {
  const colors = prefs.players.map((_, i) => COLORS[i]);
  const ids = Object.keys(board.states);
  const paths = ids.map((id, i) => {
    const s = board.states[id];
    const c = colors[(i * 7 + id.charCodeAt(0)) % colors.length];
    return `<path d="${s.path}" fill="${c}" stroke="#0a3442" stroke-width="1.6"/>`;
  }).join("");
  return `<svg viewBox="${data.viewBox}" aria-hidden="true">${paths}</svg>`;
}

function renderSetup() {
  const saved = safeGet(SAVE_KEY);
  const canResume = saved && saved.v === 1 && saved.phase !== "over";
  const ps = prefs.players;
  app.innerHTML = `<div class="setup"><div class="setup-in">
    <div class="hero">
      ${heroMap()}
      <h1>Territory<span>Trivia night</span></h1>
      <p>Risk on a map of the 50 states, where every battle is a sports trivia face-off. Draft armies, pick your fights, and out-know your friends to take the map.</p>
    </div>
    ${canResume ? `<div class="resume"><span>A game is in progress: round ${saved.round}, ${esc(saved.players[saved.cur].name)} to play.</span><span class="row"><button class="btn small" data-act="resume">Resume game</button></span></div>` : ""}
    <div class="cols">
      <section class="panel">
        <h2>Players</h2>
        ${ps.map((p, i) => `<div class="prow">
          <span class="swatch" style="background:${COLORS[i]}"></span>
          <input id="pn${i}" aria-label="Player ${i + 1} name" value="${esc(p.name)}" maxlength="14" data-name="${i}">
          <select id="pt${i}" aria-label="Player ${i + 1} type" data-type="${i}">
            <option value="human" ${!p.bot ? "selected" : ""}>Person</option>
            ${Object.entries(BOT_SKILL).map(([k, s]) => `<option value="${k}" ${p.bot === k ? "selected" : ""}>${s.label} bot</option>`).join("")}
          </select>
          <button class="x" aria-label="Remove player ${i + 1}" data-act="remove" data-i="${i}" ${ps.length <= 2 ? "disabled" : ""}>×</button>
        </div>`).join("")}
        <div class="row">
          <button class="btn ghost small" data-act="add-human" ${ps.length >= 6 ? "disabled" : ""}>Add a person</button>
          <button class="btn ghost small" data-act="add-bot" ${ps.length >= 6 ? "disabled" : ""}>Add a bot</button>
        </div>
        <p class="muted" style="margin:0">Rookie bots suit casual fans, Pro bots give a real fan an even fight, and Legend bots answer like trivia-night ringers.</p>
        <p class="muted" style="margin:0">Pass one phone around the table. When two people battle, the screen splits so you can face off head to head.</p>
      </section>
      <section class="panel">
        <h2>Game</h2>
        <div class="seg">${Object.entries(MODES).map(([k, m]) => `<button class="${prefs.mode === k ? "on" : ""}" data-act="mode" data-k="${k}">${m.label}<small>${targetFor(k, ps.length) === 50 ? "Take all 50" : `First to ${targetFor(k, ps.length)} states`}</small></button>`).join("")}</div>
        <div class="chips">${Object.entries(CATEGORIES).map(([k, c]) => `<button class="${prefs.sports.includes(k) ? "on" : ""}" data-act="sport" data-k="${k}" aria-pressed="${prefs.sports.includes(k)}">${c.label}</button>`).join("")}</div>
        <button class="btn wide" data-act="start" ${prefs.sports.length ? "" : "disabled"}>Start the game</button>
      </section>
    </div>
    <section class="panel">
      <h2>How a turn works</h2>
      ${rulesList()}
    </section>
  </div></div>`;
}

function rulesList() {
  return `<ul class="rules">
    <li><b>Draft</b><span>Get armies equal to a third of your states (at least 3), plus a bonus for every whole region you hold. Answer the draft-pick question for 2 more, and keep a streak going for up to 4.</span></li>
    <li><b>Attack</b><span>Fight up to ${BATTLES_PER_TURN} battles a turn against neighboring states. Every conquest earns that battle back, to a maximum of 5. Each battle is a series of trivia face-offs.</span></li>
    <li><b>Face-off</b><span>Right while your rival is wrong: your hit destroys as many armies as your stack holds. Both right: the faster answer lands half that. Both wrong: nobody falls. Retreat whenever you like.</span></li>
    <li><b>Trophies</b><span>Conquer at least one state in a turn to earn a trophy card. Three of a kind, or one of each, trade for 4, 6, 8, then 10 armies.</span></li>
    <li><b>Fortify</b><span>Move armies once between connected states you hold. That ends your turn.</span></li>
    <li><b>Win</b><span>Reach the state target for your game, or be the last player standing.</span></li>
  </ul>`;
}

function startGame() {
  const players = prefs.players.map((p, i) => ({ name: p.name.trim() || (p.bot ? BOT_NAMES[i] : `Player ${i + 1}`), color: COLORS[i], bot: p.bot }));
  g = newGame({ board, players, mode: prefs.mode, sports: prefs.sports, seed: (Math.random() * 2 ** 32) >>> 0 });
  resetUi();
  view = { x: 0, y: 0, w: VB[2] };
  afterChange();
}

function resetUi() {
  Object.assign(ui, { sel: null, tgt: null, n: 1, menu: false, rules: false, introSeen: "", draftSeen: "", qKey: "", confirmQuit: false });
}

// ---------------------------------------------------------------- game screen

let svg = null;
let view = { x: 0, y: 0, w: VB[2] };

function buildGame() {
  app.innerHTML = `<div class="game">
    <header class="bar" id="bar"></header>
    <main class="board" id="board">
      <svg id="map" viewBox="${data.viewBox}" role="img" aria-label="Map of the 50 states">
        <g id="st">${Object.entries(board.states).map(([id, s]) => `<path class="st" data-id="${id}" d="${s.path}"><title>${esc(s.name)}</title></path>`).join("")}</g>
        <g id="ld">${Object.entries(board.states).filter(([, s]) => s.leader).map(([id, s]) => `<line class="ld" x1="${s.c[0]}" y1="${s.c[1]}" x2="${s.leader[0] - 22}" y2="${s.leader[1]}"/><text class="lt" x="${s.leader[0] - 26}" y="${s.leader[1] + 5}" text-anchor="end">${id}</text>`).join("")}</g>
        <g id="bd">${Object.entries(board.states).map(([id, s]) => {
          const [x, y] = s.leader || s.c;
          return `<g class="bd" data-id="${id}" transform="translate(${x} ${y})"><circle r="12"/><text font-size="13">1</text></g>`;
        }).join("")}</g>
      </svg>
      <div class="zoom"><button data-act="zin" aria-label="Zoom in">+</button><button data-act="zout" aria-label="Zoom out">−</button><button data-act="zfit" aria-label="Fit map">⤢</button></div>
      <div id="toast"></div>
    </main>
    <aside class="side"><div class="strip" id="strip"></div><section class="dock" id="dock" aria-live="polite"></section></aside>
  </div><div id="ov"></div>`;
  svg = document.getElementById("map");
  bindMap();
  applyView();
}

function render() {
  if (!g) { renderSetup(); return; }
  if (!svg || !document.getElementById("map")) buildGame();
  renderBar();
  renderStrip();
  renderMap();
  renderDock();
  renderOverlay();
  renderToast();
}

function renderBar() {
  const p = current(g);
  const phases = [["draft", "Draft"], ["attack", "Attack"], ["fortify", "Fortify"]];
  document.getElementById("bar").innerHTML = `
    <span class="round">Round ${g.round}</span>
    <span class="who">${chip(p.id)}<span>${esc(p.name)}${p.bot ? ` · ${BOT_SKILL[p.bot].label} bot` : ""}</span></span>
    <span class="steps">${phases.map(([k, l]) => `<i class="${g.phase === k ? "on" : ""}">${l}</i>`).join("")}</span>
    <button class="icon" data-act="menu" aria-label="Menu">☰</button>`;
}

function renderStrip() {
  document.getElementById("strip").innerHTML = g.players.map((p) => {
    const n = ownedBy(g, p.id).length;
    return `<div class="pl ${p.id === g.cur ? "cur" : ""} ${p.alive ? "" : "out"}">
      ${chip(p.id)}<b>${esc(p.name)}</b>
      <div class="prog"><span style="width:${Math.min(100, (n / g.target) * 100)}%;background:${p.color}"></span></div>
      <small>${p.alive ? `${n}/${g.target} states · ${armiesOf(g, p.id)} armies${p.cards.length ? ` · ${p.cards.length} ${p.cards.length === 1 ? "trophy" : "trophies"}` : ""}` : "Knocked out"}</small>
    </div>`;
  }).join("");
}

function highlightSets() {
  const human = !current(g).bot;
  const sets = { pick: new Set(), tgt: new Set(), reach: new Set(), dim: new Set() };
  if (!human || g.battle) {
    if (g.battle) { sets.pick.add(g.battle.from); sets.tgt.add(g.battle.to); }
    return sets;
  }
  if (ui.sel) sets.pick.add(ui.sel);
  if (g.phase === "attack" && ui.sel) for (const t of attackTargets(g, board, ui.sel)) sets.tgt.add(t);
  if (g.phase === "fortify" && ui.sel) for (const t of fortifyTargets(g, board, ui.sel)) sets.reach.add(t);
  if (ui.tgt) sets.pick.add(ui.tgt);
  return sets;
}

function renderMap() {
  const sets = highlightSets();
  for (const el of svg.querySelectorAll(".st")) {
    const id = el.dataset.id;
    el.setAttribute("fill", player(g.owner[id]).color);
    el.classList.toggle("pick", sets.pick.has(id));
    el.classList.toggle("tgt", sets.tgt.has(id) && !sets.pick.has(id));
    el.classList.toggle("reach", sets.reach.has(id));
  }
  for (const el of svg.querySelectorAll(".bd")) {
    const id = el.dataset.id;
    el.querySelector("circle").setAttribute("fill", shade(player(g.owner[id]).color));
    el.querySelector("text").textContent = g.armies[id];
    el.classList.toggle("pick", sets.pick.has(id) || sets.tgt.has(id));
  }
  sizeBadges();
}

function shade(hex) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => Math.round(v * 0.62).toString(16).padStart(2, "0");
  return `#${f(n >> 16)}${f((n >> 8) & 255)}${f(n & 255)}`;
}

function cardIcon(type) {
  const art = {
    football: `<ellipse cx="15" cy="20" rx="11" ry="7" fill="#8b4513" transform="rotate(-30 15 20)"/><path d="M11 22l8-4M12 19l2 2M14 18l2 2M16 17l2 2" stroke="#fff" stroke-width="1.2"/>`,
    basketball: `<circle cx="15" cy="20" r="9" fill="#f07c1c"/><path d="M6 20h18M15 11v18M8.5 13.5c4 3 4 10 0 13M21.5 13.5c-4 3-4 10 0 13" stroke="#3a1a05" stroke-width="1" fill="none"/>`,
    baseball: `<circle cx="15" cy="20" r="9" fill="#fff"/><path d="M9 13c3 4 3 10 0 14M21 13c-3 4-3 10 0 14" stroke="#d62828" stroke-width="1.3" fill="none" stroke-dasharray="2 1.5"/>`,
  };
  return `<svg viewBox="0 0 30 40" aria-label="${type} trophy"><rect x="1" y="1" width="28" height="38" rx="5" fill="#0f4b5e" stroke="#ffd166" stroke-width="1.5"/>${art[type]}</svg>`;
}

function renderDock() {
  const dock = document.getElementById("dock");
  const p = current(g);
  if (g.phase === "over") { dock.innerHTML = `<h3>Game over</h3>${feedHtml(4)}`; return; }
  if (p.bot) {
    dock.innerHTML = `<div class="row" style="justify-content:space-between"><h3>${esc(p.name)} is playing</h3>
      <button class="btn ghost small" data-act="fast" aria-pressed="${ui.fast}">${ui.fast ? "Normal speed" : "Fast-forward"}</button></div>${feedHtml(5)}`;
    return;
  }
  let body = "";
  if (g.phase === "draft") body = draftDock(p);
  else if (g.phase === "attack") body = attackDock();
  else if (g.phase === "fortify") body = fortifyDock();
  dock.innerHTML = body + feedHtml(3);
}

function draftDock(p) {
  const d = g.draft;
  const set = cardSet(p.cards);
  const cards = p.cards.length ? `<div class="row" style="justify-content:space-between"><span class="cards">${p.cards.map(cardIcon).join("")}</span>
    ${set ? `<button class="btn small" data-act="trade">Trade 3 for ${nextTradeValue(g)} armies</button>` : `<span class="muted">Need three alike or one of each</span>`}</div>` : "";
  const parts = [`${d.base} for states`];
  if (d.regionBonus) parts.push(`${d.regionBonus} for regions`);
  if (d.pick) parts.push(`${d.pick} draft pick`);
  if (d.cards) parts.push(`${d.cards} trophies`);
  if (g.reinf === 0) {
    return `<h3>Armies placed</h3>${cards}<div class="row"><button class="btn" data-act="to-attack">Start attacking</button><button class="btn ghost" data-act="undo" ${g.placed.length ? "" : "disabled"}>Undo</button></div>`;
  }
  const sel = ui.sel && g.owner[ui.sel] === g.cur ? ui.sel : null;
  return `<div class="row" style="justify-content:space-between"><h3>Draft</h3><span class="big">${g.reinf} to place</span></div>
    <p>${parts.join(" + ")}. Tap your states to add armies one at a time.</p>
    ${cards}
    ${sel ? `<div class="row"><b>${esc(name(sel))} · ${g.armies[sel]}</b>
      <button class="btn small" data-act="place" data-n="1">+1</button>
      ${g.reinf >= 3 ? `<button class="btn small" data-act="place" data-n="3">+3</button>` : ""}
      <button class="btn small" data-act="place" data-n="${g.reinf}">All ${g.reinf} here</button></div>` : ""}
    <div class="row"><button class="btn ghost small" data-act="auto">Place for me</button><button class="btn ghost small" data-act="undo" ${g.placed.length ? "" : "disabled"}>Undo</button></div>`;
}

function suggestions() {
  const out = [];
  for (const from of ownedBy(g, g.cur)) {
    for (const to of attackTargets(g, board, from)) out.push({ from, to, edge: g.armies[from] - 1 - g.armies[to] });
  }
  return out.sort((a, b) => b.edge - a.edge).slice(0, 4);
}

function attackDock() {
  const left = g.battlesLeft;
  const head = `<div class="row" style="justify-content:space-between"><h3>Attack</h3><span class="big">${left} ${left === 1 ? "battle" : "battles"} left</span></div>`;
  const end = `<button class="btn ghost" data-act="end-attack">${left ? "Done attacking" : "On to fortify"}</button>`;
  if (!left) return `${head}<p>No battles left this turn.</p><div class="row">${end}</div>`;
  if (ui.sel && ui.tgt) {
    const a = g.armies[ui.sel] - 1;
    const d = g.armies[ui.tgt];
    return `${head}<div class="match">
      <div>${chip(g.cur)} <em>${esc(name(ui.sel))}</em><b>${a}</b><em>in play</em></div><span class="big">vs</span>
      <div><em>${esc(name(ui.tgt))} ${chip(g.owner[ui.tgt])}</em><b>${d}</b><em>${esc(player(g.owner[ui.tgt]).name)}</em></div></div>
      <div class="row"><button class="btn" data-act="attack">Start the battle</button><button class="btn ghost" data-act="clear">Pick another</button></div>`;
  }
  if (ui.sel) {
    const targets = attackTargets(g, board, ui.sel);
    return `${head}<p>Attack from ${esc(name(ui.sel))} (${g.armies[ui.sel] - 1} in play). Choose a neighbor:</p>
      <div class="tlist">${targets.map((t) => `<button data-act="tgt" data-id="${t}">${chip(g.owner[t])}${esc(name(t))} · ${g.armies[t]}</button>`).join("")}</div>
      <div class="row"><button class="btn ghost small" data-act="clear">Back</button>${end}</div>`;
  }
  const sug = suggestions();
  return `${head}<p>Tap one of your states with 2 or more armies, then an enemy neighbor.</p>
    ${sug.length ? `<div class="tlist">${sug.map((s) => `<button data-act="pair" data-from="${s.from}" data-id="${s.to}">${esc(s.from)} ${g.armies[s.from] - 1} → ${esc(s.to)} ${g.armies[s.to]}</button>`).join("")}</div>` : `<p>None of your states can attack right now.</p>`}
    <div class="row">${end}</div>`;
}

function fortifyDock() {
  const head = `<h3>Fortify</h3>`;
  if (ui.sel && ui.tgt) {
    const max = g.armies[ui.sel] - 1;
    ui.n = Math.max(1, Math.min(max, ui.n));
    return `${head}<p>Move armies from ${esc(name(ui.sel))} to ${esc(name(ui.tgt))}. This ends your turn.</p>
      <div class="stepper"><button data-act="n" data-d="-1" aria-label="Fewer">−</button><b>${ui.n}</b><button data-act="n" data-d="1" aria-label="More">+</button></div>
      <div class="row"><button class="btn" data-act="fortify">Move ${ui.n} and end turn</button><button class="btn ghost small" data-act="n-max">All ${max}</button><button class="btn ghost small" data-act="clear">Back</button></div>`;
  }
  if (ui.sel) {
    const reach = fortifyTargets(g, board, ui.sel);
    return `${head}<p>Move from ${esc(name(ui.sel))} to a connected state you hold:</p>
      <div class="tlist">${reach.map((t) => `<button data-act="tgt" data-id="${t}">${esc(name(t))} · ${g.armies[t]}</button>`).join("") || `<span class="muted">No connected states.</span>`}</div>
      <div class="row"><button class="btn ghost small" data-act="clear">Back</button><button class="btn ghost" data-act="end-turn">End turn</button></div>`;
  }
  return `${head}<p>Optionally move armies once between connected states you hold. Tap a state with 2 or more armies.</p><div class="row"><button class="btn" data-act="end-turn">End turn</button></div>`;
}

function feedHtml(n) {
  return `<ul class="feed">${g.log.slice(0, n).map((e) => `<li class="${e.kind}">${esc(e.text)}</li>`).join("")}</ul>`;
}

function renderToast() {
  const el = document.getElementById("toast");
  if (el) el.innerHTML = ui.toast ? `<div class="toast">${esc(ui.toast)}</div>` : "";
}

// ---------------------------------------------------------------- overlays

function overlayKind() {
  if (ui.menu) return "menu";
  if (g.phase === "over") return "over";
  const b = g.battle;
  if (b) {
    const aH = !isBot(g, b.att);
    const dH = !isBot(g, b.def);
    if (b.q) {
      if (aH && dH) return "faceoff";
      if (aH && !b.a) return "q-a";
      if (dH && !b.d) return "q-d";
    }
    if (b.last && (aH || !b.seen)) return "reveal";
  }
  const p = current(g);
  if (!p.bot && g.phase === "draft") {
    if (humans().length > 1 && ui.introSeen !== turnKey()) return "intro";
    if (!g.draft.answer || ui.draftSeen !== turnKey()) return "draft";
  }
  return null;
}

function renderOverlay() {
  const ov = document.getElementById("ov");
  const kind = overlayKind();
  if (!kind) { ov.innerHTML = ""; return; }
  const html = { menu: menuHtml, over: overHtml, faceoff: faceoffHtml, "q-a": () => battleQHtml("a"), "q-d": () => battleQHtml("d"), reveal: revealHtml, intro: introHtml, draft: draftHtml }[kind]();
  if (kind === "faceoff") { ov.innerHTML = html; startTimer(); return; }
  ov.innerHTML = `<div class="ov" role="dialog" aria-modal="true">${html}</div>`;
  if (kind.startsWith("q-") || (kind === "draft" && !g.draft.answer)) startTimer();
}

function introHtml() {
  const p = current(g);
  return `<div class="qcard"><div class="qhead"><span>Round ${g.round}</span></div>
    <h2 style="font-size:40px">${chip(p.id)} ${esc(p.name)}, you're up</h2>
    <p class="muted" style="margin:0">Pass the phone to ${esc(p.name)}. You have ${g.reinf} armies to draft.</p>
    <button class="btn wide" data-act="intro-ok">Start my turn</button></div>`;
}

function qBlock(q, side, locked, reveal) {
  return `<div class="opts">${q.opts.map((o, i) => {
    let cls = "";
    if (reveal) cls = i === q.ans ? "right" : reveal.choice === i ? "wrong" : "";
    return `<button class="opt ${cls}" data-act="answer" data-side="${side}" data-i="${i}" ${locked ? "disabled" : ""}>${esc(o)}</button>`;
  }).join("")}</div>`;
}

function qTags(q) {
  return `<span class="tag">${esc(SPORT_LABEL[q.s] || q.s)}</span><span>${LEVEL[q.d]}</span>`;
}

function draftHtml() {
  const p = current(g);
  const q = startDraftPick(g, bank);
  const a = g.draft.answer;
  if (!a) save();
  const bonus = draftPickBonus(p.streak);
  return `<div class="qcard"><div class="qhead"><span class="tag">Draft pick · +${a && a.correct ? g.draft.pick : bonus} armies</span>${qTags(q)}</div>
    ${a ? "" : `<div class="timer"><span id="tbar"></span></div>`}
    <p class="qtext">${esc(q.text)}</p>
    ${qBlock(q, "draft", Boolean(a), a)}
    ${a ? `<p class="verdict">${a.correct ? `Correct. ${g.draft.pick} bonus armies${p.streak > 1 ? `, and a ${p.streak}-pick streak` : ""}.` : `Not this time. The answer was ${esc(q.opts[q.ans])}.`}</p>
      <button class="btn wide" data-act="draft-ok">Place ${g.reinf} armies</button>` : ""}
  </div>`;
}

function vsHtml(b) {
  return `<div class="vs"><div class="side-a"><small>${chip(b.att)} ${esc(player(b.att).name)}</small><b>${g.armies[b.from] - 1}</b><small>${esc(name(b.from))}</small></div>
    <i>vs</i>
    <div class="side-d"><small>${esc(player(b.def).name)} ${chip(b.def)}</small><b>${g.armies[b.to]}</b><small>${esc(name(b.to))}</small></div></div>`;
}

function battleQHtml(side) {
  const b = g.battle;
  const defending = side === "d";
  const title = defending ? `${esc(player(b.att).name)} attacks ${esc(name(b.to))}. Defend it!` : `Battle for ${esc(name(b.to))}`;
  return `<div class="qcard"><div class="qhead"><span>Face-off ${b.round}</span>${qTags(b.q)}</div>
    <h2 style="font-size:26px">${title}</h2>
    ${vsHtml(b)}
    <div class="timer"><span id="tbar"></span></div>
    <p class="qtext">${esc(b.q.text)}</p>
    ${qBlock(b.q, side, false, null)}
  </div>`;
}

function faceoffHtml() {
  const b = g.battle;
  const half = (side, pid, done) => `<div class="half ${side === "d" ? "top" : ""}">
    <div class="who">${chip(pid)} ${esc(player(pid).name)} · ${side === "a" ? "attacking" : "defending"}</div>
    <p class="qtext">${esc(b.q.text)}</p>
    ${done ? `<div class="lock">Locked in</div>` : qBlock(b.q, side, false, null)}</div>`;
  return `<div class="fo" role="dialog" aria-modal="true">
    ${half("d", b.def, Boolean(b.d))}
    <div class="mid"><div class="qhead" style="justify-content:center">${qTags(b.q)}<span>Face-off ${b.round}: ${esc(name(b.from))} ${g.armies[b.from] - 1} vs ${esc(name(b.to))} ${g.armies[b.to]}</span></div>
      <div class="timer"><span id="tbar"></span></div></div>
    ${half("a", b.att, Boolean(b.a))}
  </div>`;
}

function verdictText(b, last) {
  const A = esc(player(b.att).name);
  const D = esc(player(b.def).name);
  switch (last.verdict) {
    case "attacker": return `${A} was right and ${D} wasn't. ${esc(name(b.to))} loses ${last.dLoss}.`;
    case "defender": return `${D} was right and ${A} wasn't. ${A} loses ${last.aLoss}.`;
    case "attacker-speed": return `Both right, but ${A} was faster. ${esc(name(b.to))} loses ${last.dLoss}.`;
    case "defender-speed": return `Both right, but ${D} was as fast or faster. ${A} loses ${last.aLoss}.`;
    default: return "Both missed. Nobody falls.";
  }
}

function revealHtml() {
  const b = g.battle;
  const last = b.last;
  const q = last.q;
  const aH = !isBot(g, b.att);
  const ans = (pid, x) => `<div class="ans">${chip(pid)}<span>${esc(player(pid).name)}: ${x.choice >= 0 ? esc(q.opts[x.choice]) : "no answer"}</span><span class="${x.correct ? "ok" : "no"}">${x.correct ? "Right" : "Wrong"} · ${(x.ms / 1000).toFixed(1)}s</span></div>`;
  let result = "";
  let buttons = "";
  if (b.over === "won") {
    result = `<h2 style="font-size:34px;color:${player(b.att).color}">${esc(player(b.att).name)} takes ${esc(name(b.to))}!</h2>`;
    if (aH && g.move) {
      const m = g.move;
      ui.n = Math.max(m.min, Math.min(m.max, ui.n || m.max));
      buttons = `<p class="muted" style="margin:0">Move armies into ${esc(name(b.to))}. ${esc(name(b.from))} keeps the rest.</p>
        <div class="stepper"><button data-act="n" data-d="-1" aria-label="Fewer">−</button><b>${ui.n}</b><button data-act="n" data-d="1" aria-label="More">+</button></div>
        <div class="row"><button class="btn" data-act="move">Move ${ui.n} in</button><button class="btn ghost small" data-act="n-max">All ${m.max}</button><button class="btn ghost small" data-act="n-half">Half</button></div>`;
    } else {
      buttons = `<button class="btn wide" data-act="seen">Continue</button>`;
    }
  } else if (b.over === "stalled") {
    result = `<h2 style="font-size:30px">${esc(player(b.def).name)} holds ${esc(name(b.to))}</h2><p class="muted" style="margin:0">${esc(name(b.from))} has no armies left to attack with.</p>`;
    buttons = `<button class="btn wide" data-act="seen">Back to the map</button>`;
  } else if (aH) {
    buttons = `<div class="row"><button class="btn" data-act="again">Next question</button><button class="btn ghost" data-act="retreat">Retreat</button></div>`;
  } else {
    buttons = `<button class="btn wide" data-act="seen">Continue</button>`;
  }
  return `<div class="qcard"><div class="qhead"><span>Battle for ${esc(name(b.to))} · face-off ${b.round}</span>${qTags(q)}</div>
    <p class="qtext" style="font-size:20px">${esc(q.text)}</p>
    <p class="verdict answer">Answer: ${esc(q.opts[q.ans])}</p>
    <div class="answers">${ans(b.att, last.a)}${ans(b.def, last.d)}</div>
    <p class="verdict">${verdictText(b, last)}</p>
    ${b.over === "won" ? "" : vsHtml(b)}
    ${result}${buttons}</div>`;
}

function overHtml() {
  const w = player(g.winner);
  const rows = [...g.players].sort((a, b) => ownedBy(g, b.id).length - ownedBy(g, a.id).length);
  return `<div class="qcard over"><div class="qhead"><span>Final · round ${g.round}</span></div>
    <h1 style="color:${w.color}">${esc(w.name)} wins</h1>
    <div class="stand">${rows.map((p) => `<div>${chip(p.id)}<span><b>${esc(p.name)}</b><br><em>${p.stats.asked ? Math.round((p.stats.right / p.stats.asked) * 100) : 0}% right of ${p.stats.asked} questions · ${p.stats.taken} states taken</em></span><b>${ownedBy(g, p.id).length}</b></div>`).join("")}</div>
    <div class="row"><button class="btn" data-act="rematch">Rematch</button><button class="btn ghost" data-act="setup">New game</button></div></div>`;
}

function menuHtml() {
  if (ui.rules) {
    return `<div class="qcard menu"><h2>How to play</h2>${rulesList()}
      <p class="muted" style="margin:0">Region bonuses: ${Object.entries(REGION_BONUS).map(([r, v]) => `${r} +${v}`).join(", ")}.</p>
      <button class="btn wide" data-act="rules-close">Back</button></div>`;
  }
  const regions = g.players.filter((p) => p.alive).map((p) => {
    const held = regionsHeld(g, board, p.id);
    return held.length ? `${esc(p.name)}: ${held.join(", ")}` : "";
  }).filter(Boolean);
  return `<div class="qcard menu"><h2>Menu</h2>
    <p class="muted" style="margin:0">${regions.length ? `Regions held. ${regions.join(". ")}.` : "Nobody holds a whole region yet."} Each player needs ${g.target} states to win.</p>
    <div class="row"><button class="btn ghost" data-act="rules">How to play</button><button class="btn ghost" data-act="mute" aria-pressed="${ui.muted}">${ui.muted ? "Sound on" : "Sound off"}</button></div>
    ${ui.confirmQuit ? `<div class="row"><span>End this game for everyone?</span><button class="btn small" data-act="quit-yes">End game</button><button class="btn ghost small" data-act="quit-no">Keep playing</button></div>` : `<button class="btn ghost" data-act="quit">End game and go to setup</button>`}
    <button class="btn wide" data-act="menu-close">Back to the game</button></div>`;
}

// ---------------------------------------------------------------- timer

let timerRaf = 0;
function questionKey() {
  const b = g.battle;
  if (b && b.q) return `b:${g.round}:${g.cur}:${b.to}:${b.round}:${b.q.id}`;
  if (g.phase === "draft" && g.draft.q && !g.draft.answer) return `d:${turnKey()}:${g.draft.q.id}`;
  return "";
}
function startTimer() {
  const key = questionKey();
  if (!key) return;
  if (ui.qKey !== key) { ui.qKey = key; ui.qStart = performance.now(); }
  cancelAnimationFrame(timerRaf);
  const tick = () => {
    if (questionKey() !== key) return;
    const left = Math.max(0, 1 - (performance.now() - ui.qStart) / ANSWER_MS);
    const bar = document.getElementById("tbar");
    if (bar) {
      bar.style.transform = `scaleX(${left})`;
      bar.style.background = left < 0.25 ? "var(--bad)" : "var(--gold)";
    }
    if (left <= 0) { timeout(); return; }
    timerRaf = requestAnimationFrame(tick);
  };
  timerRaf = requestAnimationFrame(tick);
}
function elapsed() {
  return Math.round(performance.now() - ui.qStart);
}
function timeout() {
  const b = g.battle;
  if (b && b.q) {
    if (!isBot(g, b.att) && !b.a) answerBattle(g, board, "a", -1, ANSWER_MS);
    if (g.battle && g.battle.q && !isBot(g, b.def) && !b.d) answerBattle(g, board, "d", -1, ANSWER_MS);
    sfx.wrong();
  } else if (g.phase === "draft" && g.draft.q && !g.draft.answer) {
    answerDraftPick(g, -1, ANSWER_MS);
    sfx.wrong();
  }
  afterChange();
}

// ---------------------------------------------------------------- map input

function applyView() {
  if (!svg) return;
  const h = (view.w * VB[3]) / VB[2];
  svg.setAttribute("viewBox", `${view.x} ${view.y} ${view.w} ${h}`);
  sizeBadges();
}
function clampView() {
  view.w = Math.max(VB[2] / 4, Math.min(VB[2], view.w));
  const h = (view.w * VB[3]) / VB[2];
  view.x = Math.max(0, Math.min(VB[2] - view.w, view.x));
  view.y = Math.max(0, Math.min(VB[3] - h, view.y));
}
function pxPerUnit() {
  const r = svg.getBoundingClientRect();
  const h = (view.w * VB[3]) / VB[2];
  return Math.min(r.width / view.w, r.height / h) || 1;
}
function toSvg(clientX, clientY) {
  const r = svg.getBoundingClientRect();
  const k = pxPerUnit();
  const h = (view.w * VB[3]) / VB[2];
  const ox = (r.width - view.w * k) / 2;
  const oy = (r.height - h * k) / 2;
  return [view.x + (clientX - r.left - ox) / k, view.y + (clientY - r.top - oy) / k];
}
function zoomAt(factor, cx, cy) {
  const [sx, sy] = cx == null ? [view.x + view.w / 2, view.y + (view.w * VB[3]) / VB[2] / 2] : toSvg(cx, cy);
  const w = Math.max(VB[2] / 4, Math.min(VB[2], view.w / factor));
  const f = w / view.w;
  view.x = sx - (sx - view.x) * f;
  view.y = sy - (sy - view.y) * f;
  view.w = w;
  clampView();
  applyView();
}
function sizeBadges() {
  if (!svg) return;
  const k = pxPerUnit();
  const r = Math.max(8, Math.min(26, 12 / k));
  const rl = Math.min(r, 20);
  for (const el of svg.querySelectorAll(".bd")) {
    const rr = board.states[el.dataset.id].leader ? rl : r;
    const c = el.querySelector("circle");
    c.setAttribute("r", rr.toFixed(1));
    el.querySelector("text").setAttribute("font-size", (rr * 1.15).toFixed(1));
  }
}

function bindMap() {
  const pts = new Map();
  let moved = false;
  let pinch = null;
  let last = null;
  svg.addEventListener("pointerdown", (e) => {
    svg.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    moved = false;
    last = [e.clientX, e.clientY];
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), w: view.w };
    }
  });
  svg.addEventListener("pointermove", (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2 && pinch) {
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const target = pinch.w * (pinch.d / d);
      zoomAt(view.w / target, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      moved = true;
      return;
    }
    const dx = e.clientX - last[0];
    const dy = e.clientY - last[1];
    if (!moved && Math.hypot(dx, dy) < 8) return;
    moved = true;
    const k = pxPerUnit();
    view.x -= dx / k;
    view.y -= dy / k;
    last = [e.clientX, e.clientY];
    clampView();
    applyView();
  });
  const up = (e) => {
    const wasTap = !moved && pts.size === 1;
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = null;
    if (!wasTap) return;
    const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-id]");
    if (hit && svg.contains(hit)) tapState(hit.dataset.id);
  };
  svg.addEventListener("pointerup", up);
  svg.addEventListener("pointercancel", (e) => { pts.delete(e.pointerId); pinch = null; });
  svg.addEventListener("wheel", (e) => { e.preventDefault(); zoomAt(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX, e.clientY); }, { passive: false });
  new ResizeObserver(() => sizeBadges()).observe(svg);
}

function tapState(id) {
  if (!g || g.phase === "over" || current(g).bot || g.battle || overlayKind()) return;
  const mine = g.owner[id] === g.cur;
  if (g.phase === "draft") {
    if (!mine) { toast(`${name(id)} belongs to ${player(g.owner[id]).name}.`); return; }
    ui.sel = id;
    if (g.reinf > 0) { place(g, id, 1); sfx.click(); }
  } else if (g.phase === "attack") {
    if (mine) {
      if (!canAttackFrom(g, board, id)) {
        toast(g.battlesLeft ? `${name(id)} needs 2 or more armies and an enemy neighbor.` : "No battles left this turn.");
        return;
      }
      ui.sel = id; ui.tgt = null;
    } else if (ui.sel && attackTargets(g, board, ui.sel).includes(id)) {
      ui.tgt = id;
    } else {
      toast(ui.sel ? `${name(id)} doesn't border ${name(ui.sel)}.` : "Pick one of your states first.");
      return;
    }
  } else if (g.phase === "fortify") {
    if (!mine) return;
    if (ui.sel && fortifyTargets(g, board, ui.sel).includes(id)) { ui.tgt = id; ui.n = g.armies[ui.sel] - 1; }
    else if (g.armies[id] >= 2) { ui.sel = id; ui.tgt = null; }
    else toast(`${name(id)} has only 1 army.`);
  }
  afterChange();
}

// ---------------------------------------------------------------- actions

function afterChange() {
  save();
  render();
  scheduleBots();
}

function scheduleBots() {
  clearTimeout(botTimer);
  if (!g || g.phase === "over" || !current(g).bot || overlayKind()) return;
  botTimer = setTimeout(() => {
    const before = g.log[0]?.n;
    const result = botStep(g, board, bank);
    const fresh = g.log.filter((e) => e.n > (before ?? 0));
    if (fresh.some((e) => e.kind === "take")) sfx.take();
    if (g.phase === "over") sfx.win();
    save();
    render();
    if (result === "step") scheduleBots();
  }, ui.fast ? 70 : 650);
}

const actions = {
  resume() {
    g = safeGet(SAVE_KEY);
    resetUi();
    ui.introSeen = turnKey();
    if (g.draft && g.draft.answer) ui.draftSeen = turnKey();
    view = { x: 0, y: 0, w: VB[2] };
    svg = null;
    afterChange();
  },
  "add-human"() { prefs.players.push({ name: `Player ${prefs.players.length + 1}`, bot: null }); savePrefs(); },
  "add-bot"() { prefs.players.push({ name: BOT_NAMES[prefs.players.length], bot: "pro" }); savePrefs(); },
  remove(el) { prefs.players.splice(Number(el.dataset.i), 1); savePrefs(); },
  mode(el) { prefs.mode = el.dataset.k; savePrefs(); },
  sport(el) {
    const k = el.dataset.k;
    prefs.sports = prefs.sports.includes(k) ? prefs.sports.filter((s) => s !== k) : [...prefs.sports, k];
    savePrefs();
  },
  start() { svg = null; startGame(); },
  menu() { ui.menu = true; ui.confirmQuit = false; render(); },
  "menu-close"() { ui.menu = false; ui.rules = false; afterChange(); },
  rules() { ui.rules = true; render(); },
  "rules-close"() { ui.rules = false; render(); },
  mute() { ui.muted = !ui.muted; render(); },
  quit() { ui.confirmQuit = true; render(); },
  "quit-no"() { ui.confirmQuit = false; render(); },
  "quit-yes"() { g = null; svg = null; safeSet(SAVE_KEY, null); resetUi(); clearTimeout(botTimer); render(); },
  setup() { g = null; svg = null; safeSet(SAVE_KEY, null); resetUi(); render(); },
  rematch() { svg = null; startGame(); },
  fast() { ui.fast = !ui.fast; render(); scheduleBots(); },
  zin() { zoomAt(1.4); },
  zout() { zoomAt(1 / 1.4); },
  zfit() { view = { x: 0, y: 0, w: VB[2] }; applyView(); },
  "intro-ok"() { ui.introSeen = turnKey(); afterChange(); },
  "draft-ok"() { ui.draftSeen = turnKey(); afterChange(); },
  trade() { const v = tradeCards(g); if (v) { toast(`Trophies traded for ${v} armies.`); sfx.right(); } afterChange(); },
  place(el) { if (ui.sel) place(g, ui.sel, Number(el.dataset.n)); sfx.click(); afterChange(); },
  undo() { undoPlace(g); afterChange(); },
  auto() {
    const border = ownedBy(g, g.cur).filter((id) => board.states[id].adj.some((n) => g.owner[n] !== g.cur));
    const pool = border.length ? border : ownedBy(g, g.cur);
    pool.sort((a, b) => g.armies[b] - g.armies[a]);
    for (let i = 0; g.reinf > 0; i++) place(g, pool[i % Math.min(3, pool.length)], 1);
    afterChange();
  },
  "to-attack"() { finishDraft(g); ui.sel = null; ui.tgt = null; afterChange(); },
  clear() { ui.sel = null; ui.tgt = null; afterChange(); },
  tgt(el) {
    ui.tgt = el.dataset.id;
    if (g.phase === "fortify") ui.n = g.armies[ui.sel] - 1;
    afterChange();
  },
  pair(el) { ui.sel = el.dataset.from; ui.tgt = el.dataset.id; afterChange(); },
  attack() {
    if (!ui.sel || !ui.tgt) return;
    startBattle(g, board, bank, ui.sel, ui.tgt);
    ui.n = g.armies[ui.sel] - 1;
    afterChange();
  },
  answer(el) {
    const side = el.dataset.side;
    const i = Number(el.dataset.i);
    if (side === "draft") {
      answerDraftPick(g, i, elapsed());
      if (g.draft.answer.correct) sfx.right();
      else sfx.wrong();
    } else {
      const b = g.battle;
      if (!b || !b.q || b[side]) return;
      answerBattle(g, board, side, i, elapsed());
      if (g.battle && g.battle.last) {
        const won = side === "a" ? ["attacker", "attacker-speed"] : ["defender", "defender-speed"];
        if (won.includes(g.battle.last.verdict)) sfx.right();
        else sfx.wrong();
        if (g.battle.over === "won") sfx.take();
      } else sfx.click();
    }
    afterChange();
  },
  again() { acknowledgeRound(g); nextQuestion(g, board, bank); afterChange(); },
  retreat() { retreat(g, board); ui.sel = null; ui.tgt = null; afterChange(); },
  seen() {
    acknowledgeRound(g);
    if (!g.battle) { ui.sel = null; ui.tgt = null; }
    afterChange();
  },
  move() {
    moveIn(g, ui.n);
    ui.sel = null;
    ui.tgt = null;
    if (g.phase === "over") sfx.win();
    afterChange();
  },
  n(el) {
    const max = g.move ? g.move.max : g.armies[ui.sel] - 1;
    ui.n = Math.max(1, Math.min(max, ui.n + Number(el.dataset.d)));
    render();
  },
  "n-max"() { ui.n = g.move ? g.move.max : g.armies[ui.sel] - 1; render(); },
  "n-half"() { ui.n = Math.max(1, Math.ceil((g.move ? g.move.max : g.armies[ui.sel] - 1) / 2)); render(); },
  "end-attack"() { endAttacks(g); ui.sel = null; ui.tgt = null; afterChange(); },
  fortify() {
    if (fortify(g, board, ui.sel, ui.tgt, ui.n)) { ui.sel = null; ui.tgt = null; }
    afterChange();
  },
  "end-turn"() { endTurn(g, board); ui.sel = null; ui.tgt = null; afterChange(); },
};

function savePrefs() {
  safeSet(PREFS_KEY, prefs);
  renderSetup();
}

document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-act]");
  if (!el || el.disabled) return;
  const fn = actions[el.dataset.act];
  if (fn) fn(el);
});
document.addEventListener("change", (e) => {
  const t = e.target;
  if (t.dataset.type != null) {
    const i = Number(t.dataset.type);
    prefs.players[i].bot = t.value === "human" ? null : t.value;
    if (prefs.players[i].bot && /^(You|Player \d)$/.test(prefs.players[i].name)) prefs.players[i].name = BOT_NAMES[i];
    savePrefs();
  }
});
document.addEventListener("input", (e) => {
  const t = e.target;
  if (t.dataset.name != null) { prefs.players[Number(t.dataset.name)].name = t.value; safeSet(PREFS_KEY, prefs); }
});
document.addEventListener("keydown", (e) => {
  if (!g || !["1", "2", "3", "4"].includes(e.key)) return;
  const opts = document.querySelectorAll(".opt:not([disabled])");
  if (opts.length === 4 && !document.querySelector(".fo")) opts[Number(e.key) - 1].click();
});

// ---------------------------------------------------------------- boot

function start(hot) {
  if (hot && hot.g) {
    g = hot.g;
    Object.assign(ui, hot.ui || {});
  }
  render();
  scheduleBots();
}
window.claude?.hot?.snapshot?.(() => ({ g, ui: { introSeen: ui.introSeen, draftSeen: ui.draftSeen, fast: ui.fast, muted: ui.muted } }));
if (window.claude?.hot?.ready) window.claude.hot.ready(start);
else start(window.claude?.hot?.data ?? {});
