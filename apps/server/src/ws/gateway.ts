import {
  GameError,
  isGameError,
  parseActionId,
  type Ack,
  type AttackPayload,
  type ClientToServerEvents,
  type Game,
  type GameStateView,
  type JoinPayload,
  type PlacementUpdatePayload,
  type Player,
  type ServerToClientEvents,
} from "@battleship/shared";
import type { Server, Socket } from "socket.io";

import type { AttackCommandResult, GameService } from "../app/gameService";
import { RateLimiter } from "../app/rateLimit";
import { config } from "../config";
import { logger } from "../logger";

interface SocketData {
  gameId?: string;
  playerId?: string;
  roomCode?: string;
}

type GameSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;
export type GameServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

const roomName = (gameId: string) => `game:${gameId}`;

export function registerGateway(io: GameServer, service: GameService): void {
  const commandLimiter = new RateLimiter(
    config.rateLimits.socketCommands.limit,
    config.rateLimits.socketCommands.windowMs,
  );

  /**
   * Sends every connected member of the room the state *they* are allowed to
   * see. State is built per socket, so a client can never receive another
   * player's fleet (§19).
   */
  async function broadcastState(game: Game): Promise<void> {
    const sockets = await io.in(roomName(game.id)).fetchSockets();
    for (const socket of sockets) {
      const playerId = (socket.data as SocketData).playerId;
      if (!playerId) continue;
      try {
        socket.emit("game:state", service.viewFor(game, playerId));
      } catch {
        // The player was removed from the game (left / room reset).
      }
    }
  }

  async function announceAttack(game: Game, result: AttackCommandResult): Promise<void> {
    const sockets = await io.in(roomName(game.id)).fetchSockets();

    for (const socket of sockets) {
      const playerId = (socket.data as SocketData).playerId;
      if (!playerId) continue;
      socket.emit("battle:result", {
        attackerId: result.attackerId,
        attackerName: result.attackerName,
        byYou: result.attackerId === playerId,
        coordinate: result.coordinate,
        result: result.result,
        shipType: result.shipType,
      });
      socket.emit("battle:turn", {
        currentPlayerId: result.currentPlayerId,
        isYourTurn: result.currentPlayerId === playerId,
      });
    }

    if (result.winnerId) {
      for (const socket of sockets) {
        const playerId = (socket.data as SocketData).playerId;
        if (!playerId) continue;
        socket.emit("game:finished", {
          winnerId: result.winnerId,
          winnerName: result.winnerName ?? "",
          youWon: result.winnerId === playerId,
        });
      }
    }
  }

  function fail(socket: GameSocket, error: unknown): Ack<never> {
    const gameError = isGameError(error)
      ? error
      : new GameError("INTERNAL_ERROR", "Something went wrong.");

    if (!isGameError(error)) {
      logger.error("socket command failed", {
        socketId: socket.id,
        error: error instanceof Error ? error.message : String(error),
      });
    } else {
      logger.warn("socket command rejected", {
        socketId: socket.id,
        code: gameError.code,
        playerId: socket.data.playerId,
      });
    }

    socket.emit("game:error", gameError.toPayload());
    return { ok: false, error: gameError.toPayload() };
  }

  /** Common guard: the socket must have completed `game:join` first. */
  function requireSession(socket: GameSocket): { gameId: string; playerId: string } {
    const { gameId, playerId } = socket.data;
    if (!gameId || !playerId) {
      throw new GameError("INVALID_SESSION", "Join the game room first.");
    }
    commandLimiter.consumeOrThrow(socket.id);
    return { gameId, playerId };
  }

  io.on("connection", (socket: GameSocket) => {
    logger.debug("socket connected", { socketId: socket.id });

    /* -- join / reconnect (§26) ------------------------------------------ */
    socket.on("game:join", async (payload: JoinPayload, ack) => {
      try {
        commandLimiter.consumeOrThrow(socket.id);
        const { game, player } = service.authenticate(
          payload?.roomCode,
          payload?.playerToken,
        );

        socket.data.gameId = game.id;
        socket.data.playerId = player.id;
        socket.data.roomCode = game.roomCode;
        await socket.join(roomName(game.id));

        const updated = await service.setConnection(game.id, player.id, "connected");

        socket.to(roomName(game.id)).emit("player:connected", {
          playerId: player.id,
          name: player.name,
          connectionStatus: "connected",
        });
        await broadcastState(updated);

        logger.info("player joined room", {
          gameId: game.id,
          roomCode: game.roomCode,
          playerId: player.id,
        });

        const state: GameStateView = service.viewFor(updated, player.id);
        respond(ack, { ok: true, data: state });
      } catch (error) {
        respond(ack, fail(socket, error));
      }
    });

    /* -- placement -------------------------------------------------------- */
    socket.on("placement:update", async (payload: PlacementUpdatePayload, ack) => {
      try {
        const { gameId, playerId } = requireSession(socket);
        parseActionId(payload?.actionId);
        const game = await service.updatePlacement(gameId, playerId, payload);
        await broadcastState(game);
        respond(ack, { ok: true });
      } catch (error) {
        respond(ack, fail(socket, error));
      }
    });

    socket.on("placement:ready", async (payload, ack) => {
      try {
        const { gameId, playerId } = requireSession(socket);
        const actionId = parseActionId(payload?.actionId);
        const game = await service.markReady(gameId, playerId, actionId);
        await broadcastState(game);

        if (game.status === "battle") {
          const sockets = await io.in(roomName(game.id)).fetchSockets();
          for (const member of sockets) {
            const memberId = (member.data as SocketData).playerId;
            if (!memberId) continue;
            member.emit("battle:turn", {
              currentPlayerId: game.currentPlayerId,
              isYourTurn: game.currentPlayerId === memberId,
            });
          }
        }
        respond(ack, { ok: true });
      } catch (error) {
        respond(ack, fail(socket, error));
      }
    });

    /* -- battle ----------------------------------------------------------- */
    socket.on("battle:attack", async (payload: AttackPayload, ack) => {
      try {
        const { gameId, playerId } = requireSession(socket);
        const actionId = parseActionId(payload?.actionId);
        const { game, result } = await service.attack(
          gameId,
          playerId,
          actionId,
          payload?.coordinate,
        );
        await broadcastState(game);
        await announceAttack(game, result);
        respond(ack, { ok: true });
      } catch (error) {
        respond(ack, fail(socket, error));
      }
    });

    /* -- rematch ---------------------------------------------------------- */
    socket.on("game:rematch", async (payload, ack) => {
      try {
        const { gameId, playerId } = requireSession(socket);
        const actionId = parseActionId(payload?.actionId);
        const { game } = await service.rematch(gameId, playerId, actionId);
        await broadcastState(game);
        respond(ack, { ok: true });
      } catch (error) {
        respond(ack, fail(socket, error));
      }
    });

    /* -- leaving ---------------------------------------------------------- */
    socket.on("game:leave", async (_payload, ack) => {
      try {
        const { gameId, playerId } = requireSession(socket);
        const game = await service.leave(gameId, playerId);
        socket.data.gameId = undefined;
        socket.data.playerId = undefined;
        await socket.leave(roomName(gameId));
        await broadcastState(game);
        respond(ack, { ok: true });
      } catch (error) {
        respond(ack, fail(socket, error));
      }
    });

    socket.on("disconnect", async (reason) => {
      const { gameId, playerId } = socket.data;
      commandLimiter.forget(socket.id);
      if (!gameId || !playerId) return;

      try {
        // Another tab may still hold the same session open.
        const remaining = await io.in(roomName(gameId)).fetchSockets();
        const stillConnected = remaining.some(
          (member) =>
            member.id !== socket.id && (member.data as SocketData).playerId === playerId,
        );
        if (stillConnected) return;

        const game = await service.setConnection(gameId, playerId, "disconnected");
        const player = game.players.find(
          (entry): entry is Player => entry !== null && entry.id === playerId,
        );

        io.to(roomName(gameId)).emit("player:disconnected", {
          playerId,
          name: player?.name ?? "",
          connectionStatus: "disconnected",
        });
        await broadcastState(game);

        logger.info("socket disconnected", { gameId, playerId, reason });
      } catch (error) {
        logger.warn("disconnect handling failed", {
          gameId,
          playerId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    });
  });
}

type AnyAck = Ack | Ack<GameStateView> | Ack<never>;

/** Acks are optional on the wire; never assume the client supplied one. */
function respond(ack: unknown, response: AnyAck): void {
  if (typeof ack === "function") (ack as (value: AnyAck) => void)(response);
}
