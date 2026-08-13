/* Temporary audio harness — delete after review. */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { playSound, type SoundName } from "./services/sound";
import { SoundToggle } from "./components/ui/SoundToggle";
import { useSoundStore } from "./store/soundStore";
import "./index.css";

const CATALOGUE: Array<{
  name: SoundName;
  title: string;
  when: string;
  detail: string;
}> = [
  {
    name: "miss",
    title: "Splash",
    when: "A shot lands in open water",
    detail: "Spray, then the hollow bloop of the cavity collapsing.",
  },
  {
    name: "hit",
    title: "Explosion",
    when: "A shot lands on a hull",
    detail: "Bright crack, then a low boom and settling debris.",
  },
  {
    name: "sunk",
    title: "Sinking ship",
    when: "A shot takes the last cell of a ship",
    detail: "The impact, then metal groaning down two octaves, then bubbles.",
  },
  {
    name: "victory",
    title: "Victory fanfare",
    when: "You win",
    detail: "A major arpeggio up to the octave over a held triad.",
  },
  {
    name: "defeat",
    title: "Sad trombone",
    when: "You lose",
    detail: "Wah, wah, wah, whaaaa — three short notes and one that gives up.",
  },
  {
    name: "click",
    title: "Blip",
    when: "Sound is switched back on",
    detail: "Short confirmation, and the gesture that unlocks the audio context.",
  },
];

function Preview() {
  const enabled = useSoundStore((store) => store.enabled);

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-3xl flex-col gap-5 px-4 py-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-wide text-sky-100">
            Sound preview
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Every effect is synthesised in the browser — there are no audio files.
          </p>
        </div>
        <SoundToggle />
      </header>

      {!enabled ? (
        <p
          role="status"
          className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 py-2.5 text-sm text-amber-200"
        >
          Sound is muted. The buttons below play anyway so the effects can still
          be auditioned.
        </p>
      ) : null}

      <div className="grid gap-3">
        {CATALOGUE.map((entry) => (
          <button
            key={entry.name}
            type="button"
            // Deliberately bypasses the store: this harness exists to hear the
            // effects, including while the game itself is muted.
            onClick={() => playSound(entry.name)}
            className="panel flex flex-col items-start gap-1 p-4 text-left transition hover:border-sky-400/40 hover:bg-sky-500/5"
          >
            <span className="flex w-full items-baseline justify-between gap-3">
              <span className="text-lg font-bold text-sky-100">{entry.title}</span>
              <span className="font-mono text-xs text-slate-500">{entry.name}</span>
            </span>
            <span className="text-sm text-slate-300">{entry.when}</span>
            <span className="text-xs text-slate-500">{entry.detail}</span>
          </button>
        ))}
      </div>

      <button
        type="button"
        className="btn btn-primary self-start"
        onClick={() => {
          // A full round: two shots, a kill, and the end of the game.
          const script: Array<[SoundName, number]> = [
            ["miss", 0],
            ["hit", 900],
            ["sunk", 1800],
            ["victory", 4400],
          ];
          for (const [name, delay] of script) {
            window.setTimeout(() => playSound(name), delay);
          }
        }}
      >
        Play a whole round
      </button>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Preview />
  </StrictMode>,
);
