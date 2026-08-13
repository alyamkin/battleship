import { checkPlacement } from "@battleship/game-engine";
import {
  SHIP_LABELS,
  SHIP_TYPES,
  type Coordinate,
  type GameStateView,
  type ShipType,
} from "@battleship/shared";
import { useEffect, useMemo } from "react";

import { formatCoordinateLabel, shipFootprint } from "../../domain/board";
import { useGameStore } from "../../store/gameStore";
import { useUiStore } from "../../store/uiStore";
import { Board, type BoardOverlay, type CellRender } from "../board/Board";
import { ShipSilhouette } from "../ships/ShipSilhouette";

const key = (coordinate: Coordinate) => `${coordinate.row},${coordinate.column}`;

interface PlacementPanelProps {
  state: GameStateView;
}

export function PlacementPanel({ state }: PlacementPanelProps) {
  const { you, rules } = state;
  const placeShip = useGameStore((store) => store.placeShip);
  const removeShip = useGameStore((store) => store.removeShip);
  const randomize = useGameStore((store) => store.randomize);
  const resetFleet = useGameStore((store) => store.resetFleet);
  const ready = useGameStore((store) => store.ready);

  const { selectedShip, orientation, hoveredCell } = useUiStore();
  const selectShip = useUiStore((store) => store.selectShip);
  const rotate = useUiStore((store) => store.rotate);
  const setHoveredCell = useUiStore((store) => store.setHoveredCell);

  const locked = you.isReady;
  const placedCount = you.ships.filter((ship) => ship.positions.length > 0).length;
  const allPlaced = placedCount === you.ships.length;

  const shipCells = useMemo(() => {
    const map = new Map<string, { type: ShipType }>();
    for (const ship of you.ships) {
      for (const position of ship.positions) map.set(key(position), { type: ship.type });
    }
    return map;
  }, [you.ships]);

  /** Client-side preview only — the server validates the placement again. */
  const preview = useMemo(() => {
    if (!selectedShip || !hoveredCell || locked) return null;
    return checkPlacement(you.ships, selectedShip, hoveredCell, orientation, rules);
  }, [selectedShip, hoveredCell, orientation, you.ships, rules, locked]);

  const previewCells = useMemo(
    () => new Set((preview?.cells ?? []).map(key)),
    [preview],
  );

  /** Hulls for the ships already on the board; the selected one is highlighted. */
  const shipOverlays = useMemo<BoardOverlay[]>(
    () =>
      you.ships.flatMap((ship) => {
        const footprint = shipFootprint(ship.positions);
        if (!footprint) return [];
        return [
          {
            key: ship.type,
            origin: footprint.origin,
            length: footprint.length,
            orientation: footprint.orientation,
            node: (
              <ShipSilhouette
                type={ship.type}
                orientation={footprint.orientation}
                stretch
                className={`h-full w-full ${
                  ship.type === selectedShip ? "text-sky-200" : "text-slate-300"
                }`}
              />
            ),
          },
        ];
      }),
    [you.ships, selectedShip],
  );

  // Pick the first unplaced ship so a player can just start clicking.
  useEffect(() => {
    if (locked || selectedShip) return;
    const next = you.ships.find((ship) => ship.positions.length === 0);
    if (next) selectShip(next.type);
  }, [locked, selectedShip, you.ships, selectShip]);

  // R rotates the selected ship (§10).
  useEffect(() => {
    if (locked) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "r" && event.key !== "R") return;
      const target = event.target as HTMLElement | null;
      if (target?.tagName === "INPUT" || target?.tagName === "TEXTAREA") return;
      event.preventDefault();
      rotate();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [rotate, locked]);

  async function handleCellActivate(coordinate: Coordinate) {
    if (locked) return;

    const occupant = shipCells.get(key(coordinate));

    // Clicking a placed ship picks it back up for repositioning (§10).
    if (occupant && (!selectedShip || occupant.type !== selectedShip)) {
      selectShip(occupant.type);
      await removeShip(occupant.type);
      return;
    }

    if (!selectedShip) return;

    const placed = await placeShip(selectedShip, coordinate, orientation);
    if (!placed) return;

    const next = you.ships.find(
      (ship) => ship.type !== selectedShip && ship.positions.length === 0,
    );
    selectShip(next ? next.type : null);
  }

  function renderCell(coordinate: Coordinate): CellRender {
    const cellKey = key(coordinate);
    const occupant = shipCells.get(cellKey);
    const inPreview = previewCells.has(cellKey);
    const previewValid = preview?.valid ?? false;

    let className =
      "border-sky-400/15 bg-sky-950/40 hover:border-sky-300/50 hover:bg-sky-900/50";
    // Placed hulls are drawn as silhouettes over the grid, so their cells only
    // tint the water rather than filling it.
    if (occupant) {
      className = "border-slate-300/30 bg-slate-700/30 hover:border-sky-300/60";
    }
    if (inPreview) {
      className = previewValid
        ? "border-emerald-300/70 bg-emerald-400/60"
        : "border-rose-400/70 bg-rose-500/50";
    }

    const position = formatCoordinateLabel(coordinate);
    const label = occupant
      ? `Your board, ${position}, ${SHIP_LABELS[occupant.type]} — activate to reposition`
      : `Your board, ${position}, empty water`;

    return {
      className,
      label,
      disabled: locked,
      // The preview sits above any hull it overlaps, so an invalid drop still
      // reads as red rather than hiding behind the ship it collides with.
      raised: inPreview,
    };
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <section className="panel p-4 sm:p-5">
        <header className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold text-sky-100">Place your fleet</h2>
          <p className="text-sm text-slate-400">
            {locked
              ? "Fleet locked in"
              : `${placedCount} of ${you.ships.length} ships placed`}
          </p>
        </header>

        <div className="mx-auto max-w-xl">
          <Board
            size={rules.boardSize}
            title="Your board — place your ships"
            cell={renderCell}
            overlays={shipOverlays}
            onCellActivate={(coordinate) => void handleCellActivate(coordinate)}
            onCellHover={setHoveredCell}
            muted={locked}
          />
        </div>

        {preview && !preview.valid && preview.reason ? (
          <p role="status" className="mt-3 text-center text-sm text-rose-300">
            {preview.reason}
          </p>
        ) : (
          <p className="mt-3 text-center text-sm text-slate-400">
            {locked
              ? "Waiting for your opponent to finish."
              : "Click a ship, then click the board. Press R to rotate."}
          </p>
        )}
      </section>

      <aside className="panel flex flex-col gap-4 p-4 sm:p-5">
        <div>
          <h3 className="mb-2 text-sm font-semibold tracking-wide text-sky-200 uppercase">
            Fleet
          </h3>
          <ul className="flex flex-col gap-1.5">
            {SHIP_TYPES.map((type) => {
              const ship = you.ships.find((entry) => entry.type === type);
              if (!ship) return null;
              const isPlaced = ship.positions.length > 0;
              const isSelected = selectedShip === type;

              return (
                <li key={type}>
                  <button
                    type="button"
                    disabled={locked}
                    onClick={() => selectShip(isSelected ? null : type)}
                    aria-pressed={isSelected}
                    className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left transition-colors ${
                      isSelected
                        ? "border-sky-400/70 bg-sky-500/15"
                        : "border-slate-500/25 bg-slate-800/30 hover:border-sky-400/40"
                    } ${locked ? "cursor-not-allowed opacity-60" : ""}`}
                  >
                    <span>
                      <span className="block text-sm font-semibold text-slate-100">
                        {SHIP_LABELS[type]}
                      </span>
                      <span className="text-xs text-slate-400">{ship.size} cells</span>
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span
                        className="flex h-5 shrink-0 items-center justify-end"
                        style={{ width: `${ship.size * 1.05}rem` }}
                      >
                        <ShipSilhouette
                          type={type}
                          className={`h-full w-full transition-colors ${
                            isPlaced ? "text-sky-300" : "text-slate-500"
                          }`}
                        />
                      </span>
                      <span className="sr-only">
                        {isPlaced ? "placed" : "not placed"}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={rotate}
            disabled={locked}
          >
            Rotate <kbd className="text-[0.65rem] opacity-70">R</kbd>
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => void randomize()}
            disabled={locked}
          >
            Randomize
          </button>
          <button
            type="button"
            className="btn btn-ghost col-span-2"
            onClick={() => {
              useUiStore.getState().selectShip(null);
              void resetFleet();
            }}
            disabled={locked || placedCount === 0}
          >
            Reset
          </button>
        </div>

        <div className="mt-auto">
          <p className="mb-2 text-xs text-slate-400">
            Orientation:{" "}
            <span className="font-semibold text-sky-200">{orientation}</span>
          </p>
          <button
            type="button"
            className="btn btn-primary w-full"
            onClick={() => void ready()}
            disabled={locked || !allPlaced}
          >
            {locked ? "Ready — waiting for opponent" : "Ready"}
          </button>
          {!allPlaced && !locked ? (
            <p className="mt-2 text-center text-xs text-slate-400">
              Place every ship to continue.
            </p>
          ) : null}
        </div>
      </aside>
    </div>
  );
}
