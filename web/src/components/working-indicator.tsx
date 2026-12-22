"use client";

import * as React from "react";

import { t } from "@/i18n";
import { api } from "@/lib/api";
import { setVisibleInterval } from "@/lib/polling";

const POLL_MS = 3000;
// How long new work shows as connecting.
const STARTING_MS = 5000;

// Any icon name from HANDOFF.md, and "black" or "silver" computers.
const ICON = "globe";
const LOOK = "black";

interface Live {
  chats: number;
  tasks: number;
  workers: number; // workers running tools right now, over all tasks
  planning: number; // running tasks with no worker out: the model is deciding
}

const IDLE: Live = { chats: 0, tasks: 0, workers: 0, planning: 0 };

// stateFor says what the little screens show.
function stateFor(live: Live, starting: boolean) {
  if (starting) return "connecting";
  return live.workers > 0 ? "scanning" : "thinking";
}

// WorkingIndicator watches the two kinds of live work (running conversations and
// running tasks) and shows a small pixel icon while either is active.
// It never claims work when the backend cannot be read.
// Collapsed, it is always the 16px two-screens icon.
export function WorkingIndicator({ collapsed = false }: { readonly collapsed?: boolean }) {
  const [live, setLive] = React.useState(IDLE);
  const [starting, setStarting] = React.useState(false);

  React.useEffect(() => {
    void import("./arthehx-working.js");
  }, []);

  React.useEffect(() => {
    let mounted = true;
    async function poll() {
      const [convs, taskResult] = await Promise.all([
        api.conversations().catch(() => []),
        api.tasks().catch(() => ({ tasks: [] as Awaited<ReturnType<typeof api.tasks>>["tasks"], active: "" })),
      ]);
      if (!mounted) return;
      const running = taskResult.tasks.filter((task) => task.status === "running" || (task.in_flight ?? 0) > 0);
      const next: Live = {
        chats: convs.filter((c) => c.running).length,
        tasks: running.length,
        workers: running.reduce((sum, task) => sum + (task.in_flight ?? 0), 0),
        planning: running.filter((task) => !task.in_flight).length,
      };
      setLive((prev) =>
        prev.chats === next.chats &&
        prev.tasks === next.tasks &&
        prev.workers === next.workers &&
        prev.planning === next.planning
          ? prev
          : next,
      );
    }
    void poll();
    const stop = setVisibleInterval(poll, POLL_MS);
    return () => {
      mounted = false;
      stop();
    };
  }, []);

  const total = live.chats + live.tasks;
  const busy = total > 0;

  // Work that has just begun starts out as connecting.
  React.useEffect(() => {
    if (!busy) return;
    setStarting(true);
    const timer = setTimeout(() => setStarting(false), STARTING_MS);
    return () => clearTimeout(timer);
  }, [busy]);

  if (!busy) return null;

  let label = t("Working · {count} task", { count: live.tasks });
  if (live.chats > 0 && live.tasks > 0) {
    label = t("Working · {chats} chat, {tasks} task", { chats: live.chats, tasks: live.tasks });
  } else if (live.chats > 0) {
    label = t("Working · {count} chat", { count: live.chats });
  }

  const icon = React.createElement("arthehx-working", {
    icon: collapsed ? "screens" : ICON,
    look: LOOK,
    state: stateFor(live, starting),
    motion: "always",
    "aria-hidden": true,
  });

  if (collapsed) {
    return (
      <span
        title={label}
        aria-label={label}
        role="status"
        className="pointer-events-none absolute -top-2 -right-2.5 z-20 size-4"
      >
        {icon}
      </span>
    );
  }

  return (
    <span
      title={label}
      aria-label={label}
      role="status"
      className="inline-flex h-5 shrink-0 items-center gap-1 self-center font-mono text-[10px] text-muted-foreground tabular-nums leading-none"
    >
      {icon}
      {total > 1 && total}
    </span>
  );
}
