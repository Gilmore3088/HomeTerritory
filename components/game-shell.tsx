"use client";

import { useMemo } from "react";
import { dayNumber, timeLeft } from "@/lib/game-format";
import { isTerritoryActionBlocked } from "@/lib/game-rules";
import { blockedReason, refreshCopy, seasonDayLabel } from "@/lib/ux-copy";
import { PLAYTEST_TOOLS } from "@/lib/flags";
import { ADJ, NEUTRAL, STATE_NAMES, memberColor } from "@/lib/game-constants";
import type { Attack, Member, Snapshot, Territory, View } from "@/lib/game-types";
import styles from "./territory-game-v2.module.css";
import TerritoryMap from "./territory-map";
import { FeedOverlay, StandingsOverlay } from "./game-overlays";

export default function GameShell({ snapshot, me, view, setView, selected, setSelected, front, setFront, busy, beginAction, openLeagues, refill }: {
  snapshot: Snapshot;
  me?: Member;
  view: View;
  setView: (view: View) => void;
  selected: string | null;
  setSelected: (state: string | null) => void;
  front: string | null;
  setFront: (userId: string | null) => void;
  busy: boolean;
  beginAction: (kind: string, state: string, attackId?: string) => void;
  openLeagues: () => void;
  refill: () => void;
}) {
  const memberMap = useMemo(() => Object.fromEntries(snapshot.members.map((member) => [member.user_id, member])), [snapshot.members]);
  const territoryMap = useMemo(() => Object.fromEntries(snapshot.territories.map((territory) => [territory.id, territory])), [snapshot.territories]);
  const myStates = snapshot.territories.filter((territory) => territory.owner_id === snapshot.current_user_id);
  const legalTargets = useMemo(() => {
    if (!myStates.length) return new Set(snapshot.territories.map((territory) => territory.id));
    const targets = new Set<string>();
    myStates.forEach((territory) => (territory.adjacent?.length ? territory.adjacent : ADJ[territory.id] ?? []).forEach((neighbor) => targets.add(neighbor)));
    return targets;
  }, [myStates, snapshot.territories]);
  const selectedTerritory = selected ? territoryMap[selected] : null;
  const selectedOwner = selectedTerritory?.owner_id ? memberMap[selectedTerritory.owner_id] : null;
  const pendingDefense = snapshot.attacks.find((attack) => attack.defender_id === snapshot.current_user_id && attack.status === "contested");
  // The opening question only exists while the home state is still held:
  // a player overrun before answering it plays on as a landless challenger.
  const homePending = Boolean(me?.home_state && !me.home_completed && territoryMap[me.home_state]?.owner_id === snapshot.current_user_id);
  const landless = myStates.length === 0;
  const myScore = snapshot.scores.find((score) => score.user_id === snapshot.current_user_id)?.cumulative_score ?? 0;
  const rivals = snapshot.members.filter((member) => member.user_id !== snapshot.current_user_id && snapshot.territories.some((territory) => territory.owner_id === member.user_id && (territory.adjacent ?? ADJ[territory.id] ?? []).some((neighbor) => territoryMap[neighbor]?.owner_id === snapshot.current_user_id)));

  // Twilight decay (the daily tick strips one garrison level from every
  // uncontested state over the season's last three days) finally gets a
  // surface: warn the day before it starts and label it while it runs.
  const seasonDay = snapshot.season?.current_day ?? dayNumber(snapshot.season);
  const seasonLength = snapshot.season
    ? snapshot.group.season_length ?? Math.max(1, Math.round((Date.parse(snapshot.season.ends_at) - Date.parse(snapshot.season.started_at)) / 86_400_000))
    : null;
  const twilightStartDay = seasonLength ? Math.max(1, seasonLength - 3) + 1 : null;
  const twilight = seasonLength !== null && twilightStartDay !== null
    ? seasonDay >= twilightStartDay
      ? { active: true, text: "Twilight phase: every uncontested state loses one garrison level each day until the season ends." }
      : seasonDay === twilightStartDay - 1
        ? { active: false, text: "Twilight begins tomorrow: uncontested states will lose one garrison level each day." }
        : null
    : null;

  let action: null | { kind: string; label: string; danger?: boolean } = null;
  if (selectedTerritory) {
    if (selectedTerritory.owner_id === snapshot.current_user_id && selectedTerritory.hold_level < 3 && !selectedTerritory.contested) action = { kind: "fortify", label: `Fortify to garrison ${selectedTerritory.hold_level + 1}` };
    else if (selectedTerritory.owner_id === null) action = { kind: "claim", label: "Claim · one Tier 1 question" };
    else if (selectedTerritory.owner_id !== snapshot.current_user_id) action = { kind: "attack", label: `Attack · ${selectedTerritory.hold_level === 1 ? 2 : 3} correct in a row`, danger: true };
  }
  const canTarget = Boolean(selectedTerritory && legalTargets.has(selectedTerritory.id) && !selectedTerritory.contested);
  // Day 1 truce: a home cannot be attacked until its owner has played their
  // opening question (the engine enforces this; the card explains it).
  const homeShielded = Boolean(selectedOwner && selectedTerritory && action?.kind === "attack" && seasonDay <= 1
    && selectedOwner.home_state === selectedTerritory.id && !selectedOwner.home_completed);
  const cooldown = selectedTerritory && action?.kind === "claim"
    ? snapshot.cooldowns?.find((entry) => entry.territory_id === selectedTerritory.id) ?? null
    : null;

  return (
    <>
      <header className={styles.gameHeader}>
        <button className={styles.brandButton} onClick={openLeagues}><span className={styles.logoMarkSmall}>T</span><div><strong>Territory</strong><small>{snapshot.group.name}</small></div></button>
        <button type="button" className={styles.profilePill} onClick={openLeagues} aria-label="Open menu: leagues, help and sign out"><span style={{ background: memberColor(me) }}>{me?.display_name.slice(0, 1).toUpperCase()}</span><div><strong>{me?.display_name}</strong><small>{seasonDayLabel(dayNumber(snapshot.season), snapshot.group.season_length)}</small></div></button>
      </header>

      {view === "map" && (
        <section className={styles.board}>
          <div className={styles.mapGlow} />
          {twilight && <div className={`${styles.twilightNote} ${twilight.active ? styles.twilightActive : ""}`}>{twilight.text}</div>}
          <TerritoryMap territories={snapshot.territories} members={snapshot.members} currentUser={snapshot.current_user_id} selected={selected} onSelect={(state) => { setSelected(state); setFront(null); }} front={front} />
          <div className={styles.hud}>
            <HudMetric value={snapshot.actions_remaining} label="Actions" danger={snapshot.actions_remaining === 0} />
            <HudMetric value={myStates.length} label="States" />
            <HudMetric value={myScore} label="Points" />
          </div>
          {rivals.length > 0 && <div className={styles.frontRail}><button className={!front ? styles.frontActive : ""} onClick={() => setFront(null)}>All</button>{rivals.map((rival) => <button key={rival.user_id} className={front === rival.user_id ? styles.frontActive : ""} onClick={() => { setFront(rival.user_id); setSelected(null); }}><span style={{ background: memberColor(rival) }} />{rival.display_name}</button>)}</div>}
          {!selectedTerritory && (
            <MissionDock
              snapshot={snapshot}
              me={me}
              defense={pendingDefense}
              homePending={homePending}
              landless={landless}
              busy={busy}
              beginAction={beginAction}
              refill={refill}
            />
          )}
          {selectedTerritory && (
            <TerritorySheet
              territory={selectedTerritory}
              owner={selectedOwner}
              currentUser={snapshot.current_user_id}
              homeState={me?.home_state ?? null}
              action={action}
              canTarget={canTarget}
              landless={landless}
              homeShielded={homeShielded}
              cooldownUntil={cooldown?.expires_at ?? null}
              actionsRemaining={snapshot.actions_remaining}
              busy={busy}
              onClose={() => setSelected(null)}
              onAction={() => action && beginAction(action.kind, selectedTerritory.id)}
            />
          )}
        </section>
      )}
      {view === "standings" && <StandingsOverlay snapshot={snapshot} />}
      {view === "feed" && <FeedOverlay snapshot={snapshot} />}
      <nav className={styles.bottomNav}>
        <button className={view === "map" ? styles.navActive : ""} onClick={() => setView("map")}>Map</button>
        <button className={view === "standings" ? styles.navActive : ""} onClick={() => setView("standings")}>Standings</button>
        <button className={view === "feed" ? styles.navActive : ""} onClick={() => setView("feed")}>Activity</button>
      </nav>
    </>
  );
}

