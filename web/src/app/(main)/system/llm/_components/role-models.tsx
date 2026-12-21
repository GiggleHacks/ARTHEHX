"use client";

import * as React from "react";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BotIcon, MessageSquareIcon, SaveIcon } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import { queryKeys } from "@/lib/query/keys";
import type { Agent, LLMProfile } from "@/lib/types";

const FOLLOW = "__follow__";
const MIXED = "__mixed__";

// The task automation roles that run underneath a chat: the orchestrator's
// sub-agents. One selection here binds every one of them at once.
const SUB_AGENT_KEYS = ["goals", "planner", "worker", "mainagent", "reporter", "retester"];

const SUB_AGENT_NAMES = ["Goal Decomposer", "Planner", "Worker", "Task Main", "Report writer", "Vulnerability Retest"];

function effortLabel(profile: LLMProfile | undefined): string {
  if (!profile) return "-";
  const effort = profile.reasoning_effort?.trim();
  const thinking = profile.thinking_type?.trim();
  const parts = [t("Effort: {effort}", { effort: effort ? effort : t("provider default") })];
  if (thinking) parts.push(t("Thinking: {thinking}", { thinking }));
  return parts.join(" · ");
}

function profileLine(profile: LLMProfile | undefined) {
  if (!profile) return <span className="text-destructive text-xs">{t("No active profile")}</span>;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
      <span className="font-medium">{profile.name}</span>
      <code className="font-mono text-muted-foreground">{profile.model}</code>
      <span className="text-muted-foreground">{effortLabel(profile)}</span>
    </div>
  );
}

