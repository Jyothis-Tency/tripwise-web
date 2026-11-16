import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Car,
  ChevronDown,
  ChevronRight,
  Loader2,
  Plus,
  Search,
  X,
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
import { todayIsoInAppTz } from "../../../lib/datePickerUtils";
import { APP_TIMEZONE } from "../../../lib/timePickerUtils";
import {
  formatPaymentMethod,
  formatRupees,
  useLabels,
} from "../labels.en";

type PartyFilterTab = "all" | "agency" | "driver";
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

function isDateOnlyString(raw: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(raw) ||
    /^\d{1,2}[-/]\d{1,2}[-/]\d{4}$/.test(raw)
  );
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
    });
  }
  const x = new Date(raw);
  if (Number.isNaN(x.getTime())) return "—";
  return x.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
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
      month: "short",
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

interface WhatHappenedInfo {
  icon: "car" | "down" | "up";
  title: string;
  route?: string;
  subtitle?: string;
  amountColor: string;
}

function parseWhatHappened(r: PartyLedgerRow): WhatHappenedInfo {
  // 1. Payment received (cash in)
  if (r.purpose === "agency_payment" || r.purpose === "advance_returned") {
    return {
      icon: "down",
      title: `Money received · ${formatPaymentMethod(r.method)}`,
      subtitle: r.notes && !r.notes.toLowerCase().includes("payment received") ? r.notes : undefined,
      amountColor: "text-indigo-600 dark:text-indigo-400",
    };
  }

  // 2. Money given out
  if (r.purpose === "agency_payout") {
    return {
      icon: "up",
      title: `Money given to agency · ${formatPaymentMethod(r.method)}`,
      subtitle: r.notes && !r.notes.toLowerCase().includes("payout") ? r.notes : undefined,
      amountColor: "text-amber-600 dark:text-amber-400",
    };
  }
  if (r.purpose === "salary") {
    return {
      icon: "up",
      title: `Salary / bata paid · ${formatPaymentMethod(r.method)}`,
      subtitle: r.notes && !r.notes.toLowerCase().includes("salary") ? r.notes : undefined,
      amountColor: "text-amber-600 dark:text-amber-400",
    };
  }
  if (r.purpose === "advance_given") {
    return {
      icon: "up",
      title: `Advance given · ${formatPaymentMethod(r.method)}`,
      subtitle: r.notes && !r.notes.toLowerCase().includes("advance given") ? r.notes : undefined,
      amountColor: "text-amber-600 dark:text-amber-400",
    };
  }

  // 3. Agency Bill
  if (r.role === "agency") {
    const routeMatch = r.notes.match(/·\s*([^·]+→[^·]+)/);
    const route = routeMatch ? routeMatch[1].trim() : undefined;
    return {
      icon: "car",
      title: route ? `Bill · ${route}` : r.type === "Bulk duty" ? "Bulk duty bill" : "Vehicle trip bill",
      route,
      subtitle: r.notes,
      amountColor: "text-amber-600 dark:text-amber-400",
    };
  }

  // 4. Driver Earned
  if (r.role === "driver") {
    const routeMatch = r.notes.match(/·\s*([^·]+→[^·]+)/);
    const route = routeMatch ? routeMatch[1].trim() : undefined;
    const bata = (r as any).bata;
    const expenses = (r as any).driverExpenses;
    let subtitle: string | undefined = undefined;
    if (bata != null && expenses != null && expenses > 0) {
      subtitle = `Bata ${formatRupees(bata)} + Driver's own expenses ${formatRupees(expenses)}`;
    } else if (bata != null) {
      subtitle = `Bata ${formatRupees(bata)}`;
    }

    return {
      icon: "car",
      title: route ? `Driver earned · ${route}` : "Driver earned",
      route,
      subtitle,
      amountColor: "text-indigo-600 dark:text-indigo-400",
    };
  }

  return {
    icon: r.direction === "in" ? "down" : "up",
    title: r.type || "Transaction",
    subtitle: r.notes,
    amountColor: "text-slate-800 dark:text-white",
  };
}

function getRowBalanceText(runningBalance: number, viewRole: RoleViewTab): { text: string; cls: string } {
  if (viewRole === "agency") {
    if (runningBalance > 0.01) {
      return { text: `To get ${formatRupees(runningBalance)}`, cls: "text-amber-700 dark:text-amber-400" };
    }
    if (runningBalance < -0.01) {
      return { text: `Extra paid ${formatRupees(Math.abs(runningBalance))}`, cls: "text-rose-600 dark:text-rose-400" };
    }
    return { text: "No balance", cls: "text-slate-500 dark:text-slate-400" };
  }

  if (viewRole === "driver") {
    if (runningBalance > 0.01) {
      return { text: `To give ${formatRupees(runningBalance)}`, cls: "text-indigo-600 dark:text-indigo-400" };
    }
    if (runningBalance < -0.01) {
      return { text: `To get ${formatRupees(Math.abs(runningBalance))}`, cls: "text-amber-700 dark:text-amber-400" };
    }
    return { text: "No balance", cls: "text-slate-500 dark:text-slate-400" };
  }

  // 'all' view
  if (runningBalance > 0.01) {
    return { text: `To get ${formatRupees(runningBalance)}`, cls: "text-amber-700 dark:text-amber-400" };
  }
  if (runningBalance < -0.01) {
    return { text: `To give ${formatRupees(Math.abs(runningBalance))}`, cls: "text-indigo-600 dark:text-indigo-400" };
  }
  return { text: "No balance", cls: "text-slate-500 dark:text-slate-400" };
}

