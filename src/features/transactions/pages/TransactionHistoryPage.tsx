import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  FileDown,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Wallet,
  X,
} from "lucide-react";
import {
  fetchAllAgencies,
  fetchDrivers,
  fetchCashInCashOutAgencyDetail,
  fetchCashInCashOutDriverDetail,
  type Agency,
  type AgencyCashInCashOutDetail,
  type Driver,
  type DriverCashInCashOutDetail,
} from "../api";
import {
  loadCashInCashOutUi,
  saveCashInCashOutUi,
  type CashInCashOutDetailTabId,
  type CashInCashOutTabId,
} from "../../cash-in-cash-out/cashInCashOutUiStorage";
import { formatAgencyLabel } from "../../../lib/agencyDisplay";
import {
  agencyNetGrandTotal,
  agencyNetRemaining,
} from "../agencyLedgerMetrics";
import {
  buildAgencyTxRows,
  type AgencyTxTripDetail,
  type AgencyTxType,
} from "../agencyTxRows";
import { sumVehicleAgencyCost } from "../vehicleAgencyLedgerMargin";
import { AgencyTxTripDetailModal } from "../components/AgencyTxTripDetailModal";
import {
  downloadAgencyTransactionHistoryPdf,
  type AgencyTxPdfColumnVisibility,
  type AgencyTxPdfSectionVisibility,
} from "../agencyTransactionHistoryPdf";
import { DatePicker } from "../../../components/ui/DatePicker";
import { todayIsoInAppTz } from "../../../lib/datePickerUtils";
import { APP_TIMEZONE } from "../../../lib/timePickerUtils";
import { authApi } from "../../auth/api";
import { useAuth } from "../../../hooks/useAuth";

type EntityTab = CashInCashOutTabId;
type DetailTabId = CashInCashOutDetailTabId;
type SortDir = "desc" | "asc";
type AgencyTypeFilter =
  | "all"
  | "Bulk Duty"
  | "Vehicle Trip"
  | "Payment Received"
  | "Payout to Agency"
  | "Offset"
  | "Bulk"
  | "Vehicle"
  | "Cash in"
  | "Cash out";
type DriverTypeFilter =
  | "all"
  | "Trip Bata"
  | "Bulk Duty Advance"
  | "Bulk Duty Bata"
  | "Reimbursement"
  | "Salary Paid"
  | "Advance Given"
  | "Advance Returned"
  | "Offset"
  | "Vehicle"
  | "Bulk"
  | "Salary"
  | "Advance";
type TypeFilter = AgencyTypeFilter | DriverTypeFilter;

type TxRow = {
  id: string;
  date: string | null;
  amount: number;
  /** Display label in Type column */
  type: string;
  /** Controls +/- amount color (money toward vs away from entity books) */
  flow: "in" | "out";
  method: string;
  notes: string;
  sortTime: number;
  tripDetail?: AgencyTxTripDetail;
};

function txTypeBadgeClass(type: string): string {
  switch (type) {
    case "Bulk":
    case "Bulk Duty":
      return "bg-indigo-50 text-indigo-700 dark:bg-[#242a57] dark:text-[#a5b4fc]";
    case "Vehicle":
    case "Vehicle Trip":
    case "Trip Bata":
      return "bg-sky-50 text-sky-700 dark:bg-[#0c2a3a] dark:text-[#7dd3fc]";
    case "Payment Received":
    case "Cash in":
      return "bg-emerald-50 text-emerald-700 dark:bg-[#0d3325] dark:text-[#34d399]";
    case "Salary":
    case "Salary Paid":
      return "bg-emerald-50 text-emerald-700 dark:bg-[#0d3325] dark:text-[#34d399]";
    case "Advance":
    case "Advance Given":
      return "bg-amber-50 text-amber-800 dark:bg-[#3d2e12] dark:text-[#fcd34d]";
    case "Advance Returned":
      return "bg-teal-50 text-teal-800 dark:bg-[#13352c] dark:text-[#5eead4]";
    case "Payout to Agency":
    case "Cash out":
      return "bg-amber-50 text-amber-800 dark:bg-[#3d2e12] dark:text-[#fcd34d]";
    case "Bulk Duty Advance":
    case "Bulk Duty Bata":
      return "bg-indigo-50 text-indigo-700 dark:bg-[#242a57] dark:text-[#a5b4fc]";
    case "Reimbursement":
      return "bg-purple-50 text-purple-700 dark:bg-[#2b1b4d] dark:text-[#d8b4fe]";
    case "Offset":
      return "bg-violet-50 text-violet-700 dark:bg-[#2c1d4d] dark:text-[#c4b5fd]";
    default:
      return "bg-slate-100 text-slate-600 dark:bg-[#252c4d] dark:text-[#8d94b8]";
  }
}

