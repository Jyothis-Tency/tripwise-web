import { useCallback, useEffect, useState } from "react";
import { AlertOctagon, CheckCircle2, Loader2, RefreshCw } from "lucide-react";
import {
  fetchDriveFiles,
  fetchRestoreLogs,
  startFullRestore,
  type DriveFile,
  type RestoreLog,
} from "../backupApi";
import type { BackupEvent } from "../useBackupEvents";
import { COLLECTION_LABELS, collectionLabel } from "../restoreLabels";

const errMsg = (e: unknown) =>
  (e as { response?: { data?: { message?: string } } })?.response?.data?.message ||
  (e as Error)?.message ||
  "Something went wrong";
const fmt = (s: string) => new Date(s).toLocaleString("en-IN");
const size = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

const field =
  "w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm text-slate-800 dark:border-slate-600 dark:text-slate-100";

export function FullRestore({ event }: { event: BackupEvent | null }) {
  const [files, setFiles] = useState<DriveFile[]>([]);
  const [logs, setLogs] = useState<RestoreLog[]>([]);
  const [fileId, setFileId] = useState("");
  const [mode, setMode] = useState<"replace" | "missing">("replace");
  const [scope, setScope] = useState<"all" | "some">("all");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stage, setStage] = useState<string | null>(null);
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [loadingFiles, setLoadingFiles] = useState(false);

  const loadFiles = useCallback(async () => {
    setLoadingFiles(true);
    try {
      const f = await fetchDriveFiles();
      setFiles(f);
      setFileId((cur) => cur || f[0]?.id || "");
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoadingFiles(false);
    }
  }, []);

  useEffect(() => {
    void loadFiles();
    void fetchRestoreLogs().then(setLogs).catch(() => undefined);
  }, [loadFiles]);

  // Live progress from the WebSocket
  useEffect(() => {
    if (!event || !event.type.startsWith("restore.")) return;
    if (event.type === "restore.progress") {
      if (event.stage) setStage(event.stage);
      if (event.collection) setProgress((p) => ({ ...p, [event.collection!]: event.processed ?? 0 }));
    } else if (event.type === "restore.completed" || event.type === "restore.failed") {
      setBusy(false);
      setStage(null);
      setPassword("");
      setConfirm("");
      void fetchRestoreLogs().then(setLogs).catch(() => undefined);
      void loadFiles();
    }
  }, [event, loadFiles]);

  const canStart =
    !busy && fileId && password.length > 0 && confirm === "RESTORE" && (scope === "all" || picked.size > 0);

  const start = async () => {
    setError(null);
    setProgress({});
    setBusy(true);
    setStage("Starting…");
    try {
      await startFullRestore({
        driveFileId: fileId,
        mode,
        collections: scope === "some" ? [...picked] : undefined,
        password,
        confirm,
      });
    } catch (e) {
      setError(errMsg(e));
      setBusy(false);
      setStage(null);
    }
  };

  const toggle = (c: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(c)) n.delete(c);
      else n.add(c);
      return n;
    });

  return (
    <section className="rounded-xl border border-rose-200 bg-[var(--bg-card)] p-5 dark:border-rose-900/60">
      <div className="mb-1 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <AlertOctagon className="h-5 w-5 text-rose-500" />
          <p className="font-bold text-slate-900 dark:text-white">Full database restore</p>
        </div>
        <button
          onClick={() => void loadFiles()}
          disabled={loadingFiles}
          className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline disabled:opacity-50 dark:text-indigo-400"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loadingFiles ? "animate-spin" : ""}`} /> Refresh from Drive
        </button>
      </div>
      <p className="mb-4 text-sm text-slate-500 dark:text-slate-400">
        For when a lot of data is lost or wrong. Backups are read straight from Google Drive, so this works even if the
        database was wiped. Admin accounts and the Drive connection are never touched.
      </p>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-500">Backup file</label>
            <select value={fileId} onChange={(e) => setFileId(e.target.value)} className={field} disabled={busy}>
              {files.length === 0 && <option value="" className="text-slate-900">No backup files found in Drive</option>}
              {files.map((f) => (
                <option key={f.id} value={f.id} className="text-slate-900">
                  {fmt(f.createdAt)} · {size(f.sizeBytes)}
                  {f.name.includes("prerestore") ? " · safety backup" : ""}
                </option>
              ))}
            </select>
          </div>

          <fieldset className="space-y-2 text-sm text-slate-700 dark:text-slate-200" disabled={busy}>
            <legend className="mb-1 text-xs font-semibold text-slate-500">How to restore</legend>
            <label className="flex cursor-pointer items-start gap-2">
              <input type="radio" checked={mode === "replace"} onChange={() => setMode("replace")} className="mt-1 accent-rose-600" />
              <span>
                <b>Replace</b> — make the selected collections exactly match the backup. Anything created after the
                backup is removed. A safety backup of the current data is taken first.
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-2">
              <input type="radio" checked={mode === "missing"} onChange={() => setMode("missing")} className="mt-1 accent-indigo-600" />
              <span>
                <b>Add only what's missing</b> — keep everything now in the database and add back records that
                aren't there. Nothing is overwritten.
              </span>
            </label>
          </fieldset>

          <fieldset className="space-y-2 text-sm text-slate-700 dark:text-slate-200" disabled={busy}>
            <legend className="mb-1 text-xs font-semibold text-slate-500">What to restore</legend>
            <label className="flex cursor-pointer items-center gap-2">
              <input type="radio" checked={scope === "all"} onChange={() => setScope("all")} className="accent-indigo-600" />
              Everything in the backup
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input type="radio" checked={scope === "some"} onChange={() => setScope("some")} className="accent-indigo-600" />
              Only selected data
            </label>
            {scope === "some" && (
              <div className="grid grid-cols-1 gap-1 pl-6 sm:grid-cols-2">
                {Object.keys(COLLECTION_LABELS).map((c) => (
                  <label key={c} className="flex cursor-pointer items-center gap-2 text-xs">
                    <input type="checkbox" checked={picked.has(c)} onChange={() => toggle(c)} className="accent-indigo-600" />
                    {collectionLabel(c)}
                  </label>
                ))}
              </div>
            )}
          </fieldset>
        </div>

        <div className="space-y-3 rounded-lg bg-rose-50/60 p-4 dark:bg-rose-950/20">
          <p className="text-sm font-semibold text-rose-700 dark:text-rose-300">Confirm it's really you</p>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-500">Your admin password</label>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={busy}
              className={field}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-500">
              Type <code className="font-bold">RESTORE</code> to continue
            </label>
            <input value={confirm} onChange={(e) => setConfirm(e.target.value)} disabled={busy} className={field} />
          </div>
          <button
            onClick={() => void start()}
            disabled={!canStart}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-rose-600 px-3.5 py-2.5 text-sm font-bold text-white hover:bg-rose-700 disabled:opacity-40"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {mode === "replace" ? "Replace data from this backup" : "Add missing data from this backup"}
          </button>
          {error && <p className="text-sm font-medium text-rose-600">{error}</p>}
        </div>
      </div>

      {busy && (
        <div className="mt-4 rounded-lg border border-slate-200 p-3 text-sm dark:border-[#1e2638]">
          <p className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100">
            <Loader2 className="h-4 w-4 animate-spin" /> {stage ?? "Working…"}
          </p>
          {Object.keys(progress).length > 0 && (
            <ul className="mt-2 grid gap-x-6 gap-y-0.5 text-xs text-slate-600 dark:text-slate-300 sm:grid-cols-2">
              {Object.entries(progress).map(([c, n]) => (
                <li key={c}>
                  {collectionLabel(c)}: {n.toLocaleString()} records
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs text-slate-500">Keep this page open. Don't start another backup or restore meanwhile.</p>
        </div>
      )}

      {logs.length > 0 && (
        <div className="mt-5">
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Restore history</p>
          <ul className="space-y-1.5 text-sm">
            {logs.slice(0, 5).map((l) => (
              <li key={l._id} className="flex flex-wrap items-center gap-x-3 text-slate-700 dark:text-slate-200">
                {l.status === "success" ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                ) : l.status === "failed" ? (
                  <AlertOctagon className="h-4 w-4 text-rose-500" />
                ) : (
                  <Loader2 className="h-4 w-4 animate-spin" />
                )}
                <span>{fmt(l.startedAt)}</span>
                <span className="text-slate-500">
                  {l.mode === "replace" ? "Replace" : "Add missing"} from {l.fileName}
                </span>
                {l.status === "success" && (
                  <span className="text-slate-500">
                    · {l.results.reduce((a, r) => a + r.inserted, 0).toLocaleString()} records written
                    {l.safetyBackupFile ? ` · safety backup: ${l.safetyBackupFile}` : ""}
                  </span>
                )}
                {l.error && <span className="text-rose-600">· {l.error}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
