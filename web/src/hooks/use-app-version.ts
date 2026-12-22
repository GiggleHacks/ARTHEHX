"use client";

import { useEffect, useState } from "react";

import { usePathname } from "next/navigation";

import { APP_CONFIG } from "@/config/app-config";
import { api } from "@/lib/api";

// Build identity for the UI. GET /api/health hands the server version to a
// signed-in caller only, so before login the value compiled into the bundle
// stands in for it. Refetched on navigation, because the login and setup pages
// mount without a session and the signed-in value appears on the next page.
export function useAppVersion() {
  const pathname = usePathname();
  const [server, setServer] = useState<{ version: string; commit: string; builtAt: string } | null>(null);

  useEffect(() => {
    // Refetched on navigation on purpose: the login and setup pages mount without a
    // session, and the signed-in build identity only appears on the next page.
    void pathname;
    api
      .health()
      .then((h) =>
        setServer(
          h.version
            ? {
                version: h.version,
                commit: (h.build?.commit ?? "").trim(),
                builtAt: (h.build?.build_time ?? "").trim(),
              }
            : null,
        ),
      )
      .catch(() => undefined);
  }, [pathname]);

  // A build without a version tag ("dev", or no server answer yet) still has the
  // frontend's own version: the operator always sees a number, never a blank.
  const version = server?.version && server.version !== "dev" ? server.version : APP_CONFIG.version;
  const commitShort = (server?.commit ?? "").slice(0, 7);
  const semantic = /^v?\d+\.\d+/.test(version);
  return {
    version,
    label: semantic ? `v${version.replace(/^v(?=\d)/, "")}` : version,
    // A semantic version (v1.2.0) is the visible identity; the commit stays in the tooltip.
    // On an untagged/dev build the short revision is all that identifies the source.
    revision: !semantic && commitShort && commitShort !== version ? commitShort : "",
    title: [
      version,
      server?.version === "dev" ? "dev build" : "",
      server?.commit ? `commit ${server.commit}` : "",
      server?.builtAt ? `built ${server.builtAt}` : "",
    ]
      .filter(Boolean)
      .join(" · "),
  };
}