function partyListPill(
  remaining: number | null | undefined,
  kind: "Agency" | "Driver" | string,
) {
  if (remaining == null) return null;
  const rem = Math.round(Number(remaining) * 100) / 100;
  if (Math.abs(rem) < 0.01) {
    return {
      text: "Settled",
      cls: "bg-slate-100 text-slate-600 dark:bg-[#252c4d] dark:text-[#8d94b8]",
    };
  }
  if (kind === "Driver") {
    if (rem > 0) {
      return {
        text: `Pay ${fmtCardCurrency(rem)}`,
        cls: "bg-indigo-50 text-indigo-700 dark:bg-[#242a57] dark:text-[#a5b4fc]",
      };
    }
    return {
      text: `Credit ${fmtCardCurrency(Math.abs(rem))}`,
      cls: "bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-400",
    };
  } else {
    // Agency
    if (rem > 0) {
      return {
        text: `Due ${fmtCardCurrency(rem)}`,
        cls: "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300",
      };
    }
    return {
      text: `Credit ${fmtCardCurrency(Math.abs(rem))}`,
      cls: "bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-400",
    };
  }
}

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
    maximumFractionDigits: 0,
  })}`;
}

/** Card amounts without a leading + (minus only when negative). */
function fmtCardCurrency(n: number) {
  if (n < 0) return `−${fmtCurrency(n)}`;
  return fmtCurrency(n);
}

function parseSafeDate(date: string | null | undefined): Date | null {
  if (!date) return null;
  const raw = String(date).trim();
  if (!raw) return null;

  // DD-MM-YYYY or DD/MM/YYYY
  const dmy = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmy) {
    const day = parseInt(dmy[1], 10);
    const month = parseInt(dmy[2], 10) - 1;
    const year = parseInt(dmy[3], 10);
    const d = new Date(year, month, day, 12, 0, 0);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // YYYY-MM-DD or YYYY/MM/DD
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

function mongoIdTime(id?: string) {
  if (!id || !/^[a-f0-9]{24}$/i.test(id)) return 0;
  return parseInt(id.slice(0, 8), 16) * 1000;
}

function sortTime(date?: string | null, id?: string) {
  if (date) {
    const d = parseSafeDate(date);
    if (d && !Number.isNaN(d.getTime())) return d.getTime();
  }
  return mongoIdTime(id);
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
  // Calendar-only strings: keep the written day (no TZ shift).
  if (isDateOnlyString(raw)) {
    const x = parseSafeDate(raw);
    if (!x || Number.isNaN(x.getTime())) return "—";
    return x.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  }
  // Absolute instants → Indian calendar day.
  const x = new Date(raw);
  if (Number.isNaN(x.getTime())) return "—";
  return x.toLocaleDateString("en-IN", {
    timeZone: APP_TIMEZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatTime(d?: string | null) {
  if (!d) return "—";
  const raw = String(d).trim();
  if (!raw) return "—";
  // No wall-clock time on date-only values.
  if (isDateOnlyString(raw)) return "—";
  if (!/T|\d:\d/.test(raw)) return "—";
  const x = new Date(raw);
  if (Number.isNaN(x.getTime())) return "—";
  return x.toLocaleTimeString("en-IN", {
    timeZone: APP_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatMonth(d?: string | null) {
  if (!d) return "—";
  const raw = String(d).trim();
  if (!raw) return "—";
  if (isDateOnlyString(raw)) {
    const x = parseSafeDate(raw);
    if (!x || Number.isNaN(x.getTime())) return "—";
    return x.toLocaleString("en-IN", { month: "short", year: "numeric" });
  }
  const x = new Date(raw);
  if (Number.isNaN(x.getTime())) return "—";
  return x.toLocaleString("en-IN", {
    timeZone: APP_TIMEZONE,
    month: "short",
    year: "numeric",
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

function driverName(d: Driver) {
  const full = (d as { fullName?: string }).fullName?.trim();
  if (full) return full;
  return `${d.firstName ?? ""} ${d.lastName ?? ""}`.trim() || "Driver";
}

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

function buildDriverTxRows(detail: DriverCashInCashOutDetail): TxRow[] {
  const tables = detail?.tables;
  if (!tables) return [];

  const vehicle = (tables.vehicleTrips ?? [])
    .filter((t) => Number(t.driverSalary) > 0)
    .map((t) => {
      const route = [t.from, t.to].filter(Boolean).join(" → ");
      const tripLabel = t.tripNumber ? `Trip ${t.tripNumber}` : "Vehicle trip";
      const bata = Number(t.driverBata ?? t.driverSalary ?? 0);
      const personal = Number(t.personalExpense ?? 0);
      const breakdownText =
        t.driverBata != null || t.personalExpense != null
          ? ` (Trip bata: ₹${bata.toLocaleString("en-IN")}, Reimbursement: ₹${personal.toLocaleString("en-IN")})`
          : "";
      return {
        id: `vehicle-${t._id}`,
        date: t.date,
        amount: Number(t.driverSalary) || 0,
        type: "Trip Bata" as const,
        flow: "in" as const,
        method: "—",
        notes: [tripLabel, route, `Trip bata${breakdownText}`].filter(Boolean).join(" · "),
        sortTime: sortTime(t.date, t._id),
        tripDetail: { kind: "vehicle" as const, tripId: String(t._id) },
      };
    });

  const bulkTrips = (tables.bulkTripsAdvance ?? [])
    .filter((t) => Number(t.advancePaid) > 0)
    .map((t) => {
      const agency = t.agencyName?.trim() || "Agency";
      const vehicleNum = t.vehicleNumber?.trim() || "Vehicle";
      const adv = Number(t.advancePaid) || 0;
      return {
        id: `bulk-trip-${t._id}`,
        date: t.date,
        amount: adv,
        type: "Bulk Duty Advance" as const,
        flow: "in" as const,
        method: "—",
        notes: [agency, vehicleNum, `Bulk duty advance ₹${adv.toLocaleString("en-IN")}`].filter(Boolean).join(" · "),
        sortTime: sortTime(t.date, t._id),
        tripDetail: {
          kind: "bulk" as const,
          tripIds: [String(t._id)],
          agencyId: t.agencyId,
          agencyName: t.agencyName,
        },
      };
    });

  const bata = (tables.salaryPayments ?? []).map((r) => ({
    id: `salary-${r._id}`,
    date: r.date,
    amount: Number(r.amount) || 0,
    type: "Salary Paid" as const,
    flow: "out" as const,
    method: "—",
    notes: r.notes || "Salary / bata",
    sortTime: sortTime(r.date, r._id),
  }));

  const advances = (tables.advanceLedger ?? []).map((r) => ({
    id: `adv-${r._id}`,
    date: r.date,
    amount: Number(r.amount) || 0,
    type: "Advance Given" as const,
    flow: "out" as const,
    method: "—",
    notes: r.notes || "Advance given",
    sortTime: sortTime(r.date, r._id),
  }));

  const bulk = (tables.bulkAdvancePayouts ?? []).map((r) => ({
    id: `bulk-${r._id}`,
    date: r.paymentDate,
    amount: Number(r.amount) || 0,
    type: "Salary Paid" as const,
    flow: "out" as const,
    method: r.paymentMethod || "—",
    notes: r.notes?.trim() || "Salary",
    sortTime: sortTime(r.paymentDate, r._id),
  }));

  return [...vehicle, ...bulkTrips, ...bata, ...advances, ...bulk];
}

function apiErrMessage(err: unknown, fallback: string): string {
  if (!err || typeof err !== "object") return fallback;
  const ax = err as {
    code?: string;
    name?: string;
    response?: { status?: number; data?: { message?: string } };
    message?: string;
  };
  if (ax.code === "ERR_CANCELED" || ax.name === "CanceledError") return "";
  const status = ax.response?.status;
  const msg = ax.response?.data?.message?.trim();
  if (status === 404) return msg || "Record not found.";
  if (status === 403) return msg || "You don’t have access to this record.";
  if (msg) return msg;
  return fallback;
}

function inDateRange(date: string | null, from: string, to: string) {
  if (!from && !to) return true;
  if (!date) return false;
  const d = parseSafeDate(date);
  if (!d || Number.isNaN(d.getTime())) return false;
  const t = d.getTime();
  if (from) {
    const start = parseSafeDate(from);
    if (start) {
      start.setHours(0, 0, 0, 0);
      if (t < start.getTime()) return false;
    }
  }
  if (to) {
    const end = parseSafeDate(to);
    if (end) {
      end.setHours(23, 59, 59, 999);
      if (t > end.getTime()) return false;
    }
  }
  return true;
}

function monthKeyFromTripDate(date: string | null): string | null {
  if (!date) return null;
  const s = String(date).trim();
  if (!s) return null;
  // Pure calendar date → written month.
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s.slice(0, 7);
  const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${String(Number(dmy[2])).padStart(2, "0")}`;
  }
  // Instants (incl. ISO with time) → IST calendar month.
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return d
    .toLocaleDateString("en-CA", { timeZone: APP_TIMEZONE })
    .slice(0, 7);
}

/** Month filter for the transactions table only (`YYYY-MM` or all_time). */
function inDetailMonth(date: string | null, month: string) {
  if (!month || month === "all_time") return true;
  return monthKeyFromTripDate(date) === month;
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
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="notes-preview-title"
      onClick={onClose}
    >
      <div
        className="max-h-[min(70vh,420px)] w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-[var(--bg-card)] shadow-xl dark:border-[#252c4d]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-[#252c4d]">
          <h3
            id="notes-preview-title"
            className="text-sm font-bold text-slate-800 dark:text-[#eef0ff]"
          >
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
        <div className="max-h-[min(60vh,360px)] overflow-y-auto px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap text-slate-700 dark:text-[#c8cce8]">
          {body}
        </div>
      </div>
    </div>
  );
}

const AGENCY_TX_TYPES: AgencyTxType[] = [
  "Bulk",
  "Vehicle",
  "Cash in",
  "Cash out",
];

const DEFAULT_PDF_SECTIONS: AgencyTxPdfSectionVisibility = {
  ownerName: true,
  companyName: true,
  agencyHeading: true,
  grandTotal: true,
  paid: true,
  remaining: true,
};

