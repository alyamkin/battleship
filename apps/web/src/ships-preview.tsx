/* Temporary visual harness — delete after review. */
import { SHIP_TYPES, type Coordinate } from "@battleship/shared";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { Board, type BoardOverlay, type CellRender } from "./components/board/Board";
import { ShipSilhouette } from "./components/ships/ShipSilhouette";
import "./index.css";

const placed: {
  type: (typeof SHIP_TYPES)[number];
  origin: Coordinate;
  length: number;
  orientation: "horizontal" | "vertical";
}[] = [
  { type: "carrier", origin: { row: 0, column: 0 }, length: 5, orientation: "horizontal" },
  { type: "battleship", origin: { row: 2, column: 6 }, length: 4, orientation: "vertical" },
  { type: "cruiser", origin: { row: 4, column: 1 }, length: 3, orientation: "horizontal" },
  { type: "submarine", origin: { row: 6, column: 3 }, length: 3, orientation: "vertical" },
  { type: "destroyer", origin: { row: 9, column: 7 }, length: 2, orientation: "horizontal" },
];

const occupied = new Map<string, string>();
for (const ship of placed) {
  for (let i = 0; i < ship.length; i += 1) {
    const row = ship.origin.row + (ship.orientation === "vertical" ? i : 0);
    const column = ship.origin.column + (ship.orientation === "horizontal" ? i : 0);
    occupied.set(`${row},${column}`, ship.type);
  }
}

// A few shots so we can check marks paint above the hulls.
const hits = new Set(["0,2", "4,2", "6,3", "7,3", "8,3", "9,8"]);
const misses = new Set(["1,4", "3,3", "5,8"]);

const overlays: BoardOverlay[] = placed.map((ship) => ({
  key: ship.type,
  origin: ship.origin,
  length: ship.length,
  orientation: ship.orientation,
  node: (
    <ShipSilhouette
      type={ship.type}
      orientation={ship.orientation}
      stretch
      className="h-full w-full text-slate-300"
    />
  ),
}));

function cell(coordinate: Coordinate): CellRender {
  const key = `${coordinate.row},${coordinate.column}`;
  let className = "border-sky-400/15 bg-sky-950/40";
  let content = "";

  if (occupied.has(key)) className = "border-slate-300/25 bg-slate-800/30";
  if (hits.has(key)) {
    className = "border-rose-300/50 bg-rose-500/60 text-white";
    content = "✕";
  } else if (misses.has(key)) {
    className = "border-sky-300/25 bg-sky-900/50 text-sky-200";
    content = "○";
  }

  return {
    className,
    label: key,
    content,
    disabled: true,
    raised: hits.has(key) || misses.has(key),
  };
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <div className="mx-auto flex max-w-5xl flex-col gap-8 p-8">
      <section className="panel p-6">
        <h2 className="mb-4 text-lg font-semibold text-sky-100">Fleet at scale</h2>
        <div className="flex flex-col gap-3">
          {SHIP_TYPES.map((type) => (
            <div key={type} className="flex items-center gap-4">
              <span className="w-24 text-sm text-slate-300">{type}</span>
              <div className="h-10" style={{ width: `${[5, 4, 3, 3, 2][SHIP_TYPES.indexOf(type)] * 2.5}rem` }}>
                <ShipSilhouette type={type} className="h-full w-full text-slate-300" />
              </div>
              <div className="h-24 w-8">
                <ShipSilhouette
                  type={type}
                  orientation="vertical"
                  className="h-full w-full text-sky-300/80"
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="panel p-6">
        <h2 className="mb-4 text-lg font-semibold text-sky-100">Board overlay alignment</h2>
        <div className="max-w-xl">
          <Board size={10} title="Preview" cell={cell} overlays={overlays} />
        </div>
      </section>
    </div>
  </StrictMode>,
);
