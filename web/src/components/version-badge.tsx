"use client";

import { useAppVersion } from "@/hooks/use-app-version";

// Always-visible build stamp, pinned bottom-right over every page (main UI,
// login and setup alike), so the running revision is readable at a glance when
// reporting an issue or checking a server.
export function VersionBadge() {
  const { label, revision, title } = useAppVersion();

  return (
    <div className="fixed right-2 bottom-1 z-50 text-muted-foreground/60 text-[10px] tabular-nums transition-colors hover:text-muted-foreground">
      <span title={title} className="cursor-default font-mono select-text">
        {label}
        {revision && <span className="opacity-70"> · {revision}</span>}
      </span>
    </div>
  );
}
