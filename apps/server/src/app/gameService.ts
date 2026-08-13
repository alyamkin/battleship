import {
  GameError,
  isOrientation,
  isShipType,
  parseCoordinate,
  parsePlayerName,
  parseRoomCode,
  type AttackResult,
  type ConnectionStatus,
  type Coordinate,
  type Game,
  type GameStateView,
  type Player,
  type PlacementUpdatePayload,
  type RoomSummaryResponse,
  type SessionResponse,
  type ShipType,
} from "@battleship/shared";
import {
  attack,
  createGame,
  joinGame,
  leaveGame,
  markPlayerReady,
  placeShip,
  randomizePlayerFleet,
  removeShip,
  requestRematch,
  requirePlayer,
  resetPlayerFleet,
  setConnectionStatus,
  toGameStateView,
} from "@battleship/game-engine";

import { config } from "../config";
import { logger } from "../logger";
import type { GameRepository } from "../infra/gameRepository";
import { issueSession, verifyToken } from "./sessions";

export interface AuthenticatedPlayer {
  game: Game;
  player: Player;
}

export interface AttackCommandResult {
  attackerId: string;
  attackerName: string;
  coordinate: Coordinate;
  result: AttackResult;
  shipType?: ShipType;
  winnerId?: string;
  winnerName?: string;
  currentPlayerId?: string;
}

/** How many past action ids are remembered per player for replay protection. */
const MAX_REMEMBERED_ACTIONS = 100;

/**
 * Application layer (§22). Owns transactions, sessions, idempotency and the
 * per-game command queue; delegates every rule to the game engine.
 */
export class GameService {
  /** One promise chain per game, so commands never interleave (§38). */
  private readonly chains = new Map<string, Promise<unknown>>();

  constructor(private readonly repository: GameRepository) {}

  /* ---------------------------------------------------------------------- */
  /* Rooms                                                                   */
  /* ---------------------------------------------------------------------- */

  createRoom(rawName: unknown, rules?: Partial<Game["rules"]>): SessionResponse {
    const playerName = parsePlayerName(rawName);
    const session = issueSession();
    const roomCode = this.repository.allocateRoomCode();

    const { game, player } = createGame({
      roomCode,
      playerName,
      sessionTokenHash: session.hash,
      rules,
    });
    this.repository.save(game);

    logger.info("game created", { gameId: game.id, roomCode, playerId: player.id });

    return {
      gameId: game.id,
      roomCode: game.roomCode,
      playerId: player.id,
      playerToken: session.token,
      seat: player.seat,
      status: game.status,
    };
  }

  joinRoom(rawRoomCode: unknown, rawName: unknown): SessionResponse {
    const roomCode = parseRoomCode(rawRoomCode);
    const playerName = parsePlayerName(rawName);
    const game = this.requireGame(roomCode);

    const session = issueSession();
    const player = joinGame(game, { playerName, sessionTokenHash: session.hash });
    this.repository.save(game);

    logger.info("player joined", { gameId: game.id, roomCode, playerId: player.id });

    return {
      gameId: game.id,
      roomCode: game.roomCode,
      playerId: player.id,
      playerToken: session.token,
      seat: player.seat,
      status: game.status,
    };
  }

  /** Public room info — no ships, no tokens, safe for anyone with the code. */
  getRoomSummary(rawRoomCode: unknown): RoomSummaryResponse {
    const roomCode = parseRoomCode(rawRoomCode);
    const game = this.requireGame(roomCode);
    const players = game.players.filter((entry): entry is Player => entry !== null);

    return {
      roomCode: game.roomCode,
      status: game.status,
      playerCount: players.length,
      canJoin: players.length < 2 && game.status === "waiting",
      players: players.map((player) => ({
        name: player.name,
        seat: player.seat,
        connectionStatus: player.connectionStatus,
      })),
    };
  }

  requireGame(roomCode: string): Game {
    const game = this.repository.findByRoomCode(roomCode);
    if (!game) {
      throw new GameError("GAME_NOT_FOUND", "That game room does not exist.");
    }
    return game;
  }

  /**
   * Resolves a room code + session token to a seated player. Reconnection is
   * exactly this path: no new player is ever created here (§26).
   */
  authenticate(rawRoomCode: unknown, token: unknown): AuthenticatedPlayer {
    const roomCode = parseRoomCode(rawRoomCode);
    const game = this.requireGame(roomCode);

    if (typeof token !== "string" || token.length === 0) {
      throw new GameError("INVALID_SESSION", "Missing session token.");
    }

    const player = game.players.find(
      (entry): entry is Player => entry !== null && verifyToken(token, entry.sessionTokenHash),
    );
    if (!player) {
      throw new GameError("INVALID_SESSION", "This session is not valid for that room.");
    }

    return { game, player };
  }

  viewFor(game: Game, playerId: string): GameStateView {
    return toGameStateView(game, playerId);
  }

  /* ---------------------------------------------------------------------- */
  /* Commands — every one runs exclusively for its game                      */
  /* ---------------------------------------------------------------------- */

  async runExclusive<T>(gameId: string, task: () => T | Promise<T>): Promise<T> {
    const previous = this.chains.get(gameId) ?? Promise.resolve();
    const result = previous.then(
      () => task(),
      () => task(),
    );
    this.chains.set(
      gameId,
      result.then(
        () => undefined,
        () => undefined,
      ),
    );
    return result;
  }

