import type { SessionResponse } from "@battleship/shared";

export interface StoredSession {
  gameId: string;
  roomCode: string;
  playerId: string;
  playerToken: string;
}

/**
 * Session storage, deliberately per tab.
 *
 * The token is the player's only credential (§25), so it is kept out of
 * `localStorage`: `sessionStorage` is scoped to one tab, is cleared when the tab
 * closes, and still survives a refresh — which is exactly what reconnection
 * needs (§26). It also means two tabs on one machine are two different players,
 * which makes local play testable.
 *
 * A production deployment should move this to a Secure, HttpOnly cookie so the
 * token is not reachable from JavaScript at all.
 */
const KEY_PREFIX = "battleship:session:";

function key(roomCode: string): string {
  return `${KEY_PREFIX}${roomCode.toUpperCase()}`;
}

export function saveSession(session: SessionResponse): StoredSession {
  const stored: StoredSession = {
    gameId: session.gameId,
    roomCode: session.roomCode,
    playerId: session.playerId,
    playerToken: session.playerToken,
  };
  try {
    sessionStorage.setItem(key(session.roomCode), JSON.stringify(stored));
  } catch {
    // Private browsing modes can refuse storage; the game still works until the
    // tab is refreshed.
  }
  return stored;
}

export function loadSession(roomCode: string): StoredSession | null {
  try {
    const raw = sessionStorage.getItem(key(roomCode));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSession;
    return parsed.playerToken && parsed.roomCode ? parsed : null;
  } catch {
    return null;
  }
}

export function clearSession(roomCode: string): void {
  try {
    sessionStorage.removeItem(key(roomCode));
  } catch {
    // Nothing to clean up.
  }
}

const NAME_KEY = "battleship:playerName";

/** The display name is a convenience only, so localStorage is fine here. */
export function rememberPlayerName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    // Ignore.
  }
}

export function recallPlayerName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}
