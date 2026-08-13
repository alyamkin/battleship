import {
  DEFAULT_RULES,
  GameError,
  type Attack,
  type AttackResult,
  type ConnectionStatus,
  type Coordinate,
  type Game,
  type GameEvent,
  type GameEventType,
  type GameRules,
  type Player,
  type Seat,
  type Ship,
  type ShipOrientation,
  type ShipType,
} from '@battleship/shared';

import { coordinateKey, formatCoordinate, isInsideBoard } from './coordinate';
import {
  placeShip as placeShipOnFleet,
  randomizeFleet,
  removeShip as removeShipFromFleet,
  resetPlacement,
} from './placement';
import { allShipsPlaced, allShipsSunk, createFleet, shipAt } from './ship';

/**
 * Everything non-deterministic the engine needs, injected so tests can pin it
 * down. The engine itself has no imports from React, sockets or a database.
 */
export interface EngineDeps {
  now: () => string;
  id: (prefix: string) => string;
  random: () => number;
}

let idCounter = 0;

export const defaultDeps: EngineDeps = {
  now: () => new Date().toISOString(),
  id: (prefix) => {
    idCounter += 1;
    const random = Math.random().toString(36).slice(2, 10);
    return `${prefix}_${Date.now().toString(36)}${idCounter.toString(36)}${random}`;
  },
  random: () => Math.random(),
};

/** Keeps a long game's log from growing without bound. */
const MAX_EVENTS = 300;

/* -------------------------------------------------------------------------- */
/* Lookups                                                                     */
/* -------------------------------------------------------------------------- */

export function getPlayers(game: Game): Player[] {
  return game.players.filter((player): player is Player => player !== null);
}

export function findPlayer(game: Game, playerId: string): Player | undefined {
  return getPlayers(game).find((player) => player.id === playerId);
}

/** Throws INVALID_SESSION when the player is not part of this game. */
export function requirePlayer(game: Game, playerId: string): Player {
  const player = findPlayer(game, playerId);
  if (!player) {
    throw new GameError(
      'INVALID_SESSION',
      'You are not a player in this game.',
    );
  }
  return player;
}

export function findOpponent(game: Game, playerId: string): Player | undefined {
  return getPlayers(game).find((player) => player.id !== playerId);
}

export function requireOpponent(game: Game, playerId: string): Player {
  const opponent = findOpponent(game, playerId);
  if (!opponent) {
    throw new GameError('INVALID_STATE', 'There is no opponent yet.');
  }
  return opponent;
}

/* -------------------------------------------------------------------------- */
/* Events                                                                      */
/* -------------------------------------------------------------------------- */

export function appendEvent(
  game: Game,
  type: GameEventType,
  message: string,
  playerId?: string,
  data?: Record<string, unknown>,
  deps: EngineDeps = defaultDeps,
): GameEvent {
  const event: GameEvent = {
    id: deps.id('evt'),
    gameId: game.id,
    type,
    playerId,
    message,
    data,
    createdAt: deps.now(),
  };
  game.events.push(event);
  if (game.events.length > MAX_EVENTS) {
    game.events.splice(0, game.events.length - MAX_EVENTS);
  }
  return event;
}

function touch(game: Game, deps: EngineDeps): void {
  game.version += 1;
  game.updatedAt = deps.now();
}

/* -------------------------------------------------------------------------- */
/* Lifecycle                                                                   */
/* -------------------------------------------------------------------------- */

export interface CreateGameInput {
  roomCode: string;
  playerName: string;
  sessionTokenHash: string;
  rules?: Partial<GameRules>;
}

export function createGame(
  input: CreateGameInput,
  deps: EngineDeps = defaultDeps,
): { game: Game; player: Player } {
  const rules: GameRules = { ...DEFAULT_RULES, ...input.rules };
  const now = deps.now();

  const game: Game = {
    id: deps.id('game'),
    roomCode: input.roomCode,
    status: 'waiting',
    players: [null, null],
    rules,
    version: 0,
    events: [],
    createdAt: now,
    updatedAt: now,
  };

  const player = createPlayer(
    game,
    'player1',
    input.playerName,
    input.sessionTokenHash,
    deps,
  );
  game.players[0] = player;

  appendEvent(
    game,
    'game_created',
    `Game ${game.roomCode} created.`,
    undefined,
    undefined,
    deps,
  );
  appendEvent(
    game,
    'player_joined',
    `${player.name} joined as Player 1.`,
    player.id,
    undefined,
    deps,
  );

  return { game, player };
}

