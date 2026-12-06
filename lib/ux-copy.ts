import { actionRequiresBorder, actionSpendsMove } from "@/lib/game-rules";

/**
 * Result-screen copy. A timed-out question gets its own verdict so a player
 * who ran out of clock can tell that apart from answering wrong; every other
 * outcome keeps the server's message when one exists (the caller overlays
 * it), with these as the fallback lines.
 */
export function resultCopy(input: { status: string; timedOut: boolean; action?: string }): { title: string; message: string } {
  if (input.timedOut) {
    return {
      title: "Time's up",
      message: input.status === "failed"
        ? "The clock ran out before an answer landed. The map does not change."
        : "The clock ran out before an answer landed.",
    };
  }
  switch (input.status) {
    case "contested":
      return { title: "Challenge issued", message: "The defender is on the clock." };
    case "completed":
      if (input.action === "defend") return { title: "Line held", message: "The attack is repelled." };
      if (input.action === "fortify") return { title: "Garrison raised", message: "This state is harder to take." };
      if (input.action === "home") return { title: "Home ground held", message: "Your home state starts dug in." };
      return { title: "Territory secured", message: "The map changed." };
    case "void":
      return { title: "No harm done", message: "The situation changed before your answer landed. Your move was returned." };
    default:
      if (input.action === "defend") return { title: "State lost", message: "The attacker takes it." };
      if (input.action === "attack") return { title: "Attack repelled", message: "The border holds." };
      if (input.action === "home") return { title: "Shaky start", message: "Your home state starts exposed." };
      return { title: "Missed", message: "The map did not move." };
  }
}

/**
 * Why a territory action button is disabled, in words — or null when the
 * action is playable. Precedence: contested > no moves > cooldown >
 * already fortified > no shared border.
 */
export function blockedReason(input: {
  hasAction: boolean;
  actionsRemaining: number;
  contested: boolean;
  canTarget: boolean;
  onCooldown?: boolean;
  alreadyFortifiedToday?: boolean;
  kind?: string;
}): string | null {
  if (!input.hasAction) return null;
  const kind = input.kind ?? "claim";
  if (input.contested) return "An attack is already active here.";
  if (actionSpendsMove(kind) && input.actionsRemaining < 1) {
    return "No moves left today. Defending is still free.";
  }
  if (input.onCooldown) return "This state is cooling down after a missed claim.";
  if (input.alreadyFortifiedToday) return "You already fortified this state today.";
  if (actionRequiresBorder(kind) && !input.canTarget) return "You do not share a border with this state.";
  return null;
}

/**
 * Supabase auth errors are written for developers. These are the ones a
 * player actually meets, in words that say what to do next.
 */
export function authErrorCopy(message: string): string {
  const text = message.toLowerCase();
  if (text.includes("invalid login credentials")) return "That email and password don't match an account.";
  if (text.includes("email not confirmed")) return "Confirm your email first — check your inbox for the link.";
  if (text.includes("already registered") || text.includes("already been registered")) return "An account with that email already exists. Sign in instead.";
  if (text.includes("rate limit") || text.includes("too many")) return "Too many attempts. Wait a minute and try again.";
  if (text.includes("password") && (text.includes("at least") || text.includes("weak") || text.includes("short"))) return "Choose a password with at least 8 characters.";
  if (text.includes("failed to fetch") || text.includes("network")) return "Can't reach the server. Check your connection and try again.";
  return message;
}

/** Where the season stands, for the header: "Day 3 of 14", or "Final day". */
export function seasonDayLabel(day: number, length: number | null | undefined): string {
  if (!length) return `Day ${day}`;
  if (day >= length) return "Final day";
  return `Day ${day} of ${length}`;
}

/** One line telling an out-of-moves player when more arrive. */
export function refreshCopy(timezone: string | null | undefined): string {
  const zone = timezone ? timezone.split("/").pop()?.replace(/_/g, " ") : null;
  return zone
    ? `Three more moves arrive at midnight (${zone} time), up to five banked.`
    : "Three more moves arrive at midnight league time, up to five banked.";
}

/**
 * What a player sees when a game call fails. The engine's own refusals
 * ("Invite code not found", "No moves remaining") are already written for
 * players and pass through; plumbing failures never should.
 */
export function gameErrorCopy(message: string): string {
  const text = message.toLowerCase();
  if (text.includes("failed to fetch") || text.includes("networkerror") || text.includes("load failed")) {
    return "Can't reach the game server. Check your connection and try again.";
  }
  if (
    text.includes("schema cache") || /(function|relation|column|operator) .*does not exist/.test(text) || text.includes("pgrst")
    || text.includes("permission denied") || text.includes("violates") || text.includes("syntax error")
    || text.includes("jwt") || message.length > 140
  ) {
    return "Something went wrong on our side. Try again in a moment.";
  }
  return message;
}
