/**
 * Playtest tools (turn-based test leagues, action refill, day fast-forward)
 * are for the operator's own evaluation. They stay out of a production build
 * unless NEXT_PUBLIC_PLAYTEST_TOOLS=1 is set; the database separately refuses
 * every one of them outside a league created in test mode.
 */
export const PLAYTEST_TOOLS = process.env.NEXT_PUBLIC_PLAYTEST_TOOLS === "1";

export const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? "";
