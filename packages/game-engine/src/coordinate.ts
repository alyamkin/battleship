import { COLUMN_LABELS, type Coordinate } from "@battleship/shared";

/** Stable string key for set/map lookups, e.g. "3,7". */
export function coordinateKey(coordinate: Coordinate): string {
  return `${coordinate.row},${coordinate.column}`;
}

export function coordinatesEqual(a: Coordinate, b: Coordinate): boolean {
  return a.row === b.row && a.column === b.column;
}

export function isInsideBoard(coordinate: Coordinate, boardSize: number): boolean {
  return (
    Number.isInteger(coordinate.row) &&
    Number.isInteger(coordinate.column) &&
    coordinate.row >= 0 &&
    coordinate.row < boardSize &&
    coordinate.column >= 0 &&
    coordinate.column < boardSize
  );
}

/** Human label used in the battle log: column letter + 1-based row ("D6"). */
export function formatCoordinate(coordinate: Coordinate): string {
  const column = COLUMN_LABELS[coordinate.column] ?? String(coordinate.column);
  return `${column}${coordinate.row + 1}`;
}

/** The eight surrounding cells, used by the "ships may not touch" rule. */
export function surroundingCoordinates(
  coordinate: Coordinate,
  boardSize: number,
): Coordinate[] {
  const result: Coordinate[] = [];
  for (let dRow = -1; dRow <= 1; dRow += 1) {
    for (let dColumn = -1; dColumn <= 1; dColumn += 1) {
      if (dRow === 0 && dColumn === 0) continue;
      const neighbour = {
        row: coordinate.row + dRow,
        column: coordinate.column + dColumn,
      };
      if (isInsideBoard(neighbour, boardSize)) result.push(neighbour);
    }
  }
  return result;
}
