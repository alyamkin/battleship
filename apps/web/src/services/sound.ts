/**
 * Sound effects, synthesised at runtime with the Web Audio API (§49, Phase 7).
 *
 * There are no audio assets in the repository. Every effect below is built from
 * oscillators and white noise, which keeps the bundle small, sidesteps sample
 * licensing, and means nothing has to be downloaded before the first shell
 * lands. The trade-off is that the sounds are stylised rather than realistic —
 * a fair deal for a game that already draws its ships as silhouettes.
 *
 * Browsers refuse to start audio before a user gesture, so the context is
 * created lazily on the first `play()` and resumed if the browser suspended it.
 * In practice the first sound always follows a click (placing ships, firing), so
 * the context is unlocked long before a result needs to be announced.
 *
 * Nothing here throws: audio is a nicety, and a browser that will not play it
 * must still play the game.
 */

export type SoundName =
  /** A shell lands in open water. */
  | "miss"
  /** A shell lands on a hull. */
  | "hit"
  /** A hit that takes the last cell of a ship — impact, then the ship goes under. */
  | "sunk"
  /** You won. */
  | "victory"
  /** You lost. */
  | "defeat"
  /** UI acknowledgement, used to confirm that sound has been switched back on. */
  | "click";

/** Headroom for the mix; the individual voices below stay well under 1.0. */
const MASTER_GAIN = 0.45;

let context: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;

/** Sources currently scheduled, so that muting can cut them off mid-flight. */
const active = new Set<AudioScheduledSourceNode>();

type AudioContextCtor = typeof AudioContext;

function ensureContext(): AudioContext | null {
  if (context) {
    // Browsers suspend the context when a tab is backgrounded, and Safari
    // starts it suspended until a gesture reaches it.
    if (context.state === "suspended") void context.resume();
    return context;
  }
  if (typeof window === "undefined") return null;

  const Ctor: AudioContextCtor | undefined =
    window.AudioContext ??
    (window as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
  if (!Ctor) return null;

  try {
    context = new Ctor();
  } catch {
    return null;
  }
  master = context.createGain();
  master.gain.value = MASTER_GAIN;
  master.connect(context.destination);
  return context;
}

/** Two seconds of white noise, generated once and reused by every voice. */
function noiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noise) return noise;
  const frames = Math.floor(ctx.sampleRate * 2);
  const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < frames; i += 1) samples[i] = Math.random() * 2 - 1;
  noise = buffer;
  return buffer;
}

/**
 * A parameter sweep written as `[fraction of the voice's duration, value]`
 * points. One point holds a constant; several ramp between them. Exponential
 * ramps are used throughout because pitch and filter cutoff are both heard
 * logarithmically — a linear sweep sounds like it stalls at the top.
 */
type Breakpoints = ReadonlyArray<readonly [number, number]>;

/** Web Audio cannot ramp to or through zero on an exponential curve. */
const NEAR_ZERO = 0.0001;

function sweep(
  param: AudioParam,
  points: Breakpoints,
  start: number,
  duration: number,
): void {
  points.forEach(([fraction, value], index) => {
    const at = start + fraction * duration;
    const safe = Math.max(value, NEAR_ZERO);
    if (index === 0) param.setValueAtTime(safe, at);
    else param.exponentialRampToValueAtTime(safe, at);
  });
}

interface EnvelopeOptions {
  start: number;
  duration: number;
  peak: number;
  attack?: number;
  /**
   * When set, the voice holds at `peak` and only falls over the last `release`
   * seconds. Without it the voice decays across its whole length, which is what
   * percussive sounds want.
   */
  release?: number;
}

function envelope(ctx: AudioContext, options: EnvelopeOptions): GainNode {
  const { start, duration, peak, attack = 0.006, release } = options;
  const end = start + duration;
  const node = ctx.createGain();
  const gain = node.gain;

  gain.setValueAtTime(NEAR_ZERO, start);
  gain.linearRampToValueAtTime(peak, start + Math.min(attack, duration));
  if (release !== undefined && release < duration - attack) {
    gain.setValueAtTime(peak, end - release);
  }
  gain.exponentialRampToValueAtTime(NEAR_ZERO, end);
  return node;
}

