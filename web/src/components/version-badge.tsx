"use client";

import { useEffect, useState } from "react";

import { usePathname } from "next/navigation";

import { APP_CONFIG } from "@/config/app-config";
import { api } from "@/lib/api";

// Always-visible build stamp, pinned bottom-right over every page (main UI,
// login and setup alike). The preferences panel shows the same server value,
// but only once opened; this one is meant to be readable at a glance when
// reporting an issue or checking which revision a server actually runs.
//
// GET /api/health hands the version to a signed-in caller only, so before login
// the badge falls back to the version compiled into the bundle.
export function VersionBadge() {
  const pathname = usePathname();
  const [server, setServer] = useState<{ version: string; commit: string; builtAt: string } | null>(null);

  // Refetched on navigation: the login and setup pages mount it without a
  // session, and the signed-in version appears on the first page after login.
  useEffect(() => {
    api
      .health()
      .then((h) =>
        setServer(
          h.version
            ? { version: h.version, commit: (h.build?.commit ?? "").trim(), builtAt: (h.build?.build_time ?? "").trim() }
            : null,
        ),
      )
      .catch(() => undefined);
  }, [pathname]);

  const version = server?.version ?? APP_CONFIG.version;
  if (!version) return null;
  const label = /^v?\d+\.\d+/.test(version) ? `v${version.replace(/^v(?=\d)/, "")}` : version;
  const revision = (server?.commit ?? "").slice(0, 7);
  const title = [
    version,
    server?.commit ? `commit ${server.commit}` : "",
    server?.builtAt ? `built ${server.builtAt}` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="fixed right-2 bottom-1 z-50 text-muted-foreground/60 text-[10px] tabular-nums transition-colors hover:text-muted-foreground">
      <span title={title} className="cursor-default font-mono select-text">
        {label}
        {revision && <span className="opacity-70"> · {revision}</span>}
      </span>
    </div>
  );
}