const DEFAULT_PDF_COLUMNS: AgencyTxPdfColumnVisibility = {
  date: true,
  time: true,
  type: true,
  method: true,
  notes: true,
  amount: true,
};

function AgencyTxPdfExportDialog({
  agencyName,
  ownerName,
  companyName,
  summary,
  rows,
  onClose,
}: {
  agencyName: string;
  ownerName: string;
  companyName: string;
  summary: { grandTotal: number; paid: number; remaining: number };
  rows: TxRow[];
  onClose: () => void;
}) {
  const [sections, setSections] =
    useState<AgencyTxPdfSectionVisibility>(DEFAULT_PDF_SECTIONS);
  const [columns, setColumns] =
    useState<AgencyTxPdfColumnVisibility>(DEFAULT_PDF_COLUMNS);
  const [types, setTypes] = useState<AgencyTxType[]>([...AGENCY_TX_TYPES]);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const toggleType = (t: AgencyTxType) => {
    setTypes((prev) =>
      prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t],
    );
  };

  const generate = () => {
    setError(null);
    if (types.length === 0) {
      setError("Select at least one transaction type.");
      return;
    }
    if (
      !Object.values(sections).some(Boolean) &&
      !Object.values(columns).some(Boolean)
    ) {
      setError("Select at least one section or table column.");
      return;
    }
    setGenerating(true);
    try {
      downloadAgencyTransactionHistoryPdf({
        ownerName,
        companyName,
        agencyName,
        sections,
        columns,
        types,
        dateFrom,
        dateTo,
        summary,
        rows: rows.map((r) => ({
          date: r.date,
          amount: r.amount,
          type: r.type,
          flow: r.flow,
          method: r.method,
          notes: r.notes,
        })),
      });
      onClose();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to generate PDF.");
    } finally {
      setGenerating(false);
    }
  };

  const checkCls =
    "flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-medium text-slate-700 dark:border-[#252c4d] dark:text-[#c8cce8]";

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-black/45 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="flex max-h-[min(92vh,720px)] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-[var(--bg-card)] shadow-xl dark:border-[#252c4d]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-[#252c4d]">
          <div>
            <h3 className="text-sm font-bold text-slate-800 dark:text-[#eef0ff]">
              Export PDF
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-[#8d94b8]">
              Choose what to include for {agencyName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-[#252c4d]"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
          <section>
            <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#8d94b8]">
              Header & summary
            </h4>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {(
                [
                  ["ownerName", "Owner name"],
                  ["companyName", "Company name"],
                  ["agencyHeading", "Agency heading"],
                  ["grandTotal", "Grand total"],
                  ["paid", "Paid (Received)"],
                  ["remaining", "Remaining"],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className={checkCls}>
                  <input
                    type="checkbox"
                    checked={sections[key]}
                    onChange={(e) =>
                      setSections((s) => ({ ...s, [key]: e.target.checked }))
                    }
                  />
                  {label}
                </label>
              ))}
            </div>
          </section>

          <section>
            <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#8d94b8]">
              Table columns
            </h4>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {(
                [
                  ["date", "Date"],
                  ["time", "Time"],
                  ["type", "Type"],
                  ["method", "Method"],
                  ["notes", "Notes (full)"],
                  ["amount", "Amount"],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className={checkCls}>
                  <input
                    type="checkbox"
                    checked={columns[key]}
                    onChange={(e) =>
                      setColumns((c) => ({ ...c, [key]: e.target.checked }))
                    }
                  />
                  {label}
                </label>
              ))}
            </div>
          </section>

          <section>
            <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#8d94b8]">
              Transaction types in table
            </h4>
            <div className="flex flex-wrap gap-1.5">
              {AGENCY_TX_TYPES.map((t) => (
                <label key={t} className={checkCls}>
                  <input
                    type="checkbox"
                    checked={types.includes(t)}
                    onChange={() => toggleType(t)}
                  />
                  {t}
                </label>
              ))}
            </div>
          </section>

          <section>
            <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#8d94b8]">
              Table date range
            </h4>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-[#8d94b8]">
                From
                <DatePicker
                  value={dateFrom}
                  onChange={(v) => {
                    setDateFrom(v);
                    if (v && dateTo && dateTo < v) setDateTo("");
                  }}
                  className={`${fieldCls} mt-1`}
                />
              </label>
              <label className="block text-xs font-medium text-slate-600 dark:text-[#8d94b8]">
                To
                <DatePicker
                  value={dateTo}
                  min={dateFrom || undefined}
                  onChange={(v) => {
                    setDateTo(v);
                    if (v && dateFrom && v < dateFrom) setDateFrom("");
                  }}
                  className={`${fieldCls} mt-1`}
                />
              </label>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-400">
              Leave blank for all dates. Summary totals stay all-time.
            </p>
          </section>

          {error ? <p className="text-xs text-red-600">{error}</p> : null}
        </div>

        <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-slate-200 px-4 py-3 sm:flex-row sm:justify-end dark:border-[#252c4d]">
          <button
            type="button"
            onClick={onClose}
            disabled={generating}
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium dark:border-[#252c4d]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={generating}
            onClick={generate}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            {generating ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileDown className="h-4 w-4" />
            )}
            Generate PDF
          </button>
        </div>
      </div>
    </div>
  );
}

const fieldCls =
  "w-full rounded-[10px] border border-slate-200 bg-[var(--bg-card)] px-3 py-2 text-sm text-slate-800 outline-none focus:border-indigo-500 dark:border-[#252c4d] dark:text-[#eef0ff]";

export function TransactionHistoryPage() {
  const { user } = useAuth();
  const savedUi = useMemo(() => loadCashInCashOutUi(), []);
  const prevAgencyIdRef = useRef<string | null>(savedUi.selectedAgencyId);
  const prevDriverIdRef = useRef<string | null>(savedUi.selectedDriverId);
  const agencyReqSeq = useRef(0);
  const driverReqSeq = useRef(0);

  const [tab, setTab] = useState<EntityTab>(savedUi.tab);
  const [listSearch, setListSearch] = useState(savedUi.listSearch);

  const [agencies, setAgencies] = useState<Agency[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [listLoading, setListLoading] = useState(true);

  const [selectedAgencyId, setSelectedAgencyId] = useState<string | null>(
    savedUi.selectedAgencyId,
  );
  const [agencyDetailTab, setAgencyDetailTab] = useState<DetailTabId>(
    savedUi.agencyDetailTab,
  );
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(
    savedUi.selectedDriverId,
  );
  const [driverDetailTab, setDriverDetailTab] = useState<DetailTabId>(
    savedUi.driverDetailTab,
  );

  const [agencyDetail, setAgencyDetail] =
    useState<AgencyCashInCashOutDetail | null>(null);
  const [driverDetail, setDriverDetail] =
    useState<DriverCashInCashOutDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailMonth, setDetailMonth] = useState(savedUi.detailMonth);
  const [error, setError] = useState<string | null>(null);

  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [tableSearch, setTableSearch] = useState("");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [notesPreview, setNotesPreview] = useState<{
    title: string;
    body: string;
  } | null>(null);
  const [tripDetailOpen, setTripDetailOpen] =
    useState<AgencyTxTripDetail | null>(null);
  const [pdfExportOpen, setPdfExportOpen] = useState(false);
  const [pdfOwnerName, setPdfOwnerName] = useState("");
  const [pdfCompanyName, setPdfCompanyName] = useState("");
  const [pdfProfileLoading, setPdfProfileLoading] = useState(false);
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [filtersOpen, setFiltersOpen] = useState(false);

  const loadAgencies = useCallback(async () => {
    setListLoading(true);
    setError(null);
    try {
      const { agencies: list } = await fetchAllAgencies();
      setAgencies(list);
    } catch {
      setAgencies([]);
      setError("Failed to load agencies.");
    } finally {
      setListLoading(false);
    }
  }, []);

  const loadDrivers = useCallback(async () => {
    setListLoading(true);
    setError(null);
    try {
      const { drivers: list } = await fetchDrivers({ page: 1, limit: 300 });
      setDrivers(list ?? []);
    } catch {
      setDrivers([]);
      setError("Failed to load drivers.");
    } finally {
      setListLoading(false);
    }
  }, []);

  useEffect(() => {
    setTypeFilter("all");
    if (tab === "agencies") loadAgencies();
    else loadDrivers();
  }, [tab, loadAgencies, loadDrivers]);

  useEffect(() => {
    saveCashInCashOutUi({
      tab,
      selectedAgencyId,
      selectedDriverId,
      agencyDetailTab,
      driverDetailTab,
      detailMonth,
      listSearch,
    });
  }, [
    tab,
    selectedAgencyId,
    selectedDriverId,
    agencyDetailTab,
    driverDetailTab,
    detailMonth,
    listSearch,
  ]);

  useEffect(() => {
    if (listLoading || tab !== "agencies" || !selectedAgencyId) return;
    const exists = agencies.some(
      (a) => (a._id ?? a.id ?? "") === selectedAgencyId,
    );
    if (!exists) {
      setSelectedAgencyId(null);
      setAgencyDetail(null);
      setError(null);
    }
  }, [agencies, listLoading, tab, selectedAgencyId]);

  useEffect(() => {
    if (listLoading || tab !== "drivers" || !selectedDriverId) return;
    const exists = drivers.some(
      (d) => (d._id ?? d.id ?? "") === selectedDriverId,
    );
    if (!exists) {
      setSelectedDriverId(null);
      setDriverDetail(null);
      setError(null);
    }
  }, [drivers, listLoading, tab, selectedDriverId]);

  const loadAgencyDetail = useCallback(
    async (agencyId: string, month: string) => {
      const seq = ++agencyReqSeq.current;
      setDetailLoading(true);
      setError(null);
      try {
        const detail = await fetchCashInCashOutAgencyDetail(agencyId, month);
        if (seq !== agencyReqSeq.current) return;
        setAgencyDetail(detail);
      } catch (err) {
        if (seq !== agencyReqSeq.current) return;
        const msg = apiErrMessage(err, "Failed to load agency transactions.");
        if (!msg) return;
        setAgencyDetail(null);
        setError(msg);
      } finally {
        if (seq === agencyReqSeq.current) setDetailLoading(false);
      }
    },
    [],
  );

  const loadDriverDetail = useCallback(
    async (driverId: string, month: string) => {
      const seq = ++driverReqSeq.current;
      setDetailLoading(true);
      setError(null);
      try {
        const detail = await fetchCashInCashOutDriverDetail(driverId, month);
        if (seq !== driverReqSeq.current) return;
        setDriverDetail(detail);
      } catch (err) {
        if (seq !== driverReqSeq.current) return;
        const msg = apiErrMessage(err, "Failed to load driver transactions.");
        if (!msg) return;
        setDriverDetail(null);
        setError(msg);
      } finally {
        if (seq === driverReqSeq.current) setDetailLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (
      prevAgencyIdRef.current !== null &&
      prevAgencyIdRef.current !== selectedAgencyId
    ) {
      setAgencyDetailTab("trips");
      setError(null);
    }
    prevAgencyIdRef.current = selectedAgencyId;
  }, [selectedAgencyId]);

  useEffect(() => {
    if (
      prevDriverIdRef.current !== null &&
      prevDriverIdRef.current !== selectedDriverId
    ) {
      setDriverDetailTab("trips");
      setError(null);
    }
    prevDriverIdRef.current = selectedDriverId;
  }, [selectedDriverId]);

  // Wait until the sidebar list is loaded + selection is valid before fetching
  // detail — avoids 404/403 flashes from stale localStorage ids.
  useEffect(() => {
    if (tab !== "agencies") return;
    if (listLoading) return;
    if (!selectedAgencyId) {
      agencyReqSeq.current += 1;
      setAgencyDetail(null);
      setDetailLoading(false);
      return;
    }
    const exists = agencies.some(
      (a) => (a._id ?? a.id ?? "") === selectedAgencyId,
    );
    if (!exists) return;
    // Cards + payload are always all-time; month/search/sort only filter the table.
    loadAgencyDetail(selectedAgencyId, "all_time");
  }, [tab, selectedAgencyId, listLoading, agencies, loadAgencyDetail]);

  useEffect(() => {
    if (tab !== "drivers") return;
    if (listLoading) return;
    if (!selectedDriverId) {
      driverReqSeq.current += 1;
      setDriverDetail(null);
      setDetailLoading(false);
      return;
    }
    const exists = drivers.some(
      (d) => (d._id ?? d.id ?? "") === selectedDriverId,
    );
    if (!exists) return;
    // Cards + payload are always all-time; month/search/sort only filter the table.
    loadDriverDetail(selectedDriverId, "all_time");
  }, [tab, selectedDriverId, listLoading, drivers, loadDriverDetail]);

  const filteredAgencies = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    if (!q) return agencies;
    return agencies.filter((a) =>
      formatAgencyLabel(a).toLowerCase().includes(q),
    );
  }, [agencies, listSearch]);

  const filteredDrivers = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    if (!q) return drivers;
    return drivers.filter((d) => {
      const name = driverName(d).toLowerCase();
      const phone = String(d.phone ?? "").toLowerCase();
      return name.includes(q) || phone.includes(q);
    });
  }, [drivers, listSearch]);

  const agencyCards = useMemo(() => {
    if (!agencyDetail?.summary) return null;
    const bulk = agencyDetail.summary.cashInBulk;
    const cashOut = agencyDetail.summary.cashOutAgencyProfit;
    if (!bulk || !cashOut) return null;
    const bulkTotal = Number(bulk.fromTrips) || 0;
    // Vehicle portion = agency cost collected from the agency (not owner profit).
    const vehicleAgencyCost = sumVehicleAgencyCost(
      agencyDetail.tables?.vehicleTripsAgencyProfit ?? [],
    );
    const grandTotal = agencyNetGrandTotal(bulk, cashOut, vehicleAgencyCost);
    const received = Number(bulk.received) || 0;
    const paidOut = Number(cashOut.paid) || 0;
    const remaining = agencyNetRemaining(bulk, cashOut, vehicleAgencyCost);
    return {
      grandTotal,
      received,
      paidOut,
      remaining,
      bulkTotal,
      ownerProfit: vehicleAgencyCost,
      vehicleTotal: vehicleAgencyCost,
    };
  }, [agencyDetail]);

  const driverCards = useMemo(() => {
    if (!driverDetail?.summary) return null;
    const bata = driverDetail.summary.vehicleBata;
    const bulk = driverDetail.summary.bulkAdvance;
    if (!bata || !bulk) return null;
    const bulkTrips = Number(bulk.fromTrips) || 0;
    const vehicleTrips = Number(bata.fromTrips) || 0;
    const grandTotal = bulkTrips + vehicleTrips;
    const salaryPaid = Number(bata.paid) || 0;
    const advancesPaid = Number(bulk.paid) || 0;
    const paid = salaryPaid + advancesPaid;
    const driverBata = Number(bata.driverBata) || 0;
    const personalExpenses = Number(bata.personalExpenses) || 0;
    const bulkAmount = bulkTrips;
    return {
      grandTotal,
      paid,
      salaryPaid,
      advancesPaid,
      toPay: grandTotal - paid,
      driverBata,
      personalExpenses,
      bulkAmount,
    };
  }, [driverDetail]);

  const rawTxCount = useMemo(() => {
    if (tab === "agencies") {
      return agencyDetail ? buildAgencyTxRows(agencyDetail).length : 0;
    }
    return driverDetail ? buildDriverTxRows(driverDetail).length : 0;
  }, [tab, agencyDetail, driverDetail]);

  const txRows = useMemo(() => {
    const raw =
      tab === "agencies"
        ? agencyDetail
          ? (buildAgencyTxRows(agencyDetail) as TxRow[])
          : []
        : driverDetail
          ? buildDriverTxRows(driverDetail)
          : [];

    const q = tableSearch.trim().toLowerCase();
    let rows = raw.filter(
      (r) =>
        inDetailMonth(r.date, detailMonth) &&
        inDateRange(r.date, dateFrom, dateTo),
    );
    if (typeFilter !== "all") {
      rows = rows.filter((r) => r.type === typeFilter);
    }
    if (q) {
      rows = rows.filter((r) => {
        const hay = [
          r.amount.toString(),
          r.type,
          r.method,
          r.notes,
          formatDate(r.date),
          formatTime(r.date),
          formatMonth(r.date),
        ]
          .join(" ")
          .toLowerCase();
        return hay.includes(q);
      });
    }
    rows = [...rows].sort((a, b) =>
      sortDir === "desc" ? b.sortTime - a.sortTime : a.sortTime - b.sortTime,
    );

    return rows;
  }, [
    tab,
    agencyDetail,
    driverDetail,
    detailMonth,
    dateFrom,
    dateTo,
    tableSearch,
    sortDir,
    typeFilter,
  ]);

  const filterBadgeCount =
    (detailMonth !== "all_time" ? 1 : 0) +
    (dateFrom || dateTo ? 1 : 0) +
    (typeFilter !== "all" ? 1 : 0);

  const hasActiveFilters =
    filterBadgeCount > 0 || !!tableSearch.trim() || sortDir !== "desc";

  const clearFilters = () => {
    setDateFrom("");
    setDateTo("");
    setTableSearch("");
    setTypeFilter("all");
    setDetailMonth("all_time");
    setSortDir("desc");
  };

  const hasSelection =
    tab === "agencies" ? !!selectedAgencyId : !!selectedDriverId;

  const selectedTitle =
    tab === "agencies"
      ? (() => {
          const a = agencies.find((x) => (x._id ?? x.id) === selectedAgencyId);
          return a?.name?.trim() || agencyDetail?.agency.name || "Agency";
        })()
      : (() => {
          const d = drivers.find((x) => (x._id ?? x.id) === selectedDriverId);
          return d
            ? driverName(d)
            : (driverDetail?.driver.displayName ?? "Driver");
        })();

  const selectedSubtitle =
    tab === "agencies"
      ? agencies.find((x) => (x._id ?? x.id) === selectedAgencyId)?.phone ||
        (agencyDetail?.agency as { phone?: string })?.phone ||
        ""
      : drivers.find((x) => (x._id ?? x.id) === selectedDriverId)?.phone ||
        "";

  const clearDetail = () => {
    if (tab === "agencies") setSelectedAgencyId(null);
    else setSelectedDriverId(null);
  };

  const openAgencyPdfExport = useCallback(async () => {
    if (tab !== "agencies" || !agencyCards) return;
    setPdfOwnerName(String(user?.name ?? "").trim());
    setPdfCompanyName(String(user?.company ?? "").trim());
    setPdfExportOpen(true);
    setPdfProfileLoading(true);
    try {
      const profile = await authApi.getOwnerProfile();
      setPdfOwnerName(String(profile.name ?? "").trim());
      setPdfCompanyName(String(profile.company ?? "").trim());
    } catch {
      // keep auth fallbacks
    } finally {
      setPdfProfileLoading(false);
    }
  }, [tab, agencyCards, user]);

  const agencyPdfRows = useMemo(() => {
    if (!agencyDetail) return [] as TxRow[];
    return buildAgencyTxRows(agencyDetail) as TxRow[];
  }, [agencyDetail]);

  const refreshAll = () => {
    if (tab === "agencies") {
      loadAgencies();
      if (selectedAgencyId) loadAgencyDetail(selectedAgencyId, "all_time");
    } else {
      loadDrivers();
      if (selectedDriverId) loadDriverDetail(selectedDriverId, "all_time");
    }
  };

  const switchTab = (next: EntityTab) => {
    setTab(next);
    setListSearch("");
    setFiltersOpen(false);
    setDateFrom("");
    setDateTo("");
    setTableSearch("");
    setTypeFilter("all");
    setSortDir("desc");
    setError(null);
    agencyReqSeq.current += 1;
    driverReqSeq.current += 1;
    setAgencyDetail(null);
    setDriverDetail(null);
  };

  const receivedPct =
    tab === "agencies" && agencyCards && agencyCards.grandTotal
      ? Math.min(
          100,
          Math.round(
            (agencyCards.received / Math.abs(agencyCards.grandTotal)) * 100,
          ),
        )
      : tab === "drivers" && driverCards && driverCards.grandTotal
        ? Math.min(
            100,
            Math.round((driverCards.paid / driverCards.grandTotal) * 100),
          )
        : 0;

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-[var(--bg-main)]">
      {/* Top bar */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-[var(--bg-card)] px-4 py-3.5 sm:px-7 dark:border-[#252c4d]">
        <div className="min-w-0">
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-[#eef0ff]">
            Transaction history
          </h1>
          <p className="text-xs text-slate-500 dark:text-[#8d94b8]">
            Every payment in and out, by agency or driver
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Link
            to="/transaction"
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 px-4 py-2.5 text-sm font-bold text-white shadow-[0_6px_16px_-6px_#4f46e5] transition hover:-translate-y-px"
          >
            <Plus className="h-4 w-4" />
            <span className="hidden sm:inline">New transaction</span>
            <span className="sm:hidden">New</span>
          </Link>
          <button
            type="button"
            onClick={refreshAll}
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
            aria-label="Dismiss error"
          >
            ✕
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 gap-0 p-0 sm:gap-5 sm:p-5">
        {/* Entity list */}
        <section
          className={`flex min-h-0 w-full shrink-0 flex-col overflow-hidden border-slate-200 bg-[var(--bg-card)] sm:w-[300px] sm:rounded-2xl sm:border lg:w-[320px] dark:border-[#252c4d] ${
            hasSelection ? "hidden sm:flex" : "flex"
          }`}
        >
          <div className="shrink-0 space-y-3 border-b border-slate-100 p-3.5 dark:border-[#252c4d]">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-[var(--bg-main)] p-1">
              {(
                [
                  ["agencies", "🏢 Agencies"],
                  ["drivers", "👤 Drivers"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => switchTab(id)}
                  className={`rounded-[9px] py-2 text-xs font-bold transition ${
                    tab === id
                      ? "bg-[var(--bg-card)] text-indigo-600 shadow-sm dark:text-[#a5b4fc]"
                      : "text-slate-500 hover:text-slate-800 dark:text-[#8d94b8]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-[var(--bg-main)] px-3 transition focus-within:border-indigo-500 dark:border-[#252c4d]">
              <Search className="h-4 w-4 shrink-0 text-slate-400" />
              <input
                value={listSearch}
                onChange={(e) => setListSearch(e.target.value)}
                placeholder={
                  tab === "agencies" ? "Search agencies…" : "Search drivers…"
                }
                className="w-full border-0 bg-transparent py-2.5 text-sm outline-none placeholder:text-slate-400 dark:text-[#eef0ff] dark:placeholder:text-[#8d94b8]"
              />
            </label>
          </div>

          <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5">
            {listLoading ? (
              Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="h-[60px] animate-pulse rounded-[14px] bg-slate-100 dark:bg-white/5"
                />
              ))
            ) : tab === "agencies" ? (
              filteredAgencies.length === 0 ? (
                <EmptyList label="No match" hint="Try a different name." />
              ) : (
                filteredAgencies.map((a, i) => {
                  const id = a._id ?? a.id ?? "";
                  const name = a.name?.trim() || "Agency";
                  const phone = a.phone || "";
                  const sel = id === selectedAgencyId;
                  const remaining =
                    sel && agencyCards != null
                      ? agencyCards.remaining
                      : a.remainingAmount;
                  return (
                    <EntityRow
                      key={id}
                      name={name}
                      phone={phone}
                      kind="Agency"
                      color={avatarColor(i)}
                      selected={sel}
                      remaining={remaining}
                      onClick={() => setSelectedAgencyId(id)}
                    />
                  );
                })
              )
            ) : filteredDrivers.length === 0 ? (
              <EmptyList label="No match" hint="Try a different name." />
            ) : (
              filteredDrivers.map((d, i) => {
                const name = driverName(d);
                const sel = d._id === selectedDriverId;
                const remaining =
                  sel && driverCards != null ? driverCards.toPay : undefined;
                return (
                  <EntityRow
                    key={d._id}
                    name={name}
                    phone={d.phone || ""}
                    kind="Driver"
                    color={avatarColor(i)}
                    selected={sel}
                    remaining={remaining}
                    onClick={() => setSelectedDriverId(d._id)}
                  />
                );
              })
            )}
          </div>
        </section>

        {/* Detail pane */}
        <section
          className={`min-h-0 min-w-0 flex-1 overflow-hidden ${
            hasSelection ? "flex flex-col" : "hidden sm:flex sm:flex-col"
          }`}
        >
          {!hasSelection ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-200 bg-[var(--bg-card)] p-8 text-center dark:border-[#252c4d]">
              <Wallet className="h-10 w-10 text-slate-300 dark:text-slate-600" />
              <p className="text-[15px] font-bold text-slate-800 dark:text-[#eef0ff]">
                Select an {tab === "agencies" ? "agency" : "driver"}
              </p>
              <p className="max-w-xs text-xs text-slate-500 dark:text-[#8d94b8]">
                View money summary and full transaction history with filters.
              </p>
            </div>
          ) : detailLoading && !agencyDetail && !driverDetail ? (
            <div className="flex flex-1 items-center justify-center rounded-2xl border border-slate-200 bg-[var(--bg-card)] dark:border-[#252c4d]">
              <Loader2 className="h-7 w-7 animate-spin text-indigo-500" />
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden sm:pr-0.5">
              <div className="flex items-start gap-2">
                <button
                  type="button"
                  className="mt-1 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 sm:hidden dark:hover:bg-white/5"
                  onClick={clearDetail}
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
                <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="truncate text-[22px] font-extrabold tracking-tight text-slate-900 dark:text-[#eef0ff]">
                      {selectedTitle}
                      {selectedSubtitle &&
                      selectedSubtitle !== "Agency" &&
                      selectedSubtitle !== "Driver" &&
                      !selectedTitle.includes(selectedSubtitle)
                        ? ` · ${selectedSubtitle}`
                        : ""}
                    </h2>
                    <p className="text-[13px] text-slate-500 dark:text-[#8d94b8]">
                      Transaction history
                      {detailLoading ? " · Updating…" : ""}
                    </p>
                  </div>
                  {tab === "agencies" && agencyCards ? (
                    <button
                      type="button"
                      onClick={() => void openAgencyPdfExport()}
                      disabled={pdfProfileLoading}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-60 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
                    >
                      {pdfProfileLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <FileDown className="h-3.5 w-3.5" />
                      )}
                      PDF
                    </button>
                  ) : null}
                </div>
              </div>

              {/* KPIs */}
              {tab === "agencies" && agencyCards && (
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                  <div className="rounded-[18px] bg-gradient-to-br from-indigo-900 to-violet-700 px-5 py-[18px] text-white">
                    <span className="block text-[13px] font-bold">
                      Total Billed
                    </span>
                    <small className="text-xs text-white/75">
                      Bulk {fmtCurrency(agencyCards.bulkTotal)}
                      {agencyCards.vehicleTotal > 0
                        ? ` · Vehicle ${fmtCurrency(agencyCards.vehicleTotal)}`
                        : ""}
                    </small>
                    <b className="mt-2 block text-[28px] font-extrabold tracking-tight">
                      {fmtCardCurrency(agencyCards.grandTotal)}
                    </b>
                  </div>
                  <div className="rounded-[18px] border border-slate-200 bg-[var(--bg-card)] px-5 py-[18px] dark:border-[#252c4d]">
                    <span className="block text-[13px] font-bold text-slate-800 dark:text-[#eef0ff]">
                      Received
                    </span>
                    <small className="text-xs text-slate-500 dark:text-[#8d94b8]">
                      {agencyCards.paidOut > 0
                        ? `Paid out ${fmtCurrency(agencyCards.paidOut)}`
                        : "Money received from agency"}
                    </small>
                    <b className="mt-2 block text-[28px] font-extrabold tracking-tight text-emerald-600 dark:text-[#34d399]">
                      {fmtCurrency(agencyCards.received)}
                    </b>
                    <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-[#252c4d]">
                      <div
                        className="h-full min-w-[3px] rounded-full bg-emerald-500"
                        style={{ width: `${receivedPct}%` }}
                      />
                    </div>
                  </div>
                  <div className="rounded-[18px] border border-slate-200 bg-[var(--bg-card)] px-5 py-[18px] dark:border-[#252c4d]">
                    <span className="block text-[13px] font-bold text-slate-800 dark:text-[#eef0ff]">
                      {agencyCards.remaining >= 0 ? "Outstanding" : "Credit"}
                    </span>
                    <small className="text-xs text-slate-500 dark:text-[#8d94b8]">
                      {agencyCards.remaining >= 0
                        ? "Agency owes you"
                        : "Credit · you owe agency"}
                    </small>
                    <b className="mt-2 block text-[28px] font-extrabold tracking-tight text-indigo-600 dark:text-[#a5b4fc]">
                      {fmtCardCurrency(agencyCards.remaining)}
                    </b>
                  </div>
                </div>
              )}

              {tab === "drivers" && driverCards && (
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                  <div className="rounded-[18px] bg-gradient-to-br from-indigo-900 to-violet-700 px-5 py-[18px] text-white">
                    <span className="block text-[13px] font-bold">
                      Total Earned
                    </span>
                    <b className="mt-1.5 mb-2 block text-[28px] font-extrabold tracking-tight">
                      {fmtCurrency(driverCards.grandTotal)}
                    </b>
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <span className="inline-flex items-center rounded-md bg-white/15 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs">
                        Trip Bata: {fmtCurrency(driverCards.driverBata)}
                      </span>
                      <span className="inline-flex items-center rounded-md bg-white/15 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs">
                        Reimbursements: {fmtCurrency(driverCards.personalExpenses)}
                      </span>
                      <span className="inline-flex items-center rounded-md bg-white/15 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs">
                        Bulk Duty: {fmtCurrency(driverCards.bulkAmount)}
                      </span>
                    </div>
                  </div>
                  <div className="rounded-[18px] border border-slate-200 bg-[var(--bg-card)] px-5 py-[18px] dark:border-[#252c4d]">
                    <span className="block text-[13px] font-bold dark:text-[#eef0ff]">
                      Paid
                    </span>
                    <small className="text-xs text-slate-500 dark:text-[#8d94b8]">
                      Salary {fmtCurrency(driverCards.salaryPaid)} · Advances {fmtCurrency(driverCards.advancesPaid)}
                    </small>
                    <b className="mt-2 block text-[28px] font-extrabold text-emerald-600 dark:text-[#34d399]">
                      {fmtCurrency(driverCards.paid)}
                    </b>
                    <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-[#252c4d]">
                      <div
                        className="h-full min-w-[3px] rounded-full bg-emerald-500"
                        style={{ width: `${receivedPct}%` }}
                      />
                    </div>
                  </div>
                  <div className="rounded-[18px] border border-slate-200 bg-[var(--bg-card)] px-5 py-[18px] dark:border-[#252c4d]">
                    <span className="block text-[13px] font-bold dark:text-[#eef0ff]">
                      Payable
                    </span>
                    <small className="text-xs text-slate-500 dark:text-[#8d94b8]">
                      You owe driver
                    </small>
                    <b className="mt-2 block text-[28px] font-extrabold text-indigo-600 dark:text-[#a5b4fc]">
                      {fmtCardCurrency(driverCards.toPay)}
                    </b>
                  </div>
                </div>
              )}

              {/* Transactions card — table scrolls inside fixed pane */}
              <div
                className={`flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-[var(--bg-card)] dark:border-[#252c4d] ${
                  detailLoading ? "opacity-70" : ""
                }`}
              >
                <div className="flex flex-wrap items-center gap-2.5 px-4 py-3.5">
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-[#eef0ff]">
                    Transactions
                  </h3>
                  <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-bold text-indigo-600 dark:bg-[#242a57] dark:text-[#a5b4fc]">
                    {txRows.length}
                  </span>
                  <label className="flex w-40 shrink-0 items-center gap-2 rounded-xl border border-slate-200 bg-[var(--bg-main)] px-2.5 sm:w-44 dark:border-[#252c4d]">
                    <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <input
                      value={tableSearch}
                      onChange={(e) => setTableSearch(e.target.value)}
                      placeholder="Search…"
                      className="w-full min-w-0 border-0 bg-transparent py-2 text-sm outline-none dark:text-[#eef0ff]"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setSortDir((s) => (s === "desc" ? "asc" : "desc"))
                    }
                    className="rounded-[10px] border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-500 transition hover:bg-[var(--bg-main)] dark:border-[#252c4d] dark:text-[#8d94b8]"
                    title="Change sort order"
                  >
                    {sortDir === "desc" ? "↓ Newest" : "↑ Oldest"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFiltersOpen((o) => !o)}
                    aria-expanded={filtersOpen}
                    className={`inline-flex items-center gap-1.5 rounded-[10px] border px-3 py-2 text-xs font-semibold transition ${
                      filtersOpen || filterBadgeCount
                        ? "border-indigo-500 bg-indigo-50 text-indigo-600 dark:border-indigo-400 dark:bg-[#242a57] dark:text-[#a5b4fc]"
                        : "border-slate-200 text-slate-500 hover:bg-[var(--bg-main)] dark:border-[#252c4d] dark:text-[#8d94b8]"
                    }`}
                  >
                    <Settings2 className="h-3.5 w-3.5" />
                    Filters
                    {filterBadgeCount > 0 && (
                      <em className="not-italic rounded-full bg-indigo-600 px-1.5 text-[11px] font-bold text-white">
                        {filterBadgeCount}
                      </em>
                    )}
                  </button>
                </div>

                {!filtersOpen && filterBadgeCount > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 px-4 pb-2.5">
                    {detailMonth !== "all_time" && (
                      <ActivePill
                        label={
                          MONTH_OPTIONS.find((o) => o.value === detailMonth)
                            ?.label || detailMonth
                        }
                        onClear={() => setDetailMonth("all_time")}
                      />
                    )}
                    {(dateFrom || dateTo) && (
                      <ActivePill
                        label={`${dateFrom || "…"} → ${dateTo || "…"}`}
                        onClear={() => {
                          setDateFrom("");
                          setDateTo("");
                        }}
                      />
                    )}
                    {typeFilter !== "all" && (
                      <ActivePill
                        label={typeFilter}
                        onClear={() => setTypeFilter("all")}
                      />
                    )}
                    <button
                      type="button"
                      onClick={clearFilters}
                      className="ml-1 text-xs font-bold text-indigo-600 dark:text-[#a5b4fc]"
                    >
                      Clear all
                    </button>
                  </div>
                )}

                {filtersOpen && (
                  <div className="flex flex-wrap items-center gap-2.5 border-y border-slate-200 bg-[var(--bg-main)] px-4 py-2.5 dark:border-[#252c4d]">
                    <select
                      value={detailMonth}
                      onChange={(e) => setDetailMonth(e.target.value)}
                      aria-label="Month"
                      className={fieldCls + " max-w-[180px]"}
                    >
                      {MONTH_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-1.5 text-slate-400">
                      <DatePicker
                        value={dateFrom}
                        onChange={(v) => {
                          setDateFrom(v);
                          if (v && dateTo && dateTo < v) setDateTo("");
                        }}
                        aria-label="From date"
                        className={fieldCls}
                      />
                      <span>→</span>
                      <DatePicker
                        value={dateTo}
                        min={dateFrom || undefined}
                        onChange={(v) => {
                          setDateTo(v);
                          if (v && dateFrom && v < dateFrom) setDateFrom("");
                        }}
                        aria-label="To date"
                        className={fieldCls}
                      />
                    </div>
                    <div className="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-[var(--bg-card)] p-1 dark:border-[#252c4d]">
                      {(tab === "drivers"
                        ? ([
                            ["all", "All"],
                            ["Trip Bata", "Trip Bata"],
                            ["Bulk Duty Advance", "Bulk Duty Advance"],
                            ["Salary Paid", "Salary Paid"],
                            ["Advance Given", "Advance Given"],
                          ] as const)
                        : ([
                            ["all", "All"],
                            ["Bulk Duty", "Bulk Duty"],
                            ["Vehicle Trip", "Vehicle Trip"],
                            ["Payment Received", "Payment Received"],
                            ["Payout to Agency", "Payout to Agency"],
                          ] as const)
                      ).map(([k, label]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setTypeFilter(k)}
                          className={`rounded-[9px] px-3 py-1.5 text-xs font-semibold transition ${
                            typeFilter === k
                              ? "bg-[var(--bg-main)] text-indigo-600 shadow-sm dark:text-[#a5b4fc]"
                              : "text-slate-500 dark:text-[#8d94b8]"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={clearFilters}
                        className="ml-auto text-xs font-bold text-indigo-600 dark:text-[#a5b4fc]"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                )}

                {txRows.length === 0 ? (
                  <div className="px-4 py-11 text-center text-slate-500 dark:text-[#8d94b8]">
                    <b className="mb-1 block text-[15px] text-slate-800 dark:text-[#eef0ff]">
                      {rawTxCount
                        ? "Nothing matches these filters"
                        : "No transactions yet"}
                    </b>
                    {rawTxCount
                      ? "Clear the filters to see all entries."
                      : `Record a payment for ${selectedTitle} to see it here.`}
                  </div>
                ) : (
                  <div className="min-h-0 flex-1 overflow-auto overscroll-contain">
                    <table className="w-full min-w-[640px] border-collapse text-sm">
                      <thead>
                        <tr className="bg-[var(--bg-main)] text-left text-xs font-semibold text-slate-500 dark:text-[#8d94b8]">
                          <th className="px-[18px] py-2.5">Date &amp; Time</th>
                          <th className="px-[18px] py-2.5">Type</th>
                          <th className="px-[18px] py-2.5">Method</th>
                          <th className="px-[18px] py-2.5">Notes</th>
                          <th className="px-[18px] py-2.5 text-right">
                            Amount
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {txRows.map((r) => {
                          const isIn = r.flow === "in";
                          const canOpenTripDetail =
                            (r.type === "Bulk" ||
                              r.type === "Bulk Duty" ||
                              r.type === "Vehicle" ||
                              r.type === "Vehicle Trip" ||
                              r.type === "Trip Bata" ||
                              r.type === "Bulk Duty Advance") &&
                            Boolean(r.tripDetail);
                          return (
                            <tr
                              key={r.id}
                              className={`border-t border-slate-100 hover:bg-[var(--bg-main)] dark:border-[#252c4d] ${
                                canOpenTripDetail ? "cursor-pointer" : ""
                              }`}
                              onClick={() => {
                                if (canOpenTripDetail && r.tripDetail) {
                                  setTripDetailOpen(r.tripDetail);
                                }
                              }}
                            >
                              <td className="whitespace-nowrap px-[18px] py-3.5">
                                <div className="font-medium text-slate-800 dark:text-[#eef0ff]">
                                  {formatDate(r.date)}
                                </div>
                                {formatTime(r.date) !== "—" && (
                                  <div className="font-mono text-xs text-slate-400 dark:text-[#8d94b8]">
                                    {formatTime(r.date)}
                                  </div>
                                )}
                              </td>
                              <td className="px-[18px] py-3.5">
                                <span
                                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${txTypeBadgeClass(
                                    r.type,
                                  )}`}
                                >
                                  {r.type}
                                </span>
                              </td>
                              <td className="px-[18px] py-3.5 capitalize text-slate-600 dark:text-[#8d94b8]">
                                {String(r.method).replace(/_/g, " ")}
                              </td>
                              <td className="max-w-[240px] px-[18px] py-3.5 text-slate-500 dark:text-[#8d94b8]">
                                {r.notes ? (
                                  <button
                                    type="button"
                                    title={r.notes}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setNotesPreview({
                                        title: `${r.type} · Notes`,
                                        body: r.notes,
                                      });
                                    }}
                                    className="block w-full truncate text-left text-slate-500 underline-offset-2 hover:text-indigo-600 hover:underline dark:text-[#8d94b8] dark:hover:text-[#a5b4fc]"
                                  >
                                    {r.notes}
                                  </button>
                                ) : (
                                  "—"
                                )}
                              </td>
                              <td
                                className={`whitespace-nowrap px-[18px] py-3.5 text-right font-extrabold tabular-nums ${
                                  isIn
                                    ? "text-emerald-600 dark:text-[#34d399]"
                                    : "text-rose-600 dark:text-[#fda4af]"
                                }`}
                              >
                                {isIn ? "+" : "−"}
                                {fmtCurrency(r.amount)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
      {notesPreview && (
        <NotesPreviewDialog
          title={notesPreview.title}
          body={notesPreview.body}
          onClose={() => setNotesPreview(null)}
        />
      )}
      {tripDetailOpen && (
        <AgencyTxTripDetailModal
          detail={tripDetailOpen}
          agencyId={
            (tripDetailOpen.kind === "bulk" && tripDetailOpen.agencyId) ||
            selectedAgencyId ||
            ""
          }
          agencyName={
            (tripDetailOpen.kind === "bulk" && tripDetailOpen.agencyName) ||
            (tab === "agencies" ? selectedTitle : "")
          }
          resolveAgencyLabel={(agencyName) => {
            if (!agencyName?.trim()) return "—";
            const match = agencies.find(
              (a) =>
                String(a.name || "")
                  .trim()
                  .toLowerCase() === agencyName.trim().toLowerCase(),
            );
            return match ? formatAgencyLabel(match) : agencyName;
          }}
          onClose={() => setTripDetailOpen(null)}
          onUpdated={() => {
            if (tab === "agencies" && selectedAgencyId) {
              void loadAgencyDetail(selectedAgencyId, detailMonth);
            } else if (tab === "drivers" && selectedDriverId) {
              void loadDriverDetail(selectedDriverId, detailMonth);
            }
          }}
        />
      )}
      {pdfExportOpen && tab === "agencies" && agencyCards && (
        <AgencyTxPdfExportDialog
          agencyName={selectedTitle}
          ownerName={pdfOwnerName}
          companyName={pdfCompanyName}
          summary={{
            grandTotal: agencyCards.grandTotal,
            paid: agencyCards.received,
            remaining: agencyCards.remaining,
          }}
          rows={agencyPdfRows}
          onClose={() => setPdfExportOpen(false)}
        />
      )}
    </div>
  );
}

function EntityRow({
  name,
  phone,
  kind,
  color,
  selected,
  remaining,
  onClick,
}: {
  name: string;
  phone: string;
  kind: string;
  color: string;
  selected: boolean;
  remaining?: number | null;
  onClick: () => void;
}) {
  const pill = partyListPill(remaining, kind);
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-[14px] border p-2.5 text-left transition ${
        selected
          ? "border-indigo-500 bg-indigo-50/80 dark:border-indigo-400 dark:bg-[#242a57]"
          : "border-transparent hover:bg-[var(--bg-main)] dark:hover:bg-white/[0.04]"
      }`}
    >
      <span
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[13px] font-extrabold text-white"
        style={{ background: color }}
      >
        {initials(name)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-1.5">
          <span className="block truncate text-sm font-bold text-slate-900 dark:text-[#eef0ff]">
            {name}
          </span>
          {pill && (
            <span
              className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${pill.cls}`}
            >
              {pill.text}
            </span>
          )}
        </span>
        <span className="block truncate text-xs text-slate-500 dark:text-[#8d94b8]">
          {phone || kind}
        </span>
      </span>
    </button>
  );
}

function EmptyList({ label, hint }: { label: string; hint: string }) {
  return (
    <div className="px-4 py-10 text-center text-slate-500 dark:text-[#8d94b8]">
      <b className="mb-1 block text-[15px] text-slate-800 dark:text-[#eef0ff]">
        {label}
      </b>
      {hint}
    </div>
  );
}

function ActivePill({
  label,
  onClear,
}: {
  label: string;
  onClear: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClear}
      className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-600 dark:bg-[#242a57] dark:text-[#a5b4fc]"
    >
      {label}
      <X className="h-3 w-3" />
    </button>
  );
}
