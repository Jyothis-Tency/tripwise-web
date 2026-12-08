import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Building2,
  History,
  Loader2,
  Pencil,
  Phone,
  Repeat,
  Plus,
  Search,
} from "lucide-react";
import {
  fetchParties,
  fetchPartyLedger,
  type PartyItem,
  type PartyLedgerResponse,
} from "../../transactions/api";
import { formatRupees } from "../../transactions/labels.en";
import { EmptyState } from "../../../components/ui/EmptyState";
import { DatePicker } from "../../../components/ui/DatePicker";
import { AgencyTxTripDetailModal } from "../../transactions/components/AgencyTxTripDetailModal";
import type { AgencyTxTripDetail } from "../../transactions/agencyTxRows";
import { todayIsoInAppTz } from "../../../lib/datePickerUtils";
import { AddPartyModal } from "./AddPartyModal";
import { ConvertPartyModal } from "./ConvertPartyModal";
import { DriverTabContent } from "./DriverDetail";
import { EditDriverModal } from "./EditDriverModal";
import { fetchDriverById, type Driver } from "../api";

const AVATAR_COLORS = [
  "#4f46e5",
  "#0ea5a4",
  "#e5484d",
  "#f59e0b",
  "#7c3aed",
  "#0891b2",
  "#db2777",
];

function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w[0])
      .slice(0, 2)
      .join("")
      .toUpperCase() || "?"
  );
}

function isDual(p: PartyItem) {
  return p.roles.includes("agency") && p.roles.includes("driver");
}

