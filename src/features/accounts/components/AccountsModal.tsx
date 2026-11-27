import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { DatePicker } from "../../../components/ui/DatePicker";
import { todayIsoInAppTz } from "../../../lib/datePickerUtils";
import {
  apiErrorMessage,
  fetchAccountConfig,
  saveAccountConfig,
  type AccountType,
} from "../api";

const inputCls =
  "w-full px-3 py-2 rounded-xl border border-slate-200 text-sm outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 transition-all disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-indigo-400 dark:focus:ring-indigo-500/30";
const labelCls =
  "block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide dark:text-slate-400";

/** Common Indian banks, offered as suggestions when naming a bank account (any name can be typed). */
const BANK_SUGGESTIONS = [
  "State Bank of India",
  "Co-operative Bank",
  "HDFC Bank",
  "ICICI Bank",
  "Axis Bank",
  "Punjab National Bank",
  "Bank of Baroda",
  "Canara Bank",
  "Union Bank of India",
  "Bank of India",
  "Indian Bank",
  "Kotak Mahindra Bank",
  "IDFC FIRST Bank",
  "Federal Bank",
  "South Indian Bank",
  "Karnataka Bank",
  "Kerala Gramin Bank",
  "Yes Bank",
  "IndusInd Bank",
  "Central Bank of India",
  "Indian Overseas Bank",
  "UCO Bank",
];

type Row = {
  /** Existing accounts keep their key; new rows have none. */
  key?: string;
  /** Stable React key for rows that do not have a server key yet. */
  uid: string;
  name: string;
  type: AccountType;
  openingBalance: string;
  archived: boolean;
};

interface Props {
  onClose: () => void;
  onSaved: () => void;
}

let uidSeq = 0;
const nextUid = () => `new-${++uidSeq}`;

