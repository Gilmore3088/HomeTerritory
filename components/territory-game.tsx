"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useGameData } from "@/hooks/game-data-context";
import type { View } from "@/lib/game-types";
import styles from "./territory-game-v2.module.css";
import AuthStage, { NewPasswordStage } from "./auth-stage";
import SeasonOver from "./season-over";
import LeagueEntry from "./league-entry";
import LobbyStage from "./lobby-stage";
import GameShell from "./game-shell";
import QuestionArena from "./question-arena";
import { GameMenu, Loading } from "./game-overlays";
import HowToPlay from "./how-to-play";
import PushAlertsButton from "./push-alerts";

const supabase = createClient();

export default function TerritoryGame() {
  const {
    session,
    authReady,
    recovery,
    endRecovery,
    groups,
    groupsReady,
    groupId,
    setGroupId,
    snapshot,
    operation,
    setOperation,
    result,
    setResult,
    busy,
    setBusy,
    toast,
    notify,
    loadGroups,
    loadSnapshot,
    beginAction,
  } = useGameData();
  const [view, setView] = useState<View>("map");
  const [selected, setSelected] = useState<string | null>(null);
  const [front, setFront] = useState<string | null>(null);
  const [leaguePicker, setLeaguePicker] = useState(false);
  const [entryOpen, setEntryOpen] = useState(false);
  const [rules, setRules] = useState(false);

  if (!authReady) return <Loading label="Loading the battlefield" />;
  const toastNode = toast ? <div className={`${styles.toast} ${toast.error ? styles.toastError : ""}`} role="status">{toast.text}</div> : null;
  if (!session) return <>{toastNode}<AuthStage notify={notify} /></>;
  if (recovery) return <>{toastNode}<NewPasswordStage onDone={endRecovery} notify={notify} /></>;
  // Wait for the first get_my_groups read: rendering the league-entry screen
  // before it settles flashed "join or create" at every player with leagues,
  // and left them stranded there if the read was still in flight.
  if (!groupsReady) return <Loading label="Finding your leagues" />;
  if (!groupId || groups.length === 0 || entryOpen) {
    return <>{toastNode}<LeagueEntry user={session.user} onCreated={(id) => { setEntryOpen(false); void loadGroups(id); }} notify={notify} onBack={entryOpen && groups.length > 0 ? () => setEntryOpen(false) : undefined} /></>;
  }
  if (!snapshot) return <Loading label="Syncing the map" />;
  if (operation || result) {
    return (
      <>{toastNode}<QuestionArena
        operation={operation}
        result={result}
        setOperation={setOperation}
        setResult={setResult}
        refresh={() => loadSnapshot()}
        notify={notify}
      /></>
    );
  }

  const me = snapshot.members.find((member) => member.user_id === snapshot.current_user_id);
  if (snapshot.group.status === "lobby" || !snapshot.season) {
    return (
      <>{toastNode}<LobbyStage
        snapshot={snapshot}
        groups={groups}
        groupId={groupId}
        setGroupId={setGroupId}
        refresh={() => loadSnapshot()}
        reloadGroups={() => loadGroups()}
        notify={notify}
      /></>
    );
  }

  const picker = leaguePicker ? (
    <GameMenu
      groups={groups}
      active={groupId}
      onPick={(id) => {
        setGroupId(id);
        window.localStorage.setItem("territory_group", id);
        setLeaguePicker(false);
        setSelected(null);
        setFront(null);
        setView("map");
      }}
      onClose={() => setLeaguePicker(false)}
      onJoinOrCreate={() => { setLeaguePicker(false); setEntryOpen(true); }}
      onHelp={() => { setLeaguePicker(false); setRules(true); }}
      onSignOut={async () => {
        const { error } = await supabase.auth.signOut();
        if (error) notify(`Could not sign out: ${error.message}`, true);
        else window.location.replace("/");
      }}
      alerts={<PushAlertsButton userId={session.user.id} notify={notify} className={styles.menuAlerts} />}
    />
  ) : rules ? <HowToPlay onClose={() => setRules(false)} /> : null;

  if (snapshot.season.status === "ended") {
    return (
      <>
        {toastNode}
        {picker}
        <SeasonOver
          snapshot={snapshot}
          hasOtherLeagues={groups.length > 1}
          openLeagues={() => setLeaguePicker(true)}
          refresh={() => loadSnapshot()}
          reloadGroups={() => loadGroups()}
          notify={notify}
        />
      </>
    );
  }

  return (
    <main className={styles.app}>
      {toastNode}
      {picker}
      <GameShell
        snapshot={snapshot}
        me={me}
        view={view}
        setView={setView}
        selected={selected}
        setSelected={setSelected}
        front={front}
        setFront={setFront}
        busy={busy}
        beginAction={beginAction}
        openLeagues={() => setLeaguePicker(true)}
        refill={async () => {
          setBusy(true);
          const { error } = await supabase.rpc("test_refill_actions", { p_group_id: snapshot.group.id });
          setBusy(false);
          if (error) notify(error.message, true);
          else {
            notify("Three playtest actions restored.");
            loadSnapshot();
          }
        }}
      />
    </main>
  );
}
