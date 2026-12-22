"use client";

import * as React from "react";

import Link from "next/link";

import { CheckIcon, ChevronDownIcon, Loader2Icon, ShieldAlertIcon, XIcon } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import { setVisibleInterval } from "@/lib/polling";
import { playEvent } from "@/lib/sounds/alerts";
import { setTitleApprovals } from "@/lib/tab-title";
import type { InterceptPending, PendingScopeTask } from "@/lib/types";
import { cn } from "@/lib/utils";

const POLL_MS = 4000;
const DISMISSED_KEY = "artex-approval-alert-dismissed";
// An approval is the one thing that blocks a running agent; it is worth a sound the
// first time it appears. Re-alerting every poll would be noise, so a row announces
// itself once per id.
const ANNOUNCED = new Set<number>();

function riskTone(level?: string) {
  if (level === "high") return "border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400";
  if (level === "medium") return "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400";
  return "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-400";
}

function scopeSignature(pending: InterceptPending[], scopes: PendingScopeTask[]): string {
  const p = pending
    .map((x) => x.id)
    .sort((a, b) => a - b)
    .join(",");
  const s = scopes
    .map((x) => `${x.task_id}:${x.count}`)
    .sort()
    .join(",");
  return `${p}|${s}`;
}

function scopeLabel(task: PendingScopeTask): string {
  const name = (task.name ?? "").trim();
  if (name) return name;
  const sample = task.samples?.[0];
  return sample || t("Task #{id}", { id: task.task_id });
}

/** ApprovalAlert is the top-of-page approval banner: it surfaces every pending
 *  tool approval and scope approval on every page, with one-click Approve all. */
