"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { memberColor } from "@/lib/game-constants";
import type { Snapshot } from "@/lib/game-types";
import extra from "./production.module.css";

const supabase = createClient();

/**
 * The season has ended: final table, champion, and the way into a rematch.
 * Reopening is the commissioner's call; everyone else sees who to nudge.
 */
export default function SeasonOver({ snapshot, hasOtherLeagues, openLeagues, refresh, reloadGroups, notify }: {
  snapshot: Snapshot;
  hasOtherLeagues: boolean;
  openLeagues: () => void;
  refresh: () => void;
  reloadGroups: () => void;
  notify: (text: string, error?: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const ranked = [...snapshot.scores].sort((a, b) => b.cumulative_score - a.cumulative_score || b.state_count - a.state_count);
  const champion = ranked[0];
  const isCommissioner = snapshot.group.commissioner_id === snapshot.current_user_id;
  const commissioner = snapshot.members.find((member) => member.user_id === snapshot.group.commissioner_id);
  const youWon = champion?.user_id === snapshot.current_user_id;

  async function rematch() {
    setBusy(true);
    const { error } = await supabase.rpc("reopen_league", { p_group_id: snapshot.group.id });
    setBusy(false);
    if (error) {
      notify(error.message, true);
      return;
    }
    notify("League reopened. Invite anyone new, then start the season.");
    reloadGroups();
    refresh();
  }

  return (
    <main className={extra.finalPage}>
      <div className={extra.finalInner}>
        <div>
          <div className={extra.finalKicker}>SEASON OVER · {snapshot.group.name.toUpperCase()}</div>
          <h1>{youWon ? "You own the map." : `${champion?.display_name ?? "Nobody"} owns the map.`}</h1>
        </div>
        {champion && (
          <div className={extra.champion}>
            <span style={{ background: memberColor(champion) }}>{champion.display_name.slice(0, 1).toUpperCase()}</span>
            <div><small>CHAMPION</small><strong>{champion.display_name}</strong></div>
            <b>{champion.cumulative_score}</b>
          </div>
        )}
        <div className={extra.finalList}>
          {ranked.map((player, index) => (
            <div key={player.user_id} className={extra.finalRow}>
              <i>{index + 1}</i>
              <div><strong>{player.display_name}{player.user_id === snapshot.current_user_id ? " · You" : ""}</strong><small>{player.state_count} state{player.state_count === 1 ? "" : "s"} held at the end</small></div>
              <b>{player.cumulative_score}</b>
            </div>
          ))}
        </div>
        <div className={extra.finalActions}>
          {isCommissioner
            ? <button type="button" disabled={busy} onClick={rematch}>{busy ? "Reopening…" : "Run it back — new season"}</button>
            : <p className={extra.waitNote}>{commissioner?.display_name ?? "The commissioner"} can start a new season with the same league.</p>}
          {hasOtherLeagues && <button type="button" className={extra.ghost} onClick={openLeagues}>Switch league</button>}
        </div>
      </div>
    </main>
  );
}
