import {
  GameError,
  type CreateGameRequest,
  type GameErrorCode,
  type JoinGameRequest,
  type RoomSummaryResponse,
  type SessionResponse,
} from "@battleship/shared";

/**
 * Empty means "same origin": in dev the Vite proxy forwards `/api` and
 * `/socket.io` to the game server, and in production the server can serve the
 * built client itself. Either way the browser only ever talks to the address it
 * loaded the page from, which is what makes opening the app from another device
 * on the network work with no configuration.
 *
 * Set VITE_SERVER_URL only when the server really lives on another origin.
 */
export const SERVER_URL: string = import.meta.env.VITE_SERVER_URL ?? "";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${SERVER_URL}/api${path}`, {
      headers: { "content-type": "application/json" },
      ...init,
    });
  } catch {
    throw new GameError(
      "INTERNAL_ERROR",
      "Could not reach the game server. Is it running?",
    );
  }

  const body: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const error = (body ?? {}) as { code?: GameErrorCode; message?: string };
    throw new GameError(
      error.code ?? "INTERNAL_ERROR",
      error.message ?? "The server rejected that request.",
    );
  }

  return body as T;
}

export function createGame(input: CreateGameRequest): Promise<SessionResponse> {
  return request<SessionResponse>("/games", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function joinGame(
  roomCode: string,
  input: JoinGameRequest,
): Promise<SessionResponse> {
  return request<SessionResponse>(`/games/${encodeURIComponent(roomCode)}/join`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function getRoomSummary(roomCode: string): Promise<RoomSummaryResponse> {
  return request<RoomSummaryResponse>(`/games/${encodeURIComponent(roomCode)}`);
}
