import {
  SHIP_TYPES,
  type Coordinate,
  type GameRules,
  type Ship,
  type ShipOrientation,
  type ShipType,
} from "@battleship/shared";

import { coordinateKey } from "./coordinate";

/**
 * Cells a ship of `size` would occupy starting at `start`. The start cell is the
 * bow; horizontal ships extend to the right, vertical ships downward. Cells may
 * fall outside the board — validation is the caller's job.
 */
export function shipCells(
  start: Coordinate,
  orientation: ShipOrientation,
  size: number,
): Coordinate[] {
  const cells: Coordinate[] = [];
  for (let offset = 0; offset < size; offset += 1) {
    cells.push({
      row: orientation === "vertical" ? start.row + offset : start.row,
      column: orientation === "horizontal" ? start.column + offset : start.column,
    });
  }
  return cells;
}

/** A fresh, unplaced fleet for one player. */
export function createFleet(rules: GameRules, playerId: string): Ship[] {
  return SHIP_TYPES.map((type) => ({
    id: `${playerId}_${type}`,
    type,
    size: rules.fleet[type],
    orientation: "horizontal" as ShipOrientation,
    positions: [],
    hits: [],
    isSunk: false,
  }));
}

export function isPlaced(ship: Ship): boolean {
  return ship.positions.length === ship.size;
}

export function findShipByType(ships: Ship[], type: ShipType): Ship | undefined {
  return ships.find((ship) => ship.type === type);
}

/** The ship occupying `coordinate`, if any. */
export function shipAt(ships: Ship[], coordinate: Coordinate): Ship | undefined {
  const key = coordinateKey(coordinate);
  return ships.find((ship) =>
    ship.positions.some((position) => coordinateKey(position) === key),
  );
}

export function allShipsPlaced(ships: Ship[]): boolean {
  return ships.length > 0 && ships.every(isPlaced);
}

export function allShipsSunk(ships: Ship[]): boolean {
  return ships.length > 0 && ships.every((ship) => ship.isSunk);
}
