"use client";

import * as React from "react";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BotIcon, MessageSquareIcon, SaveIcon } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import type { Agent, LLMProfile } from "@/lib/types";
import { cn } from "@/lib/utils";

const FOLLOW = "__follow__";

// Roles that matter operationally. Built-in orchestration agents run tasks;
// every other agent (built-in chat assistants and custom agents) can be picked
// from the Chat page.
const TASK_ROLES: { key: string; label: string; hint: string }[] = [
  {
    key: "planner",
    label: t("Planner"),
    hint: t("Plans exploration rounds for tasks and spawns worker sub-agents."),
  },
  {
    key: "worker",
    label: t("Worker (sub-agents)"),
    hint: t("Executes each intent the planner assigns, including spawned subtasks."),
  },
  {
    key: "mainagent",
    label: t("Main agent"),
    hint: t("Handles human hints and main-conversation turns inside a task."),
  },
];

function effortLabel(profile: LLMProfile | undefined): string {
  if (!profile) return "-";
  const effort = profile.reasoning_effort?.trim();
  const thinking = profile.thinking_type?.trim();
  const parts: string[] = [];
  parts.push(t("Effort: {effort}", { effort: effort ? effort : t("not sent (provider default)") }));
  if (thinking) parts.push(t("Thinking: {thinking}", { thinking }));
  return parts.join(" · ");
}

