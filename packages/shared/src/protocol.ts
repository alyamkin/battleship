import type { GameErrorPayload } from "./errors";
import type {
  Attack,
  AttackResult,
  ConnectionStatus,
  Coordinate,
  GameEvent,
  GameRules,
  GameStatus,
  Seat,
  Ship,
  ShipOrientation,
  ShipType,
} from "./types";

/* -------------------------------------------------------------------------- */
/* Sanitized state (§19)                                                       */
/* -------------------------------------------------------------------------- */

/** Everything the viewer is allowed to know about their own side. */
export interface SelfView {
  id: string;
  name: string;
  seat: Seat;
  isReady: boolean;
  connectionStatus: ConnectionStatus;
  wantsRematch: boolean;
  /** Full detail — these are the viewer's own ships. */
  ships: Ship[];
  /** Attacks the viewer made on the opponent's board. */
  attacks: Attack[];
  /** Attacks the opponent made on the viewer's board. */
  incomingAttacks: Attack[];
}

/** Ship type + size + sunk flag only. Never any un-hit coordinate. */
export interface EnemyShipStatus {
  type: ShipType;
  size: number;
  isSunk: boolean;
}

/**
 * A sunk enemy ship. Revealing its cells leaks nothing: to sink it the viewer
 * already hit every one of them.
 */
export interface RevealedShip {
  type: ShipType;
  positions: Coordinate[];
}

export interface OpponentView {
  id: string;
  name: string;
  seat: Seat;
  isReady: boolean;
  connectionStatus: ConnectionStatus;
  wantsRematch: boolean;
  fleetStatus: EnemyShipStatus[];
  sunkShips: RevealedShip[];
}

/** Battle-log entry. Same shape as GameEvent minus internal payloads. */
export interface PublicGameEvent {
  id: string;
  type: GameEvent["type"];
  playerId?: string;
  message: string;
  createdAt: string;
}

/** The single payload the client renders from. */
export interface GameStateView {
  id: string;
  roomCode: string;
  status: GameStatus;
  rules: GameRules;
  version: number;
  currentPlayerId?: string;
  winnerId?: string;
  isYourTurn: boolean;
  you: SelfView;
  opponent: OpponentView | null;
  log: PublicGameEvent[];
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
}

/* -------------------------------------------------------------------------- */
/* HTTP API (§28)                                                              */
/* -------------------------------------------------------------------------- */

export interface CreateGameRequest {
  playerName: string;
  rules?: Partial<Pick<GameRules, "allowAdjacentShips" | "hitGrantsExtraTurn">>;
}

export interface JoinGameRequest {
  playerName: string;
}

/** Returned to the player who owns the session; the token never leaves them. */
export interface SessionResponse {
  gameId: string;
  roomCode: string;
  playerId: string;
  playerToken: string;
  seat: Seat;
  status: GameStatus;
}

/** Public room info — safe to serve to anyone holding the room code. */
export interface RoomSummaryResponse {
  roomCode: string;
  status: GameStatus;
  playerCount: number;
  canJoin: boolean;
  players: { name: string; seat: Seat; connectionStatus: ConnectionStatus }[];
}

/* -------------------------------------------------------------------------- */
/* WebSocket events (§29)                                                      */
/* -------------------------------------------------------------------------- */

export type PlacementAction = "place" | "remove" | "randomize" | "reset";

export interface PlacementUpdatePayload {
  /** Client-generated id making the command idempotent on retry (§39). */
  actionId: string;
  action: PlacementAction;
  shipType?: ShipType;
  /** Bow cell of the ship; the rest follows from orientation and size. */
  start?: Coordinate;
  orientation?: ShipOrientation;
}

export interface AttackPayload {
  actionId: string;
  coordinate: Coordinate;
}

export interface JoinPayload {
  roomCode: string;
  playerToken: string;
}

export interface BattleResultEvent {
  attackerId: string;
  attackerName: string;
  /** True when the viewer is the one who fired. */
  byYou: boolean;
  coordinate: Coordinate;
  result: AttackResult;
  shipType?: ShipType;
}

export interface TurnEvent {
  currentPlayerId?: string;
  isYourTurn: boolean;
}

export interface PlayerPresenceEvent {
  playerId: string;
  name: string;
  connectionStatus: ConnectionStatus;
}

export interface GameFinishedEvent {
  winnerId: string;
  winnerName: string;
  youWon: boolean;
}

/** Every client command is acknowledged so the UI can react per action. */
export type Ack<T = undefined> =
  | ({ ok: true } & (T extends undefined ? Record<never, never> : { data: T }))
  | { ok: false; error: GameErrorPayload };

export interface ServerToClientEvents {
  "game:state": (state: GameStateView) => void;
  "battle:result": (event: BattleResultEvent) => void;
  "battle:turn": (event: TurnEvent) => void;
  "player:connected": (event: PlayerPresenceEvent) => void;
  "player:disconnected": (event: PlayerPresenceEvent) => void;
  "game:finished": (event: GameFinishedEvent) => void;
  "game:error": (error: GameErrorPayload) => void;
}

export interface ClientToServerEvents {
  "game:join": (
    payload: JoinPayload,
    ack: (response: Ack<GameStateView>) => void,
  ) => void;
  "placement:update": (
    payload: PlacementUpdatePayload,
    ack: (response: Ack) => void,
  ) => void;
  "placement:ready": (
    payload: { actionId: string },
    ack: (response: Ack) => void,
  ) => void;
  "battle:attack": (
    payload: AttackPayload,
    ack: (response: Ack) => void,
  ) => void;
  "game:rematch": (
    payload: { actionId: string },
    ack: (response: Ack) => void,
  ) => void;
  "game:leave": (payload: Record<never, never>, ack: (response: Ack) => void) => void;
}