function createPlayer(
  game: Game,
  seat: Seat,
  name: string,
  sessionTokenHash: string,
  deps: EngineDeps,
): Player {
  const now = deps.now();
  const id = deps.id('pl');
  return {
    id,
    name,
    seat,
    ships: createFleet(game.rules, id),
    attacks: [],
    isReady: false,
    connectionStatus: 'disconnected',
    wantsRematch: false,
    sessionTokenHash,
    processedActions: {},
    createdAt: now,
    lastSeenAt: now,
  };
}

/** Seats the second player and advances to placement (§5.3). */
export function joinGame(
  game: Game,
  input: { playerName: string; sessionTokenHash: string },
  deps: EngineDeps = defaultDeps,
): Player {
  if (game.players[0] !== null && game.players[1] !== null) {
    throw new GameError('ROOM_FULL', 'This room already has two players.');
  }
  if (game.status !== 'waiting') {
    throw new GameError(
      'INVALID_STATE',
      'This game is no longer open to join.',
    );
  }

  const seatIndex = game.players[0] === null ? 0 : 1;
  const seat: Seat = seatIndex === 0 ? 'player1' : 'player2';
  const player = createPlayer(
    game,
    seat,
    input.playerName,
    input.sessionTokenHash,
    deps,
  );
  game.players[seatIndex] = player;

  appendEvent(
    game,
    'player_joined',
    `${player.name} joined as ${seat === 'player1' ? 'Player 1' : 'Player 2'}.`,
    player.id,
    undefined,
    deps,
  );

  if (game.players[0] && game.players[1]) {
    game.status = 'placement';
    appendEvent(
      game,
      'placement_started',
      'Both players connected — place your fleets.',
      undefined,
      undefined,
      deps,
    );
  }

  touch(game, deps);
  return player;
}

export function setConnectionStatus(
  game: Game,
  playerId: string,
  status: ConnectionStatus,
  deps: EngineDeps = defaultDeps,
): void {
  const player = requirePlayer(game, playerId);
  if (player.connectionStatus === status) {
    player.lastSeenAt = deps.now();
    return;
  }

  player.connectionStatus = status;
  player.lastSeenAt = deps.now();
  appendEvent(
    game,
    status === 'connected' ? 'player_reconnected' : 'player_disconnected',
    `${player.name} ${status === 'connected' ? 'connected' : 'disconnected'}.`,
    player.id,
    undefined,
    deps,
  );
  touch(game, deps);
}

/* -------------------------------------------------------------------------- */
/* Placement                                                                   */
/* -------------------------------------------------------------------------- */

function requirePlacementPhase(game: Game, player: Player): void {
  if (game.status !== 'placement' && game.status !== 'waitingForReady') {
    throw new GameError(
      'INVALID_STATE',
      'Ships can only be arranged during the placement phase.',
    );
  }
  if (player.isReady) {
    throw new GameError(
      'INVALID_STATE',
      'Your fleet is locked in. Wait for your opponent.',
    );
  }
}

export function placeShip(
  game: Game,
  playerId: string,
  shipType: ShipType,
  start: Coordinate,
  orientation: ShipOrientation,
  deps: EngineDeps = defaultDeps,
): Ship {
  const player = requirePlayer(game, playerId);
  requirePlacementPhase(game, player);

  if (!isInsideBoard(start, game.rules.boardSize)) {
    throw new GameError(
      'INVALID_COORDINATE',
      'That coordinate is off the board.',
    );
  }

  const ship = placeShipOnFleet(
    player.ships,
    shipType,
    start,
    orientation,
    game.rules,
  );
  touch(game, deps);
  return ship;
}

export function removeShip(
  game: Game,
  playerId: string,
  shipType: ShipType,
  deps: EngineDeps = defaultDeps,
): void {
  const player = requirePlayer(game, playerId);
  requirePlacementPhase(game, player);
  removeShipFromFleet(player.ships, shipType);
  touch(game, deps);
}

export function randomizePlayerFleet(
  game: Game,
  playerId: string,
  deps: EngineDeps = defaultDeps,
): void {
  const player = requirePlayer(game, playerId);
  requirePlacementPhase(game, player);
  randomizeFleet(player.ships, game.rules, deps.random);
  touch(game, deps);
}

