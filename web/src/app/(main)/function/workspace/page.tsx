"use client";

import * as React from "react";

import {
  DownloadIcon,
  EyeIcon,
  FileIcon,
  FolderIcon,
  FolderPlusIcon,
  HardDriveIcon,
  PencilIcon,
  RefreshCwIcon,
  SaveIcon,
  Trash2Icon,
  UploadIcon,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useQueryState } from "@/hooks/use-query-state";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import { formatBytes, formatShortDateTime } from "@/lib/format";
import type { WorkspaceEntry, WorkspaceFile, WorkspaceStorage } from "@/lib/types";
import { cn } from "@/lib/utils";

import {
  downloadFile,
  WorkspaceImagePreview,
  WorkspaceNoPreview,
  WorkspaceTailPreview,
  WorkspaceTextPreview,
} from "./_components/file-preview";
import { workspaceImageType, workspacePreviewKind } from "./_state/file-preview";
import {
  initialWorkspacePageState,
  type WorkspaceEditorMode,
  workspacePageReducer,
} from "./_state/workspace-page.reducer";

/**
 * What the file sheet shows: an image, the text preview and editor, the end of
 * a file over the server's read limit, or a download prompt.
 */
function sheetView(file: WorkspaceFile): "image" | "text" | "tail" | "none" {
  if (workspaceImageType(file.path)) return "image";
  if (file.too_large) return "tail";
  if (file.binary) return "none";
  return "text";
}