export function ApprovalAlert() {
  const [pending, setPending] = React.useState<InterceptPending[]>([]);
  const [scopes, setScopes] = React.useState<PendingScopeTask[]>([]);
  const [open, setOpen] = React.useState(true);
  const [dismissed, setDismissed] = React.useState("");
  const [busy, setBusy] = React.useState<Set<number>>(new Set());
  const [scopeBusy, setScopeBusy] = React.useState<Set<number>>(new Set());
  const [approvingAll, setApprovingAll] = React.useState(false);
  const [auto, setAuto] = React.useState(false);
  const [autoBusy, setAutoBusy] = React.useState(false);
  const loaded = React.useRef(false);
  const previousScopeCounts = React.useRef<Map<number, number>>(new Map());

  const dismiss = React.useCallback((sig: string) => {
    setDismissed(sig);
    try {
      sessionStorage.setItem(DISMISSED_KEY, sig);
    } catch {
      // Private mode or storage disabled: the dismissal still holds for this page.
    }
  }, []);

  const load = React.useCallback(async () => {
    const [list, scope] = await Promise.all([
      api.interceptPending().catch(() => [] as InterceptPending[]),
      api.scopePending().catch(() => [] as PendingScopeTask[]),
    ]);
    // Announce each genuinely new request once, and only after the first load (a
    // page open is not news).
    const fresh = list.filter((p) => !ANNOUNCED.has(p.id));
    for (const p of list) ANNOUNCED.add(p.id);
    const previousCounts = previousScopeCounts.current;
    const nextCounts = new Map<number, number>();
    for (const s of scope) nextCounts.set(s.task_id, s.count);
    const freshScope = loaded.current ? scope.filter((s) => s.count > (previousCounts.get(s.task_id) ?? 0)) : [];
    previousScopeCounts.current = nextCounts;
    const hasFresh = fresh.length > 0 || freshScope.length > 0;
    if (loaded.current && hasFresh) {
      playEvent("start");
      if (fresh.length > 0) {
        const first = fresh[0];
        toast.warning(
          fresh.length === 1
            ? t("{tool} in {agent} needs approval", { tool: first.tool_name, agent: first.agent_name })
            : t("{count} tool calls need approval", { count: fresh.length }),
          { id: "approval-arrived", description: t("Approve them from the alert, on any page.") },
        );
      } else {
        const first = freshScope[0];
        toast.warning(t("Scope approval needed"), {
          id: "scope-approval-arrived",
          description: scopeLabel(first),
        });
      }
    }
    loaded.current = true;
    setPending(list);
    setScopes(scope);
    setTitleApprovals(list.length);
    // A dismissed alert stays closed for the exact same queue; a genuinely new
    // request brings it back open. Never force it open on every poll: clicking
    // the header must be able to collapse it.
    if (hasFresh) {
      try {
        sessionStorage.removeItem(DISMISSED_KEY);
      } catch {
        // ignore
      }
      setDismissed("");
      setOpen(true);
    }
  }, []);

  React.useEffect(() => {
    try {
      const saved = sessionStorage.getItem(DISMISSED_KEY) ?? "";
      if (saved) setDismissed(saved);
    } catch {
      // ignore
    }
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
  const scopeEntries = scopes.reduce((n, s) => n + s.count, 0);
  const signature = scopeSignature(pending, scopes);
  // Dismissal applies to the queue snapshot the operator closed; a new snapshot
  // (another approval arrived, or scope count changed) shows the alert again.
  const dismissedNow = dismissed !== "" && dismissed === signature;

  async function decide(id: number, decision: "allowed" | "denied") {
    setBusy((b) => new Set(b).add(id));
    try {
      await api.interceptDecide(id, decision);
      setPending((p) => p.filter((x) => x.id !== id));
    } catch (e) {
      playEvent("error");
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
      playEvent("error");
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
    if (approvingAll || (pending.length === 0 && scopes.length === 0)) return;
    setApprovingAll(true);
    let approved = 0;
    let firstError = "";
    let failed = 0;
    try {
      if (pending.length > 0) {
        const ids = pending.slice(0, 100).map((p) => p.id);
        try {
          const r = await api.interceptBatchDecide(ids, "allowed");
          approved += typeof r.decided === "number" ? r.decided : ids.length;
        } catch (e) {
          failed++;
          firstError ||= (e as Error).message;
        }
      }
      for (const s of scopes) {
        try {
          const r = await api.approvePendingScope(String(s.task_id));
          approved += r.approved;
          if (r.failed?.length) {
            failed++;
            firstError ||= r.failed.join(", ");
          }
          // The operator acted on this row; keep it cleared even if a poll still
          // returns a snapshot taken before the approval committed.
          setScopes((list) => list.filter((x) => x.task_id !== s.task_id));
        } catch (e) {
          failed++;
          firstError ||= (e as Error).message;
        }
      }
      if (approved > 0) toast.success(t("Approved {count}", { count: approved }));
      if (failed > 0) {
        playEvent("error");
        toast.error(t("Approve all failed: {error}", { error: firstError || String(failed) }));
      }
      await load();
    } finally {
      setApprovingAll(false);
    }
  }

  async function approveScope(task: PendingScopeTask) {
    const id = task.task_id;
    setScopeBusy((b) => new Set(b).add(id));
    const label = scopeLabel(task);
    try {
      const r = await api.approvePendingScope(String(id));
      const where = task.samples?.length ? `${label} (${task.samples.join(", ")})` : label;
      if (r.failed?.length) {
        toast.warning(
          t("Approved {count} scope entries for {task}; {failed} could not be saved: {entries}", {
            count: r.approved,
            task: where,
            failed: r.failed.length,
            entries: r.failed.join(", "),
          }),
        );
      } else {
        toast.success(
          t("Approved {count} scope entries for {task}: {entries}", {
            count: r.approved,
            task: where,
            entries: task.samples?.join(", ") || t("task scope"),
          }),
        );
      }
      // The operator acted on this row; keep it cleared even if the background
      // poll still returns a snapshot taken before the approval committed.
      setScopes((s) => s.filter((x) => x.task_id !== id));
      await load();
    } catch (e) {
      playEvent("error");
      toast.error(t("Scope approval failed: {error}", { error: (e as Error).message }));
    } finally {
      setScopeBusy((b) => {
        const next = new Set(b);
        next.delete(id);
        return next;
      });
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
      playEvent("error");
      toast.error(t("Could not change the mode: {error}", { error: (e as Error).message }));
    } finally {
      setAutoBusy(false);
    }
  }

  React.useEffect(() => () => setTitleApprovals(0), []);

  if (dismissedNow || (total === 0 && scopes.length === 0)) return null;

  return (
    <div
      role="alert"
      className="shrink-0 border-amber-500/40 border-b bg-amber-500/10 text-amber-900 text-xs dark:text-amber-200"
    >
      <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 px-4 py-1.5">
        <ShieldAlertIcon className="size-3.5 shrink-0" />
        {total > 0 && (
          <span className={cn(scopes.length === 0 && "font-semibold")}>
            {t("{count} approval(s) waiting", { count: total })}
          </span>
        )}
        {total > 0 && scopes.length > 0 && <span className="opacity-60">·</span>}
        {scopes.length > 0 && (
          <span className={cn(total === 0 && "font-semibold")}>
            {t("Scope approval needed")} ({scopeEntries})
          </span>
        )}
        {scopes.length > 0 && total === 0 && (
          <span className="max-w-48 truncate opacity-80">{scopeLabel(scopes[0])}</span>
        )}
        <Button size="xs" onClick={() => void approveAll()} disabled={approvingAll}>
          {approvingAll ? (
            <Loader2Icon data-icon="inline-start" className="animate-spin" />
          ) : (
            <CheckIcon data-icon="inline-start" />
          )}
          {t("Approve all")}
        </Button>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-label={open ? t("Collapse approval details") : t("Expand approval details")}
          title={open ? t("Collapse approval details") : t("Expand approval details")}
          className="rounded p-0.5 hover:bg-amber-500/20"
        >
          <ChevronDownIcon className={cn("size-4 transition-transform", open && "rotate-180")} />
        </button>
        <button
          type="button"
          onClick={() => dismiss(signature)}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-amber-500/20"
          title={t("Dismiss until something new needs approval")}
        >
          <XIcon className="size-3.5" />
          {t("Dismiss")}
        </button>
      </div>
      {open && (
        <div className="flex max-h-64 flex-col gap-2 overflow-y-auto border-t border-amber-500/30 px-4 py-2">
          <div className="mx-auto flex w-full max-w-4xl flex-col gap-2">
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
                <div className="truncate font-semibold">{scopeLabel(s)}</div>
                <div className="truncate opacity-80">{s.samples.join(" · ")}</div>
                <div className="mt-1 flex items-center gap-1">
                  <Button size="xs" disabled={scopeBusy.has(s.task_id)} onClick={() => void approveScope(s)}>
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
        </div>
      )}
    </div>
  );
}
