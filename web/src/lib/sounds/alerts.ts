// Sound cues for what happens in the console. The main cues are the BondBot
// audio assets (public/sounds/*) so they stay recognisable and distinct.
// Every event has a human label shown in Studio and the preferences popover.
export type AlertSound = "password" | "attention" | "breach" | "blip" | "klaxon" | "droplet" | "off";

export const ALERT_SOUNDS: { id: AlertSound; label: string; hint: string }[] = [
  {
    id: "password",
    label: "Password found",
    hint: "Short deep ominous hit - default when a vulnerability is found",
  },
  {
    id: "attention",
    label: "Attention chime",
    hint: "Rising chime (BondBot attention sound)",
  },
  { id: "breach", label: "Breach", hint: "Falling two-tone alarm" },
  { id: "blip", label: "Blip", hint: "Single high tick" },
  { id: "klaxon", label: "Klaxon", hint: "Harsh repeating buzz" },
  { id: "droplet", label: "Droplet", hint: "Soft descending pluck" },
  { id: "off", label: "Off", hint: "Silent" },
];

export type SoundEvent = "finding" | "start" | "finish" | "error";

export const SOUND_EVENTS: { id: SoundEvent; label: string; hint: string; sound: AlertSound }[] = [
  {
    id: "finding",
    label: "Vulnerability found",
    hint: "A new finding lands (uses the vulnerability alert tone you picked)",
    sound: "password",
  },
  {
    id: "start",
    label: "Start",
    hint: "An agent starts working on a chat turn or a new approval arrives",
    sound: "attention",
  },
  { id: "finish", label: "Finish", hint: "An agent finishes a turn or task", sound: "blip" },
  { id: "error", label: "Error", hint: "An agent turn or an action fails", sound: "klaxon" },
];

const FILE_SOUNDS: Partial<Record<AlertSound, string>> = {
  attention: "/sounds/finding.m4a",
};

// The password-found cue is the finished WAV asset, played at its own level.
// It is decoded once when the app starts, then replayed from that same element.
const PASSWORD_FOUND_FILE = "/sounds/password-found.wav";
const STORAGE_KEY = "artex-alert-sound";
const DEFAULT_SOUND: AlertSound = "password";

function logSoundFailure(message: string, error?: unknown) {
  // Keep the logger off the `console.*` call shape so production builds keep
  // the message instead of stripping it with the other console calls.
  const logger = typeof globalThis !== "undefined" ? globalThis.console : undefined;
  if (!logger || typeof logger.warn !== "function") return;
  if (error === undefined) logger.warn(`[sounds] ${message}`);
  else logger.warn(`[sounds] ${message}`, error);
}

let passwordSound: HTMLAudioElement | null = null;
let passwordSoundFailed = false;

function loadPasswordSound(): HTMLAudioElement | null {
  if (typeof window === "undefined" || typeof Audio === "undefined") return null;
  if (passwordSound) return passwordSound;
  if (passwordSoundFailed) return null;
  try {
    const el = new Audio(PASSWORD_FOUND_FILE);
    el.preload = "auto";
    el.volume = 1;
    el.addEventListener("error", () => {
      passwordSoundFailed = true;
      logSoundFailure(`could not load ${PASSWORD_FOUND_FILE}`);
    });
    el.load();
    passwordSound = el;
    return el;
  } catch (error) {
    passwordSoundFailed = true;
    logSoundFailure(`could not load ${PASSWORD_FOUND_FILE}`, error);
    return null;
  }
}

function playPasswordSound() {
  const el = loadPasswordSound();
  if (!el) {
    logSoundFailure(`could not play ${PASSWORD_FOUND_FILE}`);
    return;
  }
  try {
    el.pause();
    try {
      el.currentTime = 0;
    } catch {
      // Metadata may not be ready yet; play() starts from the beginning then.
    }
    el.volume = 1;
    const started = el.play();
    if (started && typeof started.catch === "function") {
      started.catch((error: unknown) => logSoundFailure(`could not play ${PASSWORD_FOUND_FILE}`, error));
    }
  } catch (error) {
    logSoundFailure(`could not play ${PASSWORD_FOUND_FILE}`, error);
  }
}

// Load once at module startup (the main layout imports this module on every page).
if (typeof window !== "undefined") loadPasswordSound();

export function storedAlertSound(): AlertSound {
  const raw = typeof localStorage === "undefined" ? "" : localStorage.getItem(STORAGE_KEY);
  return ALERT_SOUNDS.some((s) => s.id === raw) ? (raw as AlertSound) : DEFAULT_SOUND;
}

export function setAlertSound(sound: AlertSound) {
  localStorage.setItem(STORAGE_KEY, sound);
  window.dispatchEvent(new CustomEvent("artex-alert-sound"));
}

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const Ctor =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

// tone schedules one oscillator burst.
function tone(
  context: AudioContext,
  type: OscillatorType,
  from: number,
  to: number,
  at: number,
  length: number,
  gain = 0.18,
) {
  const osc = context.createOscillator();
  const amp = context.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(Math.max(to, 1), at + length);
  amp.gain.setValueAtTime(gain, at);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(amp).connect(context.destination);
  osc.start(at);
  osc.stop(at + length + 0.02);
}

function playFile(url: string, volume: number) {
  if (typeof Audio === "undefined") {
    logSoundFailure(`could not play ${url}: Audio API unavailable`);
    return;
  }
  try {
    const el = new Audio(url);
    el.volume = volume;
    el.play().catch((error: unknown) => logSoundFailure(`could not play ${url}`, error));
  } catch (error) {
    logSoundFailure(`could not play ${url}`, error);
  }
}

/** playAlert plays the chosen vulnerability tone; the same function backs the preview buttons. */
export function playAlert(sound: AlertSound = storedAlertSound()) {
  if (sound === "off") return;
  if (sound === "password") {
    playPasswordSound();
    return;
  }
  const file = FILE_SOUNDS[sound];
  if (file) {
    playFile(file, 0.9);
    return;
  }
  const context = audio();
  if (!context) return;
  const now = context.currentTime + 0.01;
  switch (sound) {
    case "breach":
      tone(context, "square", 880, 440, now, 0.16);
      tone(context, "square", 660, 330, now + 0.18, 0.24);
      break;
    case "blip":
      tone(context, "sine", 1200, 1200, now, 0.08, 0.22);
      break;
    case "klaxon":
      for (let i = 0; i < 3; i += 1) tone(context, "sawtooth", 520, 520, now + i * 0.14, 0.1, 0.13);
      break;
    case "droplet":
      tone(context, "triangle", 900, 260, now, 0.28, 0.2);
      break;
  }
}

/** playEvent plays the cue wired to a console event type. */
export function playEvent(event: SoundEvent) {
  if (event === "finding") {
    playAlert(storedAlertSound());
    return;
  }
  if (event === "start") {
    playFile("/sounds/start.m4a", 0.55);
  } else if (event === "finish") {
    playFile("/sounds/finish.m4a", 0.8);
  } else {
    playFile("/sounds/error.m4a", 0.9);
  }
}
