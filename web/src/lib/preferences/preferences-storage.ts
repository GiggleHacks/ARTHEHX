"use client";

import { setClientCookie } from "../cookie.client";
import { setLocalStorageValue } from "../local-storage.client";
import { PREFERENCE_PERSISTENCE, type PreferenceKey } from "./preferences-config";

// A preference is a deliberate choice, so it is written to both places: the cookie
// drives the pre-hydration boot script, and localStorage keeps the choice when the
// cookie is dropped (its own expiry, a different origin, a browser that evicts
// them). The boot script reads the cookie first and falls back to localStorage.
export async function persistPreference(key: PreferenceKey, value: string) {
  const mode = PREFERENCE_PERSISTENCE[key];

  switch (mode) {
    case "none":
      return;

    // Static export has no Node server; server-cookie degrades to a browser cookie (equivalent write semantics).
    case "server-cookie":
    case "client-cookie":
      setClientCookie(key, value, 365);
      setLocalStorageValue(key, value);
      return;

    case "localStorage":
      setLocalStorageValue(key, value);
      return;

    default:
      return;
  }
}
