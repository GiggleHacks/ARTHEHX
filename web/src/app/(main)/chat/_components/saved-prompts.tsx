"use client";

import * as React from "react";

import { BookmarkIcon, CheckIcon, PencilIcon, PlusIcon, Trash2Icon, XIcon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import type { ChatPromptSlot } from "@/lib/types";

const HACK_FALLBACK = {
  name: "Hack",
  text: "Create a task - To map out the internal infrastructure identifying its components, systems, and connections. Another task to identify potential security vulnerabilities within the infrastructure.",
};

function twoSlots(slots: ChatPromptSlot[] | undefined): [ChatPromptSlot, ChatPromptSlot] {
  return [
    { name: slots?.[0]?.name ?? "", text: slots?.[0]?.text ?? "" },
    { name: slots?.[1]?.name ?? "", text: slots?.[1]?.text ?? "" },
  ];
}

// SavedPromptsMenu is the composer's reusable-prompt library: a built-in
// "Hack" prompt plus two server-saved custom slots. Clicking a prompt fills the
// composer with its text; editing a slot saves immediately to the server so the
// same prompts appear on the phone and the desktop.
export function SavedPromptsMenu({ onPick, disabled }: { onPick: (text: string) => void; disabled?: boolean }) {
  const [open, setOpen] = React.useState(false);
  const [defaultPrompt, setDefaultPrompt] = React.useState(HACK_FALLBACK);
  const [slots, setSlots] = React.useState<[ChatPromptSlot, ChatPromptSlot]>(() => twoSlots(undefined));
  const [loaded, setLoaded] = React.useState(false);
  const [editing, setEditing] = React.useState<number | null>(null);
  const [draftName, setDraftName] = React.useState("");
  const [draftText, setDraftText] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    let alive = true;
    api
      .chatPrompts()
      .then((r) => {
        if (!alive) return;
        if (r.default_prompt?.text) setDefaultPrompt(r.default_prompt);
        setSlots(twoSlots(r.custom));
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive) setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  const pick = (text: string) => {
    if (!text.trim()) return;
    onPick(text);
    setOpen(false);
  };

  const startEdit = (i: number) => {
    setEditing(i);
    setDraftName(slots[i].name);
    setDraftText(slots[i].text);
  };

  const persist = async (next: [ChatPromptSlot, ChatPromptSlot], message: string) => {
    setSaving(true);
    try {
      const saved = await api.saveChatPrompts(next);
      setSlots(twoSlots(saved.custom));
      setEditing(null);
      toast.success(message);
    } catch (e) {
      toast.error(t("Could not save prompts: {error}", { error: (e as Error).message }));
    } finally {
      setSaving(false);
    }
  };

  const saveSlot = () => {
    if (editing === null || saving) return;
    if (!draftText.trim()) {
      toast.error(t("Enter prompt text first"));
      return;
    }
    const next = twoSlots(slots);
    next[editing] = { name: draftName.trim(), text: draftText.trim() };
    void persist(next, t("Prompt saved"));
  };

  const clearSlot = (i: number) => {
    if (saving) return;
    const next = twoSlots(slots);
    if (!next[i].text && !next[i].name) return;
    next[i] = { name: "", text: "" };
    setEditing(null);
    void persist(next, t("Prompt cleared"));
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setEditing(null);
      }}
    >
      <PopoverTrigger asChild>
        <Button
          size="icon"
          variant="ghost"
          disabled={disabled}
          title={t("Saved prompts")}
          aria-label={t("Saved prompts")}
        >
          <BookmarkIcon className="size-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" side="top" className="w-80 p-0">
        <div className="border-b px-3 py-2">
          <div className="text-sm font-medium">{t("Saved prompts")}</div>
          <p className="text-muted-foreground text-[11px]">{t("Click a prompt to fill the message box.")}</p>
        </div>

        <div className="grid gap-2 p-2">
          <button
            type="button"
            onClick={() => pick(defaultPrompt.text)}
            className="flex w-full flex-col gap-0.5 rounded-md border bg-muted/30 px-2.5 py-2 text-left transition-colors hover:bg-accent"
          >
            <span className="flex items-center gap-1.5 font-medium text-sm">
              {defaultPrompt.name}
              <span className="text-muted-foreground text-[10px] font-normal">{t("default")}</span>
            </span>
            <span className="text-muted-foreground line-clamp-2 text-xs">{defaultPrompt.text}</span>
          </button>

          <div className="text-muted-foreground px-1 pt-1 text-[10px] font-medium uppercase tracking-wide">
            {t("Custom prompts")}
          </div>

          {slots.map((slot, i) => {
            const label = slot.name.trim() || t("Prompt {number}", { number: i + 1 });
            if (editing === i) {
              return (
                <div key={i} className="grid gap-1.5 rounded-md border p-2">
                  <Input
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    placeholder={t("Name (optional)")}
                    maxLength={80}
                    className="h-8 text-xs"
                  />
                  <Textarea
                    value={draftText}
                    onChange={(e) => setDraftText(e.target.value)}
                    placeholder={t("Write your reusable prompt…")}
                    rows={4}
                    maxLength={8000}
                    className="min-h-20 resize-none text-xs"
                  />
                  <div className="flex items-center justify-end gap-1.5">
                    <Button size="sm" variant="ghost" onClick={() => setEditing(null)} disabled={saving}>
                      <XIcon className="size-3.5" /> {t("Cancel")}
                    </Button>
                    <Button size="sm" onClick={saveSlot} disabled={saving}>
                      <CheckIcon className="size-3.5" /> {saving ? t("Saving…") : t("Save")}
                    </Button>
                  </div>
                </div>
              );
            }
            if (slot.text.trim()) {
              return (
                <div key={i} className="flex items-start gap-1 rounded-md border p-1">
                  <button
                    type="button"
                    onClick={() => pick(slot.text)}
                    className="flex min-w-0 flex-1 flex-col gap-0.5 rounded px-1.5 py-1 text-left transition-colors hover:bg-accent"
                  >
                    <span className="truncate font-medium text-sm">{label}</span>
                    <span className="text-muted-foreground line-clamp-2 text-xs">{slot.text}</span>
                  </button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-7 shrink-0"
                    title={t("Edit prompt")}
                    onClick={() => startEdit(i)}
                    disabled={saving}
                  >
                    <PencilIcon className="size-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="text-destructive size-7 shrink-0"
                    title={t("Clear prompt")}
                    onClick={() => clearSlot(i)}
                    disabled={saving}
                  >
                    <Trash2Icon className="size-3.5" />
                  </Button>
                </div>
              );
            }
            return (
              <div
                key={i}
                className="flex items-center justify-between gap-2 rounded-md border border-dashed px-2.5 py-2"
              >
                <span className="text-muted-foreground text-xs">
                  {label} · {t("empty")}
                </span>
                <Button size="sm" variant="outline" className="h-7" onClick={() => startEdit(i)} disabled={!loaded}>
                  <PlusIcon className="size-3.5" /> {t("Create")}
                </Button>
              </div>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
