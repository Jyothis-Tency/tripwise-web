import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CheckCircle2, Cloud, Download, Loader2, Play, Plus, Trash2, Unplug, X, XCircle } from "lucide-react";
import {
  disconnectGoogle,
  downloadBackup,
  fetchBackupRuns,
  fetchBackupStatus,
  fetchGoogleConnectUrl,
  runBackupNow,
  updateBackupSettings,
  type BackupRun,
  type BackupStatus,
} from "../backupApi";
import { FullRestore } from "../components/FullRestore";
import { RestoreDeletedData } from "../components/RestoreDeletedData";
import { useBackupEvents, type BackupEvent } from "../useBackupEvents";

type Freq = "hourly" | "daily" | "weekly" | "monthly";
type Time = { h: number; m: number };
type Sched = { freq: Freq; times: Time[]; dow: number; dom: number; every: number };

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const EVERY_OPTIONS = [1, 2, 3, 4, 6, 8, 12];
const MAX_TIMES = 6;
const DEFAULT_SCHED: Sched = { freq: "daily", times: [{ h: 2, m: 0 }], dow: 0, dom: 1, every: 6 };

const sortTimes = (t: Time[]) => [...t].sort((x, y) => x.h * 60 + x.m - (y.h * 60 + y.m));

// One schedule (with several times) -> one cron string per time
function buildCrons(x: Sched): string[] {
  if (x.freq === "hourly") return [`${x.times[0]?.m ?? 0} */${x.every} * * *`];
  return sortTimes(x.times).map(({ h, m }) =>
    x.freq === "weekly" ? `${m} ${h} * * ${x.dow}` : x.freq === "monthly" ? `${m} ${h} ${x.dom} * *` : `${m} ${h} * * *`,
  );
}

function parseCron(c: string): Sched {
  const p = c.trim().split(/\s+/);
  if (p.length !== 5) return DEFAULT_SCHED;
  const [m, h, dom, mon, dow] = p;
  const n = (v: string) => (/^\d+$/.test(v) ? Number(v) : NaN);
  const minute = n(m);
  if (Number.isNaN(minute) || mon !== "*") return DEFAULT_SCHED;
  const ev = /^\*\/(\d+)$/.exec(h);
  if (ev && dom === "*" && dow === "*")
    return { ...DEFAULT_SCHED, freq: "hourly", times: [{ h: 0, m: minute }], every: Number(ev[1]) };
  const hour = n(h);
  if (Number.isNaN(hour)) return DEFAULT_SCHED;
  const times = [{ h: hour, m: minute }];
  if (dom === "*" && dow === "*") return { ...DEFAULT_SCHED, freq: "daily", times };
  if (dom === "*" && !Number.isNaN(n(dow))) return { ...DEFAULT_SCHED, freq: "weekly", times, dow: n(dow) % 7 };
  if (dow === "*" && !Number.isNaN(n(dom))) return { ...DEFAULT_SCHED, freq: "monthly", times, dom: n(dom) };
  return DEFAULT_SCHED;
}

// Stored crons -> UI schedules: crons that differ only by time are merged into one schedule
function groupCrons(crons: string[]): Sched[] {
  const out: Sched[] = [];
  for (const c of crons) {
    const p = parseCron(c);
    const same =
      p.freq !== "hourly" &&
      out.find((o) => o.freq === p.freq && o.dow === p.dow && o.dom === p.dom && o.every === p.every);
    if (same) same.times = sortTimes([...same.times, ...p.times]);
    else out.push(p);
  }
  return out.length ? out : [DEFAULT_SCHED];
}

const pad = (v: number) => String(v).padStart(2, "0");
const timeText = (h: number, m: number) => `${h % 12 || 12}:${pad(m)} ${h < 12 ? "AM" : "PM"}`;
const ordinal = (d: number) => {
  const s = ["th", "st", "nd", "rd"];
  const v = d % 100;
  return d + (s[(v - 20) % 10] || s[v] || s[0]);
};
const tzName = (tz: string) => (tz === "Asia/Kolkata" ? "India time (IST)" : tz);

