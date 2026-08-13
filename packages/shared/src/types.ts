/**
 * Core domain model (technical requirements §24).
 *
 * These types describe the *full*, server-side truth. What a given client is
 * allowed to see is described separately in `protocol.ts` — never send a `Game`
 * or a `Player` to a browser.
 */

export interface Coordinate {
  row: number;
  column: number;
}

export type ShipType =
  | "carrier"
  | "battleship"
  | "cruiser"
  | "submarine"
  | "destroyer";

export type ShipOrientation = "horizontal" | "vertical";

export type GameStatus =
  | "waiting"
  | "placement"
  | "waitingForReady"
  | "battle"
  | "gameOver";

export type AttackResult = "miss" | "hit" | "sunk";

export type Seat = "player1" | "player2";

export type ConnectionStatus = "connected" | "disconnected";

export interface GameRules {
  boardSize: number;
  allowAdjacentShips: boolean;
  hitGrantsExtraTurn: boolean;
  fleet: Record<ShipType, number>;
}

export interface Ship {
  id: string;
  type: ShipType;
  size: number;
  orientation: ShipOrientation;
  /** Empty until the ship has been placed on the board. */
  positions: Coordinate[];
  hits: Coordinate[];
  isSunk: boolean;
}

export interface Attack {
  id: string;
  /** The attacking player. The coordinate belongs to the *opponent's* board. */
  playerId: string;
  coordinate: Coordinate;
  result: AttackResult;
  shipId?: string;
  shipType?: ShipType;
  /** ISO-8601 timestamp; kept as a string so it survives JSON transport. */
  createdAt: string;
}

export interface Player {
  id: string;
  name: string;
  seat: Seat;
  ships: Ship[];
  /** Attacks this player has made against the opponent. */
  attacks: Attack[];
  isReady: boolean;
  connectionStatus: ConnectionStatus;
  wantsRematch: boolean;
  /** sha256 of the player's session token — the raw token is never stored. */
  sessionTokenHash: string;
  /** Results of already-processed commands, keyed by client action id (§39). */
  processedActions: Record<string, unknown>;
  createdAt: string;
  lastSeenAt: string;
}

export type GameEventType =
  | "game_created"
  | "player_joined"
  | "placement_started"
  | "player_ready"
  | "battle_started"
  | "attack"
  | "ship_sunk"
  | "player_disconnected"
  | "player_reconnected"
  | "player_left"
  | "game_finished"
  | "rematch_requested"
  | "rematch_started";

export interface GameEvent {
  id: string;
  gameId: string;
  type: GameEventType;
  playerId?: string;
  /** Human-readable line for the battle log. */
  message: string;
  data?: Record<string, unknown>;
  createdAt: string;
}

export interface Game {
  id: string;
  roomCode: string;
  status: GameStatus;
  players: [Player | null, Player | null];
  currentPlayerId?: string;
  winnerId?: string;
  rules: GameRules;
  /** Incremented on every accepted mutation; lets clients drop stale updates. */
  version: number;
  events: GameEvent[];
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  updatedAt: string;
}
