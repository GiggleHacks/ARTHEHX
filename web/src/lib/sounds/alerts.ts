// Alert tones for a new finding. Synthesized with the Web Audio API instead of
// shipped as files, so they cost nothing and always match the theme: a short
// cue each, deliberately distinct.
export type AlertSound = "breach" | "blip" | "klaxon" | "droplet" | "off";

export const ALERT_SOUNDS: { id: AlertSound; label: string; hint: string }[] = [
  { id: "breach", label: "Breach", hint: "Falling two-tone alarm" },
  { id: "blip", label: "Blip", hint: "Single high tick" },
  { id: "klaxon", label: "Klaxon", hint: "Harsh repeating buzz" },
  { id: "droplet", label: "Droplet", hint: "Soft descending pluck" },
  { id: "off", label: "Off", hint: "Silent" },
];

const STORAGE_KEY = "artex-alert-sound";
const DEFAULT_SOUND: AlertSound = "breach";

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
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

// tone schedules one oscillator burst.
function tone(context: AudioContext, type: OscillatorType, from: number, to: number, at: number, length: number, gain = 0.18) {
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

/** playAlert plays the chosen tone; the same function backs the preview buttons. */
export function playAlert(sound: AlertSound = storedAlertSound()) {
  if (sound === "off") return;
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
