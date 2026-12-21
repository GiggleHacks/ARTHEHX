"use client";

import { Play as PlayIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useAlertSound } from "@/hooks/use-alert-sound";
import { t } from "@/i18n";
import { ALERT_SOUNDS, playAlert, setAlertSound } from "@/lib/sounds/alerts";

// Picking and auditioning the finding tone. Shared by the preferences popover
// and the Studio page so both stay in step.
export function SoundPicker({ idPrefix = "sound" }: { readonly idPrefix?: string }) {
  const alertSound = useAlertSound();
  return (
    <div className="flex flex-col gap-1">
      {ALERT_SOUNDS.map((option) => (
        <div key={option.id} className="flex items-center justify-between gap-2">
          <label htmlFor={`${idPrefix}-${option.id}`} className="flex-1 text-xs">
            <input
              id={`${idPrefix}-${option.id}`}
              type="radio"
              name={`${idPrefix}-group`}
              className="accent-primary"
              checked={alertSound === option.id}
              onChange={() => {
                setAlertSound(option.id);
                playAlert(option.id);
              }}
            />
            <span className="ml-2">{t(option.label)}</span>
            <span className="ml-2 text-muted-foreground text-xs">{t(option.hint)}</span>
          </label>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-6"
            aria-label={t("Play {sound}", { sound: option.label })}
            onClick={() => playAlert(option.id)}
          >
            <PlayIcon className="size-3" />
          </Button>
        </div>
      ))}
    </div>
  );
}
