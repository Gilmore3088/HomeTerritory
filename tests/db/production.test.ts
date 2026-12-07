// Real (non-playtest) leagues: the mode friends actually play. Every other DB
// suite drives test_mode leagues, so these cover what only production touches.
import assert from "node:assert/strict";
import test from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { admin, answerUntilResolved, createTestUser } from "./helpers.ts";

type Snapshot = {
  group: { id: string; invite_code: string; status: string; test_mode: boolean; season_length: number; timezone: string };
  season: { id: string; status: string; recap?: { standings?: unknown[] } } | null;
  is_my_turn: boolean;
  actions_remaining: number;
  members: Array<{ user_id: string; home_state: string | null; home_completed: boolean }>;
  scores: Array<{ user_id: string; cumulative_score: number }>;
};

async function snapshot(user: SupabaseClient, groupId: string): Promise<Snapshot> {
  const { data, error } = await user.rpc("group_snapshot", { p_group_id: groupId });
  assert.equal(error, null);
  return data as Snapshot;
}

async function realLeague(homeA: string, homeB: string) {
  const commish = await createTestUser("RealCommish");
  const mate = await createTestUser("RealMate");
  const created = await commish.rpc("create_group_v2", {
    p_name: "Real League", p_sports: ["NFL", "NBA", "MLB"], p_season_length: 7,
    p_opening_mode: "open", p_board_scope: "fifty", p_difficulty: "standard", p_test_mode: false,
  });
  assert.equal(created.error, null);
  const groupId = created.data as string;
  const lobby = await snapshot(commish, groupId);
  assert.equal((await mate.rpc("join_group", { p_invite_code: lobby.group.invite_code })).error, null);
  await commish.rpc("set_home_state", { p_group_id: groupId, p_home_state: homeA });
  await mate.rpc("set_home_state", { p_group_id: groupId, p_home_state: homeB });
  assert.equal((await commish.rpc("start_season", { p_group_id: groupId })).error, null);
  const started = await snapshot(commish, groupId);
  return { commish, mate, groupId, seasonId: started.season!.id };
}

test("a real league has no turns and no fast-forward", async () => {
  const { commish, mate, groupId, seasonId } = await realLeague("CO", "GA");

  const a = await snapshot(commish, groupId);
  const b = await snapshot(mate, groupId);
  assert.equal(a.group.test_mode, false);
  assert.equal(a.is_my_turn, true, "both players can always move in a real league");
  assert.equal(b.is_my_turn, true);
  assert.equal(a.group.season_length, 7, "the snapshot carries the season length for the header");
  assert.ok(a.group.timezone, "and the league timezone for the refresh copy");

  // Both act back to back -- no handoff in between.
  for (const [user, state] of [[commish, "CO"], [mate, "GA"]] as const) {
    const begun = await user.rpc("game_begin_action", { p_season_id: seasonId, p_territory_id: state, p_action_type: "home" });
    assert.equal(begun.error, null);
    await answerUntilResolved(user, (begun.data as { session_id: string }).session_id);
  }

  const forward = await commish.rpc("advance_group_day", { p_group_id: groupId });
  assert.ok(forward.error, "a commissioner cannot fast-forward a real league");
  assert.match(forward.error!.message, /playtest/i);
});

test("the snapshot scores a missed day and ends an overdue season without the cron", async () => {
  const { commish, groupId, seasonId } = await realLeague("WA", "ME");

  // Yesterday went unscored: the next player to open the app settles it.
  await admin.from("seasons").update({ last_scored_on: "2000-01-01" }).eq("id", seasonId);
  await snapshot(commish, groupId);
  const scored = await admin.from("daily_score_events").select("user_id").eq("season_id", seasonId);
  assert.equal((scored.data ?? []).length, 2, "opening the app scored the missed day for both players");

  // Opening it again the same day changes nothing.
  await snapshot(commish, groupId);
  const again = await admin.from("daily_score_events").select("user_id").eq("season_id", seasonId);
  assert.equal((again.data ?? []).length, 2, "a second look never double-scores");

  // The season's end has passed and no cron ran.
  await admin.from("seasons").update({ ends_at: new Date(Date.now() - 60_000).toISOString() }).eq("id", seasonId);
  const ended = await snapshot(commish, groupId);
  assert.equal(ended.season?.status, "ended");
  assert.ok(ended.season?.recap, "an ended season carries its recap for the final screen");
});

