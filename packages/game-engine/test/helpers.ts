import {
  isGameError,
  SHIP_TYPES,
  type Game,
  type GameError,
  type GameErrorCode,
  type GameRules,
  type Player,
} from "@battleship/shared";
import { expect } from "vitest";

import {
  createGame,
  joinGame,
  markPlayerReady,
  placeShip,
  type EngineDeps,
} from "../src/index";

/** Asserts that `run` throws a GameError carrying exactly `code`. */
export function expectGameError(run: () => unknown, code: GameErrorCode): GameError {
  try {
    run();
  } catch (error) {
    if (!isGameError(error)) throw error;
    expect(error.code).toBe(code);
    return error;
  }
  throw new Error(`Expected a ${code} error, but nothing was thrown.`);
}

/** Deterministic ids/clock so assertions never depend on wall time. */
export function makeDeps(randomValues: number[] = []): EngineDeps {
  let counter = 0;
  let clock = 0;
  let randomIndex = 0;
  return {
    id: (prefix) => `${prefix}_${(counter += 1)}`,
    now: () => new Date(1700000000000 + (clock += 1000)).toISOString(),
    random: () => {
      if (randomValues.length === 0) return 0;
      const value = randomValues[randomIndex % randomValues.length] ?? 0;
      randomIndex += 1;
      return value;
    },
  };
}

/**
 * Five ships laid out in fixed rows, one per row, leaving a gap between them so
 * the layout is legal under both adjacency rules.
 *
 *   row 0: carrier     A1–E1
 *   row 2: battleship  A3–D3
 *   row 4: cruiser     A5–C5
 *   row 6: submarine   A7–C7
 *   row 8: destroyer   A9–B9
 */
export const FIXED_ROWS = [0, 2, 4, 6, 8];

export function placeFixedFleet(
  game: Game,
  playerId: string,
  deps: EngineDeps,
): void {
  SHIP_TYPES.forEach((type, index) => {
    placeShip(game, playerId, type, { row: FIXED_ROWS[index]!, column: 0 }, "horizontal", deps);
  });
}

export interface TwoPlayerGame {
  game: Game;
  host: Player;
  guest: Player;
  deps: EngineDeps;
}

/** A game with both players seated, still in the placement phase. */
export function seatedGame(
  rules?: Partial<GameRules>,
  randomValues: number[] = [0],
): TwoPlayerGame {
  const deps = makeDeps(randomValues);
  const { game, player: host } = createGame(
    {
      roomCode: "K7F4Q2",
      playerName: "Andrey",
      sessionTokenHash: "hash-1",
      rules,
    },
    deps,
  );
  const guest = joinGame(
    game,
    { playerName: "Alex", sessionTokenHash: "hash-2" },
    deps,
  );
  return { game, host, guest, deps };
}

/**
 * A game in battle. `firstMoverRandom` of 0 selects players[0] (the host) as the
 * starting player, so tests can rely on who fires first.
 */
export function battleGame(rules?: Partial<GameRules>): TwoPlayerGame {
  const context = seatedGame(rules, [0]);
  placeFixedFleet(context.game, context.host.id, context.deps);
  placeFixedFleet(context.game, context.guest.id, context.deps);
  markPlayerReady(context.game, context.host.id, context.deps);
  markPlayerReady(context.game, context.guest.id, context.deps);
  return context;
}
