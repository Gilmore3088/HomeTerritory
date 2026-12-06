"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { ALL_STATES, STATE_NAMES, memberColor } from "@/lib/game-constants";
import type { GroupRow, Snapshot } from "@/lib/game-types";
import { inviteLink } from "@/lib/invite";
import styles from "./territory-game-v2.module.css";
import extra from "./production.module.css";
import HowToPlay from "./how-to-play";
import TerritoryMap from "./territory-map";

const supabase = createClient();

export default function LobbyStage({ snapshot, groups, groupId, setGroupId, refresh, reloadGroups, notify }: {
  snapshot: Snapshot;
  groups: GroupRow[];
  groupId: string;
  setGroupId: (id: string) => void;
  refresh: () => void;
  reloadGroups: () => void;
  notify: (text: string, error?: boolean) => void;
}) {
  const me = snapshot.members.find((member) => member.user_id === snapshot.current_user_id);
  const commissioner = snapshot.group.commissioner_id === snapshot.current_user_id;
  const [homeState, setHomeState] = useState(me?.home_state ?? "");
  const [busy, setBusy] = useState(false);
  const [rules, setRules] = useState(false);
  const used = new Set(snapshot.members.map((member) => member.home_state).filter(Boolean) as string[]);
  // Homes other players have locked, drawn in their colours so nobody aims
  // for a state that is already gone.
  const takenHomes = snapshot.members.filter((member) => member.home_state).map((member) => ({
    id: member.home_state as string, name: STATE_NAMES[member.home_state as string], region: "", adjacent: [], owner_id: member.user_id, hold_level: 1, contested: false,
  }));
  const homesReady = snapshot.members.every((member) => member.home_state);

  async function saveHome() {
    setBusy(true);
    const { error } = await supabase.rpc("set_home_state", { p_group_id: snapshot.group.id, p_home_state: homeState });
    setBusy(false);
    if (error) notify(error.message, true);
    else {
      notify(`${STATE_NAMES[homeState]} is your home ground.`);
      refresh();
    }
  }
  async function shareInvite() {
    const url = inviteLink(window.location.origin, snapshot.group.invite_code);
    const text = `Join my Territory league "${snapshot.group.name}" — sports trivia for control of the map.`;
    if (navigator.share) {
      try {
        await navigator.share({ title: "Territory", text, url });
        return;
      } catch {
        // Share sheet dismissed or unavailable: fall through to the clipboard.
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      notify("Invite link copied.");
    } catch {
      notify(`Share this link: ${url}`);
    }
  }
  async function start() {
    setBusy(true);
    const { error } = await supabase.rpc("start_season", { p_group_id: snapshot.group.id });
    setBusy(false);
    if (error) notify(error.message, true);
    else {
      notify("Season started.");
      refresh();
      reloadGroups();
    }
  }

  return (
    <main className={styles.lobbyPage}>
      <div className={styles.lobbyMap}>
        <TerritoryMap territories={takenHomes} members={snapshot.members} currentUser={snapshot.current_user_id} selected={homeState || null} onSelect={(code) => { if (!used.has(code) || me?.home_state === code) setHomeState(code); else notify(`${STATE_NAMES[code]} is already taken.`); }} front={null} previewHome={homeState} />
      </div>
      <section className={styles.lobbySheet}>
        <div className={styles.lobbyHeader}>
          <div><span className={styles.kicker}>LEAGUE LOBBY</span><h1>{snapshot.group.name}</h1></div>
          <select value={groupId} onChange={(event) => setGroupId(event.target.value)}>{groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</select>
        </div>
        <div className={styles.inviteStrip}><span>Invite code</span><strong>{snapshot.group.invite_code}</strong><button onClick={async () => { try { await navigator.clipboard.writeText(snapshot.group.invite_code); notify("Invite code copied."); } catch { notify("Copy is unavailable here. Read the code out instead."); } }}>Copy</button></div>
        <div className={extra.shareRow}><button type="button" onClick={shareInvite}>Share invite link</button><button type="button" className={extra.ghost} onClick={() => setRules(true)}>How to play</button></div>
        <p className={extra.settingsLine}>{snapshot.group.test_mode ? "Playtest league: turn-based, and the commissioner advances the days by hand · " : ""}{snapshot.group.season_length ?? 14}-day season · {snapshot.group.board_scope === "lower48" ? "lower 48" : "all 50 states"} · {snapshot.group.opening_mode === "dealt" ? "map dealt out at the start" : "open map"} · {snapshot.group.difficulty ?? "standard"} difficulty · up to 8 players</p>
        <div className={styles.lobbyBody}>
          <div className={styles.homeChoice}>
            <div><span className={styles.kicker}>YOUR HOME GROUND</span><h2>{homeState ? STATE_NAMES[homeState] : "Choose a state"}</h2><p>Tap the map or use the list. Your opening question determines its first garrison.</p></div>
            <select value={homeState} onChange={(event) => setHomeState(event.target.value)}><option value="">Choose state</option>{ALL_STATES.map((code) => <option key={code} value={code} disabled={used.has(code) && me?.home_state !== code}>{STATE_NAMES[code]}</option>)}</select>
            <button className={styles.primaryButton} disabled={!homeState || busy} onClick={saveHome}>{me?.home_state ? "Update home state" : "Lock home state"}</button>
          </div>
          <div className={styles.playerRail}>{snapshot.members.map((member) => <div key={member.user_id} className={styles.playerAvatar}><span style={{ background: memberColor(member) }}>{member.display_name.slice(0, 1).toUpperCase()}</span><strong>{member.display_name}</strong><small>{member.home_state ?? "Choosing"}</small></div>)}</div>
          {commissioner && <button className={styles.startButton} disabled={busy || snapshot.members.length < 2 || !homesReady} onClick={start}>{!homesReady ? "Waiting for home states" : snapshot.members.length < 2 ? "Two people required" : "Start the season"}</button>}
          <button type="button" className={styles.textButton} onClick={() => supabase.auth.signOut()}>Sign out</button>
          {!commissioner && <p className={extra.waitNote}>{me?.home_state ? "You're set. The commissioner starts the season once everyone has picked a home state." : "Pick your home state. The commissioner starts the season once everyone is in."}</p>}
        </div>
      </section>
      {rules && <HowToPlay onClose={() => setRules(false)} />}
    </main>
  );
}
