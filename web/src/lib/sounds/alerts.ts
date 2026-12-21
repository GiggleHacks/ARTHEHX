// Sound cues for what happens in the console. The four main cues are the
// BondBot audio assets (public/sounds/*.m4a) so they stay recognisable and
// distinct; the click is a tiny synthesized deep tap so it costs nothing and
// stays out of the way. Every event has a human label shown in Studio and the
// preferences popover.
export type AlertSound = "attention" | "breach" | "blip" | "klaxon" | "droplet" | "off";

export const ALERT_SOUNDS: { id: AlertSound; label: string; hint: string }[] = [
  {
    id: "attention",
    label: "Attention chime",
    hint: "Rising chime (BondBot attention sound) - default for a vulnerability found",
  },
  { id: "breach", label: "Breach", hint: "Falling two-tone alarm" },
  { id: "blip", label: "Blip", hint: "Single high tick" },
  { id: "klaxon", label: "Klaxon", hint: "Harsh repeating buzz" },
  { id: "droplet", label: "Droplet", hint: "Soft descending pluck" },
  { id: "off", label: "Off", hint: "Silent" },
];

export type SoundEvent = "finding" | "start" | "finish" | "error" | "click";

export const SOUND_EVENTS: { id: SoundEvent; label: string; hint: string; sound: AlertSound }[] = [
  {
    id: "finding",
    label: "Vulnerability found",
    hint: "A new high or critical finding lands (uses the vulnerability alert tone you picked)",
    sound: "attention",
  },
  {
    id: "start",
    label: "Start",
    hint: "An agent starts working on a chat turn or a new approval arrives",
    sound: "attention",
  },
  { id: "finish", label: "Finish", hint: "An agent finishes a turn or task", sound: "blip" },
  { id: "error", label: "Error", hint: "An agent turn or an action fails", sound: "klaxon" },
  { id: "click", label: "Click", hint: "A very light, deep tap when you press a button or link", sound: "droplet" },
];

const FILE_SOUNDS: Partial<Record<AlertSound, string>> = {
  attention: "/sounds/finding.m4a",
};

const STORAGE_KEY = "artex-alert-sound";
const DEFAULT_SOUND: AlertSound = "attention";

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
  if (typeof Audio === "undefined") return;
  try {
    const el = new Audio(url);
    el.volume = volume;
    el.play().catch(() => undefined);
  } catch {
    // Autoplay blocked before a user gesture: the next interaction unlocks it.
  }
}

/** playAlert plays the chosen vulnerability tone; the same function backs the preview buttons. */
export function playAlert(sound: AlertSound = storedAlertSound()) {
  if (sound === "off") return;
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

// playClick is the very light, deep tap for UI clicks: a short low sine thump,
// quiet enough to sit under everything else.
function playClick() {
  const context = audio();
  if (!context) return;
  const now = context.currentTime + 0.005;
  tone(context, "sine", 150, 70, now, 0.055, 0.05);
  tone(context, "triangle", 90, 55, now, 0.045, 0.03);
}

/** playEvent plays the cue wired to a console event type. */
export function playEvent(event: SoundEvent) {
  if (event === "finding") {
    playAlert(storedAlertSound());
    return;
  }
  if (event === "click") {
    playClick();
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

// Install a single delegated click listener for the light UI tap. It ignores
// disabled controls and text selection, and attaches only once per page.
let clickInstalled = false;
export function installClickSound() {
  if (typeof window === "undefined" || clickInstalled) return;
  clickInstalled = true;
  window.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0) return;
      const el = (e.target as Element | null)?.closest<HTMLElement>(
        "button, a[href], [role='button'], [role='menuitem'], [role='option'], [role='tab'], summary",
      );
      if (!el || (el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true") return;
      playEvent("click");
    },
    { passive: true, capture: true },
  );
}
