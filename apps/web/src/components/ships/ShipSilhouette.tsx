import { FLEET, type ShipOrientation, type ShipType } from "@battleship/shared";
import type { ReactNode } from "react";

/**
 * Top-down silhouettes of the real vessel classes each fleet slot is named for
 * (§8). Everything is drawn with `currentColor`, so callers tint a ship by
 * setting `color` — slate while afloat, rose once it is sunk.
 *
 * Each drawing lives in a `size × 1` cell grid scaled by `CELL`: the carrier is
 * a 500×100 viewBox, the destroyer 200×100. Bow points right (east); vertical
 * ships reuse the same artwork rotated a quarter turn so the bow points down.
 */
const CELL = 100;

/**
 * Deck detail is painted as translucent black or white rather than more
 * `currentColor`: a partly transparent hull colour laid over the hull colour is
 * invisible, whereas shading darkens or lightens whatever tint the caller picks
 * — slate, sky or rose all keep their turrets.
 */
const SHADE = { fill: "#000", fillOpacity: 0.3 } as const;
const DEEP_SHADE = { fill: "#000", fillOpacity: 0.45 } as const;
const HIGHLIGHT = { fill: "#fff", fillOpacity: 0.3 } as const;

/** Artwork for one class, drawn bow-right in a `FLEET[type] * 100` × 100 box. */
const SHIP_ART: Record<ShipType, ReactNode> = {
  /* Nimitz-class supercarrier — angled flight deck to port, island to starboard. */
  carrier: (
    <>
      {/* Angled landing deck, overhanging to port. */}
      <path d="M 128 26 H 356 L 312 8 H 88 Z" fillOpacity="0.9" />
      {/* Island superstructure, starboard and aft of centre. */}
      <rect x="286" y="74" width="76" height="18" rx="3" fillOpacity="0.95" />
      {/* Hull and main flight deck. */}
      <path d="M 16 26 H 384 L 430 33 L 466 50 L 430 67 L 384 74 H 16 Q 6 50 16 26 Z" />
      {/* Deck markings: landing stripe, catapult tracks, elevators. */}
      <rect x="96" y="14" width="230" height="5" rx="2" {...HIGHLIGHT} />
      <rect x="120" y="40" width="250" height="4" rx="2" {...HIGHLIGHT} />
      <g {...SHADE}>
        <rect x="150" y="56" width="52" height="16" rx="3" />
        <rect x="238" y="56" width="52" height="16" rx="3" />
        <rect x="52" y="34" width="40" height="32" rx="3" />
      </g>
      <rect x="316" y="78" width="8" height="10" {...DEEP_SHADE} />
    </>
  ),

  /* Iowa-class battleship — three main turrets, two funnels. */
  battleship: (
    <>
      <path d="M 14 26 H 300 L 348 33 L 386 50 L 348 67 L 300 74 H 14 Q 5 50 14 26 Z" />
      {/* Bridge block and stacks amidships. */}
      <rect x="132" y="30" width="76" height="40" rx="5" {...SHADE} />
      <rect x="160" y="34" width="9" height="32" rx="4" {...DEEP_SHADE} />
      <circle cx="122" cy="50" r="11" {...DEEP_SHADE} />
      <circle cx="216" cy="50" r="11" {...DEEP_SHADE} />
      {/* Main battery: two turrets forward, one aft, barrels toward the bow. */}
      <g {...DEEP_SHADE}>
        <circle cx="248" cy="50" r="19" />
        <rect x="262" y="45" width="44" height="4" rx="2" />
        <rect x="262" y="53" width="44" height="4" rx="2" />
        <circle cx="86" cy="50" r="19" />
        <rect x="100" y="45" width="40" height="4" rx="2" />
        <rect x="100" y="53" width="40" height="4" rx="2" />
        <circle cx="40" cy="50" r="15" />
      </g>
      {/* Deck edge catches the light. */}
      <rect x="30" y="30" width="250" height="4" rx="2" {...HIGHLIGHT} />
    </>
  ),

  /* Ticonderoga-class cruiser — VLS cells fore and aft, boxy deckhouse. */
  cruiser: (
    <>
      <path d="M 12 30 H 214 L 256 36 L 288 50 L 256 64 L 214 70 H 12 Q 5 50 12 30 Z" />
      {/* Deckhouse with mast. */}
      <rect x="92" y="32" width="84" height="36" rx="4" {...SHADE} />
      <rect x="126" y="34" width="8" height="32" rx="4" {...DEEP_SHADE} />
      {/* Vertical launch cells, fore and aft. */}
      <g {...DEEP_SHADE}>
        <rect x="188" y="40" width="34" height="20" rx="2" />
        <rect x="40" y="40" width="40" height="20" rx="2" />
        <circle cx="234" cy="50" r="11" />
      </g>
      <g {...HIGHLIGHT}>
        <rect x="192" y="44" width="26" height="3" />
        <rect x="192" y="53" width="26" height="3" />
        <rect x="44" y="44" width="32" height="3" />
        <rect x="44" y="53" width="32" height="3" />
      </g>
    </>
  ),

  /* Los Angeles-class submarine — teardrop hull, sail forward of centre. */
  submarine: (
    <>
      {/* Stern planes and rudder, clear of the hull so they read as fins. */}
      <g fillOpacity="0.85">
        <path d="M 40 50 L 4 30 V 70 Z" />
        <rect x="20" y="16" width="10" height="68" rx="5" />
        <rect x="188" y="18" width="10" height="64" rx="5" />
      </g>
      <path d="M 26 50 Q 26 28 76 26 H 226 Q 278 32 288 50 Q 278 68 226 74 H 76 Q 26 72 26 50 Z" />
      {/* Sail / conning tower. */}
      <path d="M 118 50 Q 118 32 140 32 H 168 Q 180 34 180 50 Q 180 66 168 68 H 140 Q 118 68 118 50 Z" {...SHADE} />
      <rect x="142" y="24" width="7" height="18" rx="3" {...DEEP_SHADE} />
      {/* Hull highlight along the spine. */}
      <rect x="60" y="36" width="180" height="4" rx="2" {...HIGHLIGHT} />
    </>
  ),

  /* Arleigh Burke-class destroyer — compact, faceted deckhouse. */
  destroyer: (
    <>
      <path d="M 10 30 H 132 L 164 36 L 190 50 L 164 64 L 132 70 H 10 Q 4 50 10 30 Z" />
      {/* Faceted superstructure and mast. */}
      <path d="M 52 34 H 112 L 122 50 L 112 66 H 52 Z" {...SHADE} />
      <rect x="72" y="36" width="8" height="28" rx="4" {...DEEP_SHADE} />
      <rect x="96" y="38" width="14" height="24" rx="3" {...DEEP_SHADE} />
      {/* Forward gun mount and aft launch cells. */}
      <circle cx="142" cy="50" r="12" {...DEEP_SHADE} />
      <rect x="20" y="40" width="26" height="20" rx="2" {...DEEP_SHADE} />
      <rect x="24" y="48" width="18" height="3" {...HIGHLIGHT} />
    </>
  ),
};

interface ShipSilhouetteProps {
  type: ShipType;
  orientation?: ShipOrientation;
  /**
   * Fill the container exactly instead of preserving the drawing's aspect
   * ratio. Board overlays use this so a ship spans its cells *and* the grid
   * gaps between them; panels leave it off.
   */
  stretch?: boolean;
  className?: string;
}

export function ShipSilhouette({
  type,
  orientation = "horizontal",
  stretch = false,
  className,
}: ShipSilhouetteProps) {
  const length = FLEET[type] * CELL;
  const vertical = orientation === "vertical";

  return (
    <svg
      viewBox={vertical ? `0 0 ${CELL} ${length}` : `0 0 ${length} ${CELL}`}
      preserveAspectRatio={stretch ? "none" : "xMidYMid meet"}
      className={className}
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      {/* rotate() then translate() swings the bow from east to south. */}
      <g transform={vertical ? `translate(${CELL} 0) rotate(90)` : undefined}>
        {SHIP_ART[type]}
      </g>
    </svg>
  );
}
