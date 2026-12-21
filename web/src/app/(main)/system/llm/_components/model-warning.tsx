"use client";

import * as React from "react";

import { TriangleAlertIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { t } from "@/i18n";
import type { LLMModelDeprecation, LLMModelReasoning } from "@/lib/types";

/** SelectedModelWarning states what the chosen model would cost in time, at the
 *  point of choice: a retired id, an unset reasoning effort that will use the
 *  provider default, or an effort the model does not offer. */
export function SelectedModelWarning({
  deprecated,
  reasoning,
  effort,
  maxTokens,
  onUseReplacement,
  onUseEffort,
}: {
  deprecated?: LLMModelDeprecation;
  reasoning?: LLMModelReasoning;
  effort: string;
  maxTokens: string;
  onUseReplacement: (model: string) => void;
  onUseEffort: (effort: string) => void;
}) {
  const unsupported = !!reasoning && effort !== "" && !(reasoning.options ?? []).includes(effort);
  const unset = !!reasoning && effort === "";
  const noCap = !!reasoning && Number(maxTokens) === 0;
  if (!deprecated && !unsupported && !unset && !noCap) return null;
  return (
    <div className="flex flex-col gap-1 rounded-md border border-amber-500/40 bg-amber-500/5 px-2 py-1.5 text-xs">
      {deprecated && (
        <div className="flex flex-wrap items-center gap-2 text-amber-700 dark:text-amber-400">
          <TriangleAlertIcon className="size-3 shrink-0" />
          <span>
            {deprecated.removes_at
              ? t("The provider retires this model on {date}.", { date: deprecated.removes_at })
              : t("The provider has retired this model.")}
          </span>
          {deprecated.replacement && (
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => onUseReplacement(deprecated.replacement as string)}
            >
              {t("Use {model}", { model: deprecated.replacement })}
            </Button>
          )}
        </div>
      )}
      {unsupported && (
        <span className="text-red-600 dark:text-red-400">
          {t("{effort} is not offered by this model (options: {options}).", {
            effort,
            options: (reasoning?.options ?? []).join(", "),
          })}
        </span>
      )}
      {unset && (
        <div className="flex flex-wrap items-center gap-2 text-amber-700 dark:text-amber-400">
          <TriangleAlertIcon className="size-3 shrink-0" />
          <span>
            {reasoning?.default
              ? t("No effort set: the provider default ({effort}) applies.", { effort: reasoning.default })
              : t("No effort set: the provider picks the depth.")}{" "}
            {t("A reasoning model left at its default can think for minutes with nothing on screen.")}
          </span>
          {reasoning?.options?.includes("low") && (
            <Button type="button" size="xs" variant="outline" onClick={() => onUseEffort("low")}>
              {t("Set low")}
            </Button>
          )}
        </div>
      )}
      {noCap && (
        <span className="text-amber-700 dark:text-amber-400">
          {t("No output cap: reasoning tokens count as output, so a hard question can run for minutes.")}
        </span>
      )}
    </div>
  );
}
