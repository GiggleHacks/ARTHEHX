"use client";

import * as React from "react";

import { Loader2Icon } from "lucide-react";

import { t } from "@/i18n";
import { api } from "@/lib/api";
import { setVisibleInterval } from "@/lib/polling";
import { cn } from "@/lib/utils";

const POLL_MS = 3000;

// WorkingIndicator watches the two kinds of live work (running conversations and
// running tasks) and shows an unmistakable animated "Working" pill while either
// is active. It never claims work when the backend cannot be read.
export function WorkingIndicator({ collapsed = false }: { readonly collapsed?: boolean }) {
  const [counts, setCounts] = React.useState({ chats: 0, tasks: 0 });

  React.useEffect(() => {
    let live = true;
    async function poll() {
      const [convs, taskResult] = await Promise.all([
        api.conversations().catch(() => []),
        api.tasks().catch(() => ({ tasks: [] as Awaited<ReturnType<typeof api.tasks>>["tasks"], active: "" })),
      ]);
      if (!live) return;
      const chats = convs.filter((c) => c.running).length;
      const tasks = taskResult.tasks.filter((task) => task.status === "running" || (task.in_flight ?? 0) > 0).length;
      setCounts((prev) => (prev.chats === chats && prev.tasks === tasks ? prev : { chats, tasks }));
    }
    void poll();
    const stop = setVisibleInterval(poll, POLL_MS);
    return () => {
      live = false;
      stop();
    };
  }, []);

  const total = counts.chats + counts.tasks;
  if (total === 0) return null;

  let label = t("Working · {count} task", { count: counts.tasks });
  if (counts.chats > 0 && counts.tasks > 0) {
    label = t("Working · {chats} chat, {tasks} task", { chats: counts.chats, tasks: counts.tasks });
  } else if (counts.chats > 0) {
    label = t("Working · {count} chat", { count: counts.chats });
  }

  if (collapsed) {
    return (
      <span
        title={label}
        role="status"
        aria-label={label}
        className="pointer-events-none absolute -top-1 -right-1 z-20 flex size-3 items-center justify-center rounded-full bg-sky-500 ring-2 ring-sidebar"
      >
        <span className="size-1.5 animate-ping rounded-full bg-white" />
      </span>
    );
  }

  return (
    <span
      title={label}
      aria-label={label}
      role="status"
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full border border-sky-500/40 bg-sky-500/10 px-1.5 py-0.5",
        "font-medium text-[10px] text-sky-700 leading-none dark:text-sky-300",
      )}
    >
      <Loader2Icon className="size-3 animate-spin" />
      <span className="animate-pulse">{t("Working")}</span>
      <span className="rounded-full bg-sky-500/20 px-1 font-mono tabular-nums">{total}</span>
    </span>
  );
}
