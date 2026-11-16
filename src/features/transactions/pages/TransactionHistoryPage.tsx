import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  X,
  Users,
} from "lucide-react";
import {
  fetchParties,
  fetchPartyLedger,
  type PartyItem,
  type PartyLedgerResponse,
  type PartyLedgerRow,
} from "../api";
import { AgencyTxTripDetailModal } from "../components/AgencyTxTripDetailModal";
import type { AgencyTxTripDetail } from "../agencyTxRows";
import { DatePicker } from "../../../components/ui/DatePicker";
import { todayIsoInAppTz } from "../../../lib/datePickerUtils";
import { APP_TIMEZONE } from "../../../lib/timePickerUtils";

type PartyFilterTab = "all" | "agency" | "driver" | "both";
type RoleViewTab = "all" | "agency" | "driver";
type SortDir = "desc" | "asc";

const AVATAR_COLORS = [
  "#4f46e5",
  "#0ea5a4",
  "#e5484d",
  "#f59e0b",
  "#7c3aed",
  "#0891b2",
  "#db2777",
];

function fmtCurrency(n: number) {
  return `₹${Math.abs(n).toLocaleString("en-IN", {
    maximumFractionDigits: 2,
  })}`;
}

function fmtCardCurrency(n: number) {
  if (n < 0) return `−${fmtCurrency(n)}`;
  return fmtCurrency(n);
}

function parseSafeDate(date: string | null | undefined): Date | null {
  if (!date) return null;
  const raw = String(date).trim();
  if (!raw) return null;

  const dmy = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmy) {
    const day = parseInt(dmy[1], 10);
    const month = parseInt(dmy[2], 10) - 1;
    const year = parseInt(dmy[3], 10);
    const d = new Date(year, month, day, 12, 0, 0);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const ymd = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (ymd) {
    const year = parseInt(ymd[1], 10);
    const month = parseInt(ymd[2], 10) - 1;
    const day = parseInt(ymd[3], 10);
    const d = new Date(year, month, day, 12, 0, 0);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

function isDateOnlyString(raw: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(raw) ||
    /^\d{1,2}[-/]\d{1,2}[-/]\d{4}$/.test(raw)
  );
}

function formatDate(d?: string | null) {
  if (!d) return "—";
  const raw = String(d).trim();
  if (!raw) return "—";
  if (isDateOnlyString(raw)) {
    const x = parseSafeDate(raw);
    if (!x || Number.isNaN(x.getTime())) return "—";
    return x.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  }
  const x = new Date(raw);
  if (Number.isNaN(x.getTime())) return "—";
  return x.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: APP_TIMEZONE,
  });
}

function formatTime(d?: string | null) {
  if (!d) return "—";
  const raw = String(d).trim();
  if (!raw || isDateOnlyString(raw)) return "—";
  const x = new Date(raw);
  if (Number.isNaN(x.getTime())) return "—";
  return x.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: APP_TIMEZONE,
  });
}

function monthOptions() {
  const opts = [{ value: "all_time", label: "All time" }];
  const ist = todayIsoInAppTz();
  const [y0, m0] = ist.split("-").map(Number);
  for (let i = 0; i < 24; i++) {
    let year = y0;
    let month = m0 - i;
    while (month <= 0) {
      month += 12;
      year -= 1;
    }
    const value = `${year}-${String(month).padStart(2, "0")}`;
    const label = new Date(year, month - 1, 1).toLocaleString("en-IN", {
      month: "long",
      year: "numeric",
    });
    opts.push({ value, label });
  }
  return opts;
}

const MONTH_OPTIONS = monthOptions();

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

function avatarColor(index: number) {
  return AVATAR_COLORS[Math.abs(index) % AVATAR_COLORS.length];
}

function txTypeBadgeClass(type: string): string {
  switch (type) {
    case "Bulk Duty":
      return "bg-indigo-50 text-indigo-700 dark:bg-[#242a57] dark:text-[#a5b4fc]";
    case "Vehicle Trip":
    case "Trip Bata":
      return "bg-sky-50 text-sky-700 dark:bg-[#0c2a3a] dark:text-[#7dd3fc]";
    case "Payment Received":
    case "Salary Paid":
      return "bg-emerald-50 text-emerald-700 dark:bg-[#0d3325] dark:text-[#34d399]";
    case "Advance Given":
    case "Payout to Agency":
      return "bg-amber-50 text-amber-800 dark:bg-[#3d2e12] dark:text-[#fcd34d]";
    case "Advance Returned":
      return "bg-teal-50 text-teal-800 dark:bg-[#13352c] dark:text-[#5eead4]";
    case "Bulk Duty Advance":
    case "Bulk Duty Bata":
      return "bg-indigo-50 text-indigo-700 dark:bg-[#242a57] dark:text-[#a5b4fc]";
    case "Reimbursement":
      return "bg-purple-50 text-purple-700 dark:bg-[#2b1b4d] dark:text-[#d8b4fe]";
    default:
      return "bg-slate-100 text-slate-600 dark:bg-[#252c4d] dark:text-[#8d94b8]";
  }
}