function ProfileSummary({ profile, bound }: { profile?: LLMProfile; bound: LLMProfile | undefined }) {
  if (!profile) {
    return (
      <span className="text-destructive text-xs">
        {t("No active profile - pick a profile on the Model profiles tab.")}
      </span>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
      <Badge variant="outline" className="font-mono text-[10px]">
        {bound ? t("Bound") : t("Active profile")}
      </Badge>
      <span className="font-medium">{profile.name}</span>
      <code className="font-mono text-muted-foreground">{profile.model}</code>
      <span className="text-muted-foreground">{effortLabel(profile)}</span>
    </div>
  );
}

function RoleRow({
  agent,
  profiles,
  activeProfile,
  onBind,
  saving,
}: {
  agent: Agent;
  profiles: LLMProfile[];
  activeProfile: LLMProfile | undefined;
  onBind: (agent: Agent, profileId: number | null) => void;
  saving: boolean;
}) {
  const boundId = agent.llm_profile_id != null ? Number(agent.llm_profile_id) : null;
  const bound = boundId != null ? profiles.find((p) => Number(p.id) === boundId) : undefined;
  const effective = bound ?? activeProfile;
  return (
    <div className="flex flex-col gap-2 rounded-lg border p-3 md:flex-row md:items-center md:justify-between">
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-sm">{agent.name}</span>
          <Badge variant="outline" className="font-mono text-[10px]">
            {agent.key}
          </Badge>
        </div>
        <ProfileSummary profile={effective} bound={bound} />
      </div>
      <Select
        value={boundId != null ? String(boundId) : FOLLOW}
        disabled={saving}
        onValueChange={(v) => onBind(agent, v === FOLLOW ? null : Number(v))}
      >
        <SelectTrigger className="h-8 w-full md:w-72">
          <SelectValue placeholder={t("Follow active profile")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={FOLLOW}>
            {activeProfile
              ? t("Follow active profile ({name} · {model})", { name: activeProfile.name, model: activeProfile.model })
              : t("Follow active profile")}
          </SelectItem>
          {profiles.map((p) => (
            <SelectItem key={p.id} value={String(p.id)}>
              {p.name} · {p.model}
              {p.reasoning_effort ? ` · ${p.reasoning_effort}` : ""}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

// RoleModels makes the model and effort used by Chat and by every task
// sub-agent explicit, and lets the operator bind a different LLM profile per
// role without leaving the LLM page. Saves go through the same per-agent
// binding the Agent editor uses (agents.llm_profile_id).
export function RoleModelsPanel({ profiles }: { readonly profiles: LLMProfile[] }) {
  const queryClient = useQueryClient();
  const agentsQuery = useQuery({ queryKey: ["agents"], queryFn: api.agents });
  const [savingKey, setSavingKey] = React.useState<string>("");
  const agents = agentsQuery.data ?? [];
  const activeProfile = profiles.find((p) => p.is_default);

  const byKey = React.useMemo(() => new Map(agents.map((a) => [a.key, a])), [agents]);
  const chatAgents = React.useMemo(
    () => agents.filter((a) => !["planner", "worker", "mainagent", "goals"].includes(a.key)),
    [agents],
  );

  async function bind(agent: Agent, profileId: number | null) {
    setSavingKey(agent.key);
    try {
      await api.saveAgentConfig(agent.key, { llm_profile_id: profileId });
      await queryClient.invalidateQueries({ queryKey: ["agents"] });
      const target = profileId != null ? profiles.find((p) => Number(p.id) === profileId) : undefined;
      toast.success(
        target
          ? t("{agent} now uses {profile} ({model}, {effort})", {
              agent: agent.key,
              profile: target.name,
              model: target.model,
              effort: target.reasoning_effort || t("default effort"),
            })
          : t("{agent} follows the active profile again", { agent: agent.key }),
      );
    } catch (e) {
      toast.error(t("Could not bind the model: {error}", { error: (e as Error).message }));
    } finally {
      setSavingKey("");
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

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-lg border bg-muted/30 p-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{t("Active profile")}:</span>
          {activeProfile ? (
            <>
              <span>{activeProfile.name}</span>
              <code className="font-mono">{activeProfile.model}</code>
              <span className="text-muted-foreground">{effortLabel(activeProfile)}</span>
            </>
          ) : (
            <span className="text-destructive">{t("none")}</span>
          )}
        </div>
        <p className="mt-1.5 text-muted-foreground">
          {t(
            "A role bound below always uses its own profile and effort. A role left on Follow uses the active profile shown above (or the task's chosen chain). Changing a binding takes effect on the next call.",
          )}
        </p>
      </div>

      <section className="rounded-lg border p-4">
        <div className="mb-1 flex items-center gap-2">
          <MessageSquareIcon className="size-4 text-muted-foreground" />
          <h3 className="font-medium text-sm">{t("Chat")}</h3>
        </div>
        <p className="mb-3 text-muted-foreground text-xs">
          {t(
            "Default model and effort for chat agents. A bound agent always uses its binding; otherwise a conversation's own profile selector overrides the active profile.",
          )}
        </p>
        <div className="flex flex-col gap-2">
          {chatAgents.map((agent) => (
            <RoleRow
              key={agent.key}
              agent={agent}
              profiles={profiles}
              activeProfile={activeProfile}
              onBind={(a, id) => void bind(a, id)}
              saving={savingKey === agent.key}
            />
          ))}
          {chatAgents.length === 0 && <p className="text-muted-foreground text-xs">{t("No chat agents found.")}</p>}
        </div>
      </section>

      <section className="rounded-lg border p-4">
        <div className="mb-1 flex items-center gap-2">
          <BotIcon className="size-4 text-muted-foreground" />
          <h3 className="font-medium text-sm">{t("Task sub-agents")}</h3>
        </div>
        <p className="mb-3 text-muted-foreground text-xs">
          {t("The model and effort used by the planner, the worker sub-agents and the per-task main agent.")}
        </p>
        <div className="flex flex-col gap-2">
          {TASK_ROLES.map(({ key, label, hint }) => {
            const agent = byKey.get(key);
            if (!agent) return null;
            return (
              <div key={key} className="flex flex-col gap-1">
                <div className="flex flex-wrap items-baseline gap-2 px-1">
                  <span className="font-medium text-xs">{label}</span>
                  <span className="text-muted-foreground text-[11px]">{hint}</span>
                </div>
                <RoleRow
                  agent={agent}
                  profiles={profiles}
                  activeProfile={activeProfile}
                  onBind={(a, id) => void bind(a, id)}
                  saving={savingKey === agent.key}
                />
              </div>
            );
          })}
        </div>
      </section>

      <p className={cn("flex items-center gap-1.5 px-1 text-muted-foreground text-[11px]")}>
        <SaveIcon className="size-3" />
        {t("Bindings save immediately; no restart is needed.")}
      </p>
    </div>
  );
}