export function AccountsModal({ onClose, onSaved }: Props) {
  const [loaded, setLoaded] = useState(false);
  const [configured, setConfigured] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [primaryBank, setPrimaryBank] = useState<string | null>(null);
  const [date, setDate] = useState(todayIsoInAppTz());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetchAccountConfig()
      .then((cfg) => {
        if (cancelled) return;
        setConfigured(cfg.configured);
        setRows(
          cfg.accounts.map((a) => ({
            key: a.key,
            uid: a.key,
            name: a.name,
            type: a.type,
            openingBalance: cfg.configured || a.openingBalance ? String(a.openingBalance) : "",
            archived: a.archived,
          })),
        );
        setPrimaryBank(cfg.defaultBankKey);
        if (cfg.openingDate) setDate(cfg.openingDate);
        setLoaded(true);
      })
      .catch((e) => !cancelled && setError(apiErrorMessage(e, "Could not load accounts")));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const update = (uid: string, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r) => (r.uid === uid ? { ...r, ...patch } : r)));

  const addAccount = () =>
    setRows((rs) => [
      ...rs,
      { uid: nextUid(), name: "", type: "bank", openingBalance: "", archived: false },
    ]);

  const removeNew = (uid: string) => setRows((rs) => rs.filter((r) => r.uid !== uid));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const names = new Set<string>();
    for (const r of rows) {
      const name = r.name.trim();
      if (!name) return setError("Every account needs a name");
      if (names.has(name.toLowerCase())) return setError(`Two accounts are named "${name}"`);
      names.add(name.toLowerCase());
      const v = r.openingBalance.trim();
      if (v !== "" && !/^-?\d+(\.\d{1,2})?$/.test(v)) {
        return setError(`${name}: enter a valid opening balance (up to 2 decimals)`);
      }
    }
    if (!date) return setError("Choose a start date");

    // The primary bank must be an active bank account (a new account has no key yet, so it is
    // matched by its row).
    const primaryRow = rows.find((r) => r.key === primaryBank);
    const primaryOk = primaryRow && primaryRow.type === "bank" && !primaryRow.archived;

    setSaving(true);
    setError("");
    try {
      await saveAccountConfig({
        openingDate: date,
        defaultBankKey: primaryOk ? primaryBank : null,
        accounts: rows.map((r) => ({
          key: r.key,
          name: r.name.trim(),
          type: r.type,
          openingBalance: r.openingBalance.trim() || "0",
          archived: r.archived,
        })),
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not save accounts"));
    } finally {
      setSaving(false);
    }
  };

  const isFixed = (r: Row) => r.type === "cash" || r.type === "upi";
  const activeBanks =rows.filter((r) => r.type === "bank" && !r.archived && r.key);

  return (
    <div
      className="fixed inset-0 z-[999] flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-[var(--bg-card)] shadow-2xl dark:border-[#1e2638]">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-100 bg-indigo-50 px-6 py-4 dark:border-white/10 dark:bg-indigo-500/10">
          <div>
            <h3 className="text-base font-bold text-slate-800 dark:text-white">Accounts &amp; opening balances</h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Enter your cash and UPI balances, and add each bank account you use.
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

        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Enter what each account held on the start date. Accounts counts from that day onward;
              trip payments and entries before it are ignored. Trip payments made by bank transfer,
              cheque or online go to the bank marked <strong>Receives trip bank payments</strong>.
            </p>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400">
                {error}
              </div>
            )}

            {!loaded && !error ? (
              <div className="h-40 animate-pulse rounded-xl bg-slate-100 dark:bg-white/5" />
            ) : (
              <>
                <div className="max-w-[12rem]">
                  <label className={labelCls}>Start date *</label>
                  <DatePicker value={date} onChange={setDate} className={inputCls} />
                </div>

                <datalist id="bank-name-suggestions">
                  {BANK_SUGGESTIONS.map((b) => (
                    <option key={b} value={b} />
                  ))}
                </datalist>

                {/* Cash and UPI are one account each: only their opening balance is entered. */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {rows.filter(isFixed).map((r) => (
                    <div key={r.uid}>
                      <label className={labelCls}>
                        {r.type === "upi" ? "UPI" : "Cash in hand"} opening (₹)
                      </label>
                      <input
                        className={inputCls}
                        inputMode="decimal"
                        placeholder="0"
                        value={r.openingBalance}
                        onChange={(e) => update(r.uid, { openingBalance: e.target.value })}
                      />
                    </div>
                  ))}
                </div>

                <h4 className={`${labelCls} mb-0 pt-1`}>Bank accounts</h4>
                <div className="space-y-3">
                  {rows.filter((r) => !isFixed(r)).map((r) => {
                    const isExisting = Boolean(r.key);
                    const canBePrimary = r.type === "bank" && !r.archived && isExisting;
                    return (
                      <div
                        key={r.uid}
                        className={`rounded-xl border p-3 ${
                          r.archived
                            ? "border-slate-200 bg-slate-50 opacity-70 dark:border-white/10 dark:bg-white/[0.02]"
                            : "border-slate-200 dark:border-white/10"
                        }`}
                      >
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_10rem]">
                          <div>
                            <label className={labelCls}>Name</label>
                            <input
                              className={inputCls}
                              value={r.name}
                              maxLength={40}
                              list={r.type === "bank" ? "bank-name-suggestions" : undefined}
                              placeholder={
                                r.type === "bank"
                                  ? "e.g. State Bank of India"
                                  : r.type === "upi"
                                    ? "e.g. Google Pay"
                                    : "Account name"
                              }
                              onChange={(e) => update(r.uid, { name: e.target.value })}
                            />
                          </div>
                          <div>
                            <label className={labelCls}>Opening (₹)</label>
                            <input
                              className={inputCls}
                              inputMode="decimal"
                              placeholder="0"
                              value={r.openingBalance}
                              onChange={(e) => update(r.uid, { openingBalance: e.target.value })}
                            />
                          </div>
                        </div>

                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                          {canBePrimary && activeBanks.length > 1 ? (
                            <label className="flex cursor-pointer items-center gap-1.5 text-slate-600 dark:text-slate-300">
                              <input
                                type="radio"
                                name="primary-bank"
                                checked={primaryBank === r.key}
                                onChange={() => setPrimaryBank(r.key ?? null)}
                              />
                              Receives trip bank payments
                            </label>
                          ) : canBePrimary && primaryBank === r.key ? (
                            <span className="font-medium text-indigo-600 dark:text-indigo-300">
                              Receives trip bank payments
                            </span>
                          ) : (
                            <span />
                          )}

                          {isExisting ? (
                            <button
                              type="button"
                              onClick={() => update(r.uid, { archived: !r.archived })}
                              className="font-medium text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                            >
                              {r.archived ? "Restore" : "Archive"}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => removeNew(r.uid)}
                              className="font-medium text-rose-600 hover:text-rose-700"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={addAccount}
                  className="flex items-center gap-1.5 rounded-xl border border-dashed border-slate-300 px-3 py-2 text-sm font-medium text-slate-600 hover:border-indigo-400 hover:text-indigo-600 dark:border-white/20 dark:text-slate-300"
                >
                  <Plus className="h-4 w-4" />
                  Add bank account
                </button>
                <p className="text-[11px] text-slate-400 dark:text-slate-500">
                  Accounts cannot be deleted. Archive one once it is empty; its history stays in the
                  statement. To make a newly added bank your primary bank, save first, then reopen this.
                  {configured ? "" : " You have not saved these yet."}
                </p>
              </>
            )}
          </div>

          <div className="flex shrink-0 gap-2 border-t border-slate-100 px-6 py-4 dark:border-white/10">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-slate-200 bg-white py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !loaded}
              className="flex-1 rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-60 dark:bg-indigo-500 dark:hover:bg-indigo-400"
            >
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