function NotesPreviewDialog({
  title,
  body,
  onClose,
}: {
  title: string;
  body: string;
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="max-h-[80vh] w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-[var(--bg-card)] shadow-xl dark:border-[#252c4d]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-[#252c4d]">
          <h3 className="text-sm font-bold text-slate-800 dark:text-[#eef0ff]">
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-[#252c4d]"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="max-h-[60vh] overflow-y-auto p-4 text-sm whitespace-pre-wrap text-slate-700 dark:text-[#c8cce8]">
          {body}
        </div>
      </div>
    </div>
  );
}

export function TransactionHistoryPage() {
  const [searchParams] = useSearchParams();

  const [parties, setParties] = useState<PartyItem[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Left pane filters
  const [filterTab, setFilterTab] = useState<PartyFilterTab>("all");
  const [outstandingOnly, setOutstandingOnly] = useState(false);
  const [listSearch, setListSearch] = useState("");

  // Selected party
  const [selectedPartyId, setSelectedPartyId] = useState<string | null>(null);
  const [roleViewTab, setRoleViewTab] = useState<RoleViewTab>("all");

  // Ledger detail state
  const [ledger, setLedger] = useState<PartyLedgerResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailMonth, setDetailMonth] = useState("all_time");

  // Table filters & controls
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [tableSearch, setTableSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [filtersOpen, setFiltersOpen] = useState(false);

  // Modals
  const [notesPreview, setNotesPreview] = useState<{
    title: string;
    body: string;
  } | null>(null);
  const [tripDetailOpen, setTripDetailOpen] = useState<AgencyTxTripDetail | null>(null);

  // Load parties list
  const loadPartiesList = useCallback(async () => {
    setListLoading(true);
    setError(null);
    try {
      const data = await fetchParties({
        search: listSearch,
        role: filterTab === "all" ? undefined : filterTab,
        outstandingOnly,
      });
      setParties(data);

      // Auto-select based on searchParams if available
      const entityParam = searchParams.get("entity");
      const idParam = searchParams.get("id");
      const partyIdParam = searchParams.get("partyId");

      if (partyIdParam) {
        setSelectedPartyId(partyIdParam);
      } else if (idParam) {
        const found = data.find(
          (p) =>
            p.id === idParam ||
            p.partyId === idParam ||
            (entityParam === "agency" && p.agencyId === idParam) ||
            (entityParam === "driver" && p.driverId === idParam) ||
            p.id === `${entityParam}-${idParam}`,
        );
        if (found) setSelectedPartyId(found.id);
        else if (data.length > 0 && !selectedPartyId) setSelectedPartyId(data[0].id);
      } else if (data.length > 0 && !selectedPartyId) {
        setSelectedPartyId(data[0].id);
      }
    } catch {
      setParties([]);
      setError("Failed to load parties.");
    } finally {
      setListLoading(false);
    }
  }, [filterTab, outstandingOnly, listSearch, searchParams, selectedPartyId]);

  useEffect(() => {
    loadPartiesList();
  }, [loadPartiesList]);

  // Load ledger when selected party or role view changes
  useEffect(() => {
    if (!selectedPartyId) {
      setLedger(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    setError(null);

    fetchPartyLedger(selectedPartyId, {
      role: roleViewTab,
      month: detailMonth === "all_time" ? undefined : detailMonth,
    })
      .then((res) => {
        if (!cancelled) setLedger(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setLedger(null);
          setError(err?.response?.data?.message || "Failed to load party ledger.");
        }
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedPartyId, roleViewTab, detailMonth]);

  const selectedParty = useMemo(() => {
    return parties.find((p) => p.id === selectedPartyId) || null;
  }, [parties, selectedPartyId]);

  const isDualRole = useMemo(() => {
    if (selectedParty) {
      return (
        selectedParty.roles.includes("agency") &&
        selectedParty.roles.includes("driver")
      );
    }
    if (ledger?.party) {
      return (
        ledger.party.roles.includes("agency") &&
        ledger.party.roles.includes("driver")
      );
    }
    return false;
  }, [selectedParty, ledger]);

  // If selecting a party with single role, ensure roleViewTab matches
  useEffect(() => {
    if (!selectedParty) return;
    const hasAg = selectedParty.roles.includes("agency");
    const hasDr = selectedParty.roles.includes("driver");
    if (hasAg && !hasDr && roleViewTab !== "agency") {
      setRoleViewTab("agency");
    } else if (hasDr && !hasAg && roleViewTab !== "driver") {
      setRoleViewTab("driver");
    }
  }, [selectedParty, roleViewTab]);

  // Table filtering and search
  const filteredRows = useMemo(() => {
    if (!ledger?.rows) return [];
    let rows = [...ledger.rows];

    // Table date range
    if (dateFrom || dateTo) {
      rows = rows.filter((r) => {
        if (!r.date) return false;
        const d = parseSafeDate(r.date);
        if (!d) return false;
        const t = d.getTime();
        if (dateFrom) {
          const from = parseSafeDate(dateFrom);
          if (from && t < from.getTime()) return false;
        }
        if (dateTo) {
          const to = parseSafeDate(dateTo);
          if (to) {
            to.setHours(23, 59, 59, 999);
            if (t > to.getTime()) return false;
          }
        }
        return true;
      });
    }

    // Type filter
    if (typeFilter !== "all") {
      rows = rows.filter((r) => r.type === typeFilter);
    }

    // Search input
    if (tableSearch.trim()) {
      const q = tableSearch.trim().toLowerCase();
      rows = rows.filter((r) => {
        const text = [
          r.type,
          r.method,
          r.notes,
          r.amount.toString(),
          formatDate(r.date),
        ]
          .join(" ")
          .toLowerCase();
        return text.includes(q);
      });
    }

    // Sort order
    if (sortDir === "asc") {
      rows.reverse();
    }

    return rows;
  }, [ledger, dateFrom, dateTo, typeFilter, tableSearch, sortDir]);

  const filterBadgeCount =
    (detailMonth !== "all_time" ? 1 : 0) +
    (dateFrom || dateTo ? 1 : 0) +
    (typeFilter !== "all" ? 1 : 0);

  const clearFilters = () => {
    setDateFrom("");
    setDateTo("");
    setTableSearch("");
    setTypeFilter("all");
    setDetailMonth("all_time");
    setSortDir("desc");
  };

  const handleRowClick = (row: PartyLedgerRow) => {
    if (row.refs?.tripId) {
      setTripDetailOpen({ kind: "vehicle", tripId: row.refs.tripId });
    } else if (row.refs?.agencyTripId) {
      setTripDetailOpen({
        kind: "bulk",
        tripIds: [row.refs.agencyTripId],
        agencyId: ledger?.party.agencyId || undefined,
        agencyName: ledger?.party.displayName,
      });
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-[var(--bg-main)]">
      {/* Top bar */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-[var(--bg-card)] px-4 py-3.5 sm:px-7 dark:border-[#252c4d]">
        <div className="min-w-0">
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-[#eef0ff]">
            Party Transaction History
          </h1>
          <p className="text-xs text-slate-500 dark:text-[#8d94b8]">
            Unified single-account khata for agencies and drivers
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Link
            to={
              selectedParty
                ? `/transaction?partyId=${selectedParty.id}`
                : "/transaction"
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 px-4 py-2.5 text-sm font-bold text-white shadow-[0_6px_16px_-6px_#4f46e5] transition hover:-translate-y-px"
          >
            <Plus className="h-4 w-4" />
            <span className="hidden sm:inline">New transaction</span>
            <span className="sm:hidden">New</span>
          </Link>
          <button
            type="button"
            onClick={loadPartiesList}
            aria-label="Refresh"
            className="flex h-[38px] w-[38px] items-center justify-center rounded-xl border border-slate-200 bg-[var(--bg-card)] text-slate-600 transition hover:bg-indigo-50 dark:border-[#252c4d] dark:text-[#8d94b8] dark:hover:bg-[#242a57]"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </header>

      {error && (
        <div className="flex items-center justify-between gap-3 border-b border-rose-100 bg-rose-50 px-4 py-2 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
          <span className="min-w-0 flex-1">{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="shrink-0 rounded-md px-2 py-0.5 font-bold hover:bg-rose-100 dark:hover:bg-rose-500/20"
          >
            ✕
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 gap-0 p-0 sm:gap-5 sm:p-5">
        {/* Left Party List Pane */}
        <section
          className={`flex min-h-0 w-full shrink-0 flex-col overflow-hidden border-slate-200 bg-[var(--bg-card)] sm:w-[320px] sm:rounded-2xl sm:border lg:w-[340px] dark:border-[#252c4d] ${
            selectedPartyId ? "hidden sm:flex" : "flex"
          }`}
        >
          <div className="shrink-0 space-y-3 border-b border-slate-100 p-3.5 dark:border-[#252c4d]">
            {/* Filter Tabs */}
            <div className="grid grid-cols-4 gap-1 rounded-xl bg-[var(--bg-main)] p-1 text-center">
              {(
                [
                  ["all", "All"],
                  ["agency", "Agencies"],
                  ["driver", "Drivers"],
                  ["both", "Both"],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setFilterTab(k)}
                  className={`rounded-[9px] py-1.5 text-xs font-bold transition ${
                    filterTab === k
                      ? "bg-[var(--bg-card)] text-indigo-600 shadow-sm dark:text-[#a5b4fc]"
                      : "text-slate-500 hover:text-slate-800 dark:text-[#8d94b8]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Search Input */}
            <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-[var(--bg-main)] px-3 transition focus-within:border-indigo-500 dark:border-[#252c4d]">
              <Search className="h-4 w-4 shrink-0 text-slate-400" />
              <input
                value={listSearch}
                onChange={(e) => setListSearch(e.target.value)}
                placeholder="Search party or phone…"
                className="w-full border-0 bg-transparent py-2.5 text-sm outline-none placeholder:text-slate-400 dark:text-[#eef0ff] dark:placeholder:text-[#8d94b8]"
              />
            </label>

            {/* Outstanding Only Toggle */}
            <div className="flex items-center justify-between px-1 text-xs">
              <span className="font-medium text-slate-600 dark:text-[#8d94b8]">
                Outstanding only
              </span>
              <label className="relative inline-flex cursor-pointer items-center">
                <input
                  type="checkbox"
                  checked={outstandingOnly}
                  onChange={(e) => setOutstandingOnly(e.target.checked)}
                  className="peer sr-only"
                />
                <div className="peer h-5 w-9 rounded-full bg-slate-200 after:absolute after:left-[2px] after:top-[2px] after:h-4 after:w-4 after:rounded-full after:bg-white after:transition-all after:content-[''] peer-checked:bg-indigo-600 peer-checked:after:translate-x-full dark:bg-[#1a2035]" />
              </label>
            </div>
          </div>

          {/* Party List Rows */}
          <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5">
            {listLoading ? (
              Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="h-[64px] animate-pulse rounded-[14px] bg-slate-100 dark:bg-white/5"
                />
              ))
            ) : parties.length === 0 ? (
              <div className="px-4 py-10 text-center text-slate-500 dark:text-[#8d94b8]">
                <b className="mb-1 block text-[15px] text-slate-800 dark:text-[#eef0ff]">
                  No parties found
                </b>
                Try clearing search or filters.
              </div>
            ) : (
              parties.map((p, i) => {
                const sel = p.id === selectedPartyId;
                const hasAgency = p.roles.includes("agency");
                const hasDriver = p.roles.includes("driver");
                const isBoth = hasAgency && hasDriver;

                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPartyId(p.id)}
                    className={`flex w-full items-center gap-3 rounded-[14px] p-2.5 text-left transition ${
                      sel
                        ? "bg-indigo-50/90 shadow-sm ring-1 ring-indigo-500/30 dark:bg-[#242a57]"
                        : "hover:bg-[var(--bg-main)]"
                    }`}
                  >
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[13px] font-extrabold text-white"
                      style={{ background: avatarColor(i) }}
                    >
                      {initials(p.name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-1.5">
                        <span className="block truncate text-sm font-bold text-slate-900 dark:text-[#eef0ff]">
                          {p.name}
                        </span>
                        <span
                          className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${p.balance.pillCls}`}
                        >
                          {p.balance.pillText}
                        </span>
                      </span>
                      <span className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-[#8d94b8]">
                        <span className="truncate">{p.phone || "No phone"}</span>
                        <span className="text-slate-300 dark:text-slate-600">·</span>
                        {isBoth ? (
                          <span className="rounded bg-indigo-100 px-1.5 py-0.2 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                            Agency + Driver
                          </span>
                        ) : hasAgency ? (
                          <span className="rounded bg-sky-100 px-1.5 py-0.2 text-[10px] font-semibold text-sky-700 dark:bg-sky-500/20 dark:text-sky-300">
                            Agency
                          </span>
                        ) : (
                          <span className="rounded bg-purple-100 px-1.5 py-0.2 text-[10px] font-semibold text-purple-700 dark:bg-purple-500/20 dark:text-purple-300">
                            Driver
                          </span>
                        )}
                      </span>
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Right Detail Pane */}
        <section
          className={`min-h-0 flex-1 flex-col overflow-hidden rounded-none border-slate-200 bg-[var(--bg-card)] sm:rounded-2xl sm:border dark:border-[#252c4d] ${
            selectedPartyId ? "flex" : "hidden sm:flex"
          }`}
        >
          {!selectedPartyId ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-slate-400">
              <Users className="mb-3 h-12 w-12 text-slate-300 dark:text-slate-600" />
              <h3 className="text-base font-bold text-slate-700 dark:text-slate-300">
                Select a party to view their ledger
              </h3>
              <p className="mt-1 text-xs">
                Pick an agency or driver from the list on the left
              </p>
            </div>
          ) : detailLoading && !ledger ? (
            <div className="flex flex-1 items-center justify-center">
              <Loader2 className="h-8 w-8 animate-spin text-indigo-500" />
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              {/* Detail Header */}
              <div className="shrink-0 border-b border-slate-200 p-4 dark:border-[#252c4d]">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setSelectedPartyId(null)}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 sm:hidden dark:hover:bg-[#252c4d]"
                    >
                      <ArrowLeft className="h-5 w-5" />
                    </button>
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-lg font-bold text-slate-900 dark:text-[#eef0ff]">
                          {ledger?.party.displayName || selectedParty?.name}
                        </h2>
                        {isDualRole && (
                          <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300">
                            Dual-Role (Agency + Driver)
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-[#8d94b8]">
                        {ledger?.party.phone || selectedParty?.phone || "No phone"}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Link
                      to={`/transaction?partyId=${selectedPartyId}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-[var(--bg-main)] px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-indigo-50 hover:text-indigo-600 dark:border-[#252c4d] dark:text-[#c8cce8]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add payment
                    </Link>
                  </div>
                </div>

                {/* Sub-tabs for Dual-Role */}
                {isDualRole && (
                  <div className="mt-4 flex gap-1 rounded-xl bg-[var(--bg-main)] p-1 sm:w-fit">
                    {(
                      [
                        ["all", "All activity"],
                        ["agency", "Agency only"],
                        ["driver", "Driver only"],
                      ] as const
                    ).map(([k, label]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setRoleViewTab(k)}
                        className={`rounded-[9px] px-3 py-1.5 text-xs font-bold transition ${
                          roleViewTab === k
                            ? "bg-[var(--bg-card)] text-indigo-600 shadow-sm dark:text-[#a5b4fc]"
                            : "text-slate-500 hover:text-slate-800 dark:text-[#8d94b8]"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* KPI Cards (Section 6.2) */}
              <div className="grid shrink-0 grid-cols-1 gap-3 p-4 sm:grid-cols-3">
                {roleViewTab === "all" && isDualRole ? (
                  // All activity view
                  <>
                    <div className="rounded-xl border border-slate-200 bg-[var(--bg-main)] p-3.5 dark:border-[#252c4d]">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#8d94b8]">
                        Total Billed
                      </span>
                      <div className="mt-1 text-xl font-black text-slate-900 dark:text-white">
                        {fmtCurrency(ledger?.totals.billed || 0)}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-[#8d94b8]">
                        Agency work: Bulk {fmtCurrency(ledger?.totals.agency.billed || 0)}
                      </p>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-[var(--bg-main)] p-3.5 dark:border-[#252c4d]">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#8d94b8]">
                        Total Earned
                      </span>
                      <div className="mt-1 text-xl font-black text-slate-900 dark:text-white">
                        {fmtCurrency(ledger?.totals.earned || 0)}
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700 dark:bg-sky-500/20 dark:text-sky-300">
                          Trip Bata {fmtCurrency(ledger?.totals.driver.tripBata || 0)}
                        </span>
                        {(ledger?.totals.driver.reimbursements || 0) > 0 && (
                          <span className="rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-semibold text-purple-700 dark:bg-purple-500/20 dark:text-purple-300">
                            Reimb. {fmtCurrency(ledger?.totals.driver.reimbursements || 0)}
                          </span>
                        )}
                        {(ledger?.totals.driver.bulkDutyBata || 0) > 0 && (
                          <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                            Bulk {fmtCurrency(ledger?.totals.driver.bulkDutyBata || 0)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-[var(--bg-main)] p-3.5 dark:border-[#252c4d]">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#8d94b8]">
                        Net Balance
                      </span>
                      <div
                        className={`mt-1 text-xl font-black ${
                          (ledger?.net.amount || 0) > 0.01
                            ? "text-amber-600 dark:text-amber-400"
                            : (ledger?.net.amount || 0) < -0.01
                              ? "text-indigo-600 dark:text-indigo-400"
                              : "text-slate-600 dark:text-slate-400"
                        }`}
                      >
                        {fmtCardCurrency(ledger?.net.amount || 0)}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-[#8d94b8]">
                        {(ledger?.net.amount || 0) > 0.01
                          ? "Party owes you"
                          : (ledger?.net.amount || 0) < -0.01
                            ? "You owe party"
                            : "Settled"}
                        {" · "}
                        Recd {fmtCurrency(ledger?.totals.received || 0)} · Paid{" "}
                        {fmtCurrency(ledger?.totals.paidOut || 0)}
                      </p>
                    </div>
                  </>
                ) : roleViewTab === "driver" || (!isDualRole && selectedParty?.roles.includes("driver")) ? (
                  // Driver View
                  <>
                    <div className="rounded-xl border border-slate-200 bg-[var(--bg-main)] p-3.5 dark:border-[#252c4d]">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#8d94b8]">
                        Total Earned
                      </span>
                      <div className="mt-1 text-xl font-black text-slate-900 dark:text-white">
                        {fmtCurrency(ledger?.totals.driver.earned || 0)}
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700 dark:bg-sky-500/20 dark:text-sky-300">
                          Trip Bata {fmtCurrency(ledger?.totals.driver.tripBata || 0)}
                        </span>
                        {(ledger?.totals.driver.reimbursements || 0) > 0 && (
                          <span className="rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-semibold text-purple-700 dark:bg-purple-500/20 dark:text-purple-300">
                            Reimb. {fmtCurrency(ledger?.totals.driver.reimbursements || 0)}
                          </span>
                        )}
                        {(ledger?.totals.driver.bulkDutyBata || 0) > 0 && (
                          <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                            Bulk {fmtCurrency(ledger?.totals.driver.bulkDutyBata || 0)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-[var(--bg-main)] p-3.5 dark:border-[#252c4d]">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#8d94b8]">
                        Paid
                      </span>
                      <div className="mt-1 text-xl font-black text-slate-900 dark:text-white">
                        {fmtCurrency(
                          (ledger?.totals.driver.salaryPaid || 0) +
                            (ledger?.totals.driver.advancesGiven || 0),
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-[#8d94b8]">
                        Salary {fmtCurrency(ledger?.totals.driver.salaryPaid || 0)} · Advances{" "}
                        {fmtCurrency(ledger?.totals.driver.advancesGiven || 0)}
                      </p>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-[var(--bg-main)] p-3.5 dark:border-[#252c4d]">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#8d94b8]">
                        {(ledger?.totals.driver.payable || 0) >= 0 ? "Payable" : "Credit"}
                      </span>
                      <div
                        className={`mt-1 text-xl font-black ${
                          (ledger?.totals.driver.payable || 0) > 0.01
                            ? "text-indigo-600 dark:text-indigo-400"
                            : (ledger?.totals.driver.payable || 0) < -0.01
                              ? "text-rose-600 dark:text-rose-400"
                              : "text-slate-600 dark:text-slate-400"
                        }`}
                      >
                        {fmtCardCurrency(ledger?.totals.driver.payable || 0)}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-[#8d94b8]">
                        {(ledger?.totals.driver.payable || 0) > 0.01
                          ? "You owe driver"
                          : (ledger?.totals.driver.payable || 0) < -0.01
                            ? "Driver owes you"
                            : "Settled"}
                      </p>
                    </div>
                  </>
                ) : (
                  // Agency View
                  <>
                    <div className="rounded-xl border border-slate-200 bg-[var(--bg-main)] p-3.5 dark:border-[#252c4d]">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#8d94b8]">
                        Total Billed
                      </span>
                      <div className="mt-1 text-xl font-black text-slate-900 dark:text-white">
                        {fmtCurrency(ledger?.totals.agency.billed || 0)}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-[#8d94b8]">
                        Billed for trips &amp; duties
                      </p>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-[var(--bg-main)] p-3.5 dark:border-[#252c4d]">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#8d94b8]">
                        Received
                      </span>
                      <div className="mt-1 text-xl font-black text-slate-900 dark:text-white">
                        {fmtCurrency(ledger?.totals.agency.paymentsReceived || 0)}
                      </div>
                      {(ledger?.totals.agency.payoutsToAgency || 0) > 0 && (
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-[#8d94b8]">
                          Paid out {fmtCurrency(ledger?.totals.agency.payoutsToAgency || 0)}
                        </p>
                      )}
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-[var(--bg-main)] p-3.5 dark:border-[#252c4d]">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#8d94b8]">
                        {(ledger?.totals.agency.outstanding || 0) >= 0 ? "Outstanding" : "Credit"}
                      </span>
                      <div
                        className={`mt-1 text-xl font-black ${
                          (ledger?.totals.agency.outstanding || 0) > 0.01
                            ? "text-amber-600 dark:text-amber-400"
                            : (ledger?.totals.agency.outstanding || 0) < -0.01
                              ? "text-rose-600 dark:text-rose-400"
                              : "text-slate-600 dark:text-slate-400"
                        }`}
                      >
                        {fmtCardCurrency(ledger?.totals.agency.outstanding || 0)}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-[#8d94b8]">
                        {(ledger?.totals.agency.outstanding || 0) > 0.01
                          ? "Agency owes you"
                          : (ledger?.totals.agency.outstanding || 0) < -0.01
                            ? "You owe agency"
                            : "Settled"}
                      </p>
                    </div>
                  </>
                )}
              </div>

              {/* Table Controls (Search, Month, Sort, Filters) */}
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-y border-slate-200 bg-[var(--bg-main)] px-4 py-2.5 dark:border-[#252c4d]">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-[var(--bg-card)] px-2.5 py-1.5 text-xs dark:border-[#252c4d]">
                    <Search className="h-3.5 w-3.5 text-slate-400" />
                    <input
                      value={tableSearch}
                      onChange={(e) => setTableSearch(e.target.value)}
                      placeholder="Search transactions…"
                      className="border-0 bg-transparent text-xs outline-none dark:text-white"
                    />
                  </label>

                  <select
                    value={detailMonth}
                    onChange={(e) => setDetailMonth(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-[var(--bg-card)] px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none dark:border-[#252c4d] dark:text-[#c8cce8]"
                  >
                    {MONTH_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => setSortDir((s) => (s === "desc" ? "asc" : "desc"))}
                    className="rounded-lg border border-slate-200 bg-[var(--bg-card)] px-2.5 py-1.5 text-xs font-semibold text-slate-600 dark:border-[#252c4d] dark:text-[#c8cce8]"
                  >
                    {sortDir === "desc" ? "↓ Newest" : "↑ Oldest"}
                  </button>

                  <button
                    type="button"
                    onClick={() => setFiltersOpen((o) => !o)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                      filtersOpen || filterBadgeCount > 0
                        ? "border-indigo-500 bg-indigo-50 text-indigo-600 dark:bg-[#242a57] dark:text-[#a5b4fc]"
                        : "border-slate-200 bg-[var(--bg-card)] text-slate-600 dark:border-[#252c4d] dark:text-[#c8cce8]"
                    }`}
                  >
                    <Settings2 className="h-3.5 w-3.5" />
                    Filters {filterBadgeCount > 0 ? `(${filterBadgeCount})` : ""}
                  </button>
                </div>
              </div>

              {/* Collapsible Filter Bar */}
              {filtersOpen && (
                <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-[var(--bg-main)] p-3 text-xs dark:border-[#252c4d]">
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-500">From:</span>
                    <DatePicker
                      value={dateFrom}
                      onChange={setDateFrom}
                      className="rounded-lg border border-slate-200 bg-[var(--bg-card)] px-2 py-1 dark:border-[#252c4d]"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-500">To:</span>
                    <DatePicker
                      value={dateTo}
                      onChange={setDateTo}
                      className="rounded-lg border border-slate-200 bg-[var(--bg-card)] px-2 py-1 dark:border-[#252c4d]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="ml-auto font-bold text-indigo-600 dark:text-[#a5b4fc]"
                  >
                    Reset filters
                  </button>
                </div>
              )}

              {/* Transactions Ledger Table */}
              <div className="min-h-0 flex-1 overflow-auto">
                {filteredRows.length === 0 ? (
                  <div className="px-4 py-12 text-center text-slate-400">
                    <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                      No transactions found
                    </p>
                    <p className="text-xs">Try selecting a different month or clearing filters</p>
                  </div>
                ) : (
                  <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-[var(--bg-main)] text-xs font-semibold text-slate-500 dark:border-[#252c4d] dark:text-[#8d94b8]">
                        <th className="px-4 py-2.5">Date &amp; Time</th>
                        {roleViewTab === "all" && isDualRole && (
                          <th className="px-4 py-2.5">Role</th>
                        )}
                        <th className="px-4 py-2.5">Type</th>
                        <th className="px-4 py-2.5">Method</th>
                        <th className="px-4 py-2.5">Notes</th>
                        <th className="px-4 py-2.5 text-right">Amount</th>
                        <th className="px-4 py-2.5 text-right">Running Balance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRows.map((r) => {
                        const isIn = r.direction === "in";
                        const hasTrip = Boolean(r.refs?.tripId || r.refs?.agencyTripId);

                        return (
                          <tr
                            key={r.id}
                            onClick={() => handleRowClick(r)}
                            className={`border-b border-slate-100 hover:bg-[var(--bg-main)] dark:border-[#252c4d] ${
                              hasTrip ? "cursor-pointer" : ""
                            }`}
                          >
                            <td className="whitespace-nowrap px-4 py-3">
                              <div className="font-medium text-slate-800 dark:text-[#eef0ff]">
                                {formatDate(r.date)}
                              </div>
                              {formatTime(r.date) !== "—" && (
                                <div className="font-mono text-xs text-slate-400 dark:text-[#8d94b8]">
                                  {formatTime(r.date)}
                                </div>
                              )}
                            </td>

                            {roleViewTab === "all" && isDualRole && (
                              <td className="px-4 py-3">
                                {r.role === "agency" ? (
                                  <span className="rounded bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-700 dark:bg-sky-500/20 dark:text-sky-300">
                                    Agency
                                  </span>
                                ) : (
                                  <span className="rounded bg-purple-100 px-2 py-0.5 text-xs font-semibold text-purple-700 dark:bg-purple-500/20 dark:text-purple-300">
                                    Driver
                                  </span>
                                )}
                              </td>
                            )}

                            <td className="px-4 py-3">
                              <span
                                className={`rounded-md px-2 py-0.5 text-xs font-semibold ${txTypeBadgeClass(
                                  r.type,
                                )}`}
                              >
                                {r.type}
                              </span>
                            </td>

                            <td className="px-4 py-3 text-xs text-slate-500 dark:text-[#8d94b8]">
                              {r.method || "—"}
                            </td>

                            <td className="max-w-[260px] truncate px-4 py-3 text-xs text-slate-600 dark:text-[#c8cce8]">
                              {r.notes ? (
                                <span
                                  className="cursor-pointer hover:underline"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setNotesPreview({
                                      title: `${r.type} Details`,
                                      body: r.notes,
                                    });
                                  }}
                                >
                                  {r.notes}
                                </span>
                              ) : (
                                "—"
                              )}
                            </td>

                            <td className="whitespace-nowrap px-4 py-3 text-right font-mono font-bold">
                              <span
                                className={
                                  isIn
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : "text-amber-600 dark:text-amber-400"
                                }
                              >
                                {isIn ? `+${fmtCurrency(r.amount)}` : `−${fmtCurrency(r.amount)}`}
                              </span>
                            </td>

                            <td className="whitespace-nowrap px-4 py-3 text-right font-mono font-bold">
                              <span
                                className={
                                  r.runningBalance > 0.01
                                    ? "text-amber-600 dark:text-amber-400"
                                    : r.runningBalance < -0.01
                                      ? "text-indigo-600 dark:text-indigo-400"
                                      : "text-slate-600 dark:text-slate-400"
                                }
                              >
                                {r.runningBalance > 0.01
                                  ? `Due ${fmtCurrency(r.runningBalance)}`
                                  : r.runningBalance < -0.01
                                    ? `Pay ${fmtCurrency(Math.abs(r.runningBalance))}`
                                    : "Settled"}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Notes Preview Dialog */}
      {notesPreview && (
        <NotesPreviewDialog
          title={notesPreview.title}
          body={notesPreview.body}
          onClose={() => setNotesPreview(null)}
        />
      )}

      {/* Trip Detail Modal */}
      {tripDetailOpen && (
        <AgencyTxTripDetailModal
          detail={tripDetailOpen}
          onClose={() => setTripDetailOpen(null)}
        />
      )}
    </div>
  );
}
