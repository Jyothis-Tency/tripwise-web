import { useId, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { updateTripFields, type ExtraBataLine, type HistoryTrip } from "../api";

const REASON_SUGGESTIONS = ["Night bata", "Waiting charge", "Holiday bata"];

const fmt = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/**
 * Extra bata lines on a vehicle trip, on top of the vehicle-based bata.
 * Each add / remove saves the whole list.
 */
export function ExtraBataEditor({
  tripId,
  lines = [],
  readOnly,
  onSaved,
}: {
  tripId: string;
  lines?: ExtraBataLine[];
  readOnly?: boolean;
  onSaved?: (updatedTrip: HistoryTrip) => void;
}) {
  const listId = useId();
  const [adding, setAdding] = useState(false);
  const [reason, setReason] = useState(REASON_SUGGESTIONS[0]);
  const [amount, setAmount] = useState("");
  const [saving, setSaving] = useState(false);

  const save = async (next: ExtraBataLine[]) => {
    setSaving(true);
    try {
      const updated = await updateTripFields(tripId, {
        extraBata: next.map((l) => ({ amount: l.amount, reason: l.reason })),
      });
      setAdding(false);
      setAmount("");
      onSaved?.(updated);
    } catch (err) {
      const e = err as { message?: string; response?: { data?: { message?: string } } };
      alert(e.response?.data?.message || e.message || "Failed to save extra bata");
    } finally {
      setSaving(false);
    }
  };

  const add = () => {
    const value = Number(amount);
    if (!reason.trim()) return alert("Enter a reason");
    if (!Number.isFinite(value) || value <= 0) return alert("Enter an amount greater than 0");
    void save([...lines, { amount: value, reason: reason.trim() }]);
  };

  if (readOnly && lines.length === 0) return null;

  const inputClass =
    "min-w-0 rounded-md border border-indigo-300 bg-[var(--bg-elevated)] px-2 py-1 text-sm outline-none focus:ring-2 focus:ring-indigo-200 dark:border-indigo-500/50";

  return (
    <div className="py-1.5 text-sm" onClick={(e) => e.stopPropagation()}>
      <span className="text-slate-500 dark:text-slate-400">Extra bata</span>

      {lines.map((line, i) => (
        <div key={line._id ?? i} className="flex items-center justify-between gap-2 py-0.5">
          <span className="min-w-0 truncate text-slate-700 dark:text-slate-200">{line.reason}</span>
          <span className="flex shrink-0 items-center gap-1.5 font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {fmt(Number(line.amount) || 0)}
            {!readOnly && (
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  if (window.confirm(`Remove extra bata "${line.reason}"?`)) {
                    void save(lines.filter((_, j) => j !== i));
                  }
                }}
                className="rounded p-1 text-slate-400 hover:text-red-600 disabled:opacity-40"
                aria-label={`Remove ${line.reason}`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </span>
        </div>
      ))}

      {readOnly ? null : adding ? (
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <input
            list={listId}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason"
            maxLength={100}
            disabled={saving}
            className={`${inputClass} flex-1 basis-32`}
            aria-label="Extra bata reason"
          />
          <datalist id={listId}>
            {REASON_SUGGESTIONS.map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>
          <input
            autoFocus
            type="number"
            min="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") add();
              if (e.key === "Escape") setAdding(false);
            }}
            placeholder="Amount"
            disabled={saving}
            className={`${inputClass} w-24`}
            aria-label="Extra bata amount"
          />
          <button
            type="button"
            onClick={add}
            disabled={saving}
            className="rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save"}
          </button>
          <button
            type="button"
            onClick={() => setAdding(false)}
            disabled={saving}
            className="text-xs text-slate-500"
          >
            Cancel
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="mt-0.5 flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-300"
        >
          <Plus className="h-3.5 w-3.5" /> Add extra bata
        </button>
      )}
    </div>
  );
}
