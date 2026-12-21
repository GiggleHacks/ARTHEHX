"use client";

import * as React from "react";

import { Loader2Icon, SquareIcon, TriangleAlertIcon } from "lucide-react";

import type { ChatStream } from "@/app/(main)/chat/_state/chat-view.reducer";
import { Markdown } from "@/components/markdown";
import { Button } from "@/components/ui/button";
import { t } from "@/i18n";
import { cn } from "@/lib/utils";

// How long a silent stream stays unremarkable before it is called out. The server
// allows minutes of silence by design (long prefill), so the wait must say so
// itself instead of leaving a bare spinner: 30s = amber, 90s = red + Stop.
const STALL_WARN_MS = 30_000;
const STALL_ALARM_MS = 90_000;

function elapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m${String(s % 60).padStart(2, "0")}s`;
}

/** LiveTurn renders the turn in flight: what the agent is doing, for how long,
 *  and the fragments as they arrive, so a slow provider is visibly working
 *  rather than an ambiguous "live streaming" placeholder. */
export function LiveTurn({
  stream,
  onStop,
  stopping,
}: {
  stream: ChatStream;
  onStop?: () => void;
  stopping?: boolean;
}) {
  const [now, setNow] = React.useState(() => Date.now());
  const since = React.useRef(Date.now());
  React.useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const idle = Math.max(0, now - stream.at);
  const stalled = idle >= STALL_WARN_MS;
  const dead = idle >= STALL_ALARM_MS;
  const status =
    stream.phase === "tool"
      ? t("Running {tool}…", { tool: stream.tool ?? t("a tool") })
      : stream.thinking && !stream.answer
        ? t("Thinking…")
        : stream.answer
          ? t("Writing the reply…")
          : t("Waiting for the model…");
  return (
    <div
      className="border-primary/30 bg-primary/5 mb-2 flex flex-col gap-2 rounded-lg border px-3 py-2 text-sm"
      aria-live="polite"
    >
      <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        {!dead ? (
          <Loader2Icon className="text-primary size-3 animate-spin" aria-hidden />
        ) : (
          <TriangleAlertIcon className="size-3 text-red-500" aria-hidden />
        )}
        <span className={cn(!dead && stalled && "text-amber-600 dark:text-amber-400", dead && "text-red-500")}>
          {status}
        </span>
        <span className="tabular-nums" title={t("Time since this turn started")}>
          {elapsed(now - since.current)}
        </span>
        {stream.tokens > 0 && (
          <span className="tabular-nums" title={t("Output tokens so far")}>
            {t("{count} tokens", { count: stream.tokens })}
          </span>
        )}
        <span className="ml-auto flex items-center gap-2">
          {stalled && (
            <span
              className={cn("tabular-nums", dead ? "text-red-500" : "text-amber-600 dark:text-amber-400")}
              title={t("Time since the last fragment arrived")}
            >
              {t("silent for {time}", { time: elapsed(idle) })}
            </span>
          )}
          {onStop && (
            <Button size="sm" variant="outline" onClick={onStop} disabled={stopping}>
              <SquareIcon data-icon="inline-start" />
              {t("Stop")}
            </Button>
          )}
        </span>
      </div>
      {dead && (
        <p className="text-xs text-red-500">
          {t(
            "Still nothing after {time}: the provider may be stalled. Stop and retry, or wait — the server gives up on its own after its timeout.",
            { time: elapsed(idle) },
          )}
        </p>
      )}
      {stream.thinking && (
        <div className="text-muted-foreground max-h-56 overflow-y-auto border-l-2 pl-2 text-xs whitespace-pre-wrap">
          <span className="text-muted-foreground/70 mb-0.5 block text-[10px] font-medium tracking-wide uppercase">
            {t("Thinking")}
          </span>
          {stream.thinking}
          <span className="ml-0.5 inline-block h-3 w-1 animate-pulse bg-current align-middle" />
        </div>
      )}
      {stream.answer && (
        <div className="max-w-full overflow-x-auto">
          <Markdown text={stream.answer} />
        </div>
      )}
    </div>
  );
}