const PartyCard = memo(function PartyCard({
  party,
  index,
  selected,
  onSelect,
}: {
  party: PartyItem;
  index: number;
  selected: boolean;
  onSelect: (p: PartyItem) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onSelect(party)}
      className={`flex w-full items-start gap-3 rounded-[14px] border px-3 py-3 text-left transition ${
        selected
          ? "border-indigo-500 bg-indigo-50/70 dark:bg-[#242a57]"
          : "border-transparent hover:bg-[var(--bg-main)]"
      }`}
    >
      <div
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
        style={{ backgroundColor: AVATAR_COLORS[index % AVATAR_COLORS.length] }}
      >
        {initials(party.name)}
      </div>
      <div className="min-w-0 flex-1">
        <p
          title={party.name}
          className="break-words text-sm font-bold leading-snug text-slate-900 dark:text-[#eef0ff]"
        >
          {party.name}
        </p>
        <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-[#8d94b8]">
          {party.phone || "No phone"}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5">
          {isDual(party) ? (
            <span className="shrink-0 rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold leading-none text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
              Driver + Agency
            </span>
          ) : (
            <span className="shrink-0 rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold leading-none text-sky-700 dark:bg-sky-500/20 dark:text-sky-300">
              Agency
            </span>
          )}
          {party.balance.pending ? (
            <span className="h-[20px] w-24 animate-pulse rounded-md bg-slate-200 dark:bg-white/10" />
          ) : (
            <span
              className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-bold tabular-nums ${party.balance.pillCls}`}
            >
              {party.balance.pillText}
            </span>
          )}
        </div>
      </div>
    </button>
  );
});

function StatCard({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: number;
  sub: string;
  tone: string;
}) {
  return (
    <div className={`rounded-xl border p-3.5 ${tone}`}>
      <div className="text-lg font-extrabold tabular-nums text-slate-900 dark:text-white">
        {formatRupees(value)}
      </div>
      <div className="mt-0.5 text-xs font-bold text-slate-700 dark:text-[#c8cce8]">{label}</div>
      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-[#8d94b8]">{sub}</div>
    </div>
  );
}

/** Row date (ISO or DD-MM-YYYY) -> "YYYY-MM-DD" ("" if unparseable). */
function rowIsoDate(raw: string | null | undefined): string {
  const v = String(raw ?? "").trim();
  if (!v) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  const m = v.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

function buildMonthOptions() {
  const opts = [
    { value: "all", label: "All time" },
    { value: "custom", label: "Custom range" },
  ];
  const [y0, m0] = todayIsoInAppTz().split("-").map(Number);
  for (let i = 0; i < 24; i++) {
    let year = y0;
    let month = m0 - i;
    while (month <= 0) {
      month += 12;
      year -= 1;
    }
    opts.push({
      value: `${year}-${String(month).padStart(2, "0")}`,
      label: new Date(year, month - 1, 1).toLocaleString("en-IN", {
        month: "short",
        year: "numeric",
      }),
    });
  }
  return opts;
}
const TRIP_MONTH_OPTIONS = buildMonthOptions();
const TRIPS_PAGE = 50;

type DetailTab = "summary" | "details" | "salary";

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-[#8d94b8]">
      {children}
    </h3>
  );
}

function PartyDetail({
  party,
  onBack,
  onConverted,
  onTripChanged,
}: {
  party: PartyItem;
  onBack: () => void;
  onConverted: () => void;
  onTripChanged: () => void;
}) {
  const dual = isDual(party);
  const [ledger, setLedger] = useState<PartyLedgerResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<DetailTab>("summary");
  const [driver, setDriver] = useState<Driver | null>(null);
  const [driverLoading, setDriverLoading] = useState(dual);
  const [editing, setEditing] = useState(false);
  const [converting, setConverting] = useState(false);
  const [driverReload, setDriverReload] = useState(0);
  const [ledgerReload, setLedgerReload] = useState(0);

  useEffect(() => {
    if (!dual || !party.driverId) return;
    let cancelled = false;
    fetchDriverById(party.driverId)
      .then((d) => {
        if (!cancelled) setDriver(d);
      })
      .catch(() => {
        if (!cancelled) setDriver(null);
      })
      .finally(() => {
        if (!cancelled) setDriverLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [dual, party.driverId, driverReload]);

  useEffect(() => {
    let cancelled = false;
    fetchPartyLedger(party.id, { role: dual ? "all" : "agency" })
      .then((res) => {
        if (!cancelled) setLedger(res);
      })
      .catch(() => {
        if (!cancelled) setLedger(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [party.id, dual, ledgerReload]);

  const b = party.balance;
  // Trips only (bulk + vehicle); money in/out entries live in "Full account".
  const [tripMonth, setTripMonth] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [tripLimit, setTripLimit] = useState(TRIPS_PAGE);
  const [tripDetail, setTripDetail] = useState<AgencyTxTripDetail | null>(null);

  const openTrip = (r: { refs?: { tripId?: string; agencyTripId?: string } }) => {
    if (r.refs?.tripId) {
      setTripDetail({ kind: "vehicle", tripId: r.refs.tripId });
    } else if (r.refs?.agencyTripId) {
      setTripDetail({
        kind: "bulk",
        tripIds: [r.refs.agencyTripId],
        agencyId: party.agencyId || undefined,
        agencyName: party.name,
      });
    }
  };

  const allTrips = useMemo(
    () =>
      (ledger?.rows ?? []).filter(
        (r) =>
          Boolean(r.refs?.tripId || r.refs?.agencyTripId) ||
          !(r.refs?.paymentId || r.refs?.salaryId || r.purpose),
      ),
    [ledger],
  );
  const filteredTrips = useMemo(() => {
    if (tripMonth === "all") return allTrips;
    return allTrips.filter((r) => {
      const d = rowIsoDate(r.date);
      if (!d) return false;
      if (tripMonth === "custom") {
        if (fromDate && d < fromDate) return false;
        if (toDate && d > toDate) return false;
        return true;
      }
      return d.startsWith(tripMonth);
    });
  }, [allTrips, tripMonth, fromDate, toDate]);
  const recent = useMemo(
    () => filteredTrips.slice(0, tripLimit),
    [filteredTrips, tripLimit],
  );
  const tripsTotal = useMemo(
    () => filteredTrips.reduce((sum, r) => sum + (Number(r.amount) || 0), 0),
    [filteredTrips],
  );
  // Summary cards follow the period filter; all-time uses the authoritative balance totals.
  const sumRole = (role: string) =>
    filteredTrips
      .filter((r) => r.role === role)
      .reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
  const billsShown = tripMonth === "all" ? b.agencyBilled : sumRole("agency");
  const earnedShown = tripMonth === "all" ? b.driverEarned : sumRole("driver");

  const tabs: { id: DetailTab; label: string }[] = [
    { id: "summary", label: "Financial summary" },
    { id: "details", label: "Details" },
    { id: "salary", label: "Salary" },
  ];
  const tabIdx = tabs.findIndex((t) => t.id === tab);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-slate-200 px-3 py-2 sm:hidden dark:border-[#252c4d]">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1 text-sm font-medium text-slate-600 dark:text-[#8d94b8]"
        >
          <ArrowLeft className="h-4 w-4" /> Back
        </button>
      </div>

      {/* Hero */}
      <div className="shrink-0 bg-[radial-gradient(circle_at_90%_0,rgba(245,165,36,0.35),transparent_45%),linear-gradient(120deg,#312e81,#5b21b6)] px-5 py-5 text-white sm:px-7">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <div className="flex h-[68px] w-[68px] shrink-0 items-center justify-center rounded-full border-[3px] border-white/50 bg-white/15 text-xl font-extrabold">
              {initials(party.name)}
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-2xl font-extrabold tracking-tight">{party.name}</h2>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] font-bold">
                <span className="rounded-full bg-white/20 px-2.5 py-0.5">
                  {dual ? "Driver + Agency" : "Agency"}
                </span>
                {party.phone && (
                  <span className="inline-flex items-center gap-1 font-semibold text-white/85">
                    <Phone className="h-3 w-3" /> {party.phone}
                  </span>
                )}
                {!b.pending && (
                  <span className={`rounded-md px-2 py-0.5 tabular-nums ${b.pillCls}`}>
                    {b.pillText}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {party.phone && (
              <a
                href={`tel:${party.phone}`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3.5 py-2 text-xs font-bold backdrop-blur-sm transition hover:bg-white/30"
              >
                <Phone className="h-3.5 w-3.5" /> Call
              </a>
            )}
            {!dual && party.agencyId && (
              <button
                type="button"
                onClick={() => setConverting(true)}
                title="Also make this agency a driver"
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3.5 py-2 text-xs font-bold backdrop-blur-sm transition hover:bg-white/30"
              >
                <Repeat className="h-3.5 w-3.5" /> Make Driver + Agency
              </button>
            )}
            {dual && driver && (
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3.5 py-2 text-xs font-bold backdrop-blur-sm transition hover:bg-white/30"
              >
                <Pencil className="h-3.5 w-3.5" /> Edit
              </button>
            )}
            <Link
              to={`/transaction?partyId=${party.id}`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-bold text-indigo-700 transition hover:bg-indigo-50"
            >
              <Plus className="h-3.5 w-3.5" /> Add transaction
            </Link>
          </div>
        </div>
      </div>

      {/* Slider tabs (Driver + Agency only) */}
      {dual && (
        <div className="shrink-0 border-b border-slate-200 bg-[var(--bg-card)] px-5 py-3 sm:px-7 dark:border-[#252c4d]">
          <div
            role="tablist"
            className="relative grid w-full grid-cols-3 rounded-xl bg-[var(--bg-main)] p-1 sm:w-[440px]"
          >
            <span
              aria-hidden
              className="absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/3)] rounded-[9px] bg-[var(--bg-card)] shadow-sm ring-1 ring-slate-200 transition-transform duration-200 ease-out dark:ring-[#252c4d]"
              style={{ transform: `translateX(${tabIdx * 100}%)` }}
            />
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`relative z-10 rounded-[9px] py-1.5 text-xs font-bold transition-colors ${
                  tab === t.id
                    ? "text-indigo-600 dark:text-[#a5b4fc]"
                    : "text-slate-500 hover:text-slate-800 dark:text-[#8d94b8] dark:hover:text-[#eef0ff]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5 sm:p-6">
        {dual && tab !== "summary" ? (
          driverLoading ? (
            <div className="flex justify-center py-16">
              <Loader2 className="h-6 w-6 animate-spin text-indigo-500" />
            </div>
          ) : driver ? (
            <DriverTabContent key={`${driver._id}-${tab}`} driver={driver} tab={tab} />
          ) : (
            <p className="py-16 text-center text-xs text-slate-400">
              Could not load the driver profile.
            </p>
          )
        ) : b.pending ? (
          <div className="flex justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-indigo-500" />
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-[#eef0ff]">
                Financial summary
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={tripMonth}
                  onChange={(e) => {
                    setTripMonth(e.target.value);
                    setTripLimit(TRIPS_PAGE);
                  }}
                  className="rounded-lg border border-slate-200 bg-[var(--bg-card)] px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-indigo-400 dark:border-[#252c4d] dark:text-[#c8cce8]"
                >
                  {TRIP_MONTH_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
                {tripMonth === "custom" && (
                  <>
                    <div className="w-36">
                      <DatePicker
                        value={fromDate}
                        onChange={(v) => {
                          setFromDate(v);
                          setTripLimit(TRIPS_PAGE);
                        }}
                        placeholder="From"
                        max={toDate || undefined}
                        compact
                        aria-label="From date"
                      />
                    </div>
                    <div className="w-36">
                      <DatePicker
                        value={toDate}
                        onChange={(v) => {
                          setToDate(v);
                          setTripLimit(TRIPS_PAGE);
                        }}
                        placeholder="To"
                        min={fromDate || undefined}
                        compact
                        aria-label="To date"
                      />
                    </div>
                  </>
                )}
                <Link
                  to={`/transaction-history?partyId=${party.id}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-[#252c4d] dark:text-[#c8cce8] dark:hover:bg-[#202646]"
                >
                  <History className="h-3.5 w-3.5" /> Full account
                </Link>
              </div>
            </div>

            <div className={`grid grid-cols-1 gap-3 ${dual ? "sm:grid-cols-2" : ""}`}>
              <StatCard
                label="Total bills"
                value={billsShown}
                sub={
                  tripMonth === "all"
                    ? "Trips & duties booked"
                    : "Trips & duties in selected period"
                }
                tone="border-amber-200 bg-amber-50/60 dark:border-amber-500/30 dark:bg-amber-500/10"
              />
              {dual && (
                <StatCard
                  label="Driver earned"
                  value={earnedShown}
                  sub={
                    tripMonth === "all"
                      ? "From trips driven"
                      : "Trips driven in selected period"
                  }
                  tone="border-purple-200 bg-purple-50/60 dark:border-purple-500/30 dark:bg-purple-500/10"
                />
              )}
            </div>

            <div className="space-y-2">
              <SectionTitle>
                Trips ({filteredTrips.length}) · {formatRupees(tripsTotal)}
              </SectionTitle>
              {loading ? (
                <div className="flex justify-center py-10">
                  <Loader2 className="h-6 w-6 animate-spin text-indigo-500" />
                </div>
              ) : recent.length === 0 ? (
                <p className="rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-400 dark:border-[#252c4d]">
                  No trips found for this period.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 dark:divide-[#252c4d] dark:border-[#252c4d]">
                  {recent.map((r) => (
                    <div
                      key={r.id}
                      onClick={() => openTrip(r)}
                      className={`flex items-center gap-3 px-4 py-3 transition ${
                        r.refs?.tripId || r.refs?.agencyTripId
                          ? "cursor-pointer hover:bg-slate-50/70 dark:hover:bg-[#202646]"
                          : ""
                      }`}
                    >
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 dark:bg-[#252c4d]">
                        {r.direction === "in" ? (
                          <ArrowDown className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <ArrowUp className="h-3.5 w-3.5 text-amber-600" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                          {r.type || "Transaction"}
                        </p>
                        <p className="truncate text-[11px] text-slate-500 dark:text-[#8d94b8]">
                          {r.date ? String(r.date).slice(0, 10) : "—"}
                          {r.notes ? ` · ${r.notes}` : ""}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono text-sm font-bold text-slate-900 dark:text-white">
                        {formatRupees(r.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {filteredTrips.length > recent.length && (
                <button
                  type="button"
                  onClick={() => setTripLimit((n) => n + TRIPS_PAGE)}
                  className="mx-auto block rounded-lg border border-slate-200 px-4 py-2 text-xs font-bold text-indigo-600 hover:bg-slate-50 dark:border-[#252c4d] dark:text-[#a5b4fc]"
                >
                  Show more ({filteredTrips.length - recent.length} remaining)
                </button>
              )}
            </div>
          </>
        )}
      </div>

      {converting && party.agencyId && (
        <ConvertPartyModal
          kind="agency-to-driver"
          name={party.name}
          phone={party.phone}
          agencyId={party.agencyId}
          onClose={() => setConverting(false)}
          onSuccess={() => {
            setConverting(false);
            onConverted();
          }}
        />
      )}

      {tripDetail && (
        <AgencyTxTripDetailModal
          detail={tripDetail}
          onClose={() => setTripDetail(null)}
          onUpdated={() => {
            setLedgerReload((v) => v + 1);
            onTripChanged();
          }}
        />
      )}

      {editing && driver && (
        <EditDriverModal
          driver={driver}
          onClose={() => setEditing(false)}
          onSuccess={() => {
            setEditing(false);
            setDriverReload((k) => k + 1);
          }}
        />
      )}
    </div>
  );
}

export function PartiesPanel() {
  const [parties, setParties] = useState<PartyItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    let cancelled = false;
    const params = { search: debounced || undefined, role: "agency" };
    // 1) instant list without balances, 2) full list with balances replaces it
    fetchParties({ ...params, light: true })
      .then((data) => {
        if (cancelled) return;
        setParties((prev) => {
          // keep already-known balances while refreshing
          const known = new Map(prev.filter((p) => !p.balance.pending).map((p) => [p.id, p]));
          return data.map((p) => known.get(p.id) ?? p);
        });
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    fetchParties(params)
      .then((data) => {
        if (!cancelled) setParties(data);
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debounced, reloadKey]);

  // fetchParties({ role: "agency" }) returns agencies and Driver + Agency people together.
  const [kind, setKind] = useState<"all" | "agency" | "both">("all");
  const counts = useMemo(() => {
    const both = parties.filter(isDual).length;
    return { all: parties.length, both, agency: parties.length - both };
  }, [parties]);
  const list = useMemo(
    () =>
      kind === "all"
        ? parties
        : parties.filter((p) => (kind === "both" ? isDual(p) : !isDual(p))),
    [parties, kind],
  );

  const selected = useMemo(
    () => list.find((p) => p.id === selectedId) ?? null,
    [list, selectedId],
  );

  const select = useCallback((p: PartyItem) => setSelectedId(p.id), []);
  const label = "Agencies";

  return (
    <div className="flex min-h-0 flex-1 gap-0 p-0 sm:gap-5 sm:p-5 sm:pt-4">
      <section
        className={`flex w-full shrink-0 flex-col overflow-hidden border-slate-200 bg-[var(--bg-card)] sm:w-[340px] sm:rounded-2xl sm:border lg:w-[360px] dark:border-[#252c4d] ${
          selected ? "hidden sm:flex" : "flex"
        }`}
      >
        <div className="shrink-0 space-y-3 border-b border-slate-100 px-4 pb-3 pt-4 dark:border-[#252c4d]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center text-[17px] font-extrabold tracking-tight text-slate-900 dark:text-[#eef0ff]">
              {label}
              <span className="ml-1.5 rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-bold text-indigo-600 dark:bg-[#242a57] dark:text-[#a5b4fc]">
                {list.length}
              </span>
            </h2>
            <button
              type="button"
              onClick={() => setShowAdd(true)}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-gradient-to-br from-indigo-600 to-violet-600 px-2.5 py-1.5 text-[11px] font-bold text-white shadow-sm transition hover:-translate-y-px active:scale-[0.98]"
            >
              <Building2 className="h-3 w-3" />
              Agency
            </button>
          </div>
          <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-[var(--bg-main)] px-3 transition focus-within:border-indigo-500 dark:border-[#252c4d]">
            <Search className="h-4 w-4 shrink-0 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name or phone…"
              className="w-full border-0 bg-transparent py-2.5 text-sm text-slate-800 outline-none placeholder:text-slate-400 dark:text-[#eef0ff] dark:placeholder:text-[#8d94b8]"
            />
          </label>

          {/* Filter slider: All / Agency / Driver + Agency */}
          <div
            role="tablist"
            className="relative grid grid-cols-[1fr_1fr_1.6fr] rounded-xl bg-[var(--bg-main)] p-1 text-[11px]"
          >
            <span
              aria-hidden
              className="absolute inset-y-1 rounded-[9px] bg-[var(--bg-card)] shadow-sm ring-1 ring-slate-200 transition-all duration-200 ease-out dark:ring-[#252c4d]"
              style={{
                left: `calc(0.25rem + (100% - 0.5rem) * ${kind === "all" ? 0 : kind === "agency" ? 1 / 3.6 : 2 / 3.6})`,
                width: `calc((100% - 0.5rem) * ${kind === "both" ? 1.6 / 3.6 : 1 / 3.6})`,
              }}
            />
            {(
              [
                { v: "all" as const, label: `All (${counts.all})` },
                { v: "agency" as const, label: `Agency (${counts.agency})` },
                { v: "both" as const, label: `Driver + Agency (${counts.both})` },
              ] as const
            ).map(({ v, label }) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={kind === v}
                onClick={() => setKind(v)}
                className={`relative z-10 truncate rounded-[9px] px-1 py-1.5 font-bold transition-colors ${
                  kind === v
                    ? "text-indigo-600 dark:text-[#a5b4fc]"
                    : "text-slate-500 hover:text-slate-800 dark:text-[#8d94b8] dark:hover:text-[#eef0ff]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 space-y-1.5 overflow-y-auto p-3">
          {loading ? (
            Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-[60px] animate-pulse rounded-[14px] bg-slate-100 dark:bg-white/5"
              />
            ))
          ) : list.length === 0 ? (
            <EmptyState
              icon={<Building2 className="h-8 w-8 text-slate-300 dark:text-slate-600" />}
              title={`No ${label.toLowerCase()} found`}
              description="Try another name or phone number."
            />
          ) : (
            list.map((p, i) => (
              <PartyCard
                key={p.id}
                party={p}
                index={i}
                selected={p.id === selected?.id}
                onSelect={select}
              />
            ))
          )}
        </div>
      </section>

      <section
        className={`min-w-0 flex-1 overflow-hidden border-slate-200 bg-[var(--bg-card)] sm:rounded-2xl sm:border dark:border-[#252c4d] ${
          selected ? "flex flex-col" : "hidden flex-col sm:flex"
        }`}
      >
        {selected ? (
          <PartyDetail
            key={selected.id}
            party={selected}
            onBack={() => setSelectedId(null)}
            onConverted={() => setReloadKey((k) => k + 1)}
            onTripChanged={() => setReloadKey((k) => k + 1)}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <Building2 className="mb-3 h-10 w-10 text-slate-200 dark:text-slate-600" />
            <p className="text-[15px] font-bold text-slate-800 dark:text-[#eef0ff]">
              Select an agency
            </p>
            <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-[#8d94b8]">
              Pick one from the list to see the account.
            </p>
          </div>
        )}
      </section>

      {showAdd && (
        <AddPartyModal
          onClose={() => setShowAdd(false)}
          onSuccess={() => {
            setShowAdd(false);
            setReloadKey((k) => k + 1);
          }}
        />
      )}
    </div>
  );
}