test("reopen_league: only the commissioner, only after the season, and it resets the lobby", async () => {
  const { commish, mate, groupId, seasonId } = await realLeague("MN", "LA");

  const early = await commish.rpc("reopen_league", { p_group_id: groupId });
  assert.ok(early.error, "a live season cannot be reopened");

  await admin.from("seasons").update({ ends_at: new Date(Date.now() - 60_000).toISOString() }).eq("id", seasonId);
  await snapshot(commish, groupId);

  const asMate = await mate.rpc("reopen_league", { p_group_id: groupId });
  assert.ok(asMate.error, "a member cannot reopen the league");

  const reopened = await commish.rpc("reopen_league", { p_group_id: groupId });
  assert.equal(reopened.error, null);
  const lobby = await snapshot(commish, groupId);
  assert.equal(lobby.group.status, "lobby");
  assert.equal(lobby.members.length, 2, "everyone stays in the league");
  assert.ok(lobby.members.every((member) => member.home_completed === false), "opening moves are owed again");

  // And the rematch actually starts.
  assert.equal((await commish.rpc("start_season", { p_group_id: groupId })).error, null);
  const next = await snapshot(commish, groupId);
  assert.equal(next.season?.status, "active");
  assert.notEqual(next.season?.id, seasonId, "the rematch is a new season");
  assert.ok(next.scores.every((score) => score.cumulative_score === 0), "the rematch starts level");
});

test("a question is never served twice to the same player in a season", async () => {
  const { commish, seasonId } = await realLeague("KS", "VT");
  const home = await commish.rpc("game_begin_action", { p_season_id: seasonId, p_territory_id: "KS", p_action_type: "home" });
  await answerUntilResolved(commish, (home.data as { session_id: string }).session_id);

  const seen = new Set<string>();
  const me = (await commish.auth.getUser()).data.user!.id;
  // Fail claims on purpose so the same state keeps asking for a question.
  for (let round = 0; round < 6; round += 1) {
    await admin.from("player_actions").update({ actions_remaining: 3 }).eq("season_id", seasonId).eq("user_id", me);
    await admin.from("cooldowns").delete().eq("season_id", seasonId).eq("user_id", me);
    const begun = await commish.rpc("game_begin_action", { p_season_id: seasonId, p_territory_id: "NE", p_action_type: "claim" });
    assert.equal(begun.error, null);
    const session = begun.data as { session_id: string; question: { options: string[]; format: string; time_limit: number } };
    // The payload deliberately carries no question id; read it off the attempt.
    const served = await admin
      .from("question_attempts").select("question_id")
      .eq("session_id", session.session_id).is("answered_at", null).single();
    const questionId = (served.data as { question_id: string }).question_id;
    assert.ok(!seen.has(questionId), "a repeat question was served in the same season");
    seen.add(questionId);
    if (session.question.format !== "free_fill") {
      assert.ok(session.question.options.length >= 4, "multiple choice always offers four options");
      assert.equal(session.question.time_limit, 15);
    } else {
      assert.equal(session.question.time_limit, 25);
    }
    await commish.rpc("game_submit_answer", { p_session_id: session.session_id, p_answer: "definitely wrong answer" });
  }
});

test("reporting a question refunds the move only three times a day", async () => {
  const { commish, seasonId } = await realLeague("ND", "SC");
  const home = await commish.rpc("game_begin_action", { p_season_id: seasonId, p_territory_id: "ND", p_action_type: "home" });
  await answerUntilResolved(commish, (home.data as { session_id: string }).session_id);
  const me = (await commish.auth.getUser()).data.user!.id;

  const refunds: boolean[] = [];
  for (let round = 0; round < 4; round += 1) {
    await admin.from("player_actions").update({ actions_remaining: 3 }).eq("season_id", seasonId).eq("user_id", me);
    await admin.from("cooldowns").delete().eq("season_id", seasonId).eq("user_id", me);
    const begun = await commish.rpc("game_begin_action", { p_season_id: seasonId, p_territory_id: "SD", p_action_type: "claim" });
    assert.equal(begun.error, null);
    const attempt = await admin
      .from("question_attempts").select("id")
      .eq("session_id", (begun.data as { session_id: string }).session_id).is("answered_at", null).single();
    const reported = await commish.rpc("report_question", { p_attempt_id: (attempt.data as { id: string }).id, p_reason: "Wrong answer key" });
    assert.equal(reported.error, null);
    refunds.push(Boolean((reported.data as { refunded?: boolean }).refunded));
  }
  assert.deepEqual(refunds, [true, true, true, false], "the fourth report in a day still files but costs the move");
});

