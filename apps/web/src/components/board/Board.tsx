import {
  COLUMN_LABELS,
  type Coordinate,
  type ShipOrientation,
} from "@battleship/shared";
import { useCallback, useRef, useState, type ReactNode } from "react";

export interface CellRender {
  /** Classes for the cell button. */
  className: string;
  /** Screen-reader description of the cell (§44). */
  label: string;
  /** Symbol shown inside the cell — never colour alone (§44). */
  content?: ReactNode;
  disabled?: boolean;
  /**
   * Paints the cell above the ship overlay. Shot markers set this so a hit
   * stays visible on top of the silhouette it landed on.
   */
  raised?: boolean;
}

/** A drawing laid across a run of cells — a ship silhouette, in practice. */
export interface BoardOverlay {
  key: string;
  /** North-west corner of the run. */
  origin: Coordinate;
  length: number;
  orientation: ShipOrientation;
  node: ReactNode;
}

interface BoardProps {
  size: number;
  title: string;
  cell: (coordinate: Coordinate) => CellRender;
  onCellActivate?: (coordinate: Coordinate) => void;
  onCellHover?: (coordinate: Coordinate | null) => void;
  /** Dims the whole board, e.g. while it is the opponent's turn. */
  muted?: boolean;
  overlays?: BoardOverlay[];
}

/**
 * A 10×10 board with A–J / 1–10 headers.
 *
 * Keyboard access uses a roving tabindex: the board is a single tab stop and
 * the arrow keys move between cells, instead of putting 100 buttons into the
 * tab order.
 */
export function Board({
  size,
  title,
  cell,
  onCellActivate,
  onCellHover,
  muted = false,
  overlays,
}: BoardProps) {
  const [focused, setFocused] = useState<Coordinate>({ row: 0, column: 0 });
  const gridRef = useRef<HTMLDivElement>(null);

  const moveFocus = useCallback(
    (row: number, column: number) => {
      const next = {
        row: Math.min(size - 1, Math.max(0, row)),
        column: Math.min(size - 1, Math.max(0, column)),
      };
      setFocused(next);
      const selector = `[data-cell="${next.row},${next.column}"]`;
      gridRef.current?.querySelector<HTMLButtonElement>(selector)?.focus();
    },
    [size],
  );

  const handleKeyDown = (event: React.KeyboardEvent, coordinate: Coordinate) => {
    const { row, column } = coordinate;
    switch (event.key) {
      case "ArrowUp":
        event.preventDefault();
        moveFocus(row - 1, column);
        break;
      case "ArrowDown":
        event.preventDefault();
        moveFocus(row + 1, column);
        break;
      case "ArrowLeft":
        event.preventDefault();
        moveFocus(row, column - 1);
        break;
      case "ArrowRight":
        event.preventDefault();
        moveFocus(row, column + 1);
        break;
      case "Home":
        event.preventDefault();
        moveFocus(row, 0);
        break;
      case "End":
        event.preventDefault();
        moveFocus(row, size - 1);
        break;
      default:
        break;
    }
  };

  const columns = COLUMN_LABELS.slice(0, size);
  /** A row-header gutter followed by `size` equal cell tracks. */
  const gridTemplateColumns = `1.35rem repeat(${size}, minmax(0, 1fr))`;

  return (
    <div
      className={`select-none transition-opacity ${muted ? "opacity-60" : "opacity-100"}`}
    >
      <div className="grid gap-[2px]" style={{ gridTemplateColumns }}>
        <div aria-hidden="true" />
        {columns.map((letter) => (
          <div
            key={letter}
            aria-hidden="true"
            className="pb-1 text-center text-[0.65rem] font-semibold tracking-widest text-sky-300/70"
          >
            {letter}
          </div>
        ))}
      </div>

      <div className="relative">
        <div
          ref={gridRef}
          role="grid"
          aria-label={title}
          className="grid gap-[2px]"
          style={{ gridTemplateColumns }}
          onMouseLeave={() => onCellHover?.(null)}
        >
          {Array.from({ length: size }, (_, row) => (
            <div key={row} role="row" className="contents">
              <div
                aria-hidden="true"
                className="flex items-center justify-center text-[0.65rem] font-semibold text-sky-300/70"
              >
                {row + 1}
              </div>
              {Array.from({ length: size }, (_, column) => {
                const coordinate = { row, column };
                const render = cell(coordinate);
                const isFocusTarget =
                  focused.row === row && focused.column === column;

                return (
                  <div key={column} role="gridcell" className="contents">
                    <button
                      type="button"
                      data-cell={`${row},${column}`}
                      tabIndex={isFocusTarget ? 0 : -1}
                      disabled={render.disabled}
                      aria-label={render.label}
                      onFocus={() => setFocused(coordinate)}
                      onKeyDown={(event) => handleKeyDown(event, coordinate)}
                      onClick={() => onCellActivate?.(coordinate)}
                      onMouseEnter={() => onCellHover?.(coordinate)}
                      className={`aspect-square w-full rounded-[3px] border text-[0.7rem] leading-none font-bold transition-colors ${
                        render.raised ? "relative z-10" : ""
                      } ${render.className}`}
                    >
                      <span aria-hidden="true">{render.content}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        {/*
          Overlays mirror the cell grid from a separate absolutely-positioned
          layer rather than sitting among the cells: a grid item with an
          explicit span is placed before the auto-placed cells, which would
          then flow *around* it and shift the whole board.
        */}
        {overlays?.length ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 grid gap-[2px]"
            style={{
              gridTemplateColumns,
              gridTemplateRows: `repeat(${size}, minmax(0, 1fr))`,
            }}
          >
            {overlays.map((overlay) => {
              const span = {
                column: overlay.orientation === "horizontal" ? overlay.length : 1,
                row: overlay.orientation === "vertical" ? overlay.length : 1,
              };
              return (
                <div
                  key={overlay.key}
                  className="flex min-h-0 min-w-0 items-center justify-center"
                  style={{
                    // +2 skips the row-header gutter and the 1-based grid line.
                    gridColumn: `${overlay.origin.column + 2} / span ${span.column}`,
                    gridRow: `${overlay.origin.row + 1} / span ${span.row}`,
                  }}
                >
                  {overlay.node}
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );
}
