import { t } from "@/i18n";

export const THEME_MODE_OPTIONS = [
  { label: t("Light"), value: "light" },
  { label: t("Dark"), value: "dark" },
  { label: t("System"), value: "system" },
] as const;

export const THEME_MODE_VALUES = THEME_MODE_OPTIONS.map((o) => o.value);
export type ThemeMode = (typeof THEME_MODE_VALUES)[number];
export type ResolvedThemeMode = "light" | "dark";

// --- generated:themePresets:start ---

export const THEME_PRESET_OPTIONS = [
  {
    label: t("Default"),
    value: "default",
    primary: {
      light: "oklch(0.205 0 0)",
      dark: "oklch(0.922 0 0)",
    },
  },
  {
    label: "Neon",
    value: "neon",
    primary: {
      light: "#00685f",
      dark: "#54eccd",
    },
  },
  {
    label: "Proton Mail",
    value: "proton",
    primary: {
      light: "#6d4aff",
      dark: "#6d4aff",
    },
  },
  {
    label: "Tangerine",
    value: "tangerine",
    primary: {
      light: "oklch(0.64 0.17 36.44)",
      dark: "oklch(0.64 0.17 36.44)",
    },
  },
] as const;

export const THEME_PRESET_VALUES = THEME_PRESET_OPTIONS.map((p) => p.value);

export type ThemePreset = (typeof THEME_PRESET_OPTIONS)[number]["value"];

// --- generated:themePresets:end ---
