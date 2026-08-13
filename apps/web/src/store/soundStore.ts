import { create } from "zustand";

import { playSound, type SoundName, stopSounds } from "../services/sound";

/**
 * Whether sound is on, and the one place the app is allowed to make noise from.
 *
 * Routing playback through the store means the enabled flag has exactly one
 * home: call sites ask for a sound and the store decides whether it happens,
 * rather than every call site remembering to check first.
 */
const STORAGE_KEY = "battleship:sound";

/**
 * Sound is on by default and remembered across visits. It is a preference, not
 * a credential, so localStorage (shared between tabs, unlike the session) is the
 * right place for it.
 */
function recallEnabled(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

function rememberEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, enabled ? "on" : "off");
  } catch {
    // Private browsing can refuse storage; the setting still holds for this tab.
  }
}

interface SoundStore {
  enabled: boolean;
  play: (name: SoundName) => void;
  toggle: () => void;
}

export const useSoundStore = create<SoundStore>((set, get) => ({
  enabled: recallEnabled(),

  play: (name) => {
    if (get().enabled) playSound(name);
  },

  toggle: () => {
    const enabled = !get().enabled;
    set({ enabled });
    rememberEnabled(enabled);

    if (enabled) {
      // Confirms the setting, and the click that flipped it is the gesture the
      // browser needs before it will let the audio context start.
      playSound("click");
    } else {
      stopSounds();
    }
  },
}));
