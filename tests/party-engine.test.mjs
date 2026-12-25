import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  answerBattle, attackTargets, botStep, cardSet, current, endAttacks, endTurn, finishDraft, newGame, nextTradeValue, pickQuestion,
  ownedBy, place, reinforcementsFor, roundOutcome, startBattle, startDraftPick, answerDraftPick,
} from "../party/engine.js";
import { QUESTIONS } from "../party/questions.js";

const data = JSON.parse(readFileSync(new URL("../party/data.json", import.meta.url), "utf8"));
const board = { states: data.states, regions: data.regions };
const bank = [...QUESTIONS, ...data.stateQuestions];
const COLORS = ["#d62839", "#2f6fdf", "#e9a800", "#1f9d55", "#7b4fd6", "#ef6c1a"];

function botGame(n, seed, mode = "quick") {
  const skills = ["rookie", "pro", "legend"];
  const players = Array.from({ length: n }, (_, i) => ({ name: `Bot ${i + 1}`, color: COLORS[i], bot: skills[i % 3] }));
  return newGame({ board, players, mode, seed });
}

function checkInvariants(g) {
  assert.equal(Object.keys(g.owner).length, 50);
  for (const id of Object.keys(g.owner)) {
    const moving = g.move && g.move.to === id;
    assert.ok(moving || g.armies[id] >= 1, `${id} has ${g.armies[id]} armies`);
    assert.ok(g.players[g.owner[id]].alive || moving, `${id} owned by an eliminated player`);
  }
}

test("question bank is well formed", () => {
  const ids = new Set();
  for (const q of bank) {
    assert.ok(!ids.has(q.id), `duplicate id ${q.id}`);
    ids.add(q.id);
    assert.ok([1, 2, 3].includes(q.d), `${q.id} difficulty`);
    assert.equal(q.w.length, 3, `${q.id} needs three wrong answers`);
    assert.ok(!q.w.includes(q.a), `${q.id} lists its answer as wrong`);
    assert.equal(new Set(q.w).size, 3, `${q.id} repeats a wrong answer`);
  }
  assert.ok(bank.length >= 350, `bank has ${bank.length} questions`);
});

test("the deal covers the map and reinforcements follow Risk rules", () => {
  const g = botGame(3, 7);
  checkInvariants(g);
  const counts = g.players.map((p) => ownedBy(g, p.id).length);
  assert.deepEqual(counts.sort(), [16, 17, 17]);
  assert.equal(g.target, 26);
  const r = reinforcementsFor(g, board, 0);
  assert.equal(r.base, Math.max(3, Math.floor(ownedBy(g, 0).length / 3)));
});

test("round outcomes reward knowledge, then speed", () => {
  const right = (ms) => ({ correct: true, ms });
  const wrong = { correct: false, ms: 20000 };
  assert.deepEqual(roundOutcome(right(5000), wrong), { verdict: "attacker", aLoss: 0, dLoss: 2 });
  assert.deepEqual(roundOutcome(wrong, right(5000)), { verdict: "defender", aLoss: 2, dLoss: 0 });
  assert.equal(roundOutcome(right(5000), wrong, 9, 4).dLoss, 9, "a clean hit lands the whole stack");
  assert.equal(roundOutcome(wrong, right(5000), 9, 6).aLoss, 6);
  assert.equal(roundOutcome(right(1000), right(2000), 9, 4).dLoss, 5, "a speed win lands half");
  assert.equal(roundOutcome(right(3000), right(4000)).verdict, "attacker-speed");
  assert.equal(roundOutcome(right(4000), right(4000)).verdict, "defender-speed");
  assert.deepEqual(roundOutcome(wrong, wrong), { verdict: "miss", aLoss: 0, dLoss: 0 });
});

