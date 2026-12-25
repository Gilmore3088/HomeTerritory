import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as E from "../party/engine.js";
import { QUESTIONS } from "../party/questions.js";

const board = JSON.parse(readFileSync(new URL("../party/data.json", import.meta.url), "utf8"));
const bank = [...QUESTIONS, ...board.stateQuestions];
const party = (n = 3, seed = 5, rounds = 5) => E.newGame({ names: ["Ana", "Ben", "Cy", "Di", "Ed", "Flo"].slice(0, n), rounds, seed, bank });
const go = (g, right = true) => {
  const id = E.targets(g, board)[0];
  assert.ok(E.choose(g, board, bank, id));
  E.answer(g, right ? g.q.ans : (g.q.ans + 1) % 4);
  return id;
};

test("question bank is well formed", () => {
  assert.equal(new Set(bank.map((q) => q.id)).size, bank.length);
  for (const q of bank) {
    assert.ok([1, 2, 3].includes(q.d));
    assert.equal(new Set([q.a, ...q.w]).size, 4, q.id);
  }
});

test("banking keeps a run and passes the turn", () => {
  const g = party();
  go(g); E.goAgain(g); go(g); E.bankRun(g);
  assert.equal(E.count(g, 0), 2);
  assert.equal(E.current(g), 1);
});

test("a miss loses only this turn's states and gives stolen ones back", () => {
  const g = party(2);
  const first = go(g); E.bankRun(g);
  const start = board.states[first].adj[0];
  E.choose(g, board, bank, start); E.answer(g, g.q.ans); E.goAgain(g);
  E.choose(g, board, bank, first); E.answer(g, g.q.ans);
  assert.equal(g.owner[first], 1);
  E.goAgain(g); go(g, false);
  assert.equal(g.owner[first], 0, "stolen state returns to its owner");
  assert.equal(E.count(g, 1), 0);
  assert.equal(E.count(g, 0), 1, "banked states are safe");
});

test("one other player can take the state on a rebound", () => {
  const g = party();
  const id = go(g, false);
  assert.equal(g.phase, "rebound");
  E.rebound(g, 0, g.q.ans);
  assert.equal(g.phase, "rebound", "the player who missed can't rebound");
  E.rebound(g, 2, g.q.ans);
  assert.equal(g.owner[id], 2);
  assert.equal(g.phase, "missed");
});

test("a run stops at the maximum", () => {
  const g = party();
  for (let i = 0; i < E.MAX_RUN; i++) { go(g); if (i < E.MAX_RUN - 1) assert.ok(E.canGoAgain(g)); E.goAgain(g); }
  assert.equal(g.phase, "decide");
  assert.ok(!E.canGoAgain(g));
});

test("random games always end on time, without repeats", () => {
  for (let seed = 1; seed <= 60; seed++) {
    const g = party(2 + (seed % 5), seed, 8);
    const ids = [];
    let guard = 0;
    while (g.phase !== "over" && guard++ < 3000) {
      if (g.phase === "pick") { E.choose(g, board, bank, E.pickOne(g, E.targets(g, board))); ids.push(g.q.id); }
      else if (g.phase === "ask") E.answer(g, E.rand(g) < 0.65 ? g.q.ans : -1);
      else if (g.phase === "decide") { if (E.canGoAgain(g) && g.run.length < 2) E.goAgain(g); else E.bankRun(g); }
      else if (g.phase === "rebound") E.rebound(g, (E.current(g) + 1) % g.players.length, 0);
      else E.nextTurn(g);
    }
    assert.equal(g.phase, "over");
    assert.equal(g.turn, 8 * g.players.length);
    assert.equal(new Set(ids).size, ids.length);
  }
});

test("everyone on a challenge link gets the same questions", () => {
  const make = () => E.newGame({ names: ["x"], seed: 987654, bank, challenge: true });
  const a = make(), b = make();
  assert.deepEqual(a.deck, b.deck);
  assert.equal(new Set(a.deck.flat().map((q) => q.id)).size, 25);
  const all = E.targets(a, board);
  E.choose(a, board, bank, all[0]); E.choose(b, board, bank, all[30]);
  assert.equal(a.q.id, b.q.id);
});

test("challenge links round-trip and reject junk", () => {
  assert.deepEqual(E.readChallenge("#" + E.challengeHash(4294967295, 14, "Jay <b>!")), { seed: 4294967295, score: 14, name: "Jayb" });
  for (const bad of ["", "#x", "#vs-abc-99-Jay", "#vs-abc-5-<img>"]) assert.equal(E.readChallenge(bad), null);
});
