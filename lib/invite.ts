const STORAGE_KEY = "territory_invite";
const CODE_PATTERN = /^[A-Z0-9]{8}$/;

/** Normalizes whatever a player pasted or a link carried into an invite code, or null. */
export function parseInviteCode(value: string | null | undefined): string | null {
  if (!value) return null;
  const code = value.trim().toUpperCase();
  return CODE_PATTERN.test(code) ? code : null;
}

/** The link a commissioner shares: opening it carries the code through signup. */
export function inviteLink(origin: string, code: string): string {
  return `${origin.replace(/\/$/, "")}/?join=${encodeURIComponent(code)}`;
}

/** Pulls `?join=CODE` out of a query string. */
export function inviteFromSearch(search: string): string | null {
  return parseInviteCode(new URLSearchParams(search).get("join"));
}

export function rememberInvite(code: string): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, code);
  } catch {
    // Private-mode storage failures only cost the auto-join convenience.
  }
}

export function pendingInvite(): string | null {
  try {
    return parseInviteCode(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

export function clearInvite(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to clear.
  }
}
