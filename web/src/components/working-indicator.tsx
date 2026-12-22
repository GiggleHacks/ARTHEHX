"use client";

import * as React from "react";

import Link from "next/link";

import { t } from "@/i18n";
import { api } from "@/lib/api";
import { setVisibleInterval } from "@/lib/polling";

const POLL_MS = 3000;
// How long new work shows as connecting.
const STARTING_MS = 5000;

const LOOK = "black";

// Each kind of live work gets the icon and movement that say what it is doing:
// a modem lights up while the first poll settles, a line globe sweeps while
// workers run tools, the classic globe turns while a task is planning, and a
// terminal types while a chat is thinking.
const PRESENTATION = {
  connecting: { icon: "modem", state: "connecting" },
  scanning: { icon: "wireglobe", state: "scanning" },
  planning: { icon: "globe", state: "thinking" },
  chatting: { icon: "terminal", state: "thinking" },
} as const;

type WorkMode = keyof typeof PRESENTATION;

interface Live {
  chats: number;
  tasks: number;
  workers: number; // workers running tools right now, over all tasks
  planning: number; // running tasks with no worker out: the model is deciding
  href: string; // where clicking the indicator opens the live work
}

const IDLE: Live = { chats: 0, tasks: 0, workers: 0, planning: 0, href: "/function/tasks" };

// modeFor says which kind of work is happening right now.
function modeFor(live: Live, starting: boolean): WorkMode {
  if (starting) return "connecting";
  if (live.workers > 0) return "scanning";
  if (live.tasks > 0) return "planning";
  return "chatting";
}

// WorkingIndicator watches the two kinds of live work (running conversations and
// running tasks) and shows a small pixel icon while either is active.
// It never claims work when the backend cannot be read.
// Hovering names the current state; clicking opens the live work.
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
      const runningChats = convs.filter((c) => c.running);
      const running = taskResult.tasks.filter((task) => task.status === "running" || (task.in_flight ?? 0) > 0);
      const activeRunningTask = running.find((task) => task.id === taskResult.active);
      const linkTask = activeRunningTask ?? (runningChats.length === 0 ? running[0] : undefined);
      let href = "/function/tasks";
      if (linkTask) {
        href = `/function/tasks/detail?id=${encodeURIComponent(linkTask.id)}`;
      } else if (runningChats.length > 0) {
        href = `/chat?c=${runningChats[0].id}`;
      }
      const next: Live = {
        chats: runningChats.length,
        tasks: running.length,
        workers: running.reduce((sum, task) => sum + (task.in_flight ?? 0), 0),
        planning: running.filter((task) => !task.in_flight).length,
        href,
      };
      setLive((prev) =>
        prev.chats === next.chats &&
        prev.tasks === next.tasks &&
        prev.workers === next.workers &&
        prev.planning === next.planning &&
        prev.href === next.href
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

  const mode = modeFor(live, starting);
  const state = PRESENTATION[mode].state;
  let stateLabel = t("Thinking");
  if (state === "connecting") stateLabel = t("Connecting");
  else if (state === "scanning") stateLabel = t("Scanning");

  let workLabel = t("Working · {count} task", { count: live.tasks });
  if (live.chats > 0 && live.tasks > 0) {
    workLabel = t("Working · {chats} chat, {tasks} task", { chats: live.chats, tasks: live.tasks });
  } else if (live.chats > 0) {
    workLabel = t("Working · {count} chat", { count: live.chats });
  }
  const label = `${stateLabel} — ${workLabel}`;
  const title = `${label} · ${t("Click to view")}`;

  const icon = React.createElement("arthehx-working", {
    icon: collapsed ? "screens" : PRESENTATION[mode].icon,
    look: LOOK,
    state,
    motion: "always",
    scale: collapsed ? 1 : 2,
    "aria-hidden": true,
  });

  if (collapsed) {
    return (
      <Link
        href={live.href}
        title={title}
        aria-label={title}
        className="absolute -top-2 -right-2.5 z-20 flex size-4 cursor-pointer items-center justify-center"
      >
        {icon}
      </Link>
    );
  }

  return (
    <Link
      href={live.href}
      title={title}
      aria-label={title}
      className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-1 self-center font-mono text-[10px] text-muted-foreground tabular-nums leading-none transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:outline-none"
    >
      <span className="inline-flex h-10 w-[54px] shrink-0 items-center justify-center">{icon}</span>
      {total > 1 && total}
    </Link>
  );
}
