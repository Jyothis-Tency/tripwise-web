import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, History, Loader2, Search } from "lucide-react";
import { fetchAdminOwners, type AdminOwner } from "../api";
import {
  applyRestore,
  fetchRestoreCollections,
  previewRestore,
  type BackupRun,
  type RestorePreview,
} from "../backupApi";
import { collectionLabel } from "../restoreLabels";

const label = collectionLabel;
const errMsg = (e: unknown) =>
  (e as { response?: { data?: { message?: string } } })?.response?.data?.message ||
  (e as Error)?.message ||
  "Something went wrong";
const fmt = (s: string) => new Date(s).toLocaleString("en-IN");

const input =
  "w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm text-slate-800 dark:border-slate-600 dark:text-slate-100";
const opt = "text-slate-900";
const lbl = "mb-1 block text-xs font-semibold text-slate-500";

export function RestoreDeletedData({
  runs,
  onResult,
}: {
  runs: BackupRun[];
  onResult: (ok: boolean, text: string) => void;
}) {
  const available = useMemo(
    () => runs.filter((r) => r.status === "success" && !r.deletedFromDrive),
    [runs],
  );
  const [collections, setCollections] = useState<string[]>([]);
  const [owners, setOwners] = useState<AdminOwner[]>([]);
  const [runId, setRunId] = useState("");
  const [collection, setCollection] = useState("trips");
  const [ownerId, setOwnerId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<RestorePreview | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchRestoreCollections().then(setCollections).catch(() => undefined);
    void fetchAdminOwners({ limit: 100 })
      .then((r) => setOwners(r.owners))
      .catch(() => undefined);
  }, []);

  const effectiveRunId = runId || available[0]?._id || "";

  const find = async () => {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const r = await previewRestore(effectiveRunId, {
        collection,
        ownerId: ownerId || undefined,
        from: from || undefined,
        to: to || undefined,
      });
      setResult(r);
      setSelected(new Set(r.records.filter((x) => x.warnings.length === 0).map((x) => x._id)));
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const restore = async () => {
    if (selected.size === 0) return;
    if (
      !window.confirm(
        `Restore ${selected.size} ${label(collection)} record(s) from the backup of ${fmt(result!.backupDate)}?\n\nExisting records are never overwritten.`,
      )
    )
      return;
    setBusy(true);
    setError(null);
    try {
      const r = await applyRestore(effectiveRunId, { collection, ids: [...selected] });
      onResult(true, `Restored ${r.inserted} record(s)${r.skippedExisting ? ` (${r.skippedExisting} already existed)` : ""}.`);
      await find();
    } catch (e) {
      setError(errMsg(e));
      setBusy(false);
    }
  };

  const toggle = (id: string) =>
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const allSelected = result && result.records.length > 0 && selected.size === result.records.length;

  return (
    <section className="rounded-xl border border-slate-200 bg-[var(--bg-card)] p-5 dark:border-[#1e2638]">
      <div className="mb-1 flex items-center gap-2">
        <History className="h-5 w-5 text-indigo-500" />
        <p className="font-bold text-slate-900 dark:text-white">Restore deleted data</p>
      </div>
      <p className="mb-4 text-sm text-slate-500 dark:text-slate-400">
        Accidentally deleted something? Search a backup for records that are no longer in the live database and bring
        back only the ones you choose. Existing records are never changed.
      </p>

      {available.length === 0 ? (
        <p className="text-sm text-slate-500">No backups available yet.</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className={lbl}>Backup to search</label>
              <select value={effectiveRunId} onChange={(e) => setRunId(e.target.value)} className={input}>
                {available.map((r) => (
                  <option key={r._id} value={r._id} className={opt}>
                    {fmt(r.startedAt)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={lbl}>What was deleted</label>
              <select value={collection} onChange={(e) => setCollection(e.target.value)} className={input}>
                {(collections.length ? collections : ["trips"]).map((c) => (
                  <option key={c} value={c} className={opt}>
                    {label(c)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={lbl}>Owner (optional)</label>
              <select value={ownerId} onChange={(e) => setOwnerId(e.target.value)} className={input}>
                <option value="" className={opt}>All owners</option>
                {owners.map((o) => (
                  <option key={o._id} value={o._id} className={opt}>
                    {o.company || o.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={lbl}>Created from (optional)</label>
              <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={input} />
            </div>
            <div>
              <label className={lbl}>Created until (optional)</label>
              <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={input} />
            </div>
            <div className="flex items-end">
              <button
                onClick={() => void find()}
                disabled={busy || !effectiveRunId}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                Find deleted records
              </button>
            </div>
          </div>

          {error && <p className="mt-3 text-sm font-medium text-rose-600">{error}</p>}

          {result && (
            <div className="mt-4 space-y-3">
              <p className="text-sm text-slate-700 dark:text-slate-200">
                Searched the backup of <b>{fmt(result.backupDate)}</b>: {result.inBackup.toLocaleString()} matching
                record(s), {result.alreadyPresent.toLocaleString()} still in the database,{" "}
                <b>{result.missingTotal.toLocaleString()} missing</b>.
              </p>
              {result.truncated && (
                <p className="text-xs text-amber-600">
                  Showing the first {result.records.length}. Narrow by owner or date to see the rest.
                </p>
              )}
              {result.records.length === 0 ? (
                <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                  Nothing missing — everything in this backup still exists. If you deleted it after this backup was
                  taken, pick an earlier or later backup. Records created and deleted between two backups can't be
                  recovered.
                </p>
              ) : (
                <>
                  <div className="max-h-96 overflow-auto rounded-lg border border-slate-200 dark:border-[#1e2638]">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-slate-50 text-slate-500 dark:bg-[#161c2b]">
                        <tr>
                          <th className="w-8 p-2">
                            <input
                              type="checkbox"
                              checked={Boolean(allSelected)}
                              onChange={() =>
                                setSelected(allSelected ? new Set() : new Set(result.records.map((r) => r._id)))
                              }
                              className="accent-indigo-600"
                            />
                          </th>
                          <th className="p-2">Record</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-[#1e2638]">
                        {result.records.map((r) => (
                          <tr key={r._id} className="align-top text-slate-700 dark:text-slate-200">
                            <td className="p-2">
                              <input
                                type="checkbox"
                                checked={selected.has(r._id)}
                                onChange={() => toggle(r._id)}
                                className="accent-indigo-600"
                              />
                            </td>
                            <td className="p-2">
                              <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                                {Object.entries(r.fields).map(([k, v]) => (
                                  <span key={k}>
                                    <span className="text-slate-400">{k}:</span> {String(v)}
                                  </span>
                                ))}
                              </div>
                              {r.warnings.length > 0 && (
                                <p className="mt-1 inline-flex items-center gap-1 text-amber-600">
                                  <AlertTriangle className="h-3.5 w-3.5" />
                                  {r.warnings.join(", ")} — restore it first, or this record will point at nothing.
                                </p>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <button
                    onClick={() => void restore()}
                    disabled={busy || selected.size === 0}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                    Restore {selected.size} selected
                  </button>
                </>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
