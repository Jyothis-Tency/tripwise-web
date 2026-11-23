import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  CalendarDays,
  ChevronDown,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Landmark,
  Pencil,
  Plus,
  RefreshCw,
  Scale,
  Search,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import {
  accountName,
  apiErrorMessage,
  deleteAccountEntry,
  fetchAccountExport,
  fetchAccountOptions,
  fetchAccountStatement,
  fmtINR,
  type AccountDirectionFilter,
  type AccountFilter,
  type AccountKindFilter,
  type AccountOptions,
  type AccountQuery,
  type AccountRow,
  type AccountStatement,
} from "../api";
import { EntryModal } from "../components/EntryModal";
import { AccountsModal } from "../components/AccountsModal";
import { BalanceCheckModal } from "../components/BalanceCheckModal";
import { ReportsPanel } from "../components/ReportsPanel";
import { downloadAccountsCsv, downloadAccountsPdf } from "../accountsExport";
import {
  currentMonthValue,
  dateFilterToRange,
  fmtDate,
  type ExpensesDateFilter,
} from "../../expenses/tripDates";

const PAGE_SIZE = 50;

const METHOD_LABELS: Record<string, string> = {
  cash: "Cash",
  bank_transfer: "Bank transfer",
  bank: "Bank",
  cheque: "Cheque",
  online: "Online",
  upi: "UPI",
  other: "Other",
};

const inputCls =
  "min-w-0 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 outline-none focus:border-indigo-400 focus:ring-1 focus:ring-indigo-400 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:[color-scheme:dark]";

const secondaryBtn =
  "flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10";

function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: ReadonlyArray<readonly [T, string]>;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs dark:border-white/10 dark:bg-white/5"
    >
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          role="tab"
          aria-selected={value === v}
          onClick={() => onChange(v)}
          className={`rounded-md px-3 py-1 font-semibold transition ${
            value === v
              ? "bg-white text-indigo-700 shadow-2xs dark:bg-indigo-600 dark:text-white"
              : "text-slate-500 hover:text-slate-700 dark:text-slate-400"
          }`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  children: React.ReactNode;
}) {
  return (
    <select
      aria-label={label}
      title={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`${inputCls} cursor-pointer py-2 pr-7 font-medium`}
    >
      {children}
    </select>
  );
}

