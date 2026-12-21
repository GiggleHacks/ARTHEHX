"use client";

import Link from "next/link";

import { SoundPicker } from "@/components/sound-picker";
import { t } from "@/i18n";

// Optional flavour, kept out of the way of the operational pages: the sounds
// and, as they appear, the rest of the cosmetic knobs.
export default function StudioPage() {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <div>
        <h2 className="font-semibold text-xl">{t("Studio")}</h2>
        <p className="mt-1 text-muted-foreground text-sm">
          {t("Optional extras: sounds for what happens, and the look of the console.")}
        </p>
      </div>

      <section className="rounded-lg border p-4">
        <h3 className="font-medium text-sm">{t("Sounds")}</h3>
        <p className="mt-1 mb-3 text-muted-foreground text-xs">{t("Played when a finding is recorded.")}</p>
        <SoundPicker idPrefix="studio-sound" />
      </section>

      <section className="rounded-lg border p-4">
        <h3 className="font-medium text-sm">{t("Appearance")}</h3>
        <p className="mt-1 text-muted-foreground text-xs">
          {t("Theme preset, mode, font and layout live in the preferences panel, behind your name in the sidebar.")}
        </p>
        <Link
          href="/system/settings"
          className="mt-3 inline-block text-primary text-xs underline-offset-2 hover:underline"
        >
          {t("System settings")}
        </Link>
      </section>
    </div>
  );
}
