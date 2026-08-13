export * from "./coordinate";
export * from "./game";
export * from "./ship";
export * from "./views";

// `placeShip`/`removeShip` are also the names of the game-level commands in
// ./game, which validate turn order and phase. The fleet-only helpers below are
// re-exported under explicit names for the client's placement preview.
export {
  checkPlacement,
  isPlacementValid,
  randomizeFleet,
  resetPlacement,
  placeShip as placeShipOnFleet,
  removeShip as removeShipFromFleet,
  type PlacementCheck,
  type RandomSource,
} from "./placement";