test("a missed claim shows up in the snapshot as a cooldown, for that player only", async () => {
  const { commish, mate, groupId, seasonId } = await realLeague("CO", "GA");

  const begun = await commish.rpc("game_begin_action", { p_season_id: seasonId, p_territory_id: "WY", p_action_type: "claim", p_attack_id: null });
  assert.equal(begun.error, null);
  const sessionId = (begun.data as { session_id: string }).session_id;
  const missed = await commish.rpc("game_submit_answer", { p_session_id: sessionId, p_answer: "definitely not the answer" });
  assert.equal(missed.error, null);
  assert.equal((missed.data as { status: string }).status, "failed");

  type WithCooldowns = { cooldowns: Array<{ territory_id: string; expires_at: string }> };
  const mine = (await snapshot(commish, groupId)) as unknown as WithCooldowns;
  assert.deepEqual(mine.cooldowns.map((entry) => entry.territory_id), ["WY"]);
  assert.ok(Date.parse(mine.cooldowns[0].expires_at) > Date.now(), "the cooldown is still running");

  const theirs = (await snapshot(mate, groupId)) as unknown as WithCooldowns;
  assert.deepEqual(theirs.cooldowns, [], "another player's miss does not block me");
});

test("no active multiple-choice question names its own answer", async () => {
  const { data, error } = await admin.from("questions").select("question_text, correct_answer, options").eq("active", true).eq("format", "multiple_choice");
  assert.equal(error, null);
  const generic = new Set(["arena", "stadium", "field", "park", "center", "university", "college", "state", "city", "team", "bowl", "north", "south", "east", "west", "saint"]);
  const has = (text: string, word: string) => new RegExp(`\\b${word}\\b`, "i").test(text);
  const giveaways = (data ?? []).filter((q) => q.correct_answer.split(/[^A-Za-z]+/).some((raw: string) => {
    const word = raw.toLowerCase();
    return word.length >= 4 && !generic.has(word) && has(q.question_text, word) && (q.options as string[]).filter((o) => has(o, word)).length === 1;
  }));
  assert.deepEqual(giveaways.map((q) => q.question_text), []);
});

test("on day 1 a home state cannot be attacked until its owner has played the opening question", async () => {
  const { commish, mate, groupId, seasonId } = await realLeague("CO", "WY");
  const attack = () => commish.rpc("game_begin_action", { p_season_id: seasonId, p_territory_id: "WY", p_action_type: "attack", p_attack_id: null });

  const blocked = await attack();
  assert.match(blocked.error?.message ?? "", /protected until its owner plays their opening question/i);
  const before = await snapshot(commish, groupId);
  assert.equal(before.actions_remaining, 3, "a refused attack does not spend a move");

  const home = await mate.rpc("game_begin_action", { p_season_id: seasonId, p_territory_id: "WY", p_action_type: "home", p_attack_id: null });
  assert.equal(home.error, null);
  await answerUntilResolved(mate, (home.data as { session_id: string }).session_id);

  const allowed = await attack();
  assert.equal(allowed.error, null, "once the opening question is played the home is fair game");
});

test("from day 2 an unplayed home state can be attacked", async () => {
  const { commish, seasonId } = await realLeague("CO", "WY");
  assert.equal((await admin.from("seasons").update({ current_day: 2 }).eq("id", seasonId)).error, null);
  const attack = await commish.rpc("game_begin_action", { p_season_id: seasonId, p_territory_id: "WY", p_action_type: "attack", p_attack_id: null });
  assert.equal(attack.error, null, "an absent player cannot hold a state hostage");
});
