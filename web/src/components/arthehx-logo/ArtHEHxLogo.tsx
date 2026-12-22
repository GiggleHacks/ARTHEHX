"use client";

import { createElement, useEffect } from "react";

// Drawing size of each design in logo pixels. Reserves the space before the script loads.
const GRID = {
  1: "96 / 16",
  2: "216 / 48",
  3: "252 / 60",
  4: "254 / 46",
  5: "310 / 58",
  6: "272 / 48",
  7: "248 / 42",
  8: "247 / 59",
  9: "306 / 60",
  10: "188 / 24",
} as const;

export type ArtHEHxVariant = keyof typeof GRID;

interface Props {
  variant: ArtHEHxVariant;
  /** Play only the first time in a browser session, then show the resting frame. */
  oncePerSession?: boolean;
  /** Animate even when the system asks for reduced motion. */
  alwaysAnimate?: boolean;
  className?: string;
}

export function ArtHEHxLogo({ variant, oncePerSession = false, alwaysAnimate = false, className }: Props) {
  useEffect(() => {
    void import("./arthehx-logo.js");
  }, []);

  return createElement("arthehx-logo", {
    variant: String(variant),
    once: oncePerSession ? "session" : undefined,
    motion: alwaysAnimate ? "always" : undefined,
    class: className,
    role: "img",
    "aria-label": "ArtHEHx",
    style: { aspectRatio: GRID[variant] },
  });
}