function StatCard({
  title,
  value,
  tone,
  hint,
}: {
  title: string;
  value: number;
  tone: "in" | "out";
  hint: string;
}) {
  const Icon = tone === "in" ? ArrowDownLeft : ArrowUpRight;
  const toneCls =
    tone === "in"
      ? "text-emerald-600 dark:text-emerald-400"
      : "text-rose-600 dark:text-rose-400";
  const iconBg =
    tone === "in"
      ? "bg-emerald-50 dark:bg-emerald-500/10"
      : "bg-rose-50 dark:bg-rose-500/10";
  return (
    <div className="rounded-2xl border border-slate-200 bg-[var(--bg-card)] p-4 dark:border-[#1e2638]">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          {title}
        </p>
        <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${iconBg} ${toneCls}`}>
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <p className={`mt-2 text-xl font-extrabold ${toneCls}`}>{fmtINR(value)}</p>
      <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">{hint}</p>
    </div>
  );
}

function SourceBadge({ row }: { row: AccountRow }) {
  if (row.direction === "transfer") {
    return (
      <span className="rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300">
        Transfer
      </span>
    );
  }
  return row.source === "trip" ? (
    <span className="rounded-md bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-sky-700 dark:bg-sky-500/10 dark:text-sky-300">
      Trip
    </span>
  ) : (
    <span className="rounded-md bg-violet-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-violet-700 dark:bg-violet-500/10 dark:text-violet-300">
      Personal
    </span>
  );
}

function tripLink(row: AccountRow): string {
  const id = row.refs.partyId || row.refs.agencyId || row.refs.driverId;
  return id ? `/transaction-history?partyId=${id}` : "/transaction-history";
}

/** Which statement columns a row's amount appears in. A transfer only counts for the account being viewed. */
function amountColumns(r: AccountRow, account: AccountFilter) {
  if (r.direction === "in") return { inAmt: r.amount, outAmt: 0, transfer: false };
  if (r.direction === "out") return { inAmt: 0, outAmt: r.amount, transfer: false };
  if (account !== "all" && r.toAccount === account) return { inAmt: r.amount, outAmt: 0, transfer: true };
  if (account !== "all" && r.account === account) return { inAmt: 0, outAmt: r.amount, transfer: true };
  return { inAmt: 0, outAmt: 0, transfer: true };
}

export function AccountsPage() {
  const [view, setView] = useState<"statement" | "reports">("statement");
  const [kind, setKind] = useState<AccountKindFilter>("all");
  const [direction, setDirection] = useState<AccountDirectionFilter>("all");
  const [accountSel, setAccount] = useState<AccountFilter>("all");
  const [dateFilter, setDateFilter] = useState<ExpensesDateFilter>({ kind: "all" });
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);

  const [data, setData] = useState<AccountStatement | null>(null);
  const [options, setOptions] = useState<AccountOptions | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reportRefresh, setReportRefresh] = useState(0);

  // The chosen account, unless it has since been archived and emptied (then fall back to all).
  const account: AccountFilter = useMemo(() => {
    if (accountSel === "all" || !data) return accountSel;
    const a = data.accounts.find((x) => x.key === accountSel);
    return a && (!a.archived || Math.abs(a.balance ?? 0) >= 0.01) ? accountSel : "all";
  }, [accountSel, data]);

  const [entryModal, setEntryModal] = useState<{ open: boolean; row: AccountRow | null }>({
    open: false,
    row: null,
  });
  const [showAccounts, setShowAccounts] = useState(false);
  const [showCheck, setShowCheck] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AccountRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const exportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  // Any filter change returns to the first page.
  useEffect(() => {
    setPage(1);
  }, [kind, direction, account, dateFilter, debouncedSearch]);

  // Close the export menu on outside click
  useEffect(() => {
    if (!exportOpen) return;
    const onDown = (e: MouseEvent) => {
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) setExportOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [exportOpen]);

  const range = useMemo(() => dateFilterToRange(dateFilter), [dateFilter]);

  /** Filters shared by the statement, the report and the exports. */
  const filters: AccountQuery = useMemo(
    () => ({
      from: range.startDate,
      to: range.endDate,
      kind,
      direction,
      account,
      search: debouncedSearch || undefined,
    }),
    [range, kind, direction, account, debouncedSearch],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await fetchAccountStatement({ ...filters, page, limit: PAGE_SIZE }));
    } catch (err) {
      setError(apiErrorMessage(err, "Could not load accounts"));
    } finally {
      setLoading(false);
    }
  }, [filters, page]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    fetchAccountOptions()
      .then(setOptions)
      .catch(() => setOptions(null));
  }, []);

  const reloadAll = useCallback(() => {
    void load();
    setReportRefresh((n) => n + 1);
  }, [load]);

  const confirmDelete = async () => {
    if (!deleteTarget?.entryId) return;
    setDeleting(true);
    try {
      await deleteAccountEntry(deleteTarget.entryId);
      setDeleteTarget(null);
      reloadAll();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not delete entry"));
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const periodLabel = useMemo(() => {
    if (dateFilter.kind === "month") {
      const [y, m] = dateFilter.month.split("-").map(Number);
      return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-IN", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      });
    }
    if (dateFilter.kind === "custom") {
      return `${dateFilter.from ? fmtDate(dateFilter.from) : "Beginning"} to ${
        dateFilter.to ? fmtDate(dateFilter.to) : "today"
      }`;
    }
    return "All dates";
  }, [dateFilter]);

  const accountNameOf = useCallback((key: string) => accountName(data?.accounts, key), [data?.accounts]);

  const filterLabel = useMemo(() => {
    const parts = [
      kind === "all" ? "All sources" : kind === "trip" ? "Trip only" : "Personal only",
      account === "all" ? "All accounts" : accountNameOf(account),
    ];
    if (direction !== "all") parts.push(direction === "in" ? "Money in" : direction === "out" ? "Money out" : "Transfers");
    if (debouncedSearch) parts.push(`Search "${debouncedSearch}"`);
    return parts.join(", ");
  }, [kind, account, direction, debouncedSearch, accountNameOf]);

  const runExport = async (format: "csv" | "pdf") => {
    setExportOpen(false);
    setExporting(true);
    setError("");
    try {
      const full = await fetchAccountExport(filters);
      if (format === "csv") downloadAccountsCsv(full);
      else downloadAccountsPdf(full, { periodLabel, filterLabel });
    } catch (err) {
      setError(apiErrorMessage(err, "Could not export the statement"));
    } finally {
      setExporting(false);
    }
  };

  const periodActive =
    dateFilter.kind !== "all" || kind !== "all" || direction !== "all" || account !== "all" || Boolean(debouncedSearch);
  const periodHint = periodActive ? "In the current filter" : "All time";
  const viewingAccount = account !== "all" ? account : null;
  // Accounts shown as balance tiles / filter options: active ones, plus archived ones that still hold money.
  const visibleAccounts = (data?.accounts ?? []).filter((a) => !a.archived || Math.abs(a.balance ?? 0) >= 0.01);
  const activeAccounts = (data?.accounts ?? []).filter((a) => !a.archived);
  const accountNames = Object.fromEntries((data?.accounts ?? []).map((a) => [a.key, a.name]));
  const headlineBalance = viewingAccount ? data?.accountBalances[viewingAccount] ?? 0 : data?.currentBalance ?? 0;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 p-4 sm:p-6">
      {/* Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-[#eef0ff]">
            Accounts
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-[#8d94b8]">
            Your cash book: trip money (read-only) and your personal credits and debits
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={reloadAll}
            disabled={loading}
            className="rounded-xl border border-slate-200 p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50 dark:border-white/10 dark:text-slate-400 dark:hover:bg-white/10"
            title="Refresh"
            aria-label="Refresh"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>

          <div className="relative" ref={exportRef}>
            <button
              type="button"
              onClick={() => setExportOpen((o) => !o)}
              disabled={exporting || !data}
              className={secondaryBtn}
              aria-haspopup="menu"
              aria-expanded={exportOpen}
            >
              <Download className="h-4 w-4" />
              {exporting ? "Exporting…" : "Export"}
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
            {exportOpen && (
              <div
                role="menu"
                className="absolute right-0 z-20 mt-1 w-44 overflow-hidden rounded-xl border border-slate-200 bg-[var(--bg-card)] shadow-lg dark:border-[#1e2638]"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void runExport("csv")}
                  className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-white/5"
                >
                  <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                  Excel / CSV
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void runExport("pdf")}
                  className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-white/5"
                >
                  <FileText className="h-4 w-4 text-rose-600" />
                  PDF
                </button>
              </div>
            )}
          </div>

          <button type="button" onClick={() => setShowCheck(true)} disabled={!data} className={secondaryBtn}>
            <Scale className="h-4 w-4" />
            Check balance
          </button>
          <button type="button" onClick={() => setShowAccounts(true)} disabled={!data} className={secondaryBtn}>
            <Settings2 className="h-4 w-4" />
            Accounts
          </button>
          <button
            type="button"
            onClick={() => setEntryModal({ open: true, row: null })}
            className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400"
          >
            <Plus className="h-4 w-4" />
            Add entry
          </button>
        </div>
      </div>

      {/* Setup banner */}
      {data && !data.configured && (
        <div className="flex flex-col gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 sm:flex-row sm:items-center sm:justify-between dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <p>
            Add your accounts (cash, UPI, each bank) and their opening balances so the totals reflect the
            money you actually have. Until then, Accounts counts from zero.
          </p>
          <button
            type="button"
            onClick={() => setShowAccounts(true)}
            className="shrink-0 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
          >
            Set up accounts
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400">
          {error}
        </div>
      )}

      {/* Balance + stats */}
      <div className="grid gap-3 lg:grid-cols-3">
        <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50 to-white p-5 lg:row-span-2 dark:border-indigo-500/30 dark:from-indigo-500/10 dark:to-transparent">
          <div className="flex items-center gap-2 text-indigo-700 dark:text-indigo-300">
            <Landmark className="h-4 w-4" />
            <p className="text-xs font-semibold uppercase tracking-wide">
              {viewingAccount ? `${accountNameOf(viewingAccount)} balance` : "Money you have"}
            </p>
          </div>
          <p
            className={`mt-3 text-3xl font-extrabold ${
              headlineBalance < 0 ? "text-rose-600 dark:text-rose-400" : "text-slate-900 dark:text-white"
            }`}
          >
            {loading && !data ? "…" : fmtINR(headlineBalance)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {data?.configured
              ? `Opening ${fmtINR(
                  viewingAccount ? data.openingBalances[viewingAccount] : data.openingBalance,
                )} on ${fmtDate(data.openingDate)}`
              : "Counting from zero"}
          </p>

          {/* Per-account balances: click one to filter */}
          <div className="mt-4 grid max-h-64 grid-cols-2 gap-2 overflow-y-auto">
            {visibleAccounts.map((acc) => {
              const k = acc.key;
              const active = account === k;
              const v = data?.accountBalances[k] ?? 0;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => setAccount(active ? "all" : k)}
                  aria-pressed={active}
                  className={`rounded-xl border px-3 py-2 text-left transition ${
                    active
                      ? "border-indigo-500 bg-white shadow-xs dark:border-indigo-400 dark:bg-indigo-500/20"
                      : "border-indigo-100 bg-white/60 hover:border-indigo-300 dark:border-white/10 dark:bg-white/5"
                  }`}
                >
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    {acc.name}
                    {acc.archived && " (archived)"}
                  </p>
                  <p
                    className={`text-sm font-bold ${
                      v < 0 ? "text-rose-600 dark:text-rose-400" : "text-slate-800 dark:text-slate-100"
                    }`}
                  >
                    {fmtINR(v)}
                  </p>
                </button>
              );
            })}
          </div>

          {dateFilter.kind !== "all" && data && (
            <p className="mt-3 border-t border-indigo-100 pt-2 text-xs text-slate-500 dark:border-white/10 dark:text-slate-400">
              Balance before this period: <strong>{fmtINR(data.balanceBeforePeriod)}</strong>
            </p>
          )}
        </div>
        <StatCard title="Trip money in" value={data?.summary.tripIn ?? 0} tone="in" hint={periodHint} />
        <StatCard title="Trip money out" value={data?.summary.tripOut ?? 0} tone="out" hint={periodHint} />
        <StatCard title="Personal in" value={data?.summary.personalIn ?? 0} tone="in" hint={periodHint} />
        <StatCard title="Personal out" value={data?.summary.personalOut ?? 0} tone="out" hint={periodHint} />
      </div>

      {/* Filters: dropdowns; the Statement / Reports switch stays as tabs */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-[var(--bg-card)] p-3 dark:border-[#1e2638]">
        <div className="flex flex-wrap items-center gap-2">
          <FilterSelect label="Source" value={kind} onChange={(v) => setKind(v as AccountKindFilter)}>
            <option value="all">All sources</option>
            <option value="trip">Trip only</option>
            <option value="personal">Personal only</option>
          </FilterSelect>

          <FilterSelect
            label="Direction"
            value={direction}
            onChange={(v) => setDirection(v as AccountDirectionFilter)}
          >
            <option value="all">In &amp; out</option>
            <option value="in">Money in</option>
            <option value="out">Money out</option>
            <option value="transfer">Transfers</option>
          </FilterSelect>

          <FilterSelect label="Account" value={account} onChange={setAccount}>
            <option value="all">All accounts</option>
            {visibleAccounts.map((a) => (
              <option key={a.key} value={a.key}>
                {a.name}
                {a.archived ? " (archived)" : ""}
              </option>
            ))}
          </FilterSelect>

          <div className="flex flex-wrap items-center gap-2">
            <CalendarDays className="h-4 w-4 shrink-0 text-slate-400" />
            <FilterSelect
              label="Date filter"
              value={dateFilter.kind}
              onChange={(k) => {
                if (k === "month") setDateFilter({ kind: "month", month: currentMonthValue() });
                else if (k === "custom") setDateFilter({ kind: "custom", from: "", to: "" });
                else setDateFilter({ kind: "all" });
              }}
            >
              <option value="all">All dates</option>
              <option value="month">Month</option>
              <option value="custom">Custom range</option>
            </FilterSelect>
            {dateFilter.kind === "month" && (
              <input
                type="month"
                value={dateFilter.month}
                onChange={(e) =>
                  e.target.value && setDateFilter({ kind: "month", month: e.target.value })
                }
                className={`${inputCls} py-2`}
                aria-label="Month"
              />
            )}
            {dateFilter.kind === "custom" && (
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={dateFilter.from}
                  max={dateFilter.to || undefined}
                  onChange={(e) => setDateFilter({ ...dateFilter, from: e.target.value })}
                  className={`${inputCls} py-2`}
                  aria-label="From date"
                />
                <span className="text-xs text-slate-400">to</span>
                <input
                  type="date"
                  value={dateFilter.to}
                  min={dateFilter.from || undefined}
                  onChange={(e) => setDateFilter({ ...dateFilter, to: e.target.value })}
                  className={`${inputCls} py-2`}
                  aria-label="To date"
                />
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search party, notes…"
              className={`${inputCls} w-full py-2 pl-8 pr-8`}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                aria-label="Clear search"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          <div className="ml-auto">
            <Segmented
              label="View"
              value={view}
              onChange={setView}
              options={[
                ["statement", "Statement"],
                ["reports", "Reports"],
              ]}
            />
          </div>
        </div>
      </div>

      {view === "reports" ? (
        <ReportsPanel query={filters} refreshKey={reportRefresh} />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-[var(--bg-card)] dark:border-[#1e2638]">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] uppercase tracking-wide text-slate-500 dark:border-white/10 dark:text-slate-400">
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Details</th>
                  <th className="px-4 py-3 font-semibold">Account</th>
                  <th className="px-4 py-3 text-right font-semibold">Money in</th>
                  <th className="px-4 py-3 text-right font-semibold">Money out</th>
                  <th className="px-4 py-3 text-right font-semibold">
                    {viewingAccount ? `${accountNameOf(viewingAccount)} balance` : "Balance"}
                  </th>
                  <th className="w-20 px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {loading && !data ? (
                  Array.from({ length: 6 }).map((_, i) => (
                    <tr key={i}>
                      <td colSpan={7} className="px-4 py-2">
                        <div className="h-8 animate-pulse rounded-lg bg-slate-100 dark:bg-white/5" />
                      </td>
                    </tr>
                  ))
                ) : !data || data.rows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-14 text-center text-sm text-slate-400 dark:text-slate-500">
                      No transactions found for these filters
                    </td>
                  </tr>
                ) : (
                  data.rows.map((r) => {
                    const { inAmt, outAmt, transfer } = amountColumns(r, account);
                    const bal = viewingAccount ? r.accountBalances[viewingAccount] : r.runningBalance;
                    return (
                      <tr
                        key={r.id}
                        className="border-b border-slate-50 last:border-0 hover:bg-slate-50/60 dark:border-white/5 dark:hover:bg-white/[0.03]"
                      >
                        <td className="whitespace-nowrap px-4 py-3 text-slate-600 dark:text-slate-300">
                          {fmtDate(r.dayKey)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-slate-800 dark:text-slate-100">{r.label}</span>
                            <SourceBadge row={r} />
                          </div>
                          {(r.partyName || r.notes || (r.direction === "transfer" && !viewingAccount)) && (
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                              {[
                                r.partyName,
                                r.direction === "transfer" && !viewingAccount ? fmtINR(r.amount) : null,
                                r.notes,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                          {r.direction === "transfer" && r.toAccount ? (
                            <span className="inline-flex items-center gap-1 font-medium text-indigo-600 dark:text-indigo-300">
                              {accountNameOf(r.account)}
                              <ArrowLeftRight className="h-3 w-3" />
                              {accountNameOf(r.toAccount)}
                            </span>
                          ) : (
                            <>
                              <span className="font-medium text-slate-700 dark:text-slate-200">
                                {accountNameOf(r.account)}
                              </span>
                              {r.source === "trip" && r.method !== r.account && (
                                <span className="ml-1 text-slate-400">
                                  ({METHOD_LABELS[r.method] ?? r.method})
                                </span>
                              )}
                            </>
                          )}
                        </td>
                        <td
                          className={`whitespace-nowrap px-4 py-3 text-right font-semibold ${
                            transfer ? "text-indigo-600 dark:text-indigo-300" : "text-emerald-600 dark:text-emerald-400"
                          }`}
                        >
                          {inAmt ? fmtINR(inAmt) : ""}
                        </td>
                        <td
                          className={`whitespace-nowrap px-4 py-3 text-right font-semibold ${
                            transfer ? "text-indigo-600 dark:text-indigo-300" : "text-rose-600 dark:text-rose-400"
                          }`}
                        >
                          {outAmt ? fmtINR(outAmt) : ""}
                        </td>
                        <td
                          className={`whitespace-nowrap px-4 py-3 text-right font-semibold ${
                            bal < 0 ? "text-rose-600 dark:text-rose-400" : "text-slate-800 dark:text-slate-100"
                          }`}
                        >
                          {fmtINR(bal)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            {r.editable ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setEntryModal({ open: true, row: r })}
                                  className="rounded-lg p-1.5 text-slate-400 hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-white/10"
                                  title="Edit"
                                  aria-label="Edit entry"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(r)}
                                  className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-white/10"
                                  title="Delete"
                                  aria-label="Delete entry"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </>
                            ) : (
                              <Link
                                to={tripLink(r)}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-sky-50 hover:text-sky-600 dark:hover:bg-white/10"
                                title="Open in Transaction History"
                                aria-label="Open in Transaction History"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </Link>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {data && data.pagination.total > 0 && (
            <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-500 dark:border-white/10 dark:text-slate-400">
              <span>
                {data.pagination.total} transaction{data.pagination.total === 1 ? "" : "s"}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!data.pagination.hasPrev || loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded-lg border border-slate-200 px-3 py-1 font-medium disabled:opacity-40 dark:border-white/10"
                >
                  Previous
                </button>
                <span>
                  Page {data.pagination.page} of {data.pagination.pages}
                </span>
                <button
                  type="button"
                  disabled={!data.pagination.hasNext || loading}
                  onClick={() => setPage((p) => p + 1)}
                  className="rounded-lg border border-slate-200 px-3 py-1 font-medium disabled:opacity-40 dark:border-white/10"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <p className="text-[11px] text-slate-400 dark:text-slate-500">
        Trip rows come from the Transaction page and cannot be edited here. Trip payments are placed in
        Cash, Bank or UPI by their payment method; driver salary and advances count as Cash. Dates are in IST.
      </p>

      {/* Modals */}
      {entryModal.open && (
        <EntryModal
          key={entryModal.row?.id ?? "new"}
          options={options}
          accountNames={accountNames}
          entry={entryModal.row}
          defaultAccount={viewingAccount ?? undefined}
          onClose={() => setEntryModal({ open: false, row: null })}
          onSaved={reloadAll}
        />
      )}
      {showAccounts && (
        <AccountsModal
          onClose={() => setShowAccounts(false)}
          onSaved={() => {
            // accounts changed: refresh the entry form's account list too, and drop a filter on a gone account
            fetchAccountOptions().then(setOptions).catch(() => setOptions(null));
            reloadAll();
          }}
        />
      )}
      {showCheck && data && (
        <BalanceCheckModal
          accounts={activeAccounts}
          initialAccount={viewingAccount ?? undefined}
          onClose={() => setShowCheck(false)}
          onAdjusted={reloadAll}
        />
      )}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-[999] flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
          onClick={(e) => e.target === e.currentTarget && setDeleteTarget(null)}
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-[var(--bg-card)] p-5 shadow-2xl dark:border-[#1e2638]">
            <h3 className="text-base font-bold text-slate-800 dark:text-white">Delete this entry?</h3>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {deleteTarget.label} · {fmtINR(deleteTarget.amount)} on {fmtDate(deleteTarget.dayKey)}. Your
              balances will be recalculated.
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="flex-1 rounded-xl border border-slate-200 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmDelete()}
                disabled={deleting}
                className="flex-1 rounded-xl bg-rose-600 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {deleting ? "Deleting…" : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default AccountsPage;
