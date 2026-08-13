import type { Coordinate, ShipOrientation, ShipType } from "@battleship/shared";
import { create } from "zustand";

/**
 * Local interaction state only. Nothing here is authoritative — the server
 * decides what actually happens (§51).
 */
interface UiStore {
  selectedShip: ShipType | null;
  orientation: ShipOrientation;
  hoveredCell: Coordinate | null;

  selectShip: (shipType: ShipType | null) => void;
  rotate: () => void;
  setOrientation: (orientation: ShipOrientation) => void;
  setHoveredCell: (coordinate: Coordinate | null) => void;
  resetInteraction: () => void;
}

export const useUiStore = create<UiStore>((set) => ({
  selectedShip: null,
  orientation: "horizontal",
  hoveredCell: null,

  selectShip: (selectedShip) => set({ selectedShip }),
  rotate: () =>
    set((current) => ({
      orientation: current.orientation === "horizontal" ? "vertical" : "horizontal",
    })),
  setOrientation: (orientation) => set({ orientation }),
  setHoveredCell: (hoveredCell) => set({ hoveredCell }),
  resetInteraction: () =>
    set({ selectedShip: null, hoveredCell: null, orientation: "horizontal" }),
}));
