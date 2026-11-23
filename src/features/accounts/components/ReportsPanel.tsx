import { useEffect, useState } from "react";
import {
  apiErrorMessage,
  fetchAccountReport,
  fmtINR,
  type AccountQuery,
  type AccountReport,
} from "../api";

function monthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-IN", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function Bar({ value, max, tone }: { value: number; max: number; tone: "in" | "out" }) {
  const pct = max > 0 ? Math.max(2, Math.round((value / max) * 100)) : 0;
  return (
    <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-white/5" aria-hidden="true">
      <div
        className={`h-2 rounded-full ${tone === "in" ? "bg-emerald-500" : "bg-rose-500"}`}
        style={{ width: `${value > 0 ? pct : 0}%` }}
      />
    </div>
  );
}

function CategoryList({
  title,
  tone,
  items,
}: {
  title: string;
  tone: "in" | "out";
  items: { key: string; label: string; source: string; amount: number; count: number }[];
}) {
  const max = Math.max(0, ...items.map((i) => i.amount));
  const total = items.reduce((s, i) => s + i.amount, 0);
  return (
    <div className="rounded-2xl border border-slate-200 bg-[var(--bg-card)] p-4 dark:border-[#1e2638]">
      <div className="flex items-baseline justify-between">
        <h3 className="text-sm font-bold text-slate-800 dark:text-white">{title}</h3>
        <span
          className={`text-sm font-bold ${
            tone === "in" ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
          }`}
        >
          {fmtINR(total)}
        </span>
      </div>
      {items.length === 0 ? (
        <p className="py-6 text-center text-xs text-slate-400 dark:text-slate-500">Nothing in this period</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {items.map((i) => (
            <li key={i.key}>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate font-medium text-slate-700 dark:text-slate-200">{i.label}</span>
                  <span
                    className={`shrink-0 rounded px-1 py-px text-[9px] font-bold uppercase ${
                      i.source === "trip"
                        ? "bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300"
                        : "bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300"
                    }`}
                  >
                    {i.source}
                  </span>
                </span>
                <span className="shrink-0 tabular-nums text-slate-600 dark:text-slate-300">
                  {fmtINR(i.amount)}
                  <span className="ml-1 text-slate-400">
                    · {total > 0 ? Math.round((i.amount / total) * 100) : 0}%
                  </span>
                </span>
              </div>
              <div className="mt-1">
                <Bar value={i.amount} max={max} tone={tone} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ReportsPanel({ query, refreshKey }: { query: AccountQuery; refreshKey: number }) {
  const { from, to, kind, account, search } = query;
  // The result remembers which request produced it, so "loading" is derived (no setState in the effect)
  // and the previous report stays visible, dimmed, while a new one loads.
  const requestKey = JSON.stringify({ from, to, kind, account, search, refreshKey });
  const [result, setResult] = useState<{
    key: string;
    report: AccountReport | null;
    error: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchAccountReport({ from, to, kind, account, search })
      .then((report) => !cancelled && setResult({ key: requestKey, report, error: "" }))
      .catch(
        (e) =>
          !cancelled &&
          setResult((prev) => ({
            key: requestKey,
            report: prev?.report ?? null,
            error: apiErrorMessage(e, "Could not load the report"),
          })),
      );
    return () => {
      cancelled = true;
    };
  }, [requestKey, from, to, kind, account, search]);

  const report = result?.report ?? null;
  const loading = !result || result.key !== requestKey;
  const error = result && result.key === requestKey ? result.error : "";

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400">
        {error}
      </div>
    );
  }
  if (loading && !report) {
    return <div className="h-64 animate-pulse rounded-2xl bg-slate-100 dark:bg-white/5" />;
  }
  if (!report) return null;

  const incomeItems = report.byCategory
    .filter((c) => c.in > 0)
    .map((c) => ({ key: c.key, label: c.label, source: c.source, amount: c.in, count: c.count }))
    .sort((a, b) => b.amount - a.amount);
  const expenseItems = report.byCategory
    .filter((c) => c.out > 0)
    .map((c) => ({ key: c.key, label: c.label, source: c.source, amount: c.out, count: c.count }))
    .sort((a, b) => b.amount - a.amount);

  const maxMonth = Math.max(0, ...report.monthly.map((m) => Math.max(m.totalIn, m.totalOut)));

  return (
    <div className={`space-y-4 ${loading ? "opacity-60" : ""}`}>
      <div className="grid gap-4 md:grid-cols-2">
        <CategoryList title="Where money came from" tone="in" items={incomeItems} />
        <CategoryList title="Where money went" tone="out" items={expenseItems} />
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-[var(--bg-card)] dark:border-[#1e2638]">
        <div className="border-b border-slate-100 px-4 py-3 dark:border-white/10">
          <h3 className="text-sm font-bold text-slate-800 dark:text-white">Month by month</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] uppercase tracking-wide text-slate-500 dark:border-white/10 dark:text-slate-400">
                <th className="px-4 py-3 font-semibold">Month</th>
                <th className="w-1/3 px-4 py-3 font-semibold">In vs out</th>
                <th className="px-4 py-3 text-right font-semibold">Money in</th>
                <th className="px-4 py-3 text-right font-semibold">Money out</th>
                <th className="px-4 py-3 text-right font-semibold">Net</th>
                <th className="px-4 py-3 text-right font-semibold">Closing balance</th>
              </tr>
            </thead>
            <tbody>
              {report.monthly.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-400 dark:text-slate-500">
                    No transactions in this period
                  </td>
                </tr>
              ) : (
                [...report.monthly].reverse().map((m) => (
                  <tr key={m.month} className="border-b border-slate-50 last:border-0 dark:border-white/5">
                    <td className="whitespace-nowrap px-4 py-3 font-semibold text-slate-700 dark:text-slate-200">
                      {monthLabel(m.month)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="space-y-1">
                        <Bar value={m.totalIn} max={maxMonth} tone="in" />
                        <Bar value={m.totalOut} max={maxMonth} tone="out" />
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                      {fmtINR(m.totalIn)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-rose-600 dark:text-rose-400">
                      {fmtINR(m.totalOut)}
                    </td>
                    <td
                      className={`whitespace-nowrap px-4 py-3 text-right font-semibold ${
                        m.net < 0 ? "text-rose-600 dark:text-rose-400" : "text-slate-800 dark:text-slate-100"
                      }`}
                    >
                      {fmtINR(m.net)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-slate-800 dark:text-slate-100">
                      {fmtINR(m.closingBalance)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
