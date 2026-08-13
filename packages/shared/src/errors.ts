/** Error codes clients should branch on — never on message strings (§31). */
export type GameErrorCode =
  | "GAME_NOT_FOUND"
  | "ROOM_FULL"
  | "INVALID_SESSION"
  | "INVALID_STATE"
  | "INVALID_PLACEMENT"
  | "INVALID_NAME"
  | "NOT_YOUR_TURN"
  | "CELL_ALREADY_ATTACKED"
  | "INVALID_COORDINATE"
  | "PLAYER_NOT_READY"
  | "GAME_ALREADY_FINISHED"
  | "RATE_LIMITED"
  | "BAD_REQUEST"
  | "INTERNAL_ERROR";

export interface GameErrorPayload {
  code: GameErrorCode;
  message: string;
}

/**
 * Thrown by the game engine and by the server's application layer. Carries a
 * stable code so the transport layer can translate it without string matching.
 */
export class GameError extends Error {
  readonly code: GameErrorCode;

  constructor(code: GameErrorCode, message: string) {
    super(message);
    this.name = "GameError";
    this.code = code;
  }

  toPayload(): GameErrorPayload {
    return { code: this.code, message: this.message };
  }
}

export function isGameError(error: unknown): error is GameError {
  return error instanceof GameError;
}

/** HTTP status to report for a given code. */
export const ERROR_STATUS: Record<GameErrorCode, number> = {
  GAME_NOT_FOUND: 404,
  ROOM_FULL: 409,
  INVALID_SESSION: 401,
  INVALID_STATE: 409,
  INVALID_PLACEMENT: 422,
  INVALID_NAME: 422,
  NOT_YOUR_TURN: 409,
  CELL_ALREADY_ATTACKED: 409,
  INVALID_COORDINATE: 422,
  PLAYER_NOT_READY: 409,
  GAME_ALREADY_FINISHED: 409,
  RATE_LIMITED: 429,
  BAD_REQUEST: 400,
  INTERNAL_ERROR: 500,
};