export function RoleModelsPanel({ profiles }: { readonly profiles: LLMProfile[] }) {
  const queryClient = useQueryClient();
  const agentsQuery = useQuery({ queryKey: queryKeys.agents(), queryFn: api.agents });
  const [saving, setSaving] = React.useState<"main" | "sub" | "">("");
  const agents = agentsQuery.data ?? [];
  const activeProfile = profiles.find((p) => p.is_default);

  const subAgents = React.useMemo(() => {
    const byKey = new Map(agents.map((a) => [a.key, a]));
    return SUB_AGENT_KEYS.map((key) => byKey.get(key)).filter((a): a is Agent => Boolean(a));
  }, [agents]);

  const chatAgents = React.useMemo(() => agents.filter((a) => !SUB_AGENT_KEYS.includes(a.key)), [agents]);

  // Sub-agents are either all bound to one profile or all following the main
  // active profile. If old per-agent bindings disagree, surface "Mixed" until
  // the operator picks one.
  const subProfileIds = React.useMemo(
    () => new Set(subAgents.map((a) => (a.llm_profile_id != null ? String(a.llm_profile_id) : null))),
    [subAgents],
  );
  const subMixed = subProfileIds.size > 1;
  const onlySub = subProfileIds.size === 1 ? [...subProfileIds][0] : null;
  const subValue = subMixed ? MIXED : (onlySub ?? FOLLOW);
  const subProfile = onlySub ? profiles.find((p) => String(p.id) === onlySub) : undefined;
  const effectiveSub = subProfile ?? activeProfile;

  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.agents() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.llmProfiles() }),
      queryClient.invalidateQueries({ queryKey: ["llm-health"] }),
    ]);
  }

  async function saveMain(profileId: number) {
    const target = profiles.find((p) => Number(p.id) === profileId);
    setSaving("main");
    try {
      // Main chat and the orchestrator follow the active profile. Clear any old
      // chat-agent overrides so this selector is the one place that decides it.
      await api.activateLLMProfile(String(profileId));
      const stale = chatAgents.filter((a) => a.llm_profile_id != null);
      for (const a of stale) {
        await api.saveAgentConfig(a.key, { llm_profile_id: null });
      }
      await refresh();
      toast.success(
        t("Main chat now uses {profile} ({model}, {effort})", {
          profile: target?.name ?? t("selected profile"),
          model: target?.model ?? "-",
          effort: target?.reasoning_effort || t("provider default"),
        }),
      );
    } catch (e) {
      toast.error(t("Could not set the main chat model: {error}", { error: (e as Error).message }));
    } finally {
      setSaving("");
    }
  }

  async function saveSub(value: string) {
    const profileId = value === FOLLOW ? null : Number(value);
    const target = profileId != null ? profiles.find((p) => Number(p.id) === profileId) : activeProfile;
    setSaving("sub");
    try {
      for (const a of subAgents) {
        await api.saveAgentConfig(a.key, { llm_profile_id: profileId });
      }
      await refresh();
      toast.success(
        profileId != null
          ? t("All sub-agents now use {profile} ({model}, {effort})", {
              profile: target?.name ?? t("selected profile"),
              model: target?.model ?? "-",
              effort: target?.reasoning_effort || t("provider default"),
            })
          : t("Sub-agents now follow the main chat model"),
      );
    } catch (e) {
      toast.error(t("Could not set the sub-agent model: {error}", { error: (e as Error).message }));
    } finally {
      setSaving("");
    }
  }

  if (agentsQuery.isLoading) {
    return <p className="p-6 text-center text-muted-foreground text-sm">{t("Loading.")}</p>;
  }
  if (agentsQuery.isError) {
    return (
      <p className="p-6 text-center text-destructive text-sm">
        {t("Could not load agents: {error}", { error: (agentsQuery.error as Error).message })}
      </p>
    );
  }

  if (profiles.length === 0) {
    return (
      <div className="rounded-lg border p-6 text-center text-sm">
        <p className="font-medium">{t("No model profiles yet.")}</p>
        <p className="mt-1 text-muted-foreground text-xs">
          {t(
            "Create a profile on the Model profiles tab first, then come back here to pick one for chat and one for sub-agents.",
          )}
        </p>
      </div>
    );
  }

  const profileItems = profiles.map((p) => (
    <SelectItem key={p.id} value={String(p.id)}>
      {p.name} · {p.model}
      {p.reasoning_effort ? ` · ${p.reasoning_effort}` : ""}
    </SelectItem>
  ));

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="flex flex-col gap-3 rounded-lg border p-4">
          <div className="flex items-start gap-2">
            <MessageSquareIcon className="mt-0.5 size-4 text-muted-foreground" />
            <div>
              <h3 className="font-medium text-sm">{t("Main chat & orchestrator")}</h3>
              <p className="text-muted-foreground text-xs">
                {t(
                  "Used by Auto, Penetration Testing and every chat conversation. Pick the strong or uncensored model here.",
                )}
              </p>
            </div>
          </div>
          <Select
            value={activeProfile ? String(activeProfile.id) : ""}
            disabled={saving !== ""}
            onValueChange={(v) => void saveMain(Number(v))}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder={t("Pick the main chat model")} />
            </SelectTrigger>
            <SelectContent>{profileItems}</SelectContent>
          </Select>
          <div className="rounded-md border bg-muted/30 p-2.5">
            <div className="mb-1 flex items-center gap-1.5">
              <Badge variant="outline" className="font-mono text-[10px]">
                {t("Main chat")}
              </Badge>
            </div>
            {profileLine(activeProfile)}
          </div>
          <p className="text-muted-foreground text-[11px]">
            {t("Chat agents follow this profile. A single conversation can still override it from the chat composer.")}
          </p>
        </section>

        <section className="flex flex-col gap-3 rounded-lg border p-4">
          <div className="flex items-start gap-2">
            <BotIcon className="mt-0.5 size-4 text-muted-foreground" />
            <div>
              <h3 className="font-medium text-sm">{t("Sub-agents")}</h3>
              <p className="text-muted-foreground text-xs">
                {t(
                  "One model for every task sub-agent: planner, workers, goal decomposer, task main, report writer and retester. Pick the cheap model here.",
                )}
              </p>
            </div>
          </div>
          <Select value={subValue} disabled={saving !== ""} onValueChange={(v) => void saveSub(v)}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder={t("Pick the sub-agent model")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={FOLLOW}>
                {activeProfile
                  ? t("Same as main chat ({model})", { model: activeProfile.model })
                  : t("Same as main chat")}
              </SelectItem>
              <SelectItem value={MIXED} disabled>
                {t("Mixed — pick one to unify")}
              </SelectItem>
              {profileItems}
            </SelectContent>
          </Select>
          <div className="rounded-md border bg-muted/30 p-2.5">
            <div className="mb-1 flex items-center gap-1.5">
              <Badge variant="outline" className="font-mono text-[10px]">
                {subProfile ? t("Bound") : t("Follows main chat")}
              </Badge>
            </div>
            {profileLine(effectiveSub)}
          </div>
          <p className="text-muted-foreground text-[11px]">
            {t("Applies to {roles}. Task-level model pins cannot override these role bindings.", {
              roles: SUB_AGENT_NAMES.join(", "),
            })}
          </p>
        </section>
      </div>

      <p className="flex items-center gap-1.5 px-1 text-muted-foreground text-[11px]">
        <SaveIcon className="size-3" />
        {t("Saved immediately, no restart needed. Changing the selection takes effect on the next model call.")}
      </p>
      {subAgents.length === 0 && (
        <p className="px-1 text-muted-foreground text-[11px]">{t("No sub-agent roles found.")}</p>
      )}
    </div>
  );
}
