import { useEffect, useState } from "react";
import {
  apiErrorMessage,
  checkAccountBalance,
  fmtINR,
  type AccountInfo,
  type BalanceCheckResult,
} from "../api";

const inputCls =
  "w-full px-3 py-2 rounded-xl border border-slate-200 text-sm outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 transition-all dark:border-white/10 dark:bg-white/5 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-indigo-400 dark:focus:ring-indigo-500/30";
const labelCls =
  "block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide dark:text-slate-400";

interface Props {
  /** Active accounts with their current balance. */
  accounts: AccountInfo[];
  initialAccount?: string;
  onClose: () => void;
  /** Called after an adjustment entry was recorded, so the page reloads. */
  onAdjusted: () => void;
}

/**
 * Reconciliation: compare what Accounts says an account holds with the real
 * amount (cash in hand, bank statement) and optionally record the difference.
 */
export function BalanceCheckModal({
  accounts,
  initialAccount,
  onClose,
  onAdjusted,
}: Props) {
  const [account, setAccount] = useState<string>(
    accounts.some((a) => a.key === initialAccount) ? (initialAccount as string) : accounts[0]?.key ?? "",
  );
  const current = accounts.find((a) => a.key === account);
  const [actual, setActual] = useState("");
  const [result, setResult] = useState<BalanceCheckResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const run = async (adjust: boolean) => {
    if (!/^-?\d+(\.\d{1,2})?$/.test(actual.trim())) {
      setError("Enter the real balance (up to 2 decimals)");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await checkAccountBalance({
        account,
        actualBalance: actual.trim(),
        adjust,
        notes: adjust ? "Balance check adjustment" : undefined,
      });
      setResult(res);
      if (res.adjusted) onAdjusted();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not check balance"));
    } finally {
      setBusy(false);
    }
  };

  const diffCls =
    result && !result.matched
      ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
      : "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200";

  return (
    <div
      className="fixed inset-0 z-[999] flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-[var(--bg-card)] shadow-2xl dark:border-[#1e2638]">
        <div className="flex items-center justify-between border-b border-slate-100 bg-indigo-50 px-6 py-4 dark:border-white/10 dark:bg-indigo-500/10">
          <div>
            <h3 className="text-base font-bold text-slate-800 dark:text-white">Check balance</h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Compare Accounts with the cash in hand or your bank statement.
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

        <div className="space-y-4 px-6 py-5">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400">
              {error}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Account</label>
              <select
                className={inputCls}
                value={account}
                onChange={(e) => {
                  setAccount(e.target.value);
                  setResult(null);
                }}
              >
                {accounts.map((a) => (
                  <option key={a.key} value={a.key}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Real balance (₹)</label>
              <input
                className={inputCls}
                inputMode="decimal"
                placeholder="0"
                value={actual}
                onChange={(e) => {
                  setActual(e.target.value);
                  setResult(null);
                }}
                autoFocus
              />
            </div>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            Accounts currently shows <strong>{fmtINR(current?.balance ?? 0)}</strong> in{" "}
            {current?.name}.
          </p>

          {result && (
            <div className={`rounded-xl border px-3 py-2.5 text-sm ${diffCls}`}>
              {result.matched ? (
                <p className="font-semibold">Matches. {result.accountName} is correct.</p>
              ) : (
                <>
                  <p className="font-semibold">
                    {result.adjusted
                      ? `Adjustment of ${fmtINR(Math.abs(result.difference))} recorded.`
                      : `Difference of ${fmtINR(Math.abs(result.difference))}.`}
                  </p>
                  <p className="mt-0.5 text-xs">
                    Accounts said {fmtINR(result.expected)}, you have {fmtINR(result.actual)}
                    {result.adjusted
                      ? ". The balance now matches."
                      : result.difference > 0
                        ? ": you have more than recorded."
                        : ": you have less than recorded."}
                  </p>
                </>
              )}
            </div>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-slate-200 bg-white py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10"
            >
              Close
            </button>
            {result && !result.matched && !result.adjusted ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void run(true)}
                className="flex-1 rounded-xl bg-amber-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-amber-700 disabled:opacity-60"
              >
                {busy ? "Saving…" : "Record adjustment"}
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => void run(false)}
                className="flex-1 rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-60 dark:bg-indigo-500 dark:hover:bg-indigo-400"
              >
                {busy ? "Checking…" : "Check"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