export function TransactionHistoryPage() {
  const labels = useLabels();
  const [searchParams] = useSearchParams();

  const [parties, setParties] = useState<PartyItem[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [, setError] = useState<string | null>(null);

  // Left pane filters
  const [filterTab, setFilterTab] = useState<PartyFilterTab>("all");
  const [pendingOnly, setPendingOnly] = useState(false);
  const [listSearch, setListSearch] = useState("");

  // Selected party
  const [selectedPartyId, setSelectedPartyId] = useState<string | null>(null);
  const [roleViewTab, setRoleViewTab] = useState<RoleViewTab>("all");

  // Ledger detail state
  const [ledger, setLedger] = useState<PartyLedgerResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailMonth, setDetailMonth] = useState("all_time");

  // Table controls
  const [tableSearch, setTableSearch] = useState("");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  // Hero "How is this calculated?" expanded state
  const [calculatedOpen, setCalculatedOpen] = useState(false);

  // Row Details Drawer state
  const [drawerRow, setDrawerRow] = useState<PartyLedgerRow | null>(null);

  // Trip detail modal
  const [tripDetailOpen, setTripDetailOpen] = useState<AgencyTxTripDetail | null>(null);

  // Load parties list
  const loadPartiesList = useCallback(async () => {
    setListLoading(true);
    try {
      const data = await fetchParties({
        search: listSearch || undefined,
        role: filterTab === "all" ? undefined : filterTab,
        outstandingOnly: pendingOnly || undefined,
      });
      setParties(data);

      const requestedPartyId = searchParams.get("partyId");
      if (requestedPartyId && !selectedPartyId) {
        const found = data.find(
          (p) =>
            p.id === requestedPartyId ||
            p.agencyId === requestedPartyId ||
            p.driverId === requestedPartyId,
        );
        if (found) setSelectedPartyId(found.id);
      } else if (!selectedPartyId && data.length > 0 && window.innerWidth >= 768) {
        setSelectedPartyId(data[0].id);
      }
    } catch (err: any) {
      setError(err?.response?.data?.message || "Failed to load people list.");
    } finally {
      setListLoading(false);
    }
  }, [filterTab, pendingOnly, listSearch, searchParams, selectedPartyId]);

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
          setError(err?.response?.data?.message || "Failed to load account.");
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

  // When switching people or on initial party selection, reset to appropriate default view (dual-role defaults to "Everything")
  const prevPartyIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!selectedParty) return;
    if (prevPartyIdRef.current !== selectedPartyId) {
      prevPartyIdRef.current = selectedPartyId;
      const hasAg = selectedParty.roles.includes("agency");
      const hasDr = selectedParty.roles.includes("driver");
      if (hasAg && hasDr) {
        setRoleViewTab("all");
      } else if (hasAg) {
        setRoleViewTab("agency");
      } else if (hasDr) {
        setRoleViewTab("driver");
      }
    }
  }, [selectedPartyId, selectedParty]);

  // Left List Aggregates
  const { toGetTotal, toGetCount, toGiveTotal, toGiveCount } = useMemo(() => {
    let toGetSum = 0;
    let toGetC = 0;
    let toGiveSum = 0;
    let toGiveC = 0;

    for (const p of parties) {
      const net = p.balance?.netBalance || 0;
      if (net > 0.01) {
        toGetSum += net;
        toGetC++;
      } else if (net < -0.01) {
        toGiveSum += Math.abs(net);
        toGiveC++;
      }
    }

    return {
      toGetTotal: toGetSum,
      toGetCount: toGetC,
      toGiveTotal: toGiveSum,
      toGiveCount: toGiveC,
    };
  }, [parties]);

  // Table filtering and search
  const filteredRows = useMemo(() => {
    if (!ledger?.rows) return [];
    let rows = [...ledger.rows];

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

    // Sort order (server sends newest first by default)
    if (sortDir === "asc") {
      rows.reverse();
    }

    return rows;
  }, [ledger, tableSearch, sortDir]);

  const handleRowClick = (row: PartyLedgerRow) => {
    setDrawerRow(row);
  };

  const handleOpenTripFromDrawer = () => {
    if (!drawerRow) return;
    if (drawerRow.refs?.tripId) {
      setTripDetailOpen({ kind: "vehicle", tripId: drawerRow.refs.tripId });
    } else if (drawerRow.refs?.agencyTripId) {
      setTripDetailOpen({
        kind: "bulk",
        tripIds: [drawerRow.refs.agencyTripId],
        agencyId: ledger?.party.agencyId || undefined,
        agencyName: ledger?.party.displayName,
      });
    }
  };

  // Hero Card Data
  const heroData = useMemo(() => {
    const personName = ledger?.party.displayName || selectedParty?.name || "Person";
    const net = ledger?.summary?.netBalance ?? selectedParty?.balance.netBalance ?? 0;
    const agOutstanding = ledger?.summary?.agencyOutstanding ?? selectedParty?.balance.agencyOutstanding ?? 0;
    const drPayable = ledger?.summary?.driverPayable ?? selectedParty?.balance.driverPayable ?? 0;

    const partyRoles = ledger?.party.roles || selectedParty?.roles || [];
    const hasAgency = partyRoles.includes("agency");
    const hasDriver = partyRoles.includes("driver");
    const isAgencyOrDual = hasAgency; // agency or agency+driver
    const isPureDriver = hasDriver && !hasAgency;

    if (roleViewTab === "agency") {
      const amount = Math.abs(agOutstanding);
      const isExtra = agOutstanding < -0.01;
      const sentence = `${personName} will give you`;
      const pillText = isExtra ? `Extra paid ${formatRupees(amount)}` : amount > 0.01 ? `To get ${formatRupees(amount)}` : labels.noBalance;
      const pillCls = isExtra ? "bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-400" : amount > 0.01 ? "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300" : "bg-slate-100 text-slate-600 dark:bg-[#252c4d] dark:text-[#8d94b8]";
      const amountColor = amount > 0.01 ? "text-emerald-600 dark:text-emerald-400" : "text-slate-900 dark:text-white";

      const breakdown = [
        { label: "Bills for trips he booked", amount: ledger?.summary?.agencyBilled || 0, sign: "+" },
        { label: "Money he gave you", amount: ledger?.summary?.agencyReceived || 0, sign: "−" },
        ...((ledger?.summary?.agencyPayouts || 0) > 0 ? [{ label: "Money you gave him", amount: ledger?.summary?.agencyPayouts || 0, sign: "+" }] : []),
      ];

      return {
        sentence,
        amount,
        amountColor,
        pillText,
        pillCls,
        breakdown,
        finalLabel: `${personName} will give you`,
      };
    }

    if (roleViewTab === "driver") {
      const amount = Math.abs(drPayable);
      const sentence = `You will give ${personName}`;
      const pillText = amount > 0.01 ? `To give ${formatRupees(amount)}` : labels.noBalance;
      const pillCls = amount > 0.01 ? "bg-indigo-50 text-indigo-700 dark:bg-[#242a57] dark:text-[#a5b4fc]" : "bg-slate-100 text-slate-600 dark:bg-[#252c4d] dark:text-[#8d94b8]";
      const amountColor = amount > 0.01 ? "text-rose-600 dark:text-rose-400" : "text-slate-900 dark:text-white";

      const breakdown = [
        { label: "Driver earned (trips he drove)", amount: ledger?.summary?.driverEarned || 0, sign: "+" },
        { label: "Salary / bata paid", amount: ledger?.summary?.salaryPaid || 0, sign: "−" },
        ...((ledger?.summary?.advancesPaid || 0) > 0 ? [{ label: "Advance given", amount: ledger?.summary?.advancesPaid || 0, sign: "−" }] : []),
      ];

      return {
        sentence,
        amount,
        amountColor,
        pillText,
        pillCls,
        breakdown,
        finalLabel: `You will give ${personName}`,
      };
    }

    // Role view 'all' (Everything)
    const amount = Math.abs(net);
    const sentence = isAgencyOrDual
      ? `${personName} will give you`
      : isPureDriver
        ? `You will give ${personName}`
        : net > 0.01
          ? `${personName} will give you`
          : net < -0.01
            ? `You will give ${personName}`
            : labels.noBalance;

    const amountColor = isAgencyOrDual
      ? (amount > 0.01 ? "text-emerald-600 dark:text-emerald-400" : "text-slate-900 dark:text-white")
      : isPureDriver
        ? (amount > 0.01 ? "text-rose-600 dark:text-rose-400" : "text-slate-900 dark:text-white")
        : (net > 0.01 ? "text-emerald-600 dark:text-emerald-400" : net < -0.01 ? "text-rose-600 dark:text-rose-400" : "text-slate-900 dark:text-white");

    const pillText = isAgencyOrDual
      ? (amount > 0.01 ? `To get ${formatRupees(amount)}` : labels.noBalance)
      : (amount > 0.01 ? `To give ${formatRupees(amount)}` : labels.noBalance);

    const pillCls = isAgencyOrDual
      ? (amount > 0.01 ? "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300" : "bg-slate-100 text-slate-600 dark:bg-[#252c4d] dark:text-[#8d94b8]")
      : (amount > 0.01 ? "bg-indigo-50 text-indigo-700 dark:bg-[#242a57] dark:text-[#a5b4fc]" : "bg-slate-100 text-slate-600 dark:bg-[#252c4d] dark:text-[#8d94b8]");

    let breakdown = ledger?.hero?.breakdown || [];
    if (breakdown.length === 0) {
      if (isDualRole) {
        breakdown = [
          { label: "Bills for trips he booked", amount: ledger?.summary?.agencyBilled || 0, sign: "+" },
          { label: "Driver earned (trips he drove)", amount: ledger?.summary?.driverEarned || 0, sign: "−" },
          { label: "Money he gave you", amount: ledger?.summary?.agencyReceived || 0, sign: "−" },
          { label: "Money you gave him", amount: ledger?.summary?.driverPaid || 0, sign: "+" },
        ];
      } else if (selectedParty?.roles.includes("agency")) {
        breakdown = [
          { label: "Total bills", amount: ledger?.summary?.agencyBilled || 0, sign: "+" },
          { label: "Money received", amount: ledger?.summary?.agencyReceived || 0, sign: "−" },
        ];
      } else {
        breakdown = [
          { label: "Driver earned", amount: ledger?.summary?.driverEarned || 0, sign: "+" },
          { label: "Salary / bata paid", amount: ledger?.summary?.salaryPaid || 0, sign: "−" },
        ];
      }
    }

    return {
      sentence,
      amount,
      amountColor,
      pillText,
      pillCls,
      breakdown,
      finalLabel: sentence,
    };
  }, [ledger, selectedParty, roleViewTab, isDualRole, labels.noBalance]);

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[var(--bg-main)] text-slate-800 dark:text-[#eef0ff]">
      {/* ── Left Pane: People List ─────────────────────────── */}
      <div
        className={`${
          selectedPartyId ? "hidden md:flex" : "flex"
        } w-full md:w-80 lg:w-96 shrink-0 flex-col border-r border-slate-200 bg-[var(--bg-card)] dark:border-[#252c4d]`}
      >
        {/* Header with Search and Add Button */}
        <div className="p-4 border-b border-slate-200 dark:border-[#252c4d]">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              {labels.pageTitleHistory}
            </h1>
            <Link
              to="/transaction"
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              <span>{labels.addMoneyEntry}</span>
            </Link>
          </div>

          {/* Search box */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={listSearch}
              onChange={(e) => setListSearch(e.target.value)}
              placeholder={labels.searchPlaceholder}
              className="w-full rounded-xl border border-slate-200 bg-[var(--bg-main)] py-2 pl-9 pr-4 text-xs font-medium outline-none focus:border-indigo-500 dark:border-[#252c4d] dark:text-white"
            />
          </div>

          {/* Filter Chips: All · Agencies · Drivers · Pending only */}
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setFilterTab("all")}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                filterTab === "all"
                  ? "bg-indigo-600 text-white"
                  : "bg-[var(--bg-main)] text-slate-600 hover:bg-slate-200 dark:text-[#8d94b8] dark:hover:bg-[#252c4d]"
              }`}
            >
              {labels.all}
            </button>
            <button
              type="button"
              onClick={() => setFilterTab("agency")}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                filterTab === "agency"
                  ? "bg-indigo-600 text-white"
                  : "bg-[var(--bg-main)] text-slate-600 hover:bg-slate-200 dark:text-[#8d94b8] dark:hover:bg-[#252c4d]"
              }`}
            >
              {labels.agencies}
            </button>
            <button
              type="button"
              onClick={() => setFilterTab("driver")}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                filterTab === "driver"
                  ? "bg-indigo-600 text-white"
                  : "bg-[var(--bg-main)] text-slate-600 hover:bg-slate-200 dark:text-[#8d94b8] dark:hover:bg-[#252c4d]"
              }`}
            >
              {labels.drivers}
            </button>
            <button
              type="button"
              onClick={() => setPendingOnly((p) => !p)}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                pendingOnly
                  ? "bg-amber-600 text-white"
                  : "border border-dashed border-slate-300 text-slate-600 hover:bg-slate-100 dark:border-[#384069] dark:text-[#8d94b8] dark:hover:bg-[#252c4d]"
              }`}
            >
              {labels.pendingOnly}
            </button>
          </div>

          {/* Two Header Aggregates */}
          <div className="mt-3 grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-[#252c4d] text-[11px]">
            <div className="text-amber-700 dark:text-amber-400 font-bold truncate">
              {labels.toGetSummary(formatRupees(toGetTotal), toGetCount)}
            </div>
            <div className="text-indigo-600 dark:text-indigo-400 font-bold truncate text-right">
              {labels.toGiveSummary(formatRupees(toGiveTotal), toGiveCount)}
            </div>
          </div>
        </div>

        {/* People List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-[#252c4d]">
          {listLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-indigo-500" />
            </div>
          ) : parties.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No people found matching your criteria.
            </div>
          ) : (
            parties.map((p, idx) => {
              const isSelected = p.id === selectedPartyId;
              const hasAgency = p.roles.includes("agency");
              const hasDriver = p.roles.includes("driver");

              return (
                <div
                  key={p.id}
                  onClick={() => setSelectedPartyId(p.id)}
                  className={`flex items-center justify-between p-3.5 cursor-pointer transition ${
                    isSelected
                      ? "bg-indigo-50/70 dark:bg-[#242a57]"
                      : "hover:bg-[var(--bg-main)]"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                      style={{ backgroundColor: avatarColor(idx) }}
                    >
                      {initials(p.name)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white truncate">
                          {p.name}
                        </span>
                        {hasAgency && hasDriver ? (
                          <span className="shrink-0 rounded-full bg-indigo-100 px-1.5 py-0.2 text-[10px] font-bold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                            {labels.roleDual}
                          </span>
                        ) : hasAgency ? (
                          <span className="shrink-0 rounded-full bg-sky-100 px-1.5 py-0.2 text-[10px] font-bold text-sky-700 dark:bg-sky-500/20 dark:text-sky-300">
                            {labels.roleAgency}
                          </span>
                        ) : (
                          <span className="shrink-0 rounded-full bg-purple-100 px-1.5 py-0.2 text-[10px] font-bold text-purple-700 dark:bg-purple-500/20 dark:text-purple-300">
                            {labels.roleDriver}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-[#8d94b8] truncate">
                        {p.phone || "No phone"}
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    <span
                      className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-bold tabular-nums ${p.balance.pillCls}`}
                    >
                      {p.balance.pillText}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* ── Right Pane: Account Details & Table ──────────────── */}
      <div
        className={`${
          selectedPartyId ? "flex" : "hidden md:flex"
        } flex-1 flex-col overflow-hidden bg-[var(--bg-main)]`}
      >
        {!selectedPartyId ? (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-slate-400">
            <h3 className="text-base font-bold text-slate-700 dark:text-slate-300">
              Select a person to view their account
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
            {/* Detail Top Header */}
            <div className="shrink-0 border-b border-slate-200 bg-[var(--bg-card)] p-4 dark:border-[#252c4d]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setSelectedPartyId(null)}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 md:hidden dark:hover:bg-[#252c4d]"
                  >
                    <ArrowLeft className="h-5 w-5" />
                  </button>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-lg font-bold text-slate-900 dark:text-white truncate">
                        {ledger?.party.displayName || selectedParty?.name}
                      </h2>
                      {isDualRole && (
                        <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300">
                          {labels.roleDual}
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
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-indigo-700"
                  >
                    <Plus className="h-4 w-4" />
                    <span>{labels.addMoneyEntry}</span>
                  </Link>
                </div>
              </div>
            </div>

            {/* Scrollable Main Detail Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
              {/* Single Hero Card */}
              <div className="rounded-2xl border border-slate-200 bg-[var(--bg-card)] p-5 shadow-xs dark:border-[#252c4d]">
                <div className="text-xs sm:text-sm font-medium text-slate-500 dark:text-[#8d94b8]">
                  {heroData.sentence}
                </div>
                <div className="mt-1">
                  <div className={`text-3xl font-extrabold sm:text-4xl ${heroData.amountColor}`}>
                    {formatRupees(heroData.amount)}
                  </div>
                </div>

                {/* Expandable "How is this calculated?" */}
                <button
                  type="button"
                  onClick={() => setCalculatedOpen((o) => !o)}
                  className="mt-3.5 inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-700 dark:text-[#a5b4fc]"
                >
                  {calculatedOpen ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                  <span>{labels.howIsThisCalculated}</span>
                </button>

                {calculatedOpen && (
                  <div className="mt-3.5 border-t border-slate-100 pt-3 dark:border-[#252c4d]">
                    <div className="space-y-1.5 max-w-md text-xs">
                      {heroData.breakdown.map((item: { label: string; amount: number; sign?: string }, idx: number) => (
                        <div key={idx} className="flex items-center justify-between py-0.5">
                          <span className="text-slate-600 dark:text-[#c8cce8]">{item.label}</span>
                          <span className="font-mono font-medium text-slate-900 dark:text-white">
                            {item.sign && <span className="mr-1 text-slate-400">{item.sign}</span>}
                            {formatRupees(item.amount)}
                          </span>
                        </div>
                      ))}
                      <div className="border-t border-slate-200 pt-2 dark:border-[#252c4d] flex items-center justify-between font-bold text-slate-900 dark:text-white">
                        <span>{heroData.finalLabel}</span>
                        <span className={`font-mono text-sm ${heroData.amountColor}`}>{formatRupees(heroData.amount)}</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Summary breakdown cards — always visible */}
              {ledger?.summary && (() => {
                const s = ledger.summary;
                const name = ledger.party.displayName || selectedParty?.name || "Person";

                if (roleViewTab === "agency") {
                  const cards = [
                    {
                      label: "Total bills",
                      value: s.agencyBilled ?? 0,
                      sublabel: "Trips & duties booked",
                      color: "text-amber-700 dark:text-amber-300",
                      bg: "bg-amber-50/60 dark:bg-amber-500/10",
                      border: "border-amber-200 dark:border-amber-500/30",
                    },
                    {
                      label: "Money received",
                      value: s.agencyReceived ?? 0,
                      sublabel: `Paid by ${name}`,
                      color: "text-emerald-700 dark:text-emerald-300",
                      bg: "bg-emerald-50/60 dark:bg-emerald-500/10",
                      border: "border-emerald-200 dark:border-emerald-500/30",
                    },
                    {
                      label: "Still to get",
                      value: Math.max(0, s.agencyOutstanding ?? 0),
                      sublabel: "Bills − received",
                      color: "text-indigo-700 dark:text-indigo-300",
                      bg: "bg-indigo-50/60 dark:bg-indigo-500/10",
                      border: "border-indigo-200 dark:border-indigo-500/30",
                    },
                  ];
                  return (
                    <div className="grid grid-cols-3 gap-3">
                      {cards.map((c) => (
                        <div key={c.label} className={`rounded-xl border p-3.5 ${c.bg} ${c.border}`}>
                          <div className={`text-lg font-extrabold tabular-nums ${c.color}`}>
                            {formatRupees(c.value)}
                          </div>
                          <div className="mt-0.5 text-xs font-bold text-slate-700 dark:text-[#c8cce8]">{c.label}</div>
                          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-[#8d94b8]">{c.sublabel}</div>
                        </div>
                      ))}
                    </div>
                  );
                }

                if (roleViewTab === "driver") {
                  const cards = [
                    {
                      label: "Driver earned",
                      value: s.driverEarned ?? 0,
                      sublabel: "From trips driven",
                      color: "text-purple-700 dark:text-purple-300",
                      bg: "bg-purple-50/60 dark:bg-purple-500/10",
                      border: "border-purple-200 dark:border-purple-500/30",
                    },
                    {
                      label: "Paid so far",
                      value: s.driverPaid ?? 0,
                      sublabel: "Salary + advances",
                      color: "text-emerald-700 dark:text-emerald-300",
                      bg: "bg-emerald-50/60 dark:bg-emerald-500/10",
                      border: "border-emerald-200 dark:border-emerald-500/30",
                    },
                    {
                      label: "Still to give",
                      value: Math.max(0, s.driverPayable ?? 0),
                      sublabel: "Earned − paid",
                      color: "text-indigo-700 dark:text-indigo-300",
                      bg: "bg-indigo-50/60 dark:bg-indigo-500/10",
                      border: "border-indigo-200 dark:border-indigo-500/30",
                    },
                  ];
                  return (
                    <div className="grid grid-cols-3 gap-3">
                      {cards.map((c) => (
                        <div key={c.label} className={`rounded-xl border p-3.5 ${c.bg} ${c.border}`}>
                          <div className={`text-lg font-extrabold tabular-nums ${c.color}`}>
                            {formatRupees(c.value)}
                          </div>
                          <div className="mt-0.5 text-xs font-bold text-slate-700 dark:text-[#c8cce8]">{c.label}</div>
                          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-[#8d94b8]">{c.sublabel}</div>
                        </div>
                      ))}
                    </div>
                  );
                }

                // "all" / Everything tab
                const cards = [
                  {
                    label: "Total bills",
                    value: s.agencyBilled ?? 0,
                    sublabel: "Agency trips booked",
                    color: "text-amber-700 dark:text-amber-300",
                    bg: "bg-amber-50/60 dark:bg-amber-500/10",
                    border: "border-amber-200 dark:border-amber-500/30",
                  },
                  {
                    label: "Driver earned",
                    value: s.driverEarned ?? 0,
                    sublabel: "Trips he drove",
                    color: "text-purple-700 dark:text-purple-300",
                    bg: "bg-purple-50/60 dark:bg-purple-500/10",
                    border: "border-purple-200 dark:border-purple-500/30",
                  },
                  {
                    label: "Money received",
                    value: s.agencyReceived ?? 0,
                    sublabel: `Paid by ${name}`,
                    color: "text-emerald-700 dark:text-emerald-300",
                    bg: "bg-emerald-50/60 dark:bg-emerald-500/10",
                    border: "border-emerald-200 dark:border-emerald-500/30",
                  },
                  {
                    label: "Money given",
                    value: s.driverPaid ?? 0,
                    sublabel: `Salary & advances`,
                    color: "text-slate-700 dark:text-slate-300",
                    bg: "bg-slate-50/60 dark:bg-slate-500/10",
                    border: "border-slate-200 dark:border-slate-700",
                  },
                ];
                // Filter out zero-value cards for clean display
                const visibleCards = cards.filter((c) => c.value > 0.01);
                if (visibleCards.length === 0) return null;
                return (
                  <div className={`grid gap-3 ${visibleCards.length === 4 ? "grid-cols-2 sm:grid-cols-4" : visibleCards.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
                    {visibleCards.map((c) => (
                      <div key={c.label} className={`rounded-xl border p-3.5 ${c.bg} ${c.border}`}>
                        <div className={`text-lg font-extrabold tabular-nums ${c.color}`}>
                          {formatRupees(c.value)}
                        </div>
                        <div className="mt-0.5 text-xs font-bold text-slate-700 dark:text-[#c8cce8]">{c.label}</div>
                        <div className="mt-0.5 text-[11px] text-slate-500 dark:text-[#8d94b8]">{c.sublabel}</div>
                      </div>
                    ))}
                  </div>
                );
              })()}

              {/* Sub-tabs for Dual-Role: [ Everything ] [ As Agency ] [ As Driver ] */}
              {isDualRole && (
                <div className="flex gap-1.5 rounded-xl bg-[var(--bg-card)] border border-slate-200 p-1 w-fit dark:border-[#252c4d]">
                  <button
                    type="button"
                    onClick={() => setRoleViewTab("all")}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      roleViewTab === "all"
                        ? "bg-indigo-600 text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900 dark:text-[#8d94b8] dark:hover:text-white"
                    }`}
                  >
                    {labels.tabEverything}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRoleViewTab("agency")}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      roleViewTab === "agency"
                        ? "bg-indigo-600 text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900 dark:text-[#8d94b8] dark:hover:text-white"
                    }`}
                  >
                    {labels.tabAsAgency}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRoleViewTab("driver")}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      roleViewTab === "driver"
                        ? "bg-indigo-600 text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900 dark:text-[#8d94b8] dark:hover:text-white"
                    }`}
                  >
                    {labels.tabAsDriver}
                  </button>
                </div>
              )}

              {/* Table Controls (Search, Month, Sort) */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-y border-slate-200 py-2.5 dark:border-[#252c4d]">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-[var(--bg-card)] px-2.5 py-1.5 text-xs dark:border-[#252c4d]">
                    <Search className="h-3.5 w-3.5 text-slate-400" />
                    <input
                      value={tableSearch}
                      onChange={(e) => setTableSearch(e.target.value)}
                      placeholder="Search…"
                      className="border-0 bg-transparent text-xs outline-none dark:text-white"
                    />
                  </div>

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
                </div>
              </div>

              {/* Transactions Ledger (Desktop: 4 columns, Mobile: 2-line cards) */}
              {filteredRows.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-[var(--bg-card)] p-12 text-center text-slate-400 dark:border-[#252c4d]">
                  <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                    No transactions found
                  </p>
                  <p className="text-xs mt-1">Try selecting a different month or search term</p>
                </div>
              ) : (
                <>
                  {/* Desktop Table View (>= 768px) */}
                  <div className="hidden md:block overflow-hidden rounded-2xl border border-slate-200 bg-[var(--bg-card)] shadow-xs dark:border-[#252c4d]">
                    <table className="w-full border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 bg-[var(--bg-main)] text-xs font-bold text-slate-500 dark:border-[#252c4d] dark:text-[#8d94b8]">
                          <th className="px-4 py-3 w-32">Date</th>
                          <th className="px-4 py-3">What happened</th>
                          <th className="px-4 py-3 text-right w-36">Amount</th>
                          <th className="px-4 py-3 text-right w-44">Balance</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-[#252c4d]">
                        {filteredRows.map((r) => {
                          const wh = parseWhatHappened(r);
                          const bal = getRowBalanceText(r.runningBalance, roleViewTab);

                          return (
                            <tr
                              key={r.id}
                              onClick={() => handleRowClick(r)}
                              className="cursor-pointer hover:bg-slate-50/70 dark:hover:bg-[#202646] transition"
                            >
                              {/* 1. Date */}
                              <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-700 dark:text-[#c8cce8] font-medium">
                                <div>{formatDate(r.date)}</div>
                                {formatTime(r.date) !== "—" && (
                                  <div className="text-[11px] text-slate-400 dark:text-[#8d94b8]">
                                    {formatTime(r.date)}
                                  </div>
                                )}
                              </td>

                              {/* 2. What happened */}
                              <td className="px-4 py-3.5">
                                <div className="flex items-start gap-2.5">
                                  <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 dark:bg-[#252c4d] dark:text-[#a5b4fc]">
                                    {wh.icon === "car" ? (
                                      <Car className="h-3.5 w-3.5" />
                                    ) : wh.icon === "down" ? (
                                      <ArrowDown className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                    ) : (
                                      <ArrowUp className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                                    )}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="font-semibold text-xs sm:text-sm text-slate-900 dark:text-white truncate">
                                      {wh.title}
                                    </div>
                                    {wh.subtitle && (
                                      <div className="text-[11px] text-slate-500 dark:text-[#8d94b8] truncate">
                                        {wh.subtitle}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </td>

                              {/* 3. Amount */}
                              <td className="whitespace-nowrap px-4 py-3.5 text-right font-mono font-bold text-sm">
                                <span className={wh.amountColor}>
                                  {formatRupees(r.amount)}
                                </span>
                              </td>

                              {/* 4. Balance */}
                              <td className="whitespace-nowrap px-4 py-3.5 text-right font-mono font-bold text-xs sm:text-sm">
                                <span className={bal.cls}>{bal.text}</span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile 2-Line Card View (< 768px) */}
                  <div className="md:hidden space-y-2">
                    {filteredRows.map((r) => {
                      const wh = parseWhatHappened(r);
                      const bal = getRowBalanceText(r.runningBalance, roleViewTab);

                      return (
                        <div
                          key={r.id}
                          onClick={() => handleRowClick(r)}
                          className="rounded-xl border border-slate-200 bg-[var(--bg-card)] p-3.5 shadow-xs cursor-pointer dark:border-[#252c4d] active:scale-[0.99] transition"
                        >
                          {/* Line 1: Date + What happened */}
                          <div className="flex items-start gap-2.5">
                            <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 dark:bg-[#252c4d] dark:text-[#a5b4fc]">
                              {wh.icon === "car" ? (
                                <Car className="h-3.5 w-3.5" />
                              ) : wh.icon === "down" ? (
                                <ArrowDown className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                              ) : (
                                <ArrowUp className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-xs text-slate-900 dark:text-white truncate">
                                  {wh.title}
                                </span>
                                <span className="shrink-0 text-[11px] text-slate-400">
                                  {formatDate(r.date)}
                                </span>
                              </div>
                              {wh.subtitle && (
                                <p className="text-[11px] text-slate-500 dark:text-[#8d94b8] truncate mt-0.5">
                                  {wh.subtitle}
                                </p>
                              )}
                            </div>
                          </div>

                          {/* Line 2: Amount & Balance */}
                          <div className="mt-2.5 flex items-center justify-between pt-2 border-t border-slate-100 dark:border-[#252c4d] text-xs font-mono font-bold">
                            <span className={wh.amountColor}>
                              {formatRupees(r.amount)}
                            </span>
                            <span className={bal.cls}>{bal.text}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ── Slide-Over Row Details Drawer ─────────────────── */}
      {drawerRow && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs transition"
          role="dialog"
          aria-modal="true"
          onClick={() => setDrawerRow(null)}
        >
          <div
            className="flex h-full w-full max-w-md flex-col bg-[var(--bg-card)] shadow-2xl border-l border-slate-200 dark:border-[#252c4d]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className="flex items-center justify-between border-b border-slate-200 p-4 dark:border-[#252c4d]">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                Transaction details
              </h3>
              <button
                type="button"
                onClick={() => setDrawerRow(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-[#252c4d]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
              {/* Top Amount & Title */}
              <div className="rounded-xl border border-slate-100 bg-[var(--bg-main)] p-4 dark:border-[#252c4d]">
                <div className="text-slate-500 text-[11px]">
                  {parseWhatHappened(drawerRow).title}
                </div>
                <div className="mt-1 text-2xl font-black text-slate-900 dark:text-white">
                  {formatRupees(drawerRow.amount)}
                </div>
                <div className="mt-1 font-mono font-bold text-xs">
                  {getRowBalanceText(drawerRow.runningBalance, roleViewTab).text}
                </div>
              </div>

              {/* Attributes Grid */}
              <div className="space-y-3">
                <div className="flex justify-between py-1 border-b border-slate-100 dark:border-[#252c4d]">
                  <span className="text-slate-500">Date</span>
                  <span className="font-medium text-slate-900 dark:text-white">
                    {formatDate(drawerRow.date)}{" "}
                    {formatTime(drawerRow.date) !== "—" && formatTime(drawerRow.date)}
                  </span>
                </div>

                <div className="flex justify-between py-1 border-b border-slate-100 dark:border-[#252c4d]">
                  <span className="text-slate-500">Paid by</span>
                  <span className="font-medium text-slate-900 dark:text-white">
                    {formatPaymentMethod(drawerRow.method)}
                  </span>
                </div>

                <div className="flex justify-between py-1 border-b border-slate-100 dark:border-[#252c4d]">
                  <span className="text-slate-500">Role</span>
                  <span className="font-medium capitalize text-slate-900 dark:text-white">
                    {drawerRow.role}
                  </span>
                </div>

                {(drawerRow as any).bata != null && (
                  <div className="flex justify-between py-1 border-b border-slate-100 dark:border-[#252c4d]">
                    <span className="text-slate-500">Bata</span>
                    <span className="font-mono font-medium text-slate-900 dark:text-white">
                      {formatRupees((drawerRow as any).bata)}
                    </span>
                  </div>
                )}

                {(drawerRow as any).driverExpenses != null && (drawerRow as any).driverExpenses > 0 && (
                  <div className="flex justify-between py-1 border-b border-slate-100 dark:border-[#252c4d]">
                    <span className="text-slate-500">Driver's own expenses</span>
                    <span className="font-mono font-medium text-slate-900 dark:text-white">
                      {formatRupees((drawerRow as any).driverExpenses)}
                    </span>
                  </div>
                )}

                {drawerRow.refs && (drawerRow.refs.tripId || drawerRow.refs.agencyTripId) && (
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={handleOpenTripFromDrawer}
                      className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/50 py-2.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300"
                    >
                      <span>View full trip details</span>
                    </button>
                  </div>
                )}

                {drawerRow.notes && (
                  <div className="pt-2">
                    <span className="block text-slate-500 mb-1">Notes</span>
                    <div className="rounded-lg bg-[var(--bg-main)] p-3 text-slate-700 dark:text-[#c8cce8] whitespace-pre-wrap">
                      {drawerRow.notes}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Trip Detail Modal (Vehicle or Bulk) ───────────── */}
      {tripDetailOpen && (
        <AgencyTxTripDetailModal
          detail={tripDetailOpen}
          onClose={() => setTripDetailOpen(null)}
        />
      )}
    </div>
  );
}
