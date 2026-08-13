import {
  COLUMN_LABELS,
  type AttackResult,
  type Coordinate,
  type OpponentView,
  type SelfView,
  type ShipOrientation,
  type ShipType,
} from "@battleship/shared";

export interface FleetCell {
  coordinate: Coordinate;
  shipType?: ShipType;
  shipSunk: boolean;
  attacked: boolean;
  hit: boolean;
}

export interface TargetCell {
  coordinate: Coordinate;
  attacked: boolean;
  result?: AttackResult;
  /** Set on cells belonging to an enemy ship the player has already sunk. */
  sunkShipType?: ShipType;
}

const key = (coordinate: Coordinate) => `${coordinate.row},${coordinate.column}`;

function emptyGrid<T>(size: number, make: (row: number, column: number) => T): T[][] {
  return Array.from({ length: size }, (_, row) =>
    Array.from({ length: size }, (_, column) => make(row, column)),
  );
}

/** The player's own waters: their ships plus the enemy's incoming fire (§17.1). */
export function buildFleetBoard(you: SelfView, size: number): FleetCell[][] {
  const ships = new Map<string, { type: ShipType; isSunk: boolean }>();
  for (const ship of you.ships) {
    for (const position of ship.positions) {
      ships.set(key(position), { type: ship.type, isSunk: ship.isSunk });
    }
  }

  const incoming = new Map<string, AttackResult>();
  for (const attack of you.incomingAttacks) {
    incoming.set(key(attack.coordinate), attack.result);
  }

  return emptyGrid(size, (row, column) => {
    const coordinate = { row, column };
    const ship = ships.get(key(coordinate));
    const attack = incoming.get(key(coordinate));
    return {
      coordinate,
      shipType: ship?.type,
      shipSunk: ship?.isSunk ?? false,
      attacked: attack !== undefined,
      hit: attack !== undefined && attack !== "miss",
    };
  });
}

/**
 * Enemy waters: only what this player has discovered (§17.2). Nothing here is
 * derived from hidden data — the server never sent any.
 */
export function buildTargetBoard(
  you: SelfView,
  opponent: OpponentView | null,
  size: number,
): TargetCell[][] {
  const attacks = new Map<string, AttackResult>();
  for (const attack of you.attacks) {
    attacks.set(key(attack.coordinate), attack.result);
  }

  const sunk = new Map<string, ShipType>();
  for (const ship of opponent?.sunkShips ?? []) {
    for (const position of ship.positions) sunk.set(key(position), ship.type);
  }

  return emptyGrid(size, (row, column) => {
    const coordinate = { row, column };
    const result = attacks.get(key(coordinate));
    return {
      coordinate,
      attacked: result !== undefined,
      result,
      sunkShipType: sunk.get(key(coordinate)),
    };
  });
}

export interface ShipFootprint {
  origin: Coordinate;
  length: number;
  orientation: ShipOrientation;
}

/**
 * Where a ship sits on the board, derived from its cells alone.
 *
 * Sunk enemy ships arrive as bare coordinates (`RevealedShip`), so orientation
 * has to be read back off them; own ships go through the same helper so both
 * boards draw from one code path. A single-cell ship reads as horizontal.
 */
export function shipFootprint(positions: Coordinate[]): ShipFootprint | null {
  if (positions.length === 0) return null;

  const rows = positions.map((position) => position.row);
  const columns = positions.map((position) => position.column);
  const origin = { row: Math.min(...rows), column: Math.min(...columns) };

  const vertical = Math.max(...rows) > origin.row;
  return {
    origin,
    length: positions.length,
    orientation: vertical ? "vertical" : "horizontal",
  };
}

export function formatCoordinateLabel(coordinate: Coordinate): string {
  return `${COLUMN_LABELS[coordinate.column] ?? coordinate.column}${coordinate.row + 1}`;
}

/** Screen-reader description for a cell (§44). */
export function describeFleetCell(cell: FleetCell): string {
  const position = formatCoordinateLabel(cell.coordinate);
  if (cell.attacked && cell.hit) {
    return `Your fleet, ${position}, ${cell.shipSunk ? `${cell.shipType} sunk` : "hit"}`;
  }
  if (cell.attacked) return `Your fleet, ${position}, enemy missed`;
  if (cell.shipType) return `Your fleet, ${position}, ${cell.shipType}`;
  return `Your fleet, ${position}, empty water`;
}

export function describeTargetCell(cell: TargetCell): string {
  const position = formatCoordinateLabel(cell.coordinate);
  if (cell.sunkShipType) return `Enemy waters, ${position}, ${cell.sunkShipType} sunk`;
  if (cell.result === "hit" || cell.result === "sunk") {
    return `Enemy waters, ${position}, hit`;
  }
  if (cell.result === "miss") return `Enemy waters, ${position}, miss`;
  return `Enemy waters, ${position}, not attacked`;
}
