import {
  SHIP_LABELS,
  type EnemyShipStatus,
  type Ship,
} from "@battleship/shared";

import { ShipSilhouette } from "../ships/ShipSilhouette";

interface FleetStatusProps {
  title: string;
  ships: (Ship | EnemyShipStatus)[];
}

/** Fleet roster with an explicit SUNK / ACTIVE word — never colour alone (§44). */
export function FleetStatus({ title, ships }: FleetStatusProps) {
  const sunkCount = ships.filter((ship) => ship.isSunk).length;

  return (
    <section className="panel p-4">
      <header className="mb-2 flex items-baseline justify-between">
        <h3 className="text-sm font-semibold tracking-wide text-sky-200 uppercase">
          {title}
        </h3>
        <span className="text-xs text-slate-400">
          {ships.length - sunkCount} afloat
        </span>
      </header>
      <ul className="flex flex-col gap-1">
        {ships.map((ship) => (
          <li
            key={ship.type}
            className="flex items-center justify-between gap-2 text-sm"
          >
            <span
              className={
                ship.isSunk ? "text-slate-500 line-through" : "text-slate-200"
              }
            >
              {SHIP_LABELS[ship.type]}
            </span>
            <span className="flex items-center gap-2">
              {/* Length is to scale across the roster: 5 cells reads as five
                  times the destroyer's two. */}
              <span
                className="flex h-4 shrink-0 items-center justify-end"
                style={{ width: `${ship.size * 0.85}rem` }}
              >
                <ShipSilhouette
                  type={ship.type}
                  className={`h-full w-full ${
                    ship.isSunk ? "text-rose-500/60" : "text-sky-300/80"
                  }`}
                />
              </span>
              <span
                className={`text-[0.65rem] font-bold tracking-wider ${
                  ship.isSunk ? "text-rose-300" : "text-emerald-300/80"
                }`}
              >
                {ship.isSunk ? "SUNK" : "ACTIVE"}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
