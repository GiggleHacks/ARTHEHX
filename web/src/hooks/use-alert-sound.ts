"use client";

import * as React from "react";

import { type AlertSound, storedAlertSound } from "@/lib/sounds/alerts";

// Reads the alert tone for this device and follows changes made in preferences.
export function useAlertSound(): AlertSound {
  const [sound, setSound] = React.useState<AlertSound>("breach");
  React.useEffect(() => {
    setSound(storedAlertSound());
    const sync = () => setSound(storedAlertSound());
    window.addEventListener("artex-alert-sound", sync);
    return () => window.removeEventListener("artex-alert-sound", sync);
  }, []);
  return sound;
}