function describe(x: Sched, tz: string): string {
  const zone = tzName(tz);
  if (x.freq === "hourly") {
    return `Runs every ${x.every === 1 ? "hour" : `${x.every} hours`}, at ${pad(x.times[0]?.m ?? 0)} minutes past the hour.`;
  }
  const list = sortTimes(x.times).map((t) => timeText(t.h, t.m));
  const at = list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}` : list[0];
  const when =
    x.freq === "weekly" ? `every ${DAYS[x.dow]}` : x.freq === "monthly" ? `on the ${ordinal(x.dom)} of every month` : "every day";
  return `Runs ${when} at ${at} ${zone}.`;
}

const fmtSize = (b: number) =>
  b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`;
const fmtDate = (s?: string | null) => (s ? new Date(s).toLocaleString("en-IN") : "—");
const errMsg = (e: unknown) =>
  (e as { response?: { data?: { message?: string } } })?.response?.data?.message ||
  (e as Error)?.message ||
  "Something went wrong";

const card =
  "rounded-xl border border-slate-200 bg-[var(--bg-card)] p-5 dark:border-[#1e2638]";
const btn =
  "inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold transition disabled:opacity-50";

export function AdminBackupPage() {
  const [params, setParams] = useSearchParams();
  const [status, setStatus] = useState<BackupStatus | null>(null);
  const [runs, setRuns] = useState<BackupRun[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [restoreEvt, setRestoreEvt] = useState<BackupEvent | null>(null);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const [scheds, setScheds] = useState<Sched[]>([DEFAULT_SCHED]);
  const [keepLast, setKeepLast] = useState(14);

  const load = useCallback(async () => {
    const [s, r] = await Promise.all([fetchBackupStatus(), fetchBackupRuns()]);
    setStatus(s);
    setRuns(r);
    return r;
  }, []);

  const onEvent = useCallback(
    (e: BackupEvent) => {
      if (e.type.startsWith("restore.")) {
        setRestoreEvt(e);
        if (e.type === "restore.completed") {
          setToast({ ok: true, text: "Full restore completed." });
          void load().catch(() => undefined);
        } else if (e.type === "restore.failed" && "log" in e) {
          setToast({ ok: false, text: `Restore failed: ${e.log.error || "unknown error"}` });
        }
        return;
      }
      if (!("run" in e)) return;
      setRuns((prev) => [e.run, ...prev.filter((r) => r._id !== e.run._id)]);
      if (e.type === "backup.completed") {
        setToast({
          ok: true,
          text: `Backup completed — ${fmtSize(e.run.sizeBytes)}, ${e.run.documents.toLocaleString()} records.`,
        });
        void fetchBackupStatus().then(setStatus).catch(() => undefined);
      } else if (e.type === "backup.failed") {
        setToast({ ok: false, text: `Backup failed: ${e.run.error || "unknown error"}` });
      }
    },
    [load],
  );
  const live = useBackupEvents(onEvent, () => void load().catch(() => undefined));

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    load()
      .then(() => undefined)
      .catch((e) => setMsg({ ok: false, text: errMsg(e) }));
  }, [load]);

  useEffect(() => {
    if (status) {
      setScheds(groupCrons(status.schedules));
      setKeepLast(status.keepLast);
    }
  }, [status?.schedules.join("|"), status?.keepLast]); // eslint-disable-line react-hooks/exhaustive-deps

  // Result of Google redirect
  useEffect(() => {
    const g = params.get("google");
    if (!g) return;
    setMsg(
      g === "connected"
        ? { ok: true, text: "Google Drive connected." }
        : { ok: false, text: params.get("message") || "Google connection failed." },
    );
    setParams({}, { replace: true });
  }, [params, setParams]);

  // Poll while a backup is running
  const running = runs.some((r) => r.status === "running");
  useEffect(() => {
    if (!running || live) return;
    const t = setInterval(() => void load().catch(() => undefined), 3000);
    return () => clearInterval(t);
  }, [running, live, load]);

  const act = async (fn: () => Promise<unknown>, okText?: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      if (okText) setMsg({ ok: true, text: okText });
      await load();
    } catch (e) {
      setMsg({ ok: false, text: errMsg(e) });
    } finally {
      setBusy(false);
    }
  };

  const connect = () =>
    act(async () => {
      window.location.href = await fetchGoogleConnectUrl();
    });

  if (!status) {
    return (
      <div className="flex justify-center p-10">
        <Loader2 className="h-6 w-6 animate-spin text-indigo-500" />
      </div>
    );
  }

  const crons = scheds.flatMap(buildCrons);
  const dirty = crons.join("|") !== status.schedules.join("|") || keepLast !== status.keepLast;
  const hasDuplicate = new Set(crons).size !== crons.length;
  const field =
    "rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm text-slate-800 dark:border-slate-600 dark:text-slate-100";
  const opt = "text-slate-900";
  const upd = (i: number, patch: Partial<Sched>) =>
    setScheds((prev) => prev.map((x, idx) => (idx === i ? { ...x, ...patch } : x)));

  return (
    <div className="mx-auto max-w-5xl space-y-5 p-6">
      {toast && (
        <div
          role="status"
          className={`fixed right-5 top-5 z-50 flex max-w-sm items-start gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium shadow-lg ${
            toast.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
              : "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-200"
          }`}
        >
          {toast.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0" />}
          <span>{toast.text}</span>
          <button onClick={() => setToast(null)} aria-label="Dismiss" className="ml-1 opacity-60 hover:opacity-100">
            ×
          </button>
        </div>
      )}

      <div>
        <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">Data Backup</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Encrypted database backups stored in Google Drive.
        </p>
      </div>

      {msg && (
        <div
          className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm ${
            msg.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
              : "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
          }`}
        >
          {msg.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4" /> : <XCircle className="mt-0.5 h-4 w-4" />}
          {msg.text}
        </div>
      )}

      {/* Connection */}
      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Cloud className="h-8 w-8 text-indigo-500" />
            <div>
              <p className="font-bold text-slate-900 dark:text-white">Google Drive</p>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {status.connected
                  ? `Connected${status.googleEmail ? ` as ${status.googleEmail}` : status.expectedEmail ? ` as ${status.expectedEmail}` : ""}${status.connectionSource === "env" ? " · via server environment" : ` · since ${fmtDate(status.connectedAt)}`}`
                  : "Not connected"}
              </p>
            </div>
          </div>
          {status.connected ? (
            <div className="flex gap-2">
              <button
                disabled={busy}
                onClick={connect}
                className={`${btn} border border-slate-300 text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-white/5`}
              >
                Reconnect
              </button>
              <button
                disabled={busy}
                onClick={() => {
                  if (window.confirm("Disconnect Google Drive? Scheduled backups will stop.")) {
                    void act(() => disconnectGoogle(), "Disconnected.");
                  }
                }}
                className={`${btn} border border-rose-300 text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300 dark:hover:bg-rose-950/40`}
              >
                <Unplug className="h-4 w-4" /> Disconnect
              </button>
            </div>
          ) : (
            <button disabled={busy} onClick={connect} className={`${btn} bg-indigo-600 text-white hover:bg-indigo-700`}>
              <Cloud className="h-4 w-4" /> Connect Google Drive
            </button>
          )}
        </div>
      </section>

      {/* Schedule */}
      <section className={`${card} space-y-5`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-bold text-slate-900 dark:text-white">Automatic backups</p>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {status.enabled
                ? "On — Tripwise backs up your data on the schedule below."
                : status.connected
                  ? "Off — backups only happen when you click “Backup now”."
                  : "Connect Google Drive to turn this on."}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={status.enabled}
            disabled={busy || !status.connected}
            onClick={() =>
              void act(
                () => updateBackupSettings({ enabled: !status.enabled }),
                status.enabled ? "Automatic backups turned off." : "Automatic backups turned on.",
              )
            }
            className={`relative h-6 w-11 shrink-0 rounded-full transition disabled:opacity-50 ${
              status.enabled ? "bg-indigo-600" : "bg-slate-300 dark:bg-slate-600"
            }`}
          >
            <span
              className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
                status.enabled ? "left-[22px]" : "left-0.5"
              }`}
            />
          </button>
        </div>

        <div className="space-y-3">
          {scheds.map((sched, i) => (
            <div
              key={i}
              className="rounded-lg border border-slate-200 p-3.5 dark:border-[#1e2638]"
            >
              <div className="mb-2 flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  Schedule {i + 1}
                </p>
                {scheds.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setScheds((prev) => prev.filter((_, idx) => idx !== i))}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:underline"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remove
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-500">Back up</label>
                  <select
                    value={sched.freq}
                    onChange={(e) => upd(i, { freq: e.target.value as Freq })}
                    className={field}
                  >
                    <option value="hourly" className={opt}>Every few hours</option>
                    <option value="daily" className={opt}>Every day</option>
                    <option value="weekly" className={opt}>Every week</option>
                    <option value="monthly" className={opt}>Every month</option>
                  </select>
                </div>

                {sched.freq === "hourly" && (
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-500">Every</label>
                    <select
                      value={sched.every}
                      onChange={(e) => upd(i, { every: Number(e.target.value) })}
                      className={field}
                    >
                      {EVERY_OPTIONS.map((n) => (
                        <option key={n} value={n} className={opt}>
                          {n === 1 ? "1 hour" : `${n} hours`}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {sched.freq === "weekly" && (
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-500">On</label>
                    <select value={sched.dow} onChange={(e) => upd(i, { dow: Number(e.target.value) })} className={field}>
                      {DAYS.map((d, i) => (
                        <option key={d} value={i} className={opt}>{d}</option>
                      ))}
                    </select>
                  </div>
                )}

                {sched.freq === "monthly" && (
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-500">On day</label>
                    <select value={sched.dom} onChange={(e) => upd(i, { dom: Number(e.target.value) })} className={field}>
                      {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
                        <option key={d} value={d} className={opt}>{ordinal(d)}</option>
                      ))}
                    </select>
                  </div>
                )}

                {sched.freq === "hourly" ? (
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-500">At minute</label>
                    <select
                      value={sched.times[0]?.m ?? 0}
                      onChange={(e) => upd(i, { times: [{ h: 0, m: Number(e.target.value) }] })}
                      className={field}
                    >
                      {[0, 15, 30, 45].map((m) => (
                        <option key={m} value={m} className={opt}>:{pad(m)} past the hour</option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-500">
                      {sched.times.length > 1 ? "Times" : "At"}
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      {sched.times.map((t, ti) => (
                        <div key={ti} className="flex items-center gap-1">
                          <input
                            type="time"
                            value={`${pad(t.h)}:${pad(t.m)}`}
                            onChange={(e) => {
                              const [h, m] = e.target.value.split(":").map(Number);
                              if (Number.isNaN(h) || Number.isNaN(m)) return;
                              upd(i, { times: sched.times.map((x, xi) => (xi === ti ? { h, m } : x)) });
                            }}
                            onBlur={() => upd(i, { times: sortTimes(sched.times) })}
                            className={field}
                          />
                          {sched.times.length > 1 && (
                            <button
                              type="button"
                              aria-label="Remove time"
                              onClick={() => upd(i, { times: sched.times.filter((_, xi) => xi !== ti) })}
                              className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      ))}
                      {sched.times.length < MAX_TIMES && (
                        <button
                          type="button"
                          onClick={() => {
                            const last = sched.times[sched.times.length - 1] ?? { h: 2, m: 0 };
                            upd(i, { times: [...sched.times, { h: (last.h + 6) % 24, m: last.m }] });
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-dashed border-slate-300 px-2.5 py-2 text-xs font-semibold text-indigo-600 hover:bg-indigo-50 dark:border-slate-600 dark:text-indigo-400 dark:hover:bg-white/5"
                        >
                          <Plus className="h-3.5 w-3.5" /> Add time
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>


              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                {describe(sched, status.timezone)}
              </p>
            </div>
          ))}
          {scheds.length < 10 && (
            <button
              type="button"
              onClick={() => setScheds((prev) => [...prev, { ...DEFAULT_SCHED, times: [{ h: 14, m: 0 }] }])}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
            >
              <Plus className="h-4 w-4" /> Add another schedule
            </button>
          )}
          {hasDuplicate && (
            <p className="text-xs font-medium text-rose-600">Two schedules are identical — change or remove one.</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
          <span>Keep the latest</span>
          <input
            type="number"
            min={1}
            max={365}
            value={keepLast}
            onChange={(e) => setKeepLast(Number(e.target.value))}
            className={`${field} w-20`}
          />
          <span>backups. Older ones are removed from Drive automatically.</span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 px-3.5 py-3 dark:bg-white/5">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            {scheds.length === 1 ? "1 schedule" : `${scheds.length} schedules`} · times in {tzName(status.timezone)}
          </p>
          <button
            disabled={busy || !dirty || hasDuplicate || keepLast < 1 || keepLast > 365}
            onClick={() => void act(() => updateBackupSettings({ schedules: crons, keepLast }), "Schedule saved.")}
            className={`${btn} bg-indigo-600 text-white hover:bg-indigo-700`}
          >
            {dirty ? "Save changes" : "Saved"}
          </button>
        </div>
      </section>

      {/* History */}
      <section className={card}>
        <div className="mb-3 flex items-center justify-between">
          <p className="font-bold text-slate-900 dark:text-white">Backup history</p>
          <button
            disabled={busy || running || !status.connected}
            onClick={() => void act(() => runBackupNow(), "Backup started.")}
            className={`${btn} bg-emerald-600 text-white hover:bg-emerald-700`}
          >
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            {running ? "Running…" : "Backup now"}
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-3">Started</th>
                <th className="pr-3">Status</th>
                <th className="pr-3">Trigger</th>
                <th className="pr-3">Size</th>
                <th className="pr-3">Docs</th>
                <th />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1e2638]">
              {runs.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500">
                    No backups yet.
                  </td>
                </tr>
              )}
              {runs.map((r) => (
                <tr key={r._id} className="text-slate-700 dark:text-slate-200">
                  <td className="py-2.5 pr-3">{fmtDate(r.startedAt)}</td>
                  <td className="pr-3">
                    <span
                      title={r.error || undefined}
                      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                        r.status === "success"
                          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                          : r.status === "failed"
                            ? "bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"
                            : "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
                      }`}
                    >
                      {r.status}
                    </span>
                    {r.error && <p className="mt-0.5 max-w-xs truncate text-xs text-rose-600">{r.error}</p>}
                  </td>
                  <td className="pr-3 capitalize">{r.trigger}</td>
                  <td className="pr-3">{r.status === "success" ? fmtSize(r.sizeBytes) : "—"}</td>
                  <td className="pr-3">{r.status === "success" ? r.documents.toLocaleString() : "—"}</td>
                  <td className="text-right">
                    {r.status === "success" && !r.deletedFromDrive ? (
                      <button
                        onClick={() => void act(() => downloadBackup(r))}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                      >
                        <Download className="h-3.5 w-3.5" /> Download
                      </button>
                    ) : r.deletedFromDrive ? (
                      <span className="text-xs text-slate-400">pruned</span>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-slate-500">
          Files are AES-256 encrypted. Verify or restore with{" "}
          <code>node scripts/restore-backup.js &lt;file&gt; --verify</code> on the server.
        </p>
      </section>

      {status.connected && (
        <RestoreDeletedData runs={runs} onResult={(ok, text) => setToast({ ok, text })} />
      )}
      {status.connected && <FullRestore event={restoreEvt} />}
    </div>
  );
}
