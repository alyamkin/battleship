import type { GameRules, ShipType } from "./types";

export const BOARD_SIZE = 10;

/** Column headers A–J (§7.1). */
export const COLUMN_LABELS = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"];

/** Standard fleet (§8) — 17 occupied cells in total. */
export const FLEET: Record<ShipType, number> = {
  carrier: 5,
  battleship: 4,
  cruiser: 3,
  submarine: 3,
  destroyer: 2,
};

/** Stable display order for fleet panels and the placement list. */
export const SHIP_TYPES: ShipType[] = [
  "carrier",
  "battleship",
  "cruiser",
  "submarine",
  "destroyer",
];

export const SHIP_LABELS: Record<ShipType, string> = {
  carrier: "Carrier",
  battleship: "Battleship",
  cruiser: "Cruiser",
  submarine: "Submarine",
  destroyer: "Destroyer",
};

export const TOTAL_SHIP_CELLS = Object.values(FLEET).reduce((a, b) => a + b, 0);

export const DEFAULT_RULES: GameRules = {
  boardSize: BOARD_SIZE,
  // MVP default per §9.3 — classic Battleship, ships may touch.
  allowAdjacentShips: true,
  hitGrantsExtraTurn: false,
  fleet: FLEET,
};

export const PLAYER_NAME_MIN_LENGTH = 2;
export const PLAYER_NAME_MAX_LENGTH = 24;

export const ROOM_CODE_LENGTH = 6;
/** Ambiguous characters (0/O, 1/I) are excluded so codes can be read aloud. */
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