export default function WorkspacePage() {
  const [path, navigateTo] = useQueryState("path", "");
  const [state, dispatch] = React.useReducer(workspacePageReducer, path, (initialPath) => ({
    ...initialWorkspacePageState,
    path: initialPath,
  }));
  // Hide old rows immediately when browser navigation changes the URL.
  const directory = state.path === path ? state.directory : null;
  const entries = directory?.status === "ready" ? directory.entries : [];
  const loading = !directory || directory.status === "loading";
  const refresh = () => dispatch({ type: "refreshDirectory", path });
  const { editor: edit, mkdir } = state;
  const uploadRef = React.useRef<HTMLInputElement>(null);
  const pendingRead = React.useRef<AbortController | null>(null);
  const [storage, setStorage] = React.useState<WorkspaceStorage | null>(null);
  const [storageError, setStorageError] = React.useState("");
  const [storageLoading, setStorageLoading] = React.useState(true);
  const [purgingTraffic, setPurgingTraffic] = React.useState(false);

  const loadStorage = React.useCallback(() => {
    setStorageLoading(true);
    setStorageError("");
    api
      .workspaceStorage()
      .then(setStorage)
      .catch((err) => setStorageError((err as Error).message))
      .finally(() => setStorageLoading(false));
  }, []);

  React.useEffect(() => {
    loadStorage();
  }, [loadStorage]);

  React.useEffect(() => {
    dispatch({ type: "pathChanged", path });
    return () => pendingRead.current?.abort();
  }, [path]);

  React.useEffect(() => {
    if (directory?.status !== "loading") return;
    const controller = new AbortController();
    const { signal } = controller;
    api
      .workspaceList(path, signal)
      .then(({ entries }) => {
        if (!signal.aborted) dispatch({ type: "directoryLoaded", request: directory, entries });
      })
      .catch((err) => {
        if (!signal.aborted) dispatch({ type: "directoryFailed", request: directory, error: (err as Error).message });
      });
    return () => controller.abort();
  }, [directory, path]);

  const hasPendingChanges = Boolean(edit?.dirty || edit?.saving);
  React.useEffect(() => {
    if (!hasPendingChanges) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasPendingChanges]);

  const crumbs = React.useMemo(() => {
    const parts = path ? path.split("/") : [];
    const acc: { name: string; path: string }[] = [{ name: t("Workspace"), path: "" }];
    let cur = "";
    for (const part of parts) {
      cur = cur ? `${cur}/${part}` : part;
      acc.push({ name: part, path: cur });
    }
    return acc;
  }, [path]);

  const openFile = (e: WorkspaceEntry) => {
    pendingRead.current?.abort();
    // An image skips /workspace/read, which would read up to 2 MiB only to report it as binary.
    if (workspaceImageType(e.path)) {
      dispatch({ type: "fileOpened", file: { path: e.path, size: e.size, binary: true } });
      return;
    }
    const controller = new AbortController();
    pendingRead.current = controller;
    api
      .workspaceRead(e.path, controller.signal)
      .then((file) => {
        if (!controller.signal.aborted) dispatch({ type: "fileOpened", file });
      })
      .catch((err) => {
        if (!controller.signal.aborted)
          toast.error(t("Failed to open file: {error}", { error: (err as Error).message }));
      });
  };

  const closeEditor = () => {
    if (edit?.saving) {
      toast.info(t("Saving…"));
      return;
    }
    if (hasPendingChanges && !window.confirm(t("Discard unsaved changes?"))) return;
    dispatch({ type: "editorClosed" });
  };

  const saveFile = () => {
    if (!edit?.dirty || edit.saving) return;
    const snapshot = { content: edit.content };
    dispatch({ type: "saveStarted", snapshot });
    api
      .workspaceWrite(edit.file.path, snapshot.content)
      .then(() => {
        dispatch({ type: "saveSucceeded", snapshot });
        refresh();
      })
      .catch((err) => {
        toast.error(t("Save failed: {error}", { error: (err as Error).message }));
        dispatch({ type: "saveFailed", snapshot });
      });
  };

  const del = (e: WorkspaceEntry) => {
    const question = e.dir
      ? t('Confirm deleting directory "{name}"? (including everything inside)', { name: e.name })
      : t('Confirm deleting file "{name}"?', { name: e.name });
    if (!window.confirm(question)) return;
    api
      .workspaceDelete(e.path)
      .then(() => {
        toast.success(t("Deleted"));
        refresh();
      })
      .catch((err) => toast.error(t("Delete failed: {error}", { error: (err as Error).message })));
  };

  const doUpload = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    api
      .workspaceUpload(path, Array.from(files))
      .then((r) => {
        toast.success(t("Uploaded {count} files", { count: r.uploaded }));
        refresh();
      })
      .catch((err) => toast.error(t("Upload failed: {error}", { error: (err as Error).message })))
      .finally(() => {
        if (uploadRef.current) uploadRef.current.value = "";
      });
  };

  const doMkdir = () => {
    const name = mkdir.name.trim();
    if (!name) return;
    const target = path ? `${path}/${name}` : name;
    api
      .workspaceMkdir(target)
      .then(() => {
        toast.success(t("Directory created"));
        dispatch({ type: "directoryCreated", mkdir });
        refresh();
      })
      .catch((err) => toast.error(t("Create failed: {error}", { error: (err as Error).message })));
  };

  const purgeTraffic = () => {
    if (purgingTraffic) return;
    if (
      !window.confirm(
        t(
          "Clear all recorded traffic data? This deletes captured traffic records and compacts the index to free disk space. Evidence already bound to findings is kept.",
        ),
      )
    ) {
      return;
    }
    setPurgingTraffic(true);
    api
      .trafficDeleteAll()
      .then((r) => {
        toast.success(
          r.reclaimed > 0
            ? t("Cleared {count} traffic records, freeing {size}", {
                count: r.deleted,
                size: formatBytes(r.reclaimed),
              })
            : t("Cleared {count} traffic records", { count: r.deleted }),
        );
        loadStorage();
        refresh();
      })
      .catch((err) => toast.error(t("Cleanup failed: {error}", { error: (err as Error).message })))
      .finally(() => setPurgingTraffic(false));
  };

  const storageLabel = (name: string) => {
    const labels: Record<string, string> = {
      traffic: t("Traffic capture"),
      tasks: t("Task workspaces"),
      transcripts: t("Transcripts"),
      evidence: t("Evidence"),
      archives: t("Task archives"),
      spill: t("Command output spill"),
      "egress-audit": t("Egress audit"),
      sessions: t("Browser sessions"),
    };
    return labels[name] ?? name;
  };
  const storageEntries = (storage?.entries ?? []).filter((e) => e.bytes > 0).slice(0, 8);
  const diskUsed = storage ? Math.max(0, storage.disk_total_bytes - storage.disk_free_bytes) : 0;
  const diskUsedPercent = storage && storage.disk_total_bytes > 0 ? (diskUsed / storage.disk_total_bytes) * 100 : 0;
  const trafficIsLarge = (storage?.traffic_bytes ?? 0) >= 1024 * 1024 * 1024;

  const view = edit && sheetView(edit.file);
  const syncStatus = edit?.dirty ? t("Unsaved changes") : t("In sync");

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardContent className="grid gap-3 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2">
              <HardDriveIcon className="text-muted-foreground mt-0.5 size-4 shrink-0" />
              <div>
                <div className="text-sm font-medium">{t("Storage usage")}</div>
                {storage ? (
                  <div className="text-muted-foreground text-xs">
                    {t("ARTEX data uses {used}", { used: formatBytes(storage.data_bytes) })}
                    {storage.disk_total_bytes > 0 &&
                      ` · ${t("Disk: {used} used of {total} ({free} free)", {
                        used: formatBytes(diskUsed),
                        total: formatBytes(storage.disk_total_bytes),
                        free: formatBytes(storage.disk_free_bytes),
                      })}`}
                  </div>
                ) : storageLoading ? (
                  <div className="text-muted-foreground text-xs">{t("Measuring storage…")}</div>
                ) : (
                  <div className="text-destructive text-xs">
                    {t("Could not measure storage: {error}", { error: storageError })}
                  </div>
                )}
              </div>
            </div>
            <Button variant="outline" size="sm" onClick={loadStorage} disabled={storageLoading}>
              <RefreshCwIcon className={cn("size-3.5", storageLoading && "animate-spin")} /> {t("Refresh")}
            </Button>
          </div>

          {storage && storage.disk_total_bytes > 0 && (
            <div
              className="bg-muted h-2 w-full overflow-hidden rounded-full"
              title={t("Disk used: {percent}%", { percent: diskUsedPercent.toFixed(1) })}
            >
              <div
                className={cn("h-full rounded-full", diskUsedPercent > 90 ? "bg-destructive" : "bg-primary")}
                style={{ width: `${Math.min(100, Math.max(0, diskUsedPercent))}%` }}
              />
            </div>
          )}

          {storage && storageEntries.length > 0 && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {storageEntries.map((e) => (
                <div
                  key={e.name}
                  className={cn(
                    "flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-xs",
                    e.name === "traffic" && trafficIsLarge && "border-amber-500/40 bg-amber-500/5",
                  )}
                >
                  <span className="min-w-0 truncate">{storageLabel(e.name)}</span>
                  <span className="shrink-0 font-mono text-muted-foreground">{formatBytes(e.bytes)}</span>
                </div>
              ))}
            </div>
          )}

          {storage && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
              <p
                className={cn(
                  "max-w-2xl text-xs",
                  trafficIsLarge ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground",
                )}
              >
                {trafficIsLarge
                  ? t(
                      "Traffic capture is using {size}. Clear it to reclaim disk space; evidence already bound to findings is kept.",
                      { size: formatBytes(storage.traffic_bytes) },
                    )
                  : t(
                      "Captured traffic is usually the largest consumer. Clearing it deletes the recorded exchanges and compacts the index to free disk space; evidence bound to findings is kept.",
                    )}
              </p>
              <Button
                size="sm"
                variant={trafficIsLarge ? "destructive" : "outline"}
                onClick={purgeTraffic}
                disabled={purgingTraffic || storage.traffic_bytes <= 0}
              >
                <Trash2Icon className={cn("size-3.5", purgingTraffic && "animate-pulse")} />
                {purgingTraffic
                  ? t("Clearing…")
                  : storage.traffic_bytes > 0
                    ? t("Clear traffic data ({size})", { size: formatBytes(storage.traffic_bytes) })
                    : t("No traffic data to clear")}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Header: breadcrumb + actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-1 text-sm">
          <HardDriveIcon className="text-muted-foreground mr-1 size-4 shrink-0" />
          {crumbs.map((c, i) => (
            <React.Fragment key={c.path}>
              {i > 0 && <span className="text-muted-foreground">/</span>}
              <button
                type="button"
                onClick={() => navigateTo(c.path)}
                className={cn(
                  "max-w-[160px] truncate rounded px-1.5 py-0.5 hover:bg-accent",
                  i === crumbs.length - 1 ? "text-foreground font-medium" : "text-muted-foreground",
                )}
              >
                {c.name}
              </button>
            </React.Fragment>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => dispatch({ type: "mkdirOpenChanged", open: true })}>
            <FolderPlusIcon /> {t("New folder")}
          </Button>
          <Button variant="outline" size="sm" onClick={() => uploadRef.current?.click()}>
            <UploadIcon /> {t("Upload")}
          </Button>
          <Button variant="ghost" size="icon" className="size-8" onClick={refresh} title={t("Refresh")}>
            <RefreshCwIcon className={cn("size-4", loading && "animate-spin")} />
          </Button>
          <input ref={uploadRef} type="file" multiple className="hidden" onChange={(e) => doUpload(e.target.files)} />
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("Name")}</TableHead>
                <TableHead className="w-28 text-right">{t("Size")}</TableHead>
                <TableHead className="w-40">{t("Modified")}</TableHead>
                <TableHead className="w-24 text-right">{t("Actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {directory?.status === "failed" ? (
                <TableRow>
                  <TableCell colSpan={4} className="py-10 text-center text-sm">
                    <p role="alert">{t("Failed to read directory: {error}", { error: directory.error })}</p>
                    <Button className="mt-2" size="sm" variant="outline" onClick={refresh}>
                      {t("Retry")}
                    </Button>
                  </TableCell>
                </TableRow>
              ) : (
                entries.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="text-muted-foreground py-10 text-center text-sm">
                      {loading ? t("Loading…") : t("Empty directory")}
                    </TableCell>
                  </TableRow>
                )
              )}
              {entries.map((e) => (
                <TableRow key={e.path}>
                  <TableCell>
                    <button
                      type="button"
                      onClick={() => (e.dir ? navigateTo(e.path) : openFile(e))}
                      className="flex items-center gap-2 text-left hover:underline"
                    >
                      {e.dir ? (
                        <FolderIcon className="size-4 shrink-0 text-blue-500" />
                      ) : (
                        <FileIcon className="text-muted-foreground size-4 shrink-0" />
                      )}
                      <span className="truncate font-mono text-sm">{e.name}</span>
                    </button>
                  </TableCell>
                  <TableCell className="text-muted-foreground text-right font-mono text-xs">
                    {e.dir ? "—" : formatBytes(e.size)}
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs">
                    {formatShortDateTime(e.mtime, { year: true, seconds: false })}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-1">
                      {!e.dir && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-7"
                          title={t("Download")}
                          onClick={() => downloadFile(e.path)}
                        >
                          <DownloadIcon className="size-3.5" />
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-destructive size-7"
                        title={t("Delete")}
                        onClick={() => del(e)}
                      >
                        <Trash2Icon className="size-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* File view / edit */}
      <Sheet open={edit !== null} onOpenChange={(open) => !open && closeEditor()}>
        <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 data-[side=right]:sm:max-w-2xl">
          {edit && (
            <>
              <SheetHeader className="border-b p-4">
                <SheetTitle className="flex items-center gap-2 truncate font-mono text-sm">
                  <FileIcon className="size-4 shrink-0" />
                  <span className="truncate" title={edit.file.path}>
                    {edit.file.path}
                  </span>
                </SheetTitle>
                <span className="text-muted-foreground text-xs">{formatBytes(edit.file.size)}</span>
              </SheetHeader>

              {view === "image" && (
                <WorkspaceImagePreview
                  key={edit.file.path}
                  path={edit.file.path}
                  size={edit.file.size}
                  type={workspaceImageType(edit.file.path) ?? ""}
                />
              )}
              {view === "tail" && (
                <WorkspaceTailPreview key={edit.file.path} path={edit.file.path} size={edit.file.size} />
              )}
              {view === "none" && (
                <WorkspaceNoPreview
                  path={edit.file.path}
                  message={t("Binary file; online preview/editing is not supported.")}
                />
              )}
              {view === "text" && (
                <>
                  <Tabs
                    value={edit.mode}
                    onValueChange={(mode) => dispatch({ type: "editorModeChanged", mode: mode as WorkspaceEditorMode })}
                    className="min-h-0 flex-1 gap-0"
                  >
                    <div className="border-b px-3 py-2">
                      <TabsList>
                        <TabsTrigger value="preview">
                          <EyeIcon /> {t("Preview")}
                        </TabsTrigger>
                        <TabsTrigger value="edit">
                          <PencilIcon /> {t("Edit")}
                        </TabsTrigger>
                      </TabsList>
                    </div>
                    <TabsContent value="preview" className="flex min-h-0 flex-col">
                      <WorkspaceTextPreview content={edit.content} kind={workspacePreviewKind(edit.file.path)} />
                    </TabsContent>
                    <TabsContent value="edit" className="min-h-0 p-3">
                      <Textarea
                        value={edit.content}
                        onChange={(ev) => dispatch({ type: "editorContentChanged", content: ev.target.value })}
                        spellCheck={false}
                        className="h-full min-h-[50vh] resize-none font-mono text-xs leading-relaxed"
                      />
                    </TabsContent>
                  </Tabs>
                  <SheetFooter className="flex-row items-center justify-between border-t p-3">
                    <span role="status" className="text-muted-foreground text-xs">
                      {edit.saving ? t("Saving…") : syncStatus}
                    </span>
                    <div className="flex gap-2">
                      <Button variant="outline" onClick={() => downloadFile(edit.file.path)}>
                        <DownloadIcon /> {t("Download")}
                      </Button>
                      <Button onClick={saveFile} disabled={!edit.dirty || edit.saving !== null}>
                        <SaveIcon /> {edit.saving ? t("Saving…") : t("Save")}
                      </Button>
                    </div>
                  </SheetFooter>
                </>
              )}
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* New folder */}
      <Dialog open={mkdir.open} onOpenChange={(open) => dispatch({ type: "mkdirOpenChanged", open })}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("New folder")}</DialogTitle>
          </DialogHeader>
          <Input
            autoFocus
            value={mkdir.name}
            onChange={(e) => dispatch({ type: "mkdirNameChanged", name: e.target.value })}
            onKeyDown={(e) => e.key === "Enter" && doMkdir()}
            placeholder={t("Folder name")}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => dispatch({ type: "mkdirOpenChanged", open: false })}>
              {t("Cancel")}
            </Button>
            <Button onClick={doMkdir} disabled={!mkdir.name.trim()}>
              {t("Create")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
