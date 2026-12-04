// The map updates on other phones through Supabase Realtime. This proves the
// exact subscriptions the client opens (hooks/use-game-state.ts) deliver row
// changes to a league member under RLS -- and to nobody outside the league.
// Needs the stack's realtime service; set SUPABASE_TEST_SKIP_REALTIME=1 on a
// stack started without it.
import assert from "node:assert/strict";
import test from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { answerUntilResolved, createTestUser } from "../db/helpers.ts";

const TABLES = ["season_territories", "attacks", "activity_events", "player_actions"] as const;

function listen(client: SupabaseClient, seasonId: string, seen: Set<string>): Promise<() => Promise<void>> {
  return new Promise((resolve, reject) => {
    let channel = client.channel(`territory-v2-${seasonId}-${crypto.randomUUID()}`);
    for (const table of TABLES) {
      channel = channel.on(
        "postgres_changes" as never,
        { event: "*", schema: "public", table, filter: `season_id=eq.${seasonId}` } as never,
        () => { seen.add(table); },
      );
    }
    const timer = setTimeout(() => reject(new Error("realtime subscription did not connect in 30s")), 30_000);
    // SUBSCRIBED only means the socket joined; row changes flow once the
    // server confirms its database listener with a "system" ok message.
    channel = channel.on("system" as never, {} as never, (message: { status?: string; extension?: string }) => {
      if (message.extension === "postgres_changes" && message.status === "ok") {
        clearTimeout(timer);
        resolve(async () => { await client.removeChannel(channel); });
      }
    });
    channel.subscribe((status) => {
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        clearTimeout(timer);
        reject(new Error(`realtime subscription failed: ${status}`));
      }
    });
  });
}

test("a rival's move reaches league members over realtime, and only them", { skip: process.env.SUPABASE_TEST_SKIP_REALTIME === "1" }, async () => {
  const commish = await createTestUser("LiveCommish");
  const mate = await createTestUser("LiveMate");
  const outsider = await createTestUser("LiveOutsider");

  const created = await commish.rpc("create_group_v2", {
    p_name: "Live League", p_sports: ["NFL", "NBA"], p_season_length: 7,
    p_opening_mode: "open", p_board_scope: "fifty", p_difficulty: "standard", p_test_mode: false,
  });
  assert.equal(created.error, null);
  const groupId = created.data as string;
  const lobby = (await commish.rpc("group_snapshot", { p_group_id: groupId })).data as { group: { invite_code: string } };
  await mate.rpc("join_group", { p_invite_code: lobby.group.invite_code });
  await commish.rpc("set_home_state", { p_group_id: groupId, p_home_state: "OR" });
  await mate.rpc("set_home_state", { p_group_id: groupId, p_home_state: "NC" });
  assert.equal((await commish.rpc("start_season", { p_group_id: groupId })).error, null);
  const seasonId = ((await commish.rpc("group_snapshot", { p_group_id: groupId })).data as { season: { id: string } }).season.id;

  const memberSaw = new Set<string>();
  const outsiderSaw = new Set<string>();
  for (const client of [mate, outsider]) {
    const token = (await client.auth.getSession()).data.session!.access_token;
    await client.realtime.setAuth(token);
  }
  const stopMember = await listen(mate, seasonId, memberSaw);
  const stopOutsider = await listen(outsider, seasonId, outsiderSaw);

  try {
    // The commissioner plays: opening question, then a claim next door.
    const home = await commish.rpc("game_begin_action", { p_season_id: seasonId, p_territory_id: "OR", p_action_type: "home" });
    assert.equal(home.error, null);
    await answerUntilResolved(commish, (home.data as { session_id: string }).session_id);
    const claim = await commish.rpc("game_begin_action", { p_season_id: seasonId, p_territory_id: "ID", p_action_type: "claim" });
    assert.equal(claim.error, null);
    await answerUntilResolved(commish, (claim.data as { session_id: string }).session_id);

    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline && !(memberSaw.has("season_territories") && memberSaw.has("activity_events") && memberSaw.has("player_actions"))) {
      await new Promise((done) => setTimeout(done, 250));
    }
    assert.ok(memberSaw.has("season_territories"), `the member's map hears the claim (heard: ${[...memberSaw].join(",") || "nothing"})`);
    assert.ok(memberSaw.has("activity_events"), "the member's feed hears the claim");
    assert.ok(memberSaw.has("player_actions"), "the member hears the spent move");
    assert.equal(outsiderSaw.size, 0, "a player outside the league hears nothing");
  } finally {
    await stopMember();
    await stopOutsider();
  }
});