function track(source: AudioScheduledSourceNode, stopAt: number): void {
  active.add(source);
  source.onended = () => active.delete(source);
  source.stop(stopAt);
}

interface NoiseOptions {
  start: number;
  duration: number;
  peak: number;
  type: BiquadFilterType;
  /** Filter cutoff sweep — this is what turns white noise into a splash. */
  cutoff: Breakpoints;
  q?: number;
  attack?: number;
}

function noiseVoice(ctx: AudioContext, options: NoiseOptions): void {
  const { start, duration, peak, type, cutoff, q = 1, attack } = options;
  const buffer = noiseBuffer(ctx);

  const source = ctx.createBufferSource();
  source.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.Q.value = q;
  sweep(filter.frequency, cutoff, start, duration);

  const gain = envelope(ctx, { start, duration, peak, attack });

  source.connect(filter).connect(gain).connect(master!);
  // Reading from a random offset keeps repeated shots from sounding identical.
  source.start(start, Math.random() * (buffer.duration - duration), duration);
  track(source, start + duration);
}

interface ToneOptions {
  type: OscillatorType;
  start: number;
  duration: number;
  peak: number;
  /** Pitch in Hz over the life of the voice. */
  pitch: Breakpoints;
  /** Optional lowpass sweep — the difference between a buzz and a brass note. */
  cutoff?: Breakpoints;
  q?: number;
  attack?: number;
  release?: number;
  /** Cents, for stacking a second slightly out-of-tune voice. */
  detune?: number;
  vibrato?: { rate: number; cents: number };
}

function tone(ctx: AudioContext, options: ToneOptions): void {
  const { start, duration, peak, pitch, cutoff, q = 1, detune } = options;

  const osc = ctx.createOscillator();
  osc.type = options.type;
  if (detune) osc.detune.value = detune;
  sweep(osc.frequency, pitch, start, duration);

  if (options.vibrato) {
    const lfo = ctx.createOscillator();
    lfo.frequency.value = options.vibrato.rate;
    const depth = ctx.createGain();
    depth.gain.value = options.vibrato.cents;
    lfo.connect(depth).connect(osc.detune);
    lfo.start(start);
    track(lfo, start + duration);
  }

  const gain = envelope(ctx, {
    start,
    duration,
    peak,
    attack: options.attack,
    release: options.release,
  });

  let head: AudioNode = osc;
  if (cutoff) {
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = q;
    sweep(filter.frequency, cutoff, start, duration);
    head = osc.connect(filter);
  }
  head.connect(gain).connect(master!);
  osc.start(start);
  track(osc, start + duration);
}

/* -------------------------------------------------------------------------- */
/* The effects                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Splash — a shell into open water.
 *
 * Spray on top of the hollow "bloop" of the cavity collapsing behind the
 * impact. The bloop sweeps *upwards*: a real air bubble rises in pitch as it
 * shrinks, and getting that backwards is what makes synthetic water sound like
 * a synthesiser.
 */
function splash(ctx: AudioContext, at: number): void {
  noiseVoice(ctx, {
    start: at,
    duration: 0.38,
    peak: 0.5,
    type: "bandpass",
    cutoff: [
      [0, 2600],
      [1, 480],
    ],
    q: 0.8,
  });
  tone(ctx, {
    type: "sine",
    start: at + 0.02,
    duration: 0.17,
    peak: 0.32,
    attack: 0.012,
    pitch: [
      [0, 250],
      [1, 840],
    ],
  });
  // The displaced mass of water, felt rather than heard.
  tone(ctx, {
    type: "sine",
    start: at,
    duration: 0.2,
    peak: 0.22,
    pitch: [
      [0, 190],
      [1, 85],
    ],
  });
}

