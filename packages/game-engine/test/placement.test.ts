import { DEFAULT_RULES, type GameRules } from "@battleship/shared";
import { describe, expect, it } from "vitest";

import {
  allShipsPlaced,
  checkPlacement,
  createFleet,
  defaultDeps,
  markPlayerReady,
  placeShip,
  randomizePlayerFleet,
  removeShip,
  resetPlayerFleet,
} from "../src/index";
import { expectGameError, placeFixedFleet, seatedGame } from "./helpers";

const rules: GameRules = DEFAULT_RULES;
const noTouchRules: GameRules = { ...DEFAULT_RULES, allowAdjacentShips: false };

describe("placement validation", () => {
  it("accepts a horizontal ship inside the board", () => {
    const ships = createFleet(rules, "p1");
    const result = checkPlacement(ships, "cruiser", { row: 3, column: 2 }, "horizontal", rules);

    expect(result.valid).toBe(true);
    expect(result.cells).toEqual([
      { row: 3, column: 2 },
      { row: 3, column: 3 },
      { row: 3, column: 4 },
    ]);
  });

  it("accepts a vertical ship inside the board", () => {
    const ships = createFleet(rules, "p1");
    const result = checkPlacement(ships, "cruiser", { row: 3, column: 2 }, "vertical", rules);

    expect(result.valid).toBe(true);
    expect(result.cells).toEqual([
      { row: 3, column: 2 },
      { row: 4, column: 2 },
      { row: 5, column: 2 },
    ]);
  });

  it("rejects a ship that runs off the right edge", () => {
    const ships = createFleet(rules, "p1");
    expect(
      checkPlacement(ships, "carrier", { row: 0, column: 7 }, "horizontal", rules).valid,
    ).toBe(false);
  });

  it("rejects a ship that runs off the bottom edge", () => {
    const ships = createFleet(rules, "p1");
    expect(
      checkPlacement(ships, "battleship", { row: 8, column: 0 }, "vertical", rules).valid,
    ).toBe(false);
  });

  it("rejects negative coordinates", () => {
    const ships = createFleet(rules, "p1");
    expect(
      checkPlacement(ships, "destroyer", { row: -1, column: 0 }, "horizontal", rules).valid,
    ).toBe(false);
  });

  it("rejects overlapping ships", () => {
    const ships = createFleet(rules, "p1");
    placeShipDirect(ships, "carrier", 0, 0);

    const result = checkPlacement(ships, "cruiser", { row: 0, column: 3 }, "horizontal", rules);
    expect(result.valid).toBe(false);
    expect(result.reason).toMatch(/overlap/i);
  });

  it("allows touching ships under classic rules", () => {
    const ships = createFleet(rules, "p1");
    placeShipDirect(ships, "carrier", 0, 0);

    expect(
      checkPlacement(ships, "cruiser", { row: 1, column: 0 }, "horizontal", rules).valid,
    ).toBe(true);
  });

  it("rejects touching ships under the sea-battle variant", () => {
    const ships = createFleet(noTouchRules, "p1");
    placeShipDirect(ships, "carrier", 0, 0, noTouchRules);

    // Directly below the carrier.
    expect(
      checkPlacement(ships, "cruiser", { row: 1, column: 0 }, "horizontal", noTouchRules).valid,
    ).toBe(false);
    // Diagonally touching the carrier's stern.
    expect(
      checkPlacement(ships, "cruiser", { row: 1, column: 5 }, "horizontal", noTouchRules).valid,
    ).toBe(false);
    // Two rows away — legal.
    expect(
      checkPlacement(ships, "cruiser", { row: 2, column: 0 }, "horizontal", noTouchRules).valid,
    ).toBe(true);
  });

  it("lets a placed ship be moved onto cells it already occupies", () => {
    const ships = createFleet(rules, "p1");
    placeShipDirect(ships, "carrier", 0, 0);

    expect(
      checkPlacement(ships, "carrier", { row: 0, column: 1 }, "horizontal", rules).valid,
    ).toBe(true);
  });

  function placeShipDirect(
    ships: ReturnType<typeof createFleet>,
    type: Parameters<typeof checkPlacement>[1],
    row: number,
    column: number,
    withRules: GameRules = rules,
  ) {
    const check = checkPlacement(ships, type, { row, column }, "horizontal", withRules);
    const ship = ships.find((candidate) => candidate.type === type)!;
    ship.positions = check.cells;
    return ship;
  }
});

describe("placement commands", () => {
  it("places, repositions and removes ships", () => {
    const { game, host, deps } = seatedGame();

    placeShip(game, host.id, "destroyer", { row: 0, column: 0 }, "horizontal", deps);
    expect(host.ships.find((ship) => ship.type === "destroyer")!.positions).toHaveLength(2);

    placeShip(game, host.id, "destroyer", { row: 5, column: 5 }, "vertical", deps);
    expect(host.ships.find((ship) => ship.type === "destroyer")!.positions).toEqual([
      { row: 5, column: 5 },
      { row: 6, column: 5 },
    ]);

    removeShip(game, host.id, "destroyer", deps);
    expect(host.ships.find((ship) => ship.type === "destroyer")!.positions).toHaveLength(0);
  });

  it("rejects an invalid placement with INVALID_PLACEMENT", () => {
    const { game, host, deps } = seatedGame();

    expectGameError(
      () => placeShip(game, host.id, "carrier", { row: 0, column: 9 }, "horizontal", deps),
      "INVALID_PLACEMENT",
    );
  });

  it("randomizes a complete, legal fleet under both adjacency rules", () => {
    for (const allowAdjacentShips of [true, false]) {
      const { game, host } = seatedGame({ allowAdjacentShips });
      randomizePlayerFleet(game, host.id, defaultDeps);

      expect(allShipsPlaced(host.ships)).toBe(true);

      const occupied = new Set<string>();
      for (const ship of host.ships) {
        expect(ship.positions).toHaveLength(ship.size);
        for (const position of ship.positions) {
          const key = `${position.row},${position.column}`;
          expect(occupied.has(key)).toBe(false);
          occupied.add(key);
        }
      }
      expect(occupied.size).toBe(17);
    }
  });

  it("resets the whole fleet", () => {
    const { game, host, deps } = seatedGame();
    placeFixedFleet(game, host.id, deps);
    expect(allShipsPlaced(host.ships)).toBe(true);

    resetPlayerFleet(game, host.id, deps);
    expect(host.ships.every((ship) => ship.positions.length === 0)).toBe(true);
  });

  it("refuses ready until every ship is placed", () => {
    const { game, host, deps } = seatedGame();
    placeShip(game, host.id, "destroyer", { row: 0, column: 0 }, "horizontal", deps);

    expectGameError(() => markPlayerReady(game, host.id, deps), "INVALID_PLACEMENT");
  });

  it("locks the fleet once the player is ready", () => {
    const { game, host, deps } = seatedGame();
    placeFixedFleet(game, host.id, deps);
    markPlayerReady(game, host.id, deps);

    expectGameError(
      () => placeShip(game, host.id, "destroyer", { row: 9, column: 8 }, "horizontal", deps),
      "INVALID_STATE",
    );
  });
});
