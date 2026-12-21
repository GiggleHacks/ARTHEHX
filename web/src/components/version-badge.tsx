"use client";

import { useEffect, useState } from "react";

import { api } from "@/lib/api";

// Always-visible build stamp, pinned bottom-right over every page (main UI,
// login and setup alike). The preferences panel shows the same value, but only
// once opened; this one is meant to be readable at a glance when reporting an
// issue or checking which revision a server actually runs.
export function VersionBadge() {
  const [version, setVersion] = useState("");
  const [commit, setCommit] = useState("");
  const [builtAt, setBuiltAt] = useState("");

  useEffect(() => {
    api
      .health()
      .then((h) => {
        // A local "dev" build still identifies its source revision through the
        // Go VCS stamp, so the commit is shown when the version is generic.
        setVersion((h.version ?? "").trim());
        setCommit((h.build?.commit ?? "").trim());
        setBuiltAt((h.build?.build_time ?? "").trim());
      })
      .catch(() => undefined);
  }, []);

  if (!version) return null;
  const label = /^v?\d+\.\d+/.test(version) ? `v${version.replace(/^v(?=\d)/, "")}` : version;
  const revision = commit.slice(0, 7);
  const title = [version, commit && `commit ${commit}`, builtAt && `built ${builtAt}`].filter(Boolean).join(" · ");

  return (
    <div className="fixed right-2 bottom-1 z-50 text-muted-foreground/60 text-[10px] tabular-nums transition-colors hover:text-muted-foreground">
      <span title={title} className="cursor-default font-mono select-text">
        {label}
        {revision && <span className="opacity-70"> · {revision}</span>}
      </span>
    </div>
  );
}