function HudMetric({ value, label, danger }: { value: number; label: string; danger?: boolean }) {
  return <div className={styles.hudMetric}><strong className={danger ? styles.dangerText : ""}>{value}</strong><span>{label}</span></div>;
}

function MissionDock({ snapshot, me, defense, homePending, landless, busy, beginAction, refill }: {
  snapshot: Snapshot;
  me?: Member;
  defense?: Attack;
  homePending: boolean;
  landless: boolean;
  busy: boolean;
  beginAction: (kind: string, state: string, attackId?: string) => void;
  refill: () => void;
}) {
  if (defense) {
    return <div className={`${styles.missionDock} ${styles.missionDanger}`}><div><span>UNDER ATTACK · {timeLeft(defense.defense_deadline)}</span><h2>Defend {STATE_NAMES[defense.territory_id]}</h2><p>One answer decides who owns it. Defending never spends a move.</p></div><button disabled={busy} onClick={() => beginAction("defend", defense.territory_id, defense.id)}>Defend now</button></div>;
  }
  if (homePending && me?.home_state) {
    return <div className={styles.missionDock}><div><span>OPENING MOVE</span><h2>Secure {STATE_NAMES[me.home_state]}</h2><p>Answer once to raise your starting garrison.</p></div><button disabled={busy} onClick={() => beginAction("home", me.home_state!)}>Play question</button></div>;
  }
  if (snapshot.actions_remaining === 0) {
    return <div className={styles.missionDock}><div><span>ACTIONS SPENT</span><h2>Hold the line</h2><p>Claiming, attacking and fortifying each spend a move; defending is always free. {refreshCopy(snapshot.group.timezone)}</p></div>{PLAYTEST_TOOLS && snapshot.group.test_mode && <button disabled={busy} onClick={refill}>Refill test actions</button>}</div>;
  }
  if (landless) {
    return <div className={styles.missionDock}><div><span>OFF THE MAP</span><h2>Stage a comeback</h2><p>You hold no states, so the whole map is open: tap any state to claim or attack it.</p></div><div className={styles.actionCount}>{snapshot.actions_remaining}<small>left</small></div></div>;
  }
  return <div className={styles.missionDock}><div><span>YOUR MOVE</span><h2>Choose a border state</h2><p>Tap a neighboring state to claim or attack.</p></div><div className={styles.actionCount}>{snapshot.actions_remaining}<small>left</small></div></div>;
}