/** Explosion — a shell into a hull: a bright crack collapsing into a low roar. */
function explosion(ctx: AudioContext, at: number): void {
  // The crack. Short and bright, so the sound reads as an impact and not a rumble.
  noiseVoice(ctx, {
    start: at,
    duration: 0.09,
    peak: 0.5,
    type: "highpass",
    cutoff: [
      [0, 1600],
      [1, 3200],
    ],
  });
  // The blast, falling through the spectrum as it expands.
  noiseVoice(ctx, {
    start: at,
    duration: 0.7,
    peak: 0.7,
    type: "lowpass",
    cutoff: [
      [0, 4500],
      [1, 170],
    ],
    q: 1.2,
  });
  // The body of the boom.
  tone(ctx, {
    type: "sine",
    start: at,
    duration: 0.62,
    peak: 0.8,
    pitch: [
      [0, 190],
      [1, 36],
    ],
  });
  // Debris settling.
  noiseVoice(ctx, {
    start: at + 0.1,
    duration: 0.5,
    peak: 0.16,
    type: "bandpass",
    cutoff: [
      [0, 950],
      [1, 280],
    ],
    q: 0.7,
    attack: 0.08,
  });
}

/**
 * Sinking — the hit that finishes a ship, then the ship going under.
 *
 * The groan is two detuned sawtooths dragged down two octaves behind a closing
 * lowpass: metal under stress, losing its high end as it rolls. Bubbles follow
 * it down, each one a short rising sine, spaced unevenly so the tail does not
 * sound metronomic.
 */
function sinking(ctx: AudioContext, at: number): void {
  explosion(ctx, at);

  const groan = at + 0.18;
  for (const detune of [-9, 7]) {
    tone(ctx, {
      type: "sawtooth",
      start: groan,
      duration: 2,
      peak: 0.15,
      attack: 0.15,
      release: 0.7,
      detune,
      pitch: [
        [0, 185],
        [1, 46],
      ],
      cutoff: [
        [0, 1100],
        [1, 190],
      ],
      q: 3,
      vibrato: { rate: 4.5, cents: 22 },
    });
  }

  // Water closing over the wreck.
  noiseVoice(ctx, {
    start: groan + 0.2,
    duration: 1.5,
    peak: 0.2,
    type: "lowpass",
    cutoff: [
      [0, 1400],
      [1, 260],
    ],
    attack: 0.25,
  });

  const bubbles = [0.55, 0.78, 0.95, 1.24, 1.5, 1.78];
  bubbles.forEach((offset, index) => {
    const from = 340 + index * 40;
    tone(ctx, {
      type: "sine",
      start: groan + offset,
      duration: 0.09,
      peak: 0.14,
      attack: 0.008,
      pitch: [
        [0, from],
        [1, from * 2.4],
      ],
    });
  });
}

/** Equal-tempered pitches, named so the tunes below stay readable. */
const NOTE = {
  C3: 130.81,
  G3: 196.0,
  A3: 220.0,
  Bb3: 233.08,
  B3: 246.94,
  C4: 261.63,
  C5: 523.25,
  E5: 659.25,
  G5: 783.99,
  C6: 1046.5,
  E6: 1318.51,
  G6: 1567.98,
} as const;

/** A plucked bell-ish note: triangle body with a quiet square on top for sparkle. */
function chime(
  ctx: AudioContext,
  at: number,
  freq: number,
  duration: number,
  peak = 0.3,
): void {
  tone(ctx, {
    type: "triangle",
    start: at,
    duration,
    peak,
    pitch: [[0, freq]],
  });
  tone(ctx, {
    type: "square",
    start: at,
    duration: duration * 0.7,
    peak: peak * 0.28,
    detune: 6,
    pitch: [[0, freq]],
  });
}

/**
 * Victory — a bright major fanfare.
 *
 * A C major arpeggio run up to the octave, a dip, then the octave again over a
 * held major triad. Everything stays inside one chord, which is what makes it
 * sound triumphant rather than merely fast.
 */
function victory(ctx: AudioContext, at: number): void {
  const run: Array<[number, number, number]> = [
    [0, NOTE.C5, 0.14],
    [0.13, NOTE.E5, 0.14],
    [0.26, NOTE.G5, 0.14],
    [0.39, NOTE.C6, 0.26],
    [0.65, NOTE.G5, 0.14],
  ];
  for (const [offset, freq, duration] of run) {
    chime(ctx, at + offset, freq, duration);
  }

  // The landing: the tonic on top of a held triad.
  const landing = at + 0.78;
  chime(ctx, landing, NOTE.C6, 1, 0.34);
  chime(ctx, landing, NOTE.E6, 0.95, 0.16);
  chime(ctx, landing, NOTE.G6, 0.95, 0.14);

  // Bass, to give the fanfare a floor to stand on.
  for (const [offset, freq, duration] of [
    [0, NOTE.C3, 0.55],
    [0.39, NOTE.G3, 0.32],
    [0.78, NOTE.C3, 1.05],
  ] as const) {
    tone(ctx, {
      type: "triangle",
      start: at + offset,
      duration,
      peak: 0.3,
      pitch: [[0, freq]],
    });
  }
}

