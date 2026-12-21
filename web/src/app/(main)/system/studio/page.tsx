"use client";

import Link from "next/link";

import { Play as PlayIcon } from "lucide-react";

import { SoundPicker } from "@/components/sound-picker";
import { Button } from "@/components/ui/button";
import { t } from "@/i18n";
import { playEvent, SOUND_EVENTS } from "@/lib/sounds/alerts";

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
        <p className="mt-1 mb-3 text-muted-foreground text-xs">
          {t("Each event has its own distinct cue. Press play to hear what it sounds like.")}
        </p>
        <div className="flex flex-col divide-y">
          {SOUND_EVENTS.map((event) => (
            <div key={event.id} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
              <div className="min-w-0">
                <p className="font-medium text-xs">{t(event.label)}</p>
                <p className="text-muted-foreground text-[11px]">{t(event.hint)}</p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                aria-label={t("Play {sound}", { sound: t(event.label) })}
                onClick={() => playEvent(event.id)}
              >
                <PlayIcon className="size-3" /> {t("Play")}
              </Button>
            </div>
          ))}
        </div>
        <div className="mt-4 border-t pt-3">
          <h4 className="font-medium text-xs">{t("Vulnerability found alert tone")}</h4>
          <p className="mt-1 mb-2 text-muted-foreground text-[11px]">
            {t("Choose which tone plays when a vulnerability is found.")}
          </p>
          <SoundPicker idPrefix="studio-sound" />
        </div>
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