export function resetPlayerFleet(
  game: Game,
  playerId: string,
  deps: EngineDeps = defaultDeps,
): void {
  const player = requirePlayer(game, playerId);
  requirePlacementPhase(game, player);
  resetPlacement(player.ships);
  touch(game, deps);
}

/**
 * Confirms readiness. When both fleets are locked in, the battle starts and the
 * server — never a client — picks who fires first (§11.2).
 */
export function markPlayerReady(
  game: Game,
  playerId: string,
  deps: EngineDeps = defaultDeps,
): void {
  const player = requirePlayer(game, playerId);
  requirePlacementPhase(game, player);

  if (!allShipsPlaced(player.ships)) {
    throw new GameError(
      'INVALID_PLACEMENT',
      'Place your whole fleet before declaring ready.',
    );
  }

  player.isReady = true;
  appendEvent(
    game,
    'player_ready',
    `${player.name} is ready.`,
    player.id,
    undefined,
    deps,
  );

  const players = getPlayers(game);
  const everyoneReady = players.length === 2 && players.every((p) => p.isReady);

  if (everyoneReady) {
    startBattle(game, deps);
  } else {
    game.status = 'waitingForReady';
  }

  touch(game, deps);
}

export function startBattle(game: Game, deps: EngineDeps = defaultDeps): void {
  const players = getPlayers(game);
  if (players.length !== 2 || !players.every((player) => player.isReady)) {
    throw new GameError('PLAYER_NOT_READY', 'Both players must be ready.');
  }

  const first =
    players[Math.floor(deps.random() * players.length)] ?? players[0];
  game.status = 'battle';
  game.currentPlayerId = first!.id;
  game.startedAt = deps.now();

  appendEvent(
    game,
    'battle_started',
    `Battle started — ${first!.name} fires first.`,
    first!.id,
    undefined,
    deps,
  );
}

/* -------------------------------------------------------------------------- */
/* Battle                                                                      */
/* -------------------------------------------------------------------------- */

export interface AttackOutcome {
  attack: Attack;
  result: AttackResult;
  /** Present when the attack sank a ship. */
  sunkShip?: Ship;
  winnerId?: string;
  currentPlayerId?: string;
}

/** Full attack pipeline (§12, §13, §15, §16). */
export function attack(
  game: Game,
  playerId: string,
  coordinate: Coordinate,
  deps: EngineDeps = defaultDeps,
): AttackOutcome {
  if (game.status === 'gameOver') {
    throw new GameError('GAME_ALREADY_FINISHED', 'This game is already over.');
  }
  if (game.status !== 'battle') {
    throw new GameError('INVALID_STATE', 'The battle has not started yet.');
  }

  const player = requirePlayer(game, playerId);
  if (game.currentPlayerId !== player.id) {
    throw new GameError('NOT_YOUR_TURN', 'It is not your turn.');
  }

  if (!isInsideBoard(coordinate, game.rules.boardSize)) {
    throw new GameError(
      'INVALID_COORDINATE',
      'That coordinate is off the board.',
    );
  }

  const key = coordinateKey(coordinate);
  const alreadyAttacked = player.attacks.some(
    (previous) => coordinateKey(previous.coordinate) === key,
  );
  if (alreadyAttacked) {
    throw new GameError(
      'CELL_ALREADY_ATTACKED',
      'You have already fired at that cell.',
    );
  }

  const opponent = requireOpponent(game, playerId);
  const target = shipAt(opponent.ships, coordinate);

  let result: AttackResult = 'miss';
  let sunkShip: Ship | undefined;

  if (target) {
    target.hits.push(coordinate);
    result = 'hit';
    if (target.hits.length >= target.size) {
      target.isSunk = true;
      result = 'sunk';
      sunkShip = target;
    }
  }

  const record: Attack = {
    id: deps.id('atk'),
    playerId: player.id,
    coordinate,
    result,
    shipId: target?.id,
    shipType: result === 'sunk' ? target?.type : undefined,
    createdAt: deps.now(),
  };
  player.attacks.push(record);

  appendEvent(
    game,
    'attack',
    `${player.name} attacked ${formatCoordinate(coordinate)} → ${result.toUpperCase()}`,
    player.id,
    { coordinate, result },
    deps,
  );

  if (sunkShip) {
    appendEvent(
      game,
      'ship_sunk',
      `${opponent.name}'s ${sunkShip.type} was sunk.`,
      player.id,
      { shipType: sunkShip.type },
      deps,
    );
  }

  let winnerId: string | undefined;
  if (allShipsSunk(opponent.ships)) {
    winnerId = player.id;
    finishGame(game, player.id, deps);
  } else {
    nextTurn(game, result, deps);
  }

  touch(game, deps);

  return {
    attack: record,
    result,
    sunkShip,
    winnerId,
    currentPlayerId: game.currentPlayerId,
  };
}