/**
 * Defeat — the sad trombone: wah, wah, wah, whaaaa.
 *
 * Three short descending notes and one long one. The "wah" is a lowpass that
 * opens fast and closes slowly across each note, which is how a plunger mute
 * works; the slur into each note and the collapse at the end of the last one are
 * the slide. Sawtooths stacked slightly out of tune stand in for brass.
 */
function defeat(ctx: AudioContext, at: number): void {
  const notes: Array<[number, number, number]> = [
    [0, NOTE.C4, 0.34],
    [0.34, NOTE.B3, 0.34],
    [0.68, NOTE.Bb3, 0.34],
    [1.02, NOTE.A3, 1.35],
  ];

  notes.forEach(([offset, freq, duration], index) => {
    const start = at + offset;
    const last = index === notes.length - 1;

    // Every note slurs up into pitch; the last one gives up and slides away.
    const pitch: Breakpoints = last
      ? [
          [0, freq * 0.93],
          [0.1, freq],
          [0.55, freq],
          [1, freq * 0.84],
        ]
      : [
          [0, freq * 0.93],
          [0.14, freq],
          [0.86, freq],
          [1, freq * 0.97],
        ];

    const cutoff: Breakpoints = last
      ? [
          [0, 300],
          [0.16, 1500],
          [1, 280],
        ]
      : [
          [0, 320],
          [0.3, 1700],
          [1, 420],
        ];

    for (const detune of [-7, 6]) {
      tone(ctx, {
        type: "sawtooth",
        start,
        duration,
        peak: 0.22,
        attack: 0.03,
        release: last ? 0.5 : 0.09,
        detune,
        pitch,
        cutoff,
        q: 4,
        vibrato: last ? { rate: 5.5, cents: 26 } : undefined,
      });
    }

    // An octave below, to give the trombone some chest.
    tone(ctx, {
      type: "sine",
      start,
      duration,
      peak: 0.16,
      attack: 0.03,
      release: last ? 0.5 : 0.09,
      pitch: pitch.map(([fraction, value]) => [fraction, value / 2] as const),
    });
  });
}

/** A short confirmation blip. */
function click(ctx: AudioContext, at: number): void {
  tone(ctx, {
    type: "sine",
    start: at,
    duration: 0.09,
    peak: 0.28,
    pitch: [
      [0, 660],
      [1, 990],
    ],
  });
}

const EFFECTS: Record<SoundName, (ctx: AudioContext, at: number) => void> = {
  miss: splash,
  hit: explosion,
  sunk: sinking,
  victory,
  defeat,
  click,
};

/**
 * Plays an effect. Callers are expected to have checked that sound is enabled —
 * see `useSoundStore.play`, which is the entry point the app actually uses.
 */
export function playSound(name: SoundName): void {
  const ctx = ensureContext();
  if (!ctx || !master) return;
  try {
    // A hair in the future: scheduling at exactly `currentTime` risks the first
    // few milliseconds being missed, which clips the attack.
    EFFECTS[name](ctx, ctx.currentTime + 0.02);
  } catch {
    // A failed effect must never take a turn down with it.
  }
}

/**
 * Cuts off anything still playing. Muting is a request for silence *now*, not
 * for silence once the current two-second fanfare has finished.
 */
export function stopSounds(): void {
  if (!context || !master) return;
  const now = context.currentTime;

  // Fade rather than cut, so stopping mid-note does not click.
  master.gain.cancelScheduledValues(now);
  master.gain.setValueAtTime(master.gain.value, now);
  master.gain.linearRampToValueAtTime(NEAR_ZERO, now + 0.03);
  master.gain.setValueAtTime(MASTER_GAIN, now + 0.05);

  for (const source of active) {
    try {
      source.stop(now + 0.04);
    } catch {
      // Already stopped.
    }
  }
  active.clear();
}