  setConnection(
    gameId: string,
    playerId: string,
    status: ConnectionStatus,
  ): Promise<Game> {
    return this.runExclusive(gameId, () => {
      const game = this.requireGameById(gameId);
      setConnectionStatus(game, playerId, status);
      this.repository.save(game);
      return game;
    });
  }

  updatePlacement(
    gameId: string,
    playerId: string,
    payload: PlacementUpdatePayload,
  ): Promise<Game> {
    return this.runExclusive(gameId, () => {
      const game = this.requireGameById(gameId);
      const player = requirePlayer(game, playerId);

      this.withIdempotency(player, payload.actionId, () => {
        switch (payload.action) {
          case "place": {
            if (!isShipType(payload.shipType)) {
              throw new GameError("BAD_REQUEST", "Unknown ship type.");
            }
            if (!isOrientation(payload.orientation)) {
              throw new GameError("BAD_REQUEST", "Orientation must be horizontal or vertical.");
            }
            const start = parseCoordinate(payload.start, game.rules.boardSize);
            placeShip(game, playerId, payload.shipType, start, payload.orientation);
            return null;
          }
          case "remove": {
            if (!isShipType(payload.shipType)) {
              throw new GameError("BAD_REQUEST", "Unknown ship type.");
            }
            removeShip(game, playerId, payload.shipType);
            return null;
          }
          case "randomize":
            randomizePlayerFleet(game, playerId);
            return null;
          case "reset":
            resetPlayerFleet(game, playerId);
            return null;
          default:
            throw new GameError("BAD_REQUEST", "Unknown placement action.");
        }
      });

      this.repository.save(game);
      return game;
    });
  }

  markReady(gameId: string, playerId: string, actionId: string): Promise<Game> {
    return this.runExclusive(gameId, () => {
      const game = this.requireGameById(gameId);
      const player = requirePlayer(game, playerId);
      this.withIdempotency(player, actionId, () => {
        markPlayerReady(game, playerId);
        return null;
      });
      this.repository.save(game);
      return game;
    });
  }

  attack(
    gameId: string,
    playerId: string,
    actionId: string,
    rawCoordinate: unknown,
  ): Promise<{ game: Game; result: AttackCommandResult }> {
    return this.runExclusive(gameId, () => {
      const game = this.requireGameById(gameId);
      const player = requirePlayer(game, playerId);

      const result = this.withIdempotency<AttackCommandResult>(player, actionId, () => {
        const coordinate = parseCoordinate(rawCoordinate, game.rules.boardSize);
        const outcome = attack(game, playerId, coordinate);
        const winner = outcome.winnerId
          ? game.players.find((entry) => entry?.id === outcome.winnerId)
          : undefined;

        return {
          attackerId: player.id,
          attackerName: player.name,
          coordinate,
          result: outcome.result,
          shipType: outcome.sunkShip?.type,
          winnerId: outcome.winnerId,
          winnerName: winner?.name,
          currentPlayerId: outcome.currentPlayerId,
        };
      });

      this.repository.save(game);
      return { game, result };
    });
  }

  rematch(
    gameId: string,
    playerId: string,
    actionId: string,
  ): Promise<{ game: Game; started: boolean }> {
    return this.runExclusive(gameId, () => {
      const game = this.requireGameById(gameId);
      const player = requirePlayer(game, playerId);
      const outcome = this.withIdempotency(player, actionId, () =>
        requestRematch(game, playerId),
      );
      this.repository.save(game);
      return { game, started: outcome.started };
    });
  }

  leave(gameId: string, playerId: string): Promise<Game> {
    return this.runExclusive(gameId, () => {
      const game = this.requireGameById(gameId);
      leaveGame(game, playerId);
      this.repository.save(game);
      return game;
    });
  }

  /* ---------------------------------------------------------------------- */
  /* Housekeeping                                                            */
  /* ---------------------------------------------------------------------- */

  /** Drops rooms nobody has touched for a while so memory stays bounded. */
  sweepStaleGames(now = Date.now()): number {
    let removed = 0;
    for (const game of this.repository.list()) {
      const idleFor = now - new Date(game.updatedAt).getTime();
      if (idleFor > config.gameTtlMs) {
        this.repository.delete(game.id);
        this.chains.delete(game.id);
        removed += 1;
      }
    }
    if (removed > 0) logger.info("swept stale games", { removed });
    return removed;
  }

  private requireGameById(gameId: string): Game {
    const game = this.repository.findById(gameId);
    if (!game) {
      throw new GameError("GAME_NOT_FOUND", "That game no longer exists.");
    }
    return game;
  }

  /**
   * Replays the stored result for a repeated action id instead of applying the
   * command twice (§39) — a duplicated socket event must not become two moves.
   */
  private withIdempotency<T>(player: Player, actionId: string, run: () => T): T {
    if (Object.prototype.hasOwnProperty.call(player.processedActions, actionId)) {
      return player.processedActions[actionId] as T;
    }

    const result = run();

    player.processedActions[actionId] = result as unknown;
    const keys = Object.keys(player.processedActions);
    if (keys.length > MAX_REMEMBERED_ACTIONS) {
      for (const key of keys.slice(0, keys.length - MAX_REMEMBERED_ACTIONS)) {
        delete player.processedActions[key];
      }
    }
    return result;
  }
}