/** Turn hand-over (§15). Hits do not grant another turn unless configured. */
export function nextTurn(
  game: Game,
  lastResult: AttackResult,
  _deps: EngineDeps = defaultDeps,
): void {
  if (game.rules.hitGrantsExtraTurn && lastResult !== 'miss') return;

  const opponent = game.currentPlayerId
    ? findOpponent(game, game.currentPlayerId)
    : undefined;
  if (opponent) game.currentPlayerId = opponent.id;
}

export function finishGame(
  game: Game,
  winnerId: string,
  deps: EngineDeps = defaultDeps,
): void {
  const winner = requirePlayer(game, winnerId);
  const loser = findOpponent(game, winnerId);

  game.status = 'gameOver';
  game.winnerId = winnerId;
  game.currentPlayerId = undefined;
  game.finishedAt = deps.now();

  if (loser) {
    appendEvent(
      game,
      'game_finished',
      `${loser.name} lost all ships — ${winner.name} won.`,
      winner.id,
      undefined,
      deps,
    );
  }
}

/* -------------------------------------------------------------------------- */
/* Rematch (§36)                                                               */
/* -------------------------------------------------------------------------- */

export function requestRematch(
  game: Game,
  playerId: string,
  deps: EngineDeps = defaultDeps,
): { started: boolean } {
  if (game.status !== 'gameOver') {
    throw new GameError('INVALID_STATE', 'The game is still in progress.');
  }

  const player = requirePlayer(game, playerId);
  const players = getPlayers(game);
  if (players.length !== 2) {
    throw new GameError('INVALID_STATE', 'Your opponent has left the game.');
  }

  if (!player.wantsRematch) {
    player.wantsRematch = true;
    appendEvent(
      game,
      'rematch_requested',
      `${player.name} wants a rematch.`,
      player.id,
      undefined,
      deps,
    );
  }

  const started = players.every((candidate) => candidate.wantsRematch);
  if (started) startRematch(game, deps);

  touch(game, deps);
  return { started };
}

function startRematch(game: Game, deps: EngineDeps): void {
  for (const player of getPlayers(game)) {
    player.ships = createFleet(game.rules, player.id);
    player.attacks = [];
    player.isReady = false;
    player.wantsRematch = false;
    player.processedActions = {};
  }

  game.status = 'placement';
  game.currentPlayerId = undefined;
  game.winnerId = undefined;
  game.startedAt = undefined;
  game.finishedAt = undefined;
  game.events = [];

  appendEvent(
    game,
    'rematch_started',
    'Rematch — place your fleets.',
    undefined,
    undefined,
    deps,
  );
}

/* -------------------------------------------------------------------------- */
/* Leaving                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Removes a player from the room. Leaving an unfinished battle hands the win to
 * the opponent; leaving earlier just frees the seat.
 */
export function leaveGame(
  game: Game,
  playerId: string,
  deps: EngineDeps = defaultDeps,
): void {
  const player = requirePlayer(game, playerId);
  const opponent = findOpponent(game, playerId);
  // Walking out of a live battle concedes it.
  const concedes =
    opponent !== undefined &&
    (game.status === 'battle' || game.status === 'waitingForReady');

  appendEvent(
    game,
    'player_left',
    `${player.name} left the game.`,
    player.id,
    undefined,
    deps,
  );

  // Finish while both players are still seated so the log names them correctly.
  if (concedes && opponent) finishGame(game, opponent.id, deps);

  const index = game.players.findIndex((seat) => seat?.id === playerId);
  if (index !== -1) game.players[index] = null;

  if (!concedes) {
    // The room falls back to waiting so a new opponent can take the free seat.
    game.status = 'waiting';
    game.currentPlayerId = undefined;
    game.winnerId = undefined;
    game.startedAt = undefined;
    game.finishedAt = undefined;
    if (opponent) {
      opponent.isReady = false;
      opponent.wantsRematch = false;
      opponent.attacks = [];
      resetPlacement(opponent.ships);
    }
  }

  touch(game, deps);
}
