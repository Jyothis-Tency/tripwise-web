import { useEffect, useMemo, useState } from "react";
import { DatePicker } from "../../../components/ui/DatePicker";
import { todayIsoInAppTz } from "../../../lib/datePickerUtils";
import {
  apiErrorMessage,
  createAccountEntry,
  updateAccountEntry,
  type AccountOptions,
  type AccountRow,
} from "../api";

const inputCls =
  "w-full px-3 py-2 rounded-xl border border-slate-200 text-sm outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 transition-all dark:border-white/10 dark:bg-white/5 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-indigo-400 dark:focus:ring-indigo-500/30";
const labelCls =
  "block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide dark:text-slate-400";

type Mode = "in" | "out" | "transfer";

interface Props {
  options: AccountOptions | null;
  /** Account names for rows whose account is archived (so editing still shows a name). */
  accountNames: Record<string, string>;
  /** Pass a personal row to edit it. */
  entry?: AccountRow | null;
  /** Account to pre-select for a new entry. */
  defaultAccount?: string;
  onClose: () => void;
  onSaved: () => void;
}

export function EntryModal({ options, accountNames, entry, defaultAccount, onClose, onSaved }: Props) {
  const isEdit = Boolean(entry?.entryId);
  const accounts = useMemo(() => options?.accounts ?? [], [options]);

  // Options for a select: active accounts, plus the entry's own account if it was archived since.
  const selectable = (current: string) => {
    if (!current || accounts.some((a) => a.key === current)) return accounts;
    return [...accounts, { key: current, name: `${accountNames[current] ?? current} (archived)`, type: "other" as const }];
  };

  const firstKey = defaultAccount && accounts.some((a) => a.key === defaultAccount)
    ? defaultAccount
    : accounts.find((a) => a.type === "cash")?.key ?? accounts[0]?.key ?? "cash";
  const otherKey = (not: string) => accounts.find((a) => a.key !== not)?.key ?? not;

  // The type of an existing entry cannot change, so editing locks the mode.
  const [mode, setMode] = useState<Mode>(entry?.direction ?? "out");
  const [amount, setAmount] = useState(entry ? String(entry.amount) : "");
  const [date, setDate] = useState(entry?.dayKey ?? todayIsoInAppTz());
  const [category, setCategory] = useState(
    entry && entry.direction !== "transfer" ? entry.category ?? "other" : "personal_expense",
  );
  const [account, setAccount] = useState<string>(entry?.account ?? firstKey);
  const [toAccount, setToAccount] = useState<string>(entry?.toAccount ?? otherKey(entry?.account ?? firstKey));
  const [notes, setNotes] = useState(entry?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // One key per modal session: a double click / retry cannot create two entries.
  const idempotencyKey = useMemo(
    () =>
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    [],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const isTransfer = mode === "transfer";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d+(\.\d{1,2})?$/.test(amount.trim()) || Number(amount) <= 0) {
      setError("Enter a valid amount (up to 2 decimals)");
      return;
    }
    if (!date) {
      setError("Choose a date");
      return;
    }
    if (!account) {
      setError("Choose an account");
      return;
    }
    if (isTransfer && account === toAccount) {
      setError("Choose two different accounts");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const base = { amount: amount.trim(), date, account, notes: notes.trim() };
      const payload = isTransfer
        ? { ...base, type: "transfer" as const, toAccount }
        : { ...base, type: "entry" as const, direction: mode as "in" | "out", category };
      if (isEdit && entry?.entryId) {
        // type cannot change on update
        const { type: _type, ...rest } = payload;
        void _type;
        await updateAccountEntry(entry.entryId, rest);
      } else {
        await createAccountEntry({ ...payload, idempotencyKey });
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not save entry"));
    } finally {
      setSaving(false);
    }
  };

  const modeBtn = (value: Mode, label: string, active: string) => (
    <button
      type="button"
      disabled={isEdit && mode !== value}
      onClick={() => setMode(value)}
      className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
        mode === value ? active : "text-slate-500 hover:text-slate-700 dark:text-slate-400"
      }`}
    >
      {label}
    </button>
  );

  const accountSelect = (value: string, onChange: (v: string) => void) => (
    <select className={inputCls} value={value} onChange={(e) => onChange(e.target.value)}>
      {selectable(value).map((a) => (
        <option key={a.key} value={a.key}>
          {a.name}
        </option>
      ))}
    </select>
  );

  return (
    <div
      className="fixed inset-0 z-[999] flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-[var(--bg-card)] shadow-2xl dark:border-[#1e2638]">
        <div className="flex items-center justify-between border-b border-slate-100 bg-indigo-50 px-6 py-4 dark:border-white/10 dark:bg-indigo-500/10">
          <div>
            <h3 className="text-base font-bold text-slate-800 dark:text-white">
              {isEdit ? "Edit entry" : "Add personal entry"}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {isTransfer
                ? "Move money between your own accounts (for example, cash deposited in the bank)."
                : "Money that is not part of a trip. Trip money is recorded in Transaction."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white/70 text-slate-400 transition-colors hover:bg-white hover:text-slate-600 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10"
          >
            ✕
          </button>
        </div>

        <form onSubmit={submit} className="space-y-4 px-6 py-5">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400">
              {error}
            </div>
          )}

          <div className="flex gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-white/10 dark:bg-white/5">
            {modeBtn("in", "Money in", "bg-emerald-600 text-white shadow-xs")}
            {modeBtn("out", "Money out", "bg-rose-600 text-white shadow-xs")}
            {modeBtn("transfer", "Transfer", "bg-indigo-600 text-white shadow-xs")}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Amount (₹) *</label>
              <input
                className={inputCls}
                inputMode="decimal"
                placeholder="0"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                autoFocus
              />
            </div>
            <div>
              <label className={labelCls}>Date *</label>
              <DatePicker value={date} onChange={setDate} className={inputCls} />
            </div>
          </div>

          {isTransfer ? (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>From account</label>
                {accountSelect(account, setAccount)}
              </div>
              <div>
                <label className={labelCls}>To account</label>
                {accountSelect(toAccount, setToAccount)}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Category</label>
                <select
                  className={inputCls}
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  {(options?.categories ?? []).map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                  {/* an adjustment entry keeps its system category */}
                  {category === "adjustment" && (
                    <option value="adjustment">Balance adjustment</option>
                  )}
                </select>
              </div>
              <div>
                <label className={labelCls}>Account</label>
                {accountSelect(account, setAccount)}
              </div>
            </div>
          )}

          <div>
            <label className={labelCls}>Notes</label>
            <textarea
              className={`${inputCls} resize-none`}
              rows={2}
              maxLength={500}
              placeholder="Optional notes…"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-slate-200 bg-white py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-60 dark:bg-indigo-500 dark:hover:bg-indigo-400"
            >
              {saving ? "Saving…" : isEdit ? "Save changes" : isTransfer ? "Record transfer" : "Add entry"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
