"use client";

import { useEffect } from "react";

import { installClickSound } from "@/lib/sounds/alerts";

// Mounts the lightweight delegated click-tap sound for buttons and links.
export function ClickSound() {
  useEffect(() => {
    installClickSound();
  }, []);
  return null;
}
