import type {
  Attack,
  EnemyShipStatus,
  Game,
  GameStateView,
  OpponentView,
  Player,
  PublicGameEvent,
  RevealedShip,
  SelfView,
  Ship,
} from "@battleship/shared";

import { findOpponent, requirePlayer } from "./game";

function copyShip(ship: Ship): Ship {
  return {
    ...ship,
    positions: ship.positions.map((position) => ({ ...position })),
    hits: ship.hits.map((hit) => ({ ...hit })),
  };
}

function copyAttack(attack: Attack): Attack {
  return { ...attack, coordinate: { ...attack.coordinate } };
}

function toSelfView(player: Player, incoming: Attack[]): SelfView {
  return {
    id: player.id,
    name: player.name,
    seat: player.seat,
    isReady: player.isReady,
    connectionStatus: player.connectionStatus,
    wantsRematch: player.wantsRematch,
    ships: player.ships.map(copyShip),
    attacks: player.attacks.map(copyAttack),
    incomingAttacks: incoming.map(copyAttack),
  };
}

/**
 * The opponent projection. It carries no coordinate the viewer has not already
 * earned: only per-ship sunk flags, and the cells of ships the viewer has sunk
 * (every one of which they had to hit to sink it).
 */
function toOpponentView(opponent: Player): OpponentView {
  const fleetStatus: EnemyShipStatus[] = opponent.ships.map((ship) => ({
    type: ship.type,
    size: ship.size,
    isSunk: ship.isSunk,
  }));

  const sunkShips: RevealedShip[] = opponent.ships
    .filter((ship) => ship.isSunk)
    .map((ship) => ({
      type: ship.type,
      positions: ship.positions.map((position) => ({ ...position })),
    }));

  return {
    id: opponent.id,
    name: opponent.name,
    seat: opponent.seat,
    isReady: opponent.isReady,
    connectionStatus: opponent.connectionStatus,
    wantsRematch: opponent.wantsRematch,
    fleetStatus,
    sunkShips,
  };
}

function toPublicEvent(event: Game["events"][number]): PublicGameEvent {
  return {
    id: event.id,
    type: event.type,
    playerId: event.playerId,
    message: event.message,
    createdAt: event.createdAt,
  };
}

/**
 * Builds the only payload a browser ever receives (§19). Anything not
 * assembled here is, by construction, not reachable from the client.
 */
export function toGameStateView(game: Game, viewerId: string): GameStateView {
  const viewer = requirePlayer(game, viewerId);
  const opponent = findOpponent(game, viewerId);

  return {
    id: game.id,
    roomCode: game.roomCode,
    status: game.status,
    rules: game.rules,
    version: game.version,
    currentPlayerId: game.currentPlayerId,
    winnerId: game.winnerId,
    isYourTurn: game.currentPlayerId === viewer.id,
    you: toSelfView(viewer, opponent ? opponent.attacks : []),
    opponent: opponent ? toOpponentView(opponent) : null,
    log: game.events.map(toPublicEvent),
    createdAt: game.createdAt,
    startedAt: game.startedAt,
    finishedAt: game.finishedAt,
  };
}
