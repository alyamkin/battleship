import { useSoundStore } from "../../store/soundStore";

function SpeakerIcon({ muted }: { muted: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 9.5v5h3.4L12 18.5v-13L7.4 9.5H4z" fill="currentColor" />
      {muted ? (
        <>
          <path d="M16.5 9.5l5 5" />
          <path d="M21.5 9.5l-5 5" />
        </>
      ) : (
        <>
          <path d="M15.6 9a4.2 4.2 0 0 1 0 6" />
          <path d="M18.4 6.4a8 8 0 0 1 0 11.2" />
        </>
      )}
    </svg>
  );
}

/**
 * Mute switch (§49, Phase 7). Sound is on by default, so this exists to give
 * anyone who does not want it a way out that survives a refresh.
 */
export function SoundToggle() {
  const enabled = useSoundStore((store) => store.enabled);
  const toggle = useSoundStore((store) => store.toggle);
  const label = enabled ? "Sound on. Turn sound off" : "Sound off. Turn sound on";

  return (
    <button
      type="button"
      onClick={toggle}
      // The control is a switch, so its state is announced rather than implied
      // by the icon alone (§44).
      aria-pressed={enabled}
      aria-label={label}
      title={label}
      className="btn btn-ghost px-3 py-1.5 text-xs"
    >
      <SpeakerIcon muted={!enabled} />
      <span className="sr-only sm:not-sr-only">{enabled ? "Sound" : "Muted"}</span>
    </button>
  );
}
