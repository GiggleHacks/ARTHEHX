"use client";

import * as React from "react";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Loader2Icon, PlugZapIcon, PowerIcon, Trash2Icon, UploadIcon } from "lucide-react";

import { CountryFlag } from "@/components/country-flag";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import { getLocalStorageValue, setLocalStorageValue } from "@/lib/local-storage.client";
import { cn } from "@/lib/utils";
import { VPN_COUNTRY_OPTIONS } from "@/lib/vpn-country";

type TestResult = { ok: boolean; exit_ip?: string; latency_ms?: number; error?: string };

// Drop a WireGuard config, press Test, flip the kill switch, connect. The
// sidecar (cmd/artex-vpn) does the host work; this page only drives it.
export default function VpnPage() {
  const qc = useQueryClient();
  const [killSwitch, setKillSwitch] = React.useState(true);
  const [dragging, setDragging] = React.useState(false);
  const [results, setResults] = React.useState<Record<string, TestResult>>({});
  const [testing, setTesting] = React.useState<string | null>(null);
  const [error, setError] = React.useState("");
  // Per-profile flag overrides chosen by the operator (profile name -> ISO code),
  // kept in localStorage for provider names that carry no country hint.
  const [flagOverrides, setFlagOverrides] = React.useState<Record<string, string>>({});
  React.useEffect(() => {
    try {
      const saved = JSON.parse(getLocalStorageValue("artex-vpn-flag-overrides") ?? "{}");
      if (saved && typeof saved === "object") setFlagOverrides(saved as Record<string, string>);
    } catch {
      // malformed override map: fall back to name detection
    }
  }, []);
  const setFlagOverride = (name: string, code: string) => {
    setFlagOverrides((prev) => {
      const next = { ...prev };
      if (code) next[name] = code;
      else delete next[name];
      setLocalStorageValue("artex-vpn-flag-overrides", JSON.stringify(next));
      return next;
    });
  };

  const status = useQuery({ queryKey: ["vpn", "status"], queryFn: api.vpnStatus, refetchInterval: 5000 });
  const profiles = useQuery({ queryKey: ["vpn", "profiles"], queryFn: api.vpnProfiles });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["vpn"] });
  };

  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      for (const file of files) {
        if (!file.name.endsWith(".conf")) throw new Error(t("{name} is not a .conf file", { name: file.name }));
        await api.vpnUpload(file.name, await file.text());
      }
    },
    onSuccess: () => {
      setError("");
      refresh();
    },
    onError: (e) => setError((e as Error).message),
  });

  const remove = useMutation({
    mutationFn: (name: string) => api.vpnDeleteProfile(name),
    onSuccess: refresh,
    onError: (e) => setError((e as Error).message),
  });

  const connect = useMutation({
    mutationFn: (name: string) => api.vpnConnect(name, killSwitch),
    onSuccess: refresh,
    onError: async (e) => setError((e as Error).message),
  });

  const disconnect = useMutation({ mutationFn: api.vpnDisconnect, onSuccess: refresh });

  const test = async (name: string) => {
    setTesting(name);
    setError("");
    try {
      const result = await api.vpnTest(name);
      setResults((r) => ({ ...r, [name]: result }));
    } catch (e) {
      setResults((r) => ({ ...r, [name]: { ok: false, error: (e as Error).message } }));
    } finally {
      setTesting(null);
    }
  };

  const st = status.data;
  const connected = Boolean(st?.connected);
  const list = profiles.data?.profiles ?? [];

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <div>
        <h2 className="font-semibold text-xl">{t("VPN")}</h2>
        <p className="mt-1 text-muted-foreground text-sm">
          {t(
            "Every connection ARTEX makes leaves through this WireGuard tunnel: agent traffic, LLM calls and updates. Upload a config from your provider and test it before connecting.",
          )}
        </p>
      </div>

      {status.isError && (
        <p className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm">
          <AlertTriangle className="size-4 shrink-0" />
          {t("The VPN sidecar is not reachable. Is the artex-vpn service running?")}
        </p>
      )}

      <div className="rounded-lg border p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm">
            <span className={cn("size-2 rounded-full", connected ? "bg-green-500" : "bg-muted-foreground/40")} />
            {connected ? (
              <span className="flex items-center gap-2">
                {st?.profile && <CountryFlag name={st.profile} code={flagOverrides[st.profile]} />}
                {t("Connected to {profile}", { profile: st?.profile ?? "" })}
                {st?.exit_ip && <span className="ml-2 font-mono text-muted-foreground">{st.exit_ip}</span>}
              </span>
            ) : (
              <span className="text-muted-foreground">{t("Not connected")}</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Label htmlFor="kill-switch" className="flex items-center gap-2 text-sm">
              <Switch id="kill-switch" checked={killSwitch} onCheckedChange={setKillSwitch} />
              {t("Kill switch")}
            </Label>
            {connected ? (
              <Button variant="outline" onClick={() => disconnect.mutate()} disabled={disconnect.isPending}>
                <PowerIcon /> {t("Disconnect")}
              </Button>
            ) : null}
          </div>
        </div>
        <p className="mt-2 text-muted-foreground text-xs">
          {t(
            "Kill switch: with the tunnel up, anything that would bypass it is dropped, so a dropped VPN leaks nothing.",
          )}
        </p>
        {st?.last_error && <p className="mt-2 text-destructive text-xs">{st.last_error}</p>}
        {st?.host_ip && (
          <p className="mt-1 text-muted-foreground text-xs">{t("Host address: {ip}", { ip: st.host_ip })}</p>
        )}
      </div>

      <label
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-8 text-center transition-colors",
          dragging ? "border-primary bg-primary/5" : "border-border",
        )}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const files = Array.from(e.dataTransfer.files);
          if (files.length) upload.mutate(files);
        }}
      >
        <input
          type="file"
          accept=".conf"
          multiple
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            if (files.length) upload.mutate(files);
            e.target.value = "";
          }}
        />
        {upload.isPending ? <Loader2Icon className="size-5 animate-spin" /> : <UploadIcon className="size-5" />}
        <span className="text-sm">{t("Drop WireGuard .conf files here, or click to pick them")}</span>
        <span className="text-muted-foreground text-xs">{t("They stay on this server, in data/vpn.")}</span>
      </label>

      {error && <p className="text-destructive text-sm">{error}</p>}

      <div className="divide-y rounded-lg border">
        {list.length === 0 && <p className="p-4 text-muted-foreground text-sm">{t("No VPN config yet.")}</p>}
        {list.map((name) => {
          const res = results[name];
          const busy = testing === name;
          return (
            <div key={name} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="flex min-w-0 items-center gap-2">
                <CountryFlag name={name} code={flagOverrides[name]} />
                <div className="min-w-0">
                  <p className="truncate font-mono text-sm">{name}</p>
                  <Select
                    value={flagOverrides[name] ?? "__auto__"}
                    onValueChange={(v) => setFlagOverride(name, v === "__auto__" ? "" : v)}
                  >
                    <SelectTrigger
                      className="mt-0.5 h-6 w-auto max-w-44 gap-1 rounded px-1.5 py-0 text-[11px]"
                      aria-label={t("Flag for {name}", { name })}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__auto__">{t("Auto-detect from name")}</SelectItem>
                      {VPN_COUNTRY_OPTIONS.map((country) => (
                        <SelectItem key={country.code} value={country.code}>
                          {country.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-muted-foreground text-xs">
                    {res === undefined ? (
                      t("Not tested yet")
                    ) : res.ok ? (
                      <span className="text-green-600 dark:text-green-500">
                        {t("Exit {ip} · {ms}ms", { ip: res.exit_ip ?? "?", ms: res.latency_ms ?? "?" })}
                      </span>
                    ) : (
                      <span className="text-destructive">{res.error}</span>
                    )}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => void test(name)} disabled={busy}>
                  {busy ? <Loader2Icon className="animate-spin" /> : <PlugZapIcon />} {t("Test")}
                </Button>
                <Button
                  size="sm"
                  disabled={connect.isPending || (connected && st?.profile === name)}
                  onClick={() => connect.mutate(name)}
                >
                  <PowerIcon /> {connected && st?.profile === name ? t("Connected") : t("Connect")}
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t("Remove {name}", { name })}
                  disabled={connected && st?.profile === name}
                  onClick={() => remove.mutate(name)}
                >
                  <Trash2Icon />
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
