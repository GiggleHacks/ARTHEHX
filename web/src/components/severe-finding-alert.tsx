"use client";

import * as React from "react";

import Link from "next/link";

import { toast } from "sonner";

import { t } from "@/i18n";
import { api } from "@/lib/api";
import { setVisibleInterval } from "@/lib/polling";
import { playAlert, storedAlertSound } from "@/lib/sounds/alerts";
import { setTitleSevere } from "@/lib/tab-title";

const POLL_MS = 8000;

/** SevereFindingAlert rings the alert tone when a high or critical finding lands,
 *  wherever the operator happens to be, and links to it. */
export function SevereFindingAlert() {
  const cursor = React.useRef<number | null>(null);
  const announced = React.useRef<Set<number>>(new Set());

  React.useEffect(() => {
    let alive = true;
    const tick = async () => {
      // First pass only sets the cursor: the backlog is not news.
      const first = cursor.current === null;
      try {
        const rows = await api.findingsWatch(cursor.current ?? 0);
        if (!alive) return;
        if (first) {
          for (const f of rows) announced.current.add(f.id);
          cursor.current = rows.length ? rows[rows.length - 1].id : 0;
          return;
        }
        const fresh = rows.filter((f) => !announced.current.has(f.id));
        if (fresh.length === 0) return;
        for (const f of fresh) announced.current.add(f.id);
        cursor.current = rows[rows.length - 1].id;
        const worst = fresh.find((f) => f.severity === "critical") ?? fresh[0];
        playAlert(storedAlertSound());
        setTitleSevere(fresh.length);
        toast[worst.severity === "critical" ? "error" : "warning"](
          fresh.length === 1
            ? t("{severity} finding: {name}", { severity: worst.severity, name: worst.name })
            : t("{count} new high/critical findings", { count: fresh.length }),
          {
            id: `severe-${worst.id}`,
            duration: 15000,
            description: (
              <Link href={`/function/findings/${worst.id}`} className="underline underline-offset-2">
                {t("Open the finding")}
              </Link>
            ),
          },
        );
      } catch {
        /* transient — the next tick retries */
      }
    };
    void tick();
    const stop = setVisibleInterval(() => void tick(), POLL_MS);
    return () => {
      alive = false;
      stop();
    };
  }, []);

  return null;
}
