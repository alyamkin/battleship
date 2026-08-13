import type { Coordinate, GameStateView, ShipType } from "@battleship/shared";
import { useMemo } from "react";

import {
  buildFleetBoard,
  buildTargetBoard,
  describeFleetCell,
  describeTargetCell,
  formatCoordinateLabel,
  shipFootprint,
} from "../../domain/board";
import { useGameStore } from "../../store/gameStore";
import { Board, type BoardOverlay, type CellRender } from "../board/Board";
import { ShipSilhouette } from "../ships/ShipSilhouette";
import { BattleLog } from "./BattleLog";
import { FleetStatus } from "./FleetStatus";

interface BattlePanelProps {
  state: GameStateView;
}

/** Anything with a hull on the board: an own `Ship` or a revealed enemy wreck. */
interface DrawableShip {
  type: ShipType;
  positions: Coordinate[];
}

/** Turns placed ships into board overlays, skipping any that are unplaced. */
function buildShipOverlays<T extends DrawableShip>(
  ships: T[],
  tint: (ship: T) => string,
): BoardOverlay[] {
  return ships.flatMap((ship) => {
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
            className={`h-full w-full ${tint(ship)}`}
          />
        ),
      },
    ];
  });
}

export function BattlePanel({ state }: BattlePanelProps) {
  const attack = useGameStore((store) => store.attack);
  const pendingAttack = useGameStore((store) => store.pendingAttack);

  const { you, opponent, rules } = state;
  const isOver = state.status === "gameOver";
  const canFire = state.isYourTurn && !isOver && pendingAttack === null;

  const fleetBoard = useMemo(
    () => buildFleetBoard(you, rules.boardSize),
    [you, rules.boardSize],
  );
  const targetBoard = useMemo(
    () => buildTargetBoard(you, opponent, rules.boardSize),
    [you, opponent, rules.boardSize],
  );

  /** Your own vessels, always visible on your side of the battle. */
  const fleetOverlays = useMemo<BoardOverlay[]>(
    () => buildShipOverlays(you.ships, (ship) => (ship.isSunk ? "text-rose-400" : "text-slate-300")),
    [you.ships],
  );

  /**
   * Enemy wrecks. `sunkShips` only ever contains ships the player has already
   * hit in every cell, so drawing them reveals nothing new (§17.2).
   */
  const wreckOverlays = useMemo<BoardOverlay[]>(
    () => buildShipOverlays(opponent?.sunkShips ?? [], () => "text-rose-400/80"),
    [opponent?.sunkShips],
  );

  function renderOwnCell(coordinate: Coordinate): CellRender {
    const cell = fleetBoard[coordinate.row]![coordinate.column]!;

    let className = "border-sky-400/15 bg-sky-950/40";
    let content = "";

    // Ship cells stay near-transparent so the silhouette drawn over the board
    // reads through them; the hull itself is the fill.
    if (cell.shipType) {
      className = "border-slate-300/25 bg-slate-800/30";
    }
    if (cell.attacked && cell.hit) {
      className = cell.shipSunk
        ? "border-rose-300/50 bg-rose-800/70 text-rose-50"
        : "border-rose-300/50 bg-rose-500/60 text-white";
      content = "✕";
    } else if (cell.attacked) {
      className = "border-sky-300/25 bg-sky-900/50 text-sky-200";
      content = "○";
    }

    return {
      className,
      label: describeFleetCell(cell),
      content: <span className={cell.attacked ? "cell-mark" : ""}>{content}</span>,
      disabled: true,
      raised: cell.attacked,
    };
  }

  function renderTargetCell(coordinate: Coordinate): CellRender {
    const cell = targetBoard[coordinate.row]![coordinate.column]!;
    const isPending =
      pendingAttack?.row === coordinate.row &&
      pendingAttack?.column === coordinate.column;

    let className = canFire
      ? "border-sky-400/20 bg-sky-950/40 hover:border-sky-300/70 hover:bg-sky-800/60 cursor-crosshair"
      : "border-sky-400/10 bg-sky-950/30";
    let content = "";

    if (cell.result === "miss") {
      className = "border-slate-400/25 bg-slate-700/40 text-slate-300";
      content = "○";
    } else if (cell.result === "hit" || cell.result === "sunk" || cell.sunkShipType) {
      className = cell.sunkShipType
        ? "border-rose-300/50 bg-rose-800/70 text-rose-50"
        : "border-rose-300/50 bg-rose-500/70 text-white";
      content = "✕";
    }

    if (isPending) {
      className = "border-amber-300/80 bg-amber-400/40 text-amber-50";
      content = "◎";
    }

    return {
      className,
      label: describeTargetCell(cell),
      content: <span className={cell.attacked ? "cell-mark" : ""}>{content}</span>,
      disabled: !canFire || cell.attacked,
      raised: cell.attacked,
    };
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="panel p-4">
          <header className="mb-3 flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold tracking-wide text-sky-200 uppercase">
              Your fleet
            </h2>
            <span className="text-xs text-slate-400">{you.name}</span>
          </header>
          <Board
            size={rules.boardSize}
            title="Your fleet — incoming fire"
            cell={renderOwnCell}
            overlays={fleetOverlays}
          />
        </section>

        <section className="panel p-4">
          <header className="mb-3 flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold tracking-wide text-sky-200 uppercase">
              Enemy waters
            </h2>
            <span className="text-xs text-slate-400">
              {opponent?.name ?? "No opponent"}
            </span>
          </header>
          <Board
            size={rules.boardSize}
            title="Enemy waters — choose a target"
            cell={renderTargetCell}
            overlays={wreckOverlays}
            onCellActivate={(coordinate) => {
              if (!canFire) return;
              const cell = targetBoard[coordinate.row]![coordinate.column]!;
              if (cell.attacked) return;
              void attack(coordinate);
            }}
            muted={!canFire && !isOver}
          />
          <p role="status" className="mt-3 text-center text-sm">
            {isOver ? (
              <span className="text-slate-400">The battle is over.</span>
            ) : pendingAttack ? (
              <span className="text-amber-300">
                Firing at {formatCoordinateLabel(pendingAttack)}…
              </span>
            ) : state.isYourTurn ? (
              <span className="text-emerald-300">Your turn — pick a target.</span>
            ) : (
              <span className="text-slate-400">Opponent&apos;s turn.</span>
            )}
          </p>
        </section>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <FleetStatus title="Enemy fleet" ships={opponent?.fleetStatus ?? []} />
        <FleetStatus title="Your fleet" ships={you.ships} />
        <BattleLog entries={state.log} youId={you.id} />
      </div>
    </div>
  );
}
