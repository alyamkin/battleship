import {
  GameError,
  type Coordinate,
  type GameRules,
  type Ship,
  type ShipOrientation,
  type ShipType,
} from "@battleship/shared";

import {
  coordinateKey,
  isInsideBoard,
  surroundingCoordinates,
} from "./coordinate";
import { findShipByType, isPlaced, shipCells } from "./ship";

export interface PlacementCheck {
  valid: boolean;
  reason?: string;
  cells: Coordinate[];
}

/**
 * Placement validation (§9.2). `ships` is the player's whole fleet; the ship
 * being placed is excluded from the overlap test so a placed ship can be moved.
 */
export function checkPlacement(
  ships: Ship[],
  shipType: ShipType,
  start: Coordinate,
  orientation: ShipOrientation,
  rules: GameRules,
): PlacementCheck {
  const ship = findShipByType(ships, shipType);
  if (!ship) {
    return { valid: false, reason: "Unknown ship for this fleet.", cells: [] };
  }

  const cells = shipCells(start, orientation, ship.size);

  if (!cells.every((cell) => isInsideBoard(cell, rules.boardSize))) {
    return { valid: false, reason: "The ship does not fit on the board.", cells };
  }

  const others = ships.filter((other) => other.id !== ship.id && isPlaced(other));
  const occupied = new Set<string>();
  for (const other of others) {
    for (const position of other.positions) occupied.add(coordinateKey(position));
  }

  if (cells.some((cell) => occupied.has(coordinateKey(cell)))) {
    return { valid: false, reason: "Ships may not overlap.", cells };
  }

  if (!rules.allowAdjacentShips) {
    const touching = cells.some((cell) =>
      surroundingCoordinates(cell, rules.boardSize).some((neighbour) =>
        occupied.has(coordinateKey(neighbour)),
      ),
    );
    if (touching) {
      return { valid: false, reason: "Ships may not touch each other.", cells };
    }
  }

  return { valid: true, cells };
}

export function isPlacementValid(
  ships: Ship[],
  shipType: ShipType,
  start: Coordinate,
  orientation: ShipOrientation,
  rules: GameRules,
): boolean {
  return checkPlacement(ships, shipType, start, orientation, rules).valid;
}

/** Places (or repositions) a ship in-place, throwing INVALID_PLACEMENT. */
export function placeShip(
  ships: Ship[],
  shipType: ShipType,
  start: Coordinate,
  orientation: ShipOrientation,
  rules: GameRules,
): Ship {
  const result = checkPlacement(ships, shipType, start, orientation, rules);
  if (!result.valid) {
    throw new GameError(
      "INVALID_PLACEMENT",
      result.reason ?? "Invalid ship placement.",
    );
  }

  const ship = findShipByType(ships, shipType);
  if (!ship) {
    throw new GameError("INVALID_PLACEMENT", "Unknown ship for this fleet.");
  }

  ship.orientation = orientation;
  ship.positions = result.cells;
  ship.hits = [];
  ship.isSunk = false;
  return ship;
}

export function removeShip(ships: Ship[], shipType: ShipType): void {
  const ship = findShipByType(ships, shipType);
  if (!ship) {
    throw new GameError("INVALID_PLACEMENT", "Unknown ship for this fleet.");
  }
  ship.positions = [];
  ship.hits = [];
  ship.isSunk = false;
}

export function resetPlacement(ships: Ship[]): void {
  for (const ship of ships) {
    ship.positions = [];
    ship.hits = [];
    ship.isSunk = false;
    ship.orientation = "horizontal";
  }
}

export type RandomSource = () => number;

/**
 * Randomises the whole fleet (§10). Places the largest ships first and restarts
 * the whole layout if a ship cannot be fitted, which keeps the "no touching"
 * variant from dead-ending on a nearly-full board.
 */
export function randomizeFleet(
  ships: Ship[],
  rules: GameRules,
  random: RandomSource = Math.random,
): void {
  const order = [...ships].sort((a, b) => b.size - a.size);
  const orientations: ShipOrientation[] = ["horizontal", "vertical"];

  for (let attempt = 0; attempt < 200; attempt += 1) {
    resetPlacement(ships);
    let placedAll = true;

    for (const ship of order) {
      let placed = false;
      for (let tries = 0; tries < 400 && !placed; tries += 1) {
        const orientation =
          orientations[Math.floor(random() * orientations.length)] ?? "horizontal";
        const start = {
          row: Math.floor(random() * rules.boardSize),
          column: Math.floor(random() * rules.boardSize),
        };
        if (isPlacementValid(ships, ship.type, start, orientation, rules)) {
          placeShip(ships, ship.type, start, orientation, rules);
          placed = true;
        }
      }
      if (!placed) {
        placedAll = false;
        break;
      }
    }

    if (placedAll) return;
  }

  throw new GameError(
    "INVALID_PLACEMENT",
    "Could not generate a random fleet for these rules.",
  );
}
