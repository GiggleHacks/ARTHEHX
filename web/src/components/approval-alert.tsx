"use client";

import * as React from "react";

import Link from "next/link";

import { CheckIcon, ChevronDownIcon, ShieldAlertIcon, XIcon } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import { setVisibleInterval } from "@/lib/polling";
import { playAlert, storedAlertSound } from "@/lib/sounds/alerts";
import { setTitleApprovals } from "@/lib/tab-title";
import type { InterceptPending, PendingScopeTask } from "@/lib/types";
import { cn } from "@/lib/utils";

const POLL_MS = 4000;
// An approval is the one thing that blocks a running agent; it is worth a sound the
// first time it appears. Re-alerting every poll would be noise, so a row announces
// itself once per id.
const ANNOUNCED = new Set<number>();

function riskTone(level?: string) {
  if (level === "high") return "border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400";
  if (level === "medium") return "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400";
  return "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-400";
}

/** ApprovalAlert is the queue an agent blocks on, on every page: one click approves
 *  here, and the mode switch stops the asks arriving at all. */
export function ApprovalAlert() {
  const [pending, setPending] = React.useState<InterceptPending[]>([]);
  const [scopes, setScopes] = React.useState<PendingScopeTask[]>([]);
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState<Set<number>>(new Set());
  const [auto, setAuto] = React.useState(false);
  const [autoBusy, setAutoBusy] = React.useState(false);
  const loaded = React.useRef(false);

  const load = React.useCallback(async () => {
    const [list, scope] = await Promise.all([
      api.interceptPending().catch(() => [] as InterceptPending[]),
      api.scopePending().catch(() => [] as PendingScopeTask[]),
    ]);
    // Announce each genuinely new request once, and only after the first load (a
    // page open is not news).
    const fresh = list.filter((p) => !ANNOUNCED.has(p.id));
    for (const p of list) ANNOUNCED.add(p.id);
    if (loaded.current && fresh.length > 0) {
      playAlert(storedAlertSound());
      const first = fresh[0];
      toast.warning(
        fresh.length === 1
          ? t("{tool} in {agent} needs approval", { tool: first.tool_name, agent: first.agent_name })
          : t("{count} tool calls need approval", { count: fresh.length }),
        { id: "approval-arrived", description: t("Approve them from the alert, on any page.") },
      );
    }
    loaded.current = true;
    setPending(list);
    setScopes(scope);
    setTitleApprovals(list.length);
    if (list.length > 0) setOpen(true);
  }, []);

  React.useEffect(() => {
    void load();
    return setVisibleInterval(() => void load(), POLL_MS);
  }, [load]);

  React.useEffect(() => {
    api
      .settings()
      .then((s) => setAuto(Boolean(s.auto_approve)))
      .catch(() => undefined);
  }, []);

  const total = pending.length;

  async function decide(id: number, decision: "allowed" | "denied") {
    setBusy((b) => new Set(b).add(id));
    try {
      await api.interceptDecide(id, decision);
      setPending((p) => p.filter((x) => x.id !== id));
    } catch (e) {
      toast.error(t("Decision failed: {error}", { error: (e as Error).message }));
    } finally {
      setBusy((b) => {
        const next = new Set(b);
        next.delete(id);
        return next;
      });
    }
  }

  async function always(id: number) {
    setBusy((b) => new Set(b).add(id));
    try {
      await api.interceptAlwaysAllow(id);
      await api.interceptDecide(id, "allowed");
      setPending((p) => p.filter((x) => x.id !== id));
      toast.success(t("Allowed once and added a rule for next time"));
    } catch (e) {
      toast.error(t("Always-allow failed: {error}", { error: (e as Error).message }));
    } finally {
      setBusy((b) => {
        const next = new Set(b);
        next.delete(id);
        return next;
      });
    }
  }

  async function approveAll() {
    if (pending.length === 0) return;
    const ids = pending.slice(0, 100).map((p) => p.id);
    try {
      const r = await api.interceptBatchDecide(ids, "allowed");
      toast.success(t("Approved {count}", { count: r.decided }));
      await load();
    } catch (e) {
      toast.error(t("Approve all failed: {error}", { error: (e as Error).message }));
    }
  }

  async function approveScope(task: PendingScopeTask) {
    try {
      const r = await api.approvePendingScope(String(task.task_id));
      toast.success(t("Approved {count} scope entries for {task}", { count: r.approved, task: task.name }));
      await load();
    } catch (e) {
      toast.error(t("Scope approval failed: {error}", { error: (e as Error).message }));
    }
  }

  async function setAutoApprove(on: boolean) {
    setAutoBusy(true);
    try {
      await api.setSettings({ auto_approve: on });
      setAuto(on);
      toast.success(
        on ? t("Approving everything from now on. Turn it off to be asked again.") : t("Approvals are asked for again"),
      );
      await load();
    } catch (e) {
      toast.error(t("Could not change the mode: {error}", { error: (e as Error).message }));
    } finally {
      setAutoBusy(false);
    }
  }

  React.useEffect(() => () => setTitleApprovals(0), []);

  if (total === 0 && scopes.length === 0) return null;

  return (
    <div className="pointer-events-none fixed right-3 bottom-3 z-50 flex w-[min(24rem,calc(100vw-1.5rem))] flex-col gap-2">
      <div className="pointer-events-auto overflow-hidden rounded-lg border border-amber-500/40 bg-card shadow-lg">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="flex w-full items-center gap-2 bg-amber-500/10 px-3 py-2 text-left font-medium text-amber-800 text-xs dark:text-amber-200"
        >
          <ShieldAlertIcon className="size-4 shrink-0" />
          <span className="min-w-0 flex-1 truncate">
            {total > 0 ? t("{count} approval(s) waiting", { count: total }) : t("Scope approval needed")}
          </span>
          <ChevronDownIcon className={cn("size-4 shrink-0 transition-transform", open && "rotate-180")} />
        </button>
        {open && (
          <div className="flex max-h-[60vh] flex-col gap-2 overflow-y-auto p-2">
            {pending.map((p) => (
              <div key={p.id} className={cn("rounded-md border px-2 py-1.5 text-xs", riskTone(p.risk?.level))}>
                <div className="flex items-center gap-1.5">
                  <span className="min-w-0 flex-1 truncate font-semibold">{p.tool_name}</span>
                  {p.risk && (
                    <Badge variant="outline" className="shrink-0 px-1 py-0 text-[10px]">
                      {p.risk.level}
                    </Badge>
                  )}
                </div>
                <div className="truncate opacity-80">{p.agent_name}</div>
                <div className="mt-1 flex flex-wrap items-center gap-1">
                  <Button size="xs" disabled={busy.has(p.id)} onClick={() => void decide(p.id, "allowed")}>
                    <CheckIcon data-icon="inline-start" />
                    {t("Approve")}
                  </Button>
                  <Button size="xs" variant="outline" disabled={busy.has(p.id)} onClick={() => void always(p.id)}>
                    {t("Always")}
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    disabled={busy.has(p.id)}
                    onClick={() => void decide(p.id, "denied")}
                  >
                    <XIcon data-icon="inline-start" />
                    {t("Deny")}
                  </Button>
                  {p.task_id && (
                    <Link
                      href={`/function/tasks/${p.task_id}`}
                      className="ml-auto underline-offset-2 hover:underline"
                      prefetch={false}
                    >
                      {t("Open task")}
                    </Link>
                  )}
                </div>
              </div>
            ))}
            {scopes.map((s) => (
              <div
                key={s.task_id}
                className="rounded-md border border-amber-500/40 bg-amber-500/5 px-2 py-1.5 text-amber-900 text-xs dark:text-amber-200"
              >
                <div className="truncate font-semibold">{s.name}</div>
                <div className="truncate opacity-80">{s.samples.join(" · ")}</div>
                <div className="mt-1 flex items-center gap-1">
                  <Button size="xs" onClick={() => void approveScope(s)}>
                    {t("Approve {count} scope entries", { count: s.count })}
                  </Button>
                  <Link
                    href={`/function/tasks/${s.task_id}`}
                    className="ml-auto underline-offset-2 hover:underline"
                    prefetch={false}
                  >
                    {t("Open task")}
                  </Link>
                </div>
              </div>
            ))}
            {total > 1 && (
              <Button size="sm" variant="outline" onClick={() => void approveAll()}>
                {t("Approve all {count}", { count: total })}
              </Button>
            )}
            <label
              htmlFor="approval-auto"
              className="flex items-center gap-2 border-t pt-2 text-[11px] text-muted-foreground"
            >
              <Switch
                id="approval-auto"
                checked={auto}
                disabled={autoBusy}
                onCheckedChange={(v) => void setAutoApprove(v)}
                className="scale-75"
              />
              {t("Approve everything from now on")}
            </label>
          </div>
        )}
      </div>
    </div>
  );
}
