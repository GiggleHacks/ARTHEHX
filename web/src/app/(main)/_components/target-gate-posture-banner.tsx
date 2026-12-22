"use client";

import { useEffect, useRef, useState } from "react";

import Link from "next/link";

import { Loader2Icon, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { t } from "@/i18n";
import { api, TARGET_GATE_POSTURE_REFRESH_EVENT } from "@/lib/api";
import { getLocalStorageValue, setLocalStorageValue } from "@/lib/local-storage.client";
import { setVisibleInterval } from "@/lib/polling";
import { createPostureRefresher, readPostureCounts, type TargetGatePostureCounts } from "@/lib/target-gate-posture";

type Posture = { kind: "loading" } | { kind: "unavailable" } | ({ kind: "ready" } & TargetGatePostureCounts);

const DISMISSED_KEY = "artex-target-posture-dismissed";

function isUnfinished(status: string): boolean {
  return !["done", "failed", "timeout"].includes(status);
}

// A gate change is a security decision. Read the committed DB state instead of
// reusing the startup warning, and keep a failed read visibly unknown.
export function TargetGatePostureBanner() {
  const [posture, setPosture] = useState<Posture>({ kind: "loading" });
  const [dismissed, setDismissed] = useState("");
  const [acting, setActing] = useState<"gate" | "turbo" | null>(null);
  const refreshRef = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    setDismissed(getLocalStorageValue(DISMISSED_KEY) ?? "");
  }, []);

  useEffect(() => {
    const refresher = createPostureRefresher(
      (signal) => api.targetGatePosture(signal),
      (result) => {
        const counts = readPostureCounts(result);
        setPosture(counts === null ? { kind: "unavailable" } : { kind: "ready", ...counts });
      },
      () => setPosture({ kind: "unavailable" }),
    );
    refreshRef.current = refresher.refresh;

    void refresher.refresh();
    const stop = setVisibleInterval(refresher.refresh, 15_000);
    window.addEventListener("focus", refresher.refresh);
    window.addEventListener(TARGET_GATE_POSTURE_REFRESH_EVENT, refresher.refresh);
    return () => {
      refreshRef.current = null;
      refresher.dispose();
      stop();
      window.removeEventListener("focus", refresher.refresh);
      window.removeEventListener(TARGET_GATE_POSTURE_REFRESH_EVENT, refresher.refresh);
    };
  }, []);

  async function enableAllTargetGates() {
    if (acting) return;
    setActing("gate");
    try {
      const { tasks } = await api.tasks(null);
      const targets = tasks.filter((task) => isUnfinished(task.status) && task.target_gate === false);
      await Promise.all(targets.map((task) => api.setTaskTargetGate(task.id, true)));
    } catch (e) {
      toast.error(t("Could not change the mode: {error}", { error: (e as Error).message }));
    } finally {
      await refreshRef.current?.();
      setActing(null);
    }
  }

  async function disableAllTurbo() {
    if (acting) return;
    setActing("turbo");
    try {
      const { tasks } = await api.tasks(null);
      const targets = tasks.filter((task) => isUnfinished(task.status) && task.turbo === true);
      await Promise.all(targets.map((task) => api.setTaskTurbo(task.id, false)));
    } catch (e) {
      toast.error(t("Could not change the mode: {error}", { error: (e as Error).message }));
    } finally {
      await refreshRef.current?.();
      setActing(null);
    }
  }

  if (posture.kind === "loading" || (posture.kind === "ready" && posture.ungated === 0 && posture.turbo === 0)) {
    return null;
  }
  // Dismissal sticks for the exact counts the operator hid; when the posture
  // changes (another task left without approvals, or one was fixed) it returns.
  const signature =
    posture.kind === "ready" ? `${posture.ungated}:${posture.optedOut}:${posture.turbo}` : "unavailable";
  if (dismissed === signature) return null;

  return (
    <div
      role="alert"
      className="flex shrink-0 flex-wrap items-center justify-center gap-x-3 gap-y-1 border-amber-500/40 border-b bg-amber-500/10 px-4 py-1.5 text-amber-900 text-xs dark:text-amber-200"
    >
      {posture.kind === "unavailable" ? (
        <span>{t("Target-gate status is unavailable. Check task settings before proceeding.")}</span>
      ) : (
        <>
          {posture.ungated > 0 && (
            <span className="inline-flex flex-wrap items-center gap-1.5">
              {t(
                "Target approvals are off for {count} unfinished tasks ({optOut} explicit opt-outs). Other network controls apply separately.",
                {
                  count: posture.ungated,
                  optOut: posture.optedOut,
                },
              )}
              <Button
                size="xs"
                variant="outline"
                onClick={() => void enableAllTargetGates()}
                disabled={acting !== null}
              >
                {acting === "gate" && <Loader2Icon data-icon="inline-start" className="animate-spin" />}
                {t("Turn on target gate")}
              </Button>
            </span>
          )}
          {posture.turbo > 0 && (
            <span className="inline-flex flex-wrap items-center gap-1.5">
              {t(
                "Turbo mode accepts approvals automatically for {count} unfinished tasks. Block rules and other network controls still apply.",
                { count: posture.turbo },
              )}
              <Button size="xs" variant="outline" onClick={() => void disableAllTurbo()} disabled={acting !== null}>
                {acting === "turbo" && <Loader2Icon data-icon="inline-start" className="animate-spin" />}
                {t("Turn off Turbo")}
              </Button>
            </span>
          )}
        </>
      )}
      <Link prefetch={false} href="/function/tasks" className="font-medium underline underline-offset-2">
        {t("View tasks")}
      </Link>
      <button
        type="button"
        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-amber-500/20"
        onClick={() => {
          setLocalStorageValue(DISMISSED_KEY, signature);
          setDismissed(signature);
        }}
      >
        <X className="size-3.5" />
        {t("Dismiss")}
      </button>
    </div>
  );
}
