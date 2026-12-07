"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useGameData } from "@/hooks/game-data-context";
import { PLAYTEST_TOOLS } from "@/lib/flags";
import styles from "./game-runtime-controls.module.css";

const supabase = createClient();

export default function GameRuntimeControls() {
  const { session, snapshot, operation, loadSnapshot, advanceGroupDay } = useGameData();
  const [busy, setBusy] = useState<"turn" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const messageTimer = useRef<number | null>(null);

  const isCommissioner = Boolean(snapshot && snapshot.group.commissioner_id === snapshot.current_user_id);

  const state = useMemo(() => {
    if (!session || !snapshot) return null;
    const hasDefense = Boolean(
      snapshot.attacks?.some((a) => a.defender_id === snapshot.current_user_id && a.status === "contested"),
    );
    return {
      groupId: snapshot.group.id,
      testMode: Boolean(snapshot.group.test_mode),
      isMyTurn: snapshot.is_my_turn !== false,
      currentTurnName: snapshot.season?.current_turn_name ?? "Another player",
      turnNumber: snapshot.season?.turn_number ?? 1,
      movesRemaining: snapshot.actions_remaining ?? 0,
      hasDefense,
      activeAttemptId: operation?.question?.attempt_id ?? null,
    };
  }, [session, snapshot, operation]);

  const waiting = useMemo(
    () => Boolean(state?.testMode && !state.isMyTurn && !state.hasDefense && !state.activeAttemptId),
    [state],
  );

  useEffect(() => {
    document.body.dataset.territoryWaiting = waiting ? "true" : "false";
    return () => {
      delete document.body.dataset.territoryWaiting;
    };
  }, [waiting]);

  // On phones the bar is pinned under the header, so the page below it needs
  // to know to make room.
  const barShown = Boolean(state?.testMode && snapshot?.season?.status === "active" && !state.activeAttemptId);
  useEffect(() => {
    document.body.dataset.territoryTurnbar = barShown ? "true" : "false";
    return () => {
      delete document.body.dataset.territoryTurnbar;
    };
  }, [barShown]);

  // The old 5s poll used to reset the banner line; since the P2a data merge
  // nothing did, so "X is up" lingered until the next end-turn.
  function flashMessage(text: string) {
    if (messageTimer.current) window.clearTimeout(messageTimer.current);
    setMessage(text);
    messageTimer.current = window.setTimeout(() => setMessage(null), 6000);
  }
  useEffect(() => () => {
    if (messageTimer.current) window.clearTimeout(messageTimer.current);
  }, []);

  async function endTurn() {
    if (!state || busy || state.activeAttemptId || !state.isMyTurn) return;
    setBusy("turn");
    setMessage(null);
    const { data, error } = await supabase.rpc("end_test_turn", { p_group_id: state.groupId });
    setBusy(null);

    if (error) {
      flashMessage(error.message);
      await loadSnapshot();
      return;
    }

    const result = data as { next_display_name?: string };
    flashMessage(`${result.next_display_name ?? "The next player"} is up.`);
    await loadSnapshot();
  }

  if (!session) return null;

  return (
    <>
      {state && barShown && (
        <aside className={`${styles.turn} ${state.isMyTurn ? styles.yourTurn : styles.waiting}`} aria-live="polite">
          <div>
            <span>TURN {state.turnNumber}</span>
            <strong>{state.isMyTurn ? "Your turn" : `${state.currentTurnName}’s turn`}</strong>
            <small>
              {message ?? (state.isMyTurn
                ? `${state.movesRemaining} move${state.movesRemaining === 1 ? "" : "s"} remaining`
                : state.hasDefense
                  ? "You may defend while waiting — defending never spends a move."
                  : "The map is read-only until your turn.")}
            </small>
          </div>
          {PLAYTEST_TOOLS && isCommissioner && (
            <button type="button" className={styles.advance} onClick={() => advanceGroupDay()} disabled={Boolean(busy)}>
              Next day
            </button>
          )}
          {state.isMyTurn && (
            <button type="button" onClick={endTurn} disabled={busy === "turn"}>
              {busy === "turn" ? "Ending…" : "End turn"}
            </button>
          )}
        </aside>
      )}
    </>
  );
}
