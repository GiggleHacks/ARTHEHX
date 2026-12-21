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
  return {
    version,
    label: /^v?\d+\.\d+/.test(version) ? `v${version.replace(/^v(?=\d)/, "")}` : version,
    revision: (server?.commit ?? "").slice(0, 7),
    title: [
      version,
      server?.commit ? `commit ${server.commit}` : "",
      server?.builtAt ? `built ${server.builtAt}` : "",
    ]
      .filter(Boolean)
      .join(" · "),
  };
}
