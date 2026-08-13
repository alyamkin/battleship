import { describe, expect, it } from "vitest";

import { attack, findPlayer, toGameStateView } from "../src/index";
import { battleGame, expectGameError, FIXED_ROWS } from "./helpers";

/**
 * Both fleets use the fixed layout from ./helpers:
 *   row 0 carrier (5), row 2 battleship (4), row 4 cruiser (3),
 *   row 6 submarine (3), row 8 destroyer (2) — all starting at column 0.
 * Odd rows are therefore always empty water.
 */
describe("attacks", () => {
  it("reports a miss on empty water and hands over the turn", () => {
    const { game, host, guest, deps } = battleGame();
    expect(game.currentPlayerId).toBe(host.id);

    const outcome = attack(game, host.id, { row: 1, column: 1 }, deps);

    expect(outcome.result).toBe("miss");
    expect(outcome.attack.shipId).toBeUndefined();
    expect(game.currentPlayerId).toBe(guest.id);
  });

  it("reports a hit on an occupied cell", () => {
    const { game, host, deps } = battleGame();

    const outcome = attack(game, host.id, { row: 0, column: 0 }, deps);

    expect(outcome.result).toBe("hit");
    expect(outcome.attack.shipType).toBeUndefined();
    expect(outcome.sunkShip).toBeUndefined();
  });

  it("reports sunk once every cell of a ship is hit", () => {
    const { game, host, guest, deps } = battleGame();
    const destroyerRow = FIXED_ROWS[4]!;

    attack(game, host.id, { row: destroyerRow, column: 0 }, deps);
    attack(game, guest.id, { row: 9, column: 9 }, deps);
    const outcome = attack(game, host.id, { row: destroyerRow, column: 1 }, deps);

    expect(outcome.result).toBe("sunk");
    expect(outcome.sunkShip?.type).toBe("destroyer");
    expect(outcome.attack.shipType).toBe("destroyer");
    expect(
      findPlayer(game, guest.id)!.ships.find((ship) => ship.type === "destroyer")!.isSunk,
    ).toBe(true);
  });

  it("rejects an attack that is out of turn without consuming it", () => {
    const { game, host, guest, deps } = battleGame();

    expectGameError(() => attack(game, guest.id, { row: 1, column: 1 }, deps), "NOT_YOUR_TURN");

    expect(game.currentPlayerId).toBe(host.id);
    expect(findPlayer(game, guest.id)!.attacks).toHaveLength(0);
  });

  it("rejects a repeated attack on the same cell", () => {
    const { game, host, guest, deps } = battleGame();

    attack(game, host.id, { row: 1, column: 1 }, deps);
    attack(game, guest.id, { row: 5, column: 5 }, deps);

    expectGameError(
      () => attack(game, host.id, { row: 1, column: 1 }, deps),
      "CELL_ALREADY_ATTACKED",
    );

    // An invalid attack must not consume the turn (§12).
    expect(game.currentPlayerId).toBe(host.id);
    expect(findPlayer(game, host.id)!.attacks).toHaveLength(1);
  });

  it("rejects coordinates outside the board", () => {
    const { game, host, deps } = battleGame();

    expectGameError(
      () => attack(game, host.id, { row: 10, column: 0 }, deps),
      "INVALID_COORDINATE",
    );
    expectGameError(
      () => attack(game, host.id, { row: 0, column: -1 }, deps),
      "INVALID_COORDINATE",
    );
  });

  it("rejects attacks from someone who is not in the game", () => {
    const { game, deps } = battleGame();

    expectGameError(
      () => attack(game, "pl_intruder", { row: 1, column: 1 }, deps),
      "INVALID_SESSION",
    );
  });

  it("keeps the turn after a hit when hitGrantsExtraTurn is on", () => {
    const { game, host, deps } = battleGame({ hitGrantsExtraTurn: true });

    attack(game, host.id, { row: 0, column: 0 }, deps);
    expect(game.currentPlayerId).toBe(host.id);

    attack(game, host.id, { row: 1, column: 0 }, deps);
    expect(game.currentPlayerId).not.toBe(host.id);
  });
});

describe("victory", () => {
  /** Fires at every cell of the fixed layout until the defender is wiped out. */
  function sinkEntireFleet(
    game: ReturnType<typeof battleGame>["game"],
    attackerId: string,
    otherId: string,
    deps: ReturnType<typeof battleGame>["deps"],
  ) {
    const sizes = [5, 4, 3, 3, 2];
    let filler = 0;
    for (let shipIndex = 0; shipIndex < FIXED_ROWS.length; shipIndex += 1) {
      for (let column = 0; column < sizes[shipIndex]!; column += 1) {
        const outcome = attack(
          game,
          attackerId,
          { row: FIXED_ROWS[shipIndex]!, column },
          deps,
        );
        if (game.status === "gameOver") return outcome;
        // The defender burns their turn on odd rows, which are always water.
        attack(
          game,
          otherId,
          { row: 1 + 2 * Math.floor(filler / 10), column: filler % 10 },
          deps,
        );
        filler += 1;
      }
    }
    return undefined;
  }

  it("ends the game when the last ship is sunk", () => {
    const { game, host, guest, deps } = battleGame();

    const finishing = sinkEntireFleet(game, host.id, guest.id, deps);

    expect(game.status).toBe("gameOver");
    expect(game.winnerId).toBe(host.id);
    expect(game.currentPlayerId).toBeUndefined();
    expect(game.finishedAt).toBeDefined();
    expect(finishing?.winnerId).toBe(host.id);
  });

  it("accepts no further attacks after game over", () => {
    const { game, host, guest, deps } = battleGame();
    sinkEntireFleet(game, host.id, guest.id, deps);

    expectGameError(
      () => attack(game, guest.id, { row: 3, column: 3 }, deps),
      "GAME_ALREADY_FINISHED",
    );
    expectGameError(
      () => attack(game, host.id, { row: 3, column: 4 }, deps),
      "GAME_ALREADY_FINISHED",
    );
  });

  it("logs the sinking and the win", () => {
    const { game, host, guest, deps } = battleGame();
    sinkEntireFleet(game, host.id, guest.id, deps);

    const view = toGameStateView(game, host.id);
    expect(view.log.some((entry) => entry.type === "ship_sunk")).toBe(true);
    expect(view.log.some((entry) => entry.type === "game_finished")).toBe(true);
    expect(view.winnerId).toBe(host.id);
    expect(toGameStateView(game, guest.id).winnerId).toBe(host.id);
  });
});
