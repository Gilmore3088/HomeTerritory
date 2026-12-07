"use client";

import styles from "./territory-game-v2.module.css";
import extra from "./production.module.css";

const RULES: Array<[string, string]> = [
  ["Answer to move", "Every move is a sports trivia question tied to the state you tap. Get it right and the map changes."],
  ["Three moves a day", "You get three new moves at midnight league time and can bank up to five. Claiming, attacking and fortifying each spend one."],
  ["Claim, then push out", "Claim empty states that touch your border with one correct answer. A miss puts that state on a six-hour cooldown for you."],
  ["Attack a rival", "Answer two in a row to challenge a lightly held state, three for a fortified one. The owner then has 24 hours to defend. On day 1, a home state is safe until its owner has played their opening question."],
  ["Defending is free", "One answer decides it. Get it right and you keep the state and strengthen it. Miss it, or let the clock run out, and the attacker takes it."],
  ["Fortify what matters", "Raise a state's garrison (up to 3) once a day so it takes more answers to steal."],
  ["Points every night", "At midnight you score a point per state, plus bonuses for full garrisons, whole regions, holding both coasts, and answering in three or more sports that day."],
  ["Most points wins", "The season runs a fixed number of days. In the last three, garrisons decay, so the endgame is wide open."],
];

export default function HowToPlay({ onClose }: { onClose: () => void }) {
  return (
    <div className={styles.modalScrim} onClick={onClose}>
      <section className={extra.rules} role="dialog" aria-modal="true" aria-label="How to play" onClick={(event) => event.stopPropagation()}>
        <h2>How to play</h2>
        <ol>
          {RULES.map(([title, body], index) => (
            <li key={title}><b>{index + 1}</b><div><strong>{title}</strong><span>{body}</span></div></li>
          ))}
        </ol>
        <button type="button" className={extra.rulesClose} onClick={onClose}>Got it</button>
      </section>
    </div>
  );
}