function TerritorySheet({ territory, owner, currentUser, homeState, action, canTarget, landless, homeShielded, cooldownUntil, actionsRemaining, busy, onClose, onAction }: {
  territory: Territory;
  owner?: Member | null;
  currentUser: string;
  homeState: string | null;
  action: null | { kind: string; label: string; danger?: boolean };
  canTarget: boolean;
  landless: boolean;
  homeShielded: boolean;
  cooldownUntil: string | null;
  actionsRemaining: number;
  busy: boolean;
  onClose: () => void;
  onAction: () => void;
}) {
  const mine = territory.owner_id === currentUser;
  const disabled = busy || homeShielded || Boolean(cooldownUntil) || Boolean(action && isTerritoryActionBlocked({
    kind: action.kind,
    contested: territory.contested,
    sharesBorder: canTarget,
    actionsRemaining,
  }));
  // The specific blocker (no moves / contested / no border) outranks the
  // generic explainer, so a greyed button always says why.
  const blocked = blockedReason({
    hasAction: Boolean(action),
    actionsRemaining,
    contested: territory.contested,
    canTarget,
    onCooldown: Boolean(cooldownUntil),
    kind: action?.kind,
  });
  const cooldownNote = blocked && cooldownUntil && blocked.includes("cooling down") ? ` Try again in ${timeLeft(cooldownUntil)}.` : "";
  return (
    <aside className={styles.territorySheet}>
      <button className={styles.sheetHandle} onClick={onClose} aria-label="Close territory details" />
      <div className={styles.sheetTitle}><div><span>{territory.region}</span><h2>{STATE_NAMES[territory.id]}</h2></div><div className={styles.stateCode}>{territory.id}</div></div>
      <div className={styles.ownerRow}><span style={{ background: owner ? memberColor(owner) : NEUTRAL }} /><strong>{owner ? mine ? "Your territory" : owner.display_name : "Unclaimed"}</strong><small>Garrison {territory.hold_level}{homeState === territory.id ? " · Home" : ""}</small></div>
      <p className={styles.sheetReason}>{homeShielded ? `${owner?.display_name ?? "Its owner"} hasn't played their opening question yet. Home states are protected until then, or until day 2.` : blocked ? `${blocked}${cooldownNote}` : mine ? "Fortify once per day — it spends a move — to increase the cost of stealing it." : landless ? "You hold no states, so you can strike anywhere on the map." : canTarget ? "This state touches your border." : "You do not share a border with this state."}</p>
      {action && <button className={`${styles.sheetAction} ${action.danger ? styles.sheetActionDanger : ""}`} disabled={disabled} onClick={onAction}>{action.label}</button>}
    </aside>
  );
}