test("trophy sets trade at escalating values", () => {
  assert.deepEqual(cardSet(["football", "football", "football"]), [0, 1, 2]);
  assert.deepEqual(cardSet(["baseball", "football", "basketball"]).sort(), [0, 1, 2]);
  assert.equal(cardSet(["football", "football", "baseball"]), null);
  const g = botGame(2, 1);
  const values = [];
  for (let i = 0; i < 8; i++) { values.push(nextTradeValue(g)); g.trades += 1; }
  assert.deepEqual(values, [4, 6, 8, 10, 10, 10, 10, 10]);
});

test("a human draft and attack resolve through answers", () => {
  const g = newGame({
    board,
    players: [{ name: "Me", color: COLORS[0], bot: null }, { name: "Bot", color: COLORS[1], bot: "pro" }],
    seed: 42,
  });
  const q = startDraftPick(g, bank);
  const before = g.reinf;
  answerDraftPick(g, q.ans, 3000);
  assert.equal(g.reinf, before + 2);
  const mine = ownedBy(g, 0);
  const from = mine.find((id) => board.states[id].adj.some((n) => g.owner[n] === 1));
  place(g, from, g.reinf);
  assert.ok(finishDraft(g));
  const to = attackTargets(g, board, from)[0];
  const b = startBattle(g, board, bank, from, to);
  assert.ok(b.q && b.d && !b.a, "bot defender answers up front, human attacker pending");
  const defBefore = g.armies[to];
  const stack = g.armies[from] - 1;
  answerBattle(g, board, "a", b.q.ans, 1000);
  assert.ok(b.last, "round resolved");
  if (!b.last.d.correct) assert.equal(g.armies[to], Math.max(0, defBefore - Math.max(2, stack)));
});

test("bot-only games always finish with a valid winner", () => {
  for (const n of [2, 3, 4, 6]) {
    for (const seed of [1, 2, 3, 4, 5]) {
      const g = botGame(n, seed * 101 + n);
      let steps = 0;
      while (g.phase !== "over") {
        const r = botStep(g, board, bank);
        assert.notEqual(r, "wait", "bots never wait on each other");
        assert.notEqual(r, "done", "a bot game always has a bot to move");
        if (steps % 25 === 0) checkInvariants(g);
        steps += 1;
        assert.ok(steps < 40000, `${n}-player game ${seed} did not finish`);
      }
      const w = g.players[g.winner];
      assert.ok(w.alive);
      assert.ok(ownedBy(g, w.id).length >= g.target || g.players.filter((p) => p.alive).length === 1);
    }
  }
});

test("a bot attacking a human waits for the human's defense", () => {
  const g = newGame({
    board,
    players: [{ name: "Bot", color: COLORS[1], bot: "legend" }, { name: "Me", color: COLORS[0], bot: null }],
    seed: 9,
  });
  let waited = false;
  for (let i = 0; i < 400 && !waited; i++) {
    if (current(g).bot) {
      if (botStep(g, board, bank) === "wait") waited = true;
    } else {
      startDraftPick(g, bank);
      answerDraftPick(g, -1, 0);
      place(g, ownedBy(g, 1)[0], g.reinf);
      finishDraft(g);
      endAttacks(g);
      endTurn(g, board);
    }
  }
  assert.ok(waited, "bot eventually attacks and waits");
  assert.ok(g.battle && g.battle.q && g.battle.a && !g.battle.d);
});

test("bot-only questions never use up the pool people draw from", () => {
  const g = botGame(4, 11);
  for (let i = 0; i < 400 && g.phase !== "over"; i++) botStep(g, board, bank);
  assert.equal(g.seen.length, 0);
});

test("a person sees every question once before any repeat, and none back to back", () => {
  const g = newGame({ board, players: [{ name: "A", bot: null }, { name: "B", bot: null }], sports: ["hockey"], seed: 3 });
  const pool = bank.filter((q) => q.s === "NHL").length;
  const ids = Array.from({ length: pool * 3 }, () => pickQuestion(g, bank).id);
  assert.equal(new Set(ids.slice(0, pool - 8)).size, pool - 8);
  for (let i = 5; i < ids.length; i++) assert.ok(!ids.slice(i - 5, i).includes(ids[i]), "recent question came back");
});
