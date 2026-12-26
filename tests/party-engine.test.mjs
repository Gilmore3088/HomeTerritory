import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as E from "../party/engine.js";
import { QUESTIONS } from "../party/questions.js";

const board = JSON.parse(readFileSync(new URL("../party/data.json", import.meta.url), "utf8"));
const bank = QUESTIONS;
const party = (n = 3, seed = 5, rounds = 5) => E.newGame({ names: ["Ana", "Ben", "Cy", "Di", "Ed", "Flo"].slice(0, n), rounds, seed, bank });
const go = (g, right = true) => {
  const id = E.targets(g, board)[0];
  assert.ok(E.choose(g, board, id));
  E.answer(g, right ? g.q.ans : (g.q.ans + 1) % 4);
  return id;
};

test("every state has two questions at each level, none of them naming its answer", () => {
  assert.equal(new Set(bank.map((q) => q.id)).size, bank.length);
  for (const st of Object.keys(board.states)) {
    const mine = bank.filter((q) => q.st === st);
    for (const d of [1, 2, 3]) assert.equal(mine.filter((q) => q.d === d).length, 2, `${st} level ${d}`);
    for (const q of mine) {
      assert.equal(new Set([q.a, ...q.w]).size, 4, q.id);
      assert.ok(!q.q.toLowerCase().includes(q.a.toLowerCase()), `${q.id} gives itself away`);
    }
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
  E.choose(g, board, start); E.answer(g, g.q.ans); E.goAgain(g);
  E.choose(g, board, first); E.answer(g, g.q.ans);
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

test("the question is always about the state, and gets harder as you go again", () => {
  const g = party(1);
  for (const d of [1, 2, 3, 3, 3]) {
    const id = go(g);
    assert.equal(g.q.id.slice(0, 2), id);
    assert.equal(g.q.d, d);
    E.goAgain(g);
  }
});

test("random games end on time, and a state repeats a question only once all six are used", () => {
  for (let seed = 1; seed <= 60; seed++) {
    const g = party(2 + (seed % 5), seed, 8);
    const asked = {};
    let guard = 0;
    while (g.phase !== "over" && guard++ < 3000) {
      if (g.phase === "pick") {
        const id = E.pickOne(g, E.targets(g, board));
        E.choose(g, board, id);
        const seen = (asked[id] ||= []);
        assert.ok(seen.length >= 6 || !seen.includes(g.q.id), `${g.q.id} repeated`);
        assert.notEqual(seen.at(-1), g.q.id);
        seen.push(g.q.id);
      } else if (g.phase === "ask") E.answer(g, E.rand(g) < 0.65 ? g.q.ans : -1);
      else if (g.phase === "decide") { if (E.canGoAgain(g) && g.run.length < 2) E.goAgain(g); else E.bankRun(g); }
      else if (g.phase === "rebound") E.rebound(g, (E.current(g) + 1) % g.players.length, 0);
      else E.nextTurn(g);
    }
    assert.equal(g.phase, "over");
    assert.equal(g.turn, 8 * g.players.length);
  }
});

test("a challenge puts the same question behind a state, whatever was picked before", () => {
  const make = () => E.newGame({ names: ["x"], seed: 987654, bank, challenge: true });
  const a = make(), b = make();
  assert.deepEqual(a.deck, b.deck);
  E.choose(b, board, "TX"); E.answer(b, -1); E.nextTurn(b);
  E.choose(a, board, "FL"); E.choose(b, board, "FL");
  assert.deepEqual(a.q, b.q);
});

test("challenge links round-trip and reject junk", () => {
  assert.deepEqual(E.readChallenge("#" + E.challengeHash(4294967295, 14, "Jay <b>!")), { seed: 4294967295, score: 14, name: "Jayb" });
  for (const bad of ["", "#x", "#go-abc-99-Jay", "#go-abc-5-<img>"]) assert.equal(E.readChallenge(bad), null);
});
