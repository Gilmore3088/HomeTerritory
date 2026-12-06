"use client";

import { dayNumber } from "@/lib/game-format";
import { memberColor } from "@/lib/game-constants";
import type { GroupRow, Snapshot } from "@/lib/game-types";
import styles from "./territory-game-v2.module.css";
import extra from "./production.module.css";

export function Loading({ label }: { label: string }) {
  return <main className={styles.loading}><div className={styles.loadingOrb} /><span>{label}</span></main>;
}

export function StandingsOverlay({ snapshot }: { snapshot: Snapshot }) {
  const ranked = [...snapshot.scores].sort((a, b) => b.cumulative_score - a.cumulative_score || b.state_count - a.state_count);
  return <section className={styles.overlayPage}><div className={styles.overlayHeading}><span>DAY {dayNumber(snapshot.season)}</span><h1>Standings</h1><p>Points reward holding ground every day, not a final-hour land grab.</p></div><div className={styles.rankingList}>{ranked.map((player, index) => <div key={player.user_id} className={styles.rankingRow}><div className={styles.rankNumber}>{index + 1}</div><span className={styles.rankingAvatar} style={{ background: memberColor(player) }}>{player.display_name.slice(0, 1)}</span><div><strong>{player.display_name}{player.user_id === snapshot.current_user_id ? " · You" : ""}</strong><small>{player.state_count} state{player.state_count === 1 ? "" : "s"}</small></div><b>{player.cumulative_score}</b></div>)}</div></section>;
}

export function FeedOverlay({ snapshot }: { snapshot: Snapshot }) {
  return <section className={styles.overlayPage}><div className={styles.overlayHeading}><span>LIVE LEAGUE</span><h1>Activity</h1><p>Every claim, attack and defense writes the story of the board.</p></div><div className={styles.feedList}>{snapshot.activity.length ? snapshot.activity.map((event) => <div key={event.id} className={styles.feedItem}><span>{event.territory_id ?? "•"}</span><div><strong>{event.message}</strong><small>{new Date(event.created_at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</small></div></div>) : <p className={styles.empty}>The map is quiet. The first correct answer changes that.</p>}</div></section>;
}

export function GameMenu({ groups, active, onPick, onClose, onJoinOrCreate, onHelp, onSignOut, alerts }: {
  groups: GroupRow[];
  active: string;
  onPick: (id: string) => void;
  onClose: () => void;
  onJoinOrCreate: () => void;
  onHelp: () => void;
  onSignOut: () => void;
  alerts?: React.ReactNode;
}) {
  return (
    <div className={styles.modalScrim} onClick={onClose}>
      <section className={styles.leagueModal} role="dialog" aria-modal="true" aria-label="Menu" onClick={(event) => event.stopPropagation()}>
        <div className={styles.modalHeader}><h2>Your leagues</h2><button onClick={onClose} aria-label="Close menu">×</button></div>
        {groups.map((group) => (
          <button key={group.id} className={`${styles.leagueOption} ${group.id === active ? styles.leagueOptionActive : ""}`} onClick={() => onPick(group.id)}>
            <div><strong>{group.name}</strong><small>{group.member_count} player{group.member_count === 1 ? "" : "s"} · {group.status === "lobby" ? "not started" : group.status === "ended" ? "season over" : "in season"}</small></div>
            <span>{group.invite_code}</span>
          </button>
        ))}
        <div className={extra.menuList}>
          <button type="button" onClick={onJoinOrCreate}>Join or create another league</button>
          <button type="button" onClick={onHelp}>How to play</button>
          {alerts}
          <button type="button" className={extra.danger} onClick={onSignOut}>Sign out</button>
        </div>
      </section>
    </div>
  );
}
