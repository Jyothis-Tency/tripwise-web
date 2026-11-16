import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  History,
  Loader2,
  User,
  Users,
  Wallet,
} from "lucide-react";
import {
  fetchParties,
  recordPartyPayment,
  type PartyItem,
  type RecordPartyPaymentPayload,
} from "../api";
import { FilterLabel, SearchInput } from "../components/FilterControls";
import { DatePicker } from "../../../components/ui/DatePicker";
import { todayIsoInAppTz } from "../../../lib/datePickerUtils";

type PartyTab = "all" | "agency" | "driver" | "both";
type Direction = "in" | "out";
type Purpose =
  | "agency_payment"
  | "agency_payout"
  | "salary"
  | "advance_given"
  | "advance_returned"
  | "other";

const PAYMENT_METHODS = [
  { value: "cash", label: "Cash" },
  { value: "bank_transfer", label: "Bank Transfer" },
  { value: "cheque", label: "Cheque" },
  { value: "online", label: "Online" },
  { value: "upi", label: "UPI" },
  { value: "other", label: "Other" },
] as const;

const QUICK_AMOUNTS = [500, 1000, 2000, 5000, 10000] as const;

const fieldCls =
  "w-full rounded-lg border border-slate-200 bg-[var(--bg-elevated)] px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/15 dark:border-[#1e2638] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-indigo-400";

function fmtCurrency(n: number) {
  return `₹${Math.abs(Math.round(n)).toLocaleString("en-IN")}`;
}

function FieldLabel({ children }: { children: ReactNode }) {
  return <FilterLabel>{children}</FilterLabel>;
}

export function TransactionPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const prefillEntity = searchParams.get("entity");
  const prefillId = searchParams.get("id")?.trim() || "";
  const prefillPartyId = searchParams.get("partyId")?.trim() || "";
  const returnTo = searchParams.get("returnTo")?.trim() || "";

  const [partyTab, setPartyTab] = useState<PartyTab>("all");
  const [nameQuery, setNameQuery] = useState("");
  const [parties, setParties] = useState<PartyItem[]>([]);
  const [selectedPartyId, setSelectedPartyId] = useState<string>("");
  const [loadingLists, setLoadingLists] = useState(true);

  // Form state
  const [direction, setDirection] = useState<Direction>("in");
  const [purpose, setPurpose] = useState<Purpose>("agency_payment");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(() => todayIsoInAppTz());
  const [method, setMethod] = useState("cash");
  const [notes, setNotes] = useState("");

  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [returnPromptOpen, setReturnPromptOpen] = useState(false);

  // Load parties list
  const loadList = useCallback(async () => {
    setLoadingLists(true);
    try {
      const data = await fetchParties();
      setParties(data);

      // Auto-select if requested via query params
      if (prefillPartyId) {
        setSelectedPartyId(prefillPartyId);
      } else if (prefillId) {
        const found = data.find(
          (p) =>
            p.id === prefillId ||
            p.partyId === prefillId ||
            (prefillEntity === "agency" && p.agencyId === prefillId) ||
            (prefillEntity === "driver" && p.driverId === prefillId) ||
            p.id === `${prefillEntity}-${prefillId}`,
        );
        if (found) setSelectedPartyId(found.id);
      }
    } catch {
      setMessage("Failed to load parties.");
    } finally {
      setLoadingLists(false);
    }
  }, [prefillPartyId, prefillId, prefillEntity]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  const selectedParty = useMemo(() => {
    return parties.find((p) => p.id === selectedPartyId) || null;
  }, [parties, selectedPartyId]);

  // Adjust defaults when party changes
  useEffect(() => {
    if (!selectedParty) return;
    const hasAg = selectedParty.roles.includes("agency");
    const hasDr = selectedParty.roles.includes("driver");

    if (hasAg && !hasDr) {
      setDirection("in");
      setPurpose("agency_payment");
    } else if (hasDr && !hasAg) {
      setDirection("out");
      setPurpose("salary");
    } else if (hasAg && hasDr) {
      // Dual-role default: if party owes owner -> received/agency_payment, else paid/salary
      if (selectedParty.balance.netBalance > 0.01) {
        setDirection("in");
        setPurpose("agency_payment");
      } else {
        setDirection("out");
        setPurpose("salary");
      }
    }
  }, [selectedParty]);

  // Ensure purpose matches direction and roles when direction changes
  const handleDirectionChange = (newDir: Direction) => {
    setDirection(newDir);
    if (!selectedParty) return;
    const hasAg = selectedParty.roles.includes("agency");
    const hasDr = selectedParty.roles.includes("driver");

    if (newDir === "in") {
      if (hasAg) setPurpose("agency_payment");
      else if (hasDr) setPurpose("advance_returned");
      else setPurpose("other");
    } else {
      if (hasDr) setPurpose("salary");
      else if (hasAg) setPurpose("agency_payout");
      else setPurpose("other");
    }
  };

  // Filtered party list for the picker
  const filteredParties = useMemo(() => {
    let list = parties;
    if (partyTab === "agency") {
      list = list.filter(
        (p) => p.roles.includes("agency") && !p.roles.includes("driver"),
      );
    } else if (partyTab === "driver") {
      list = list.filter(
        (p) => p.roles.includes("driver") && !p.roles.includes("agency"),
      );
    } else if (partyTab === "both") {
      list = list.filter(
        (p) => p.roles.includes("agency") && p.roles.includes("driver"),
      );
    }

    if (nameQuery.trim()) {
      const q = nameQuery.trim().toLowerCase();
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.phone.includes(q) ||
          p.phoneNormalized.includes(q),
      );
    }
    return list;
  }, [parties, partyTab, nameQuery]);

  // Quick Amount Handlers
  const addQuickAmount = (n: number) => {
    const cur = Number(amount) || 0;
    setAmount(String(cur + n));
  };

  const setFullDue = () => {
    if (!selectedParty) return;
    const due = Math.abs(selectedParty.balance.netBalance);
    if (due > 0) setAmount(String(due));
  };

  // Real-time projected balance
  const projectedBalance = useMemo(() => {
    if (!selectedParty) return null;
    const amt = parseFloat(amount) || 0;
    const curNet = selectedParty.balance.netBalance;
    const nextNet = direction === "in" ? curNet - amt : curNet + amt;

    let text = "Settled";
    let cls = "text-slate-600 dark:text-slate-400";
    if (nextNet > 0.01) {
      text = `Due ${fmtCurrency(nextNet)}`;
      cls = "text-amber-600 dark:text-amber-400 font-bold";
    } else if (nextNet < -0.01) {
      text = `Pay ${fmtCurrency(Math.abs(nextNet))}`;
      cls = "text-indigo-600 dark:text-indigo-400 font-bold";
    }

    return { net: nextNet, text, cls };
  }, [selectedParty, amount, direction]);

  // Available Purpose Options
  const purposeOptions = useMemo(() => {
    if (!selectedParty) return [];
    const hasAg = selectedParty.roles.includes("agency");
    const hasDr = selectedParty.roles.includes("driver");

    if (direction === "in") {
      const opts = [];
      if (hasAg) {
        opts.push({
          value: "agency_payment" as Purpose,
          label: "Money from Agency",
          desc: "Payment received against billed trips / duties",
        });
      }
      if (hasDr) {
        opts.push({
          value: "advance_returned" as Purpose,
          label: "Advance returned by Driver",
          desc: "Refund / return of excess cash advance",
        });
      }
      opts.push({
        value: "other" as Purpose,
        label: "Other Money Received",
        desc: "Other money received into books",
      });
      return opts;
    } else {
      const opts = [];
      if (hasDr) {
        opts.push({
          value: "salary" as Purpose,
          label: "Salary / Bata for Driver",
          desc: "Salary or trip bata paid to driver",
        });
        opts.push({
          value: "advance_given" as Purpose,
          label: "Advance for Driver",
          desc: "Cash advance given to driver ahead of earnings",
        });
      }
      if (hasAg) {
        opts.push({
          value: "agency_payout" as Purpose,
          label: "Money given to Agency",
          desc: "Profit payout or refund given to agency",
        });
      }
      opts.push({
        value: "other" as Purpose,
        label: "Other Payout Made",
        desc: "Other money paid out of books",
      });
      return opts;
    }
  }, [selectedParty, direction]);

  const submit = async () => {
    setMessage(null);
    setSuccess(false);

    if (!selectedParty) {
      setMessage("Please select a party first.");
      return;
    }

    const amt = parseFloat(amount);
    if (!amt || amt <= 0) {
      setMessage("Enter a valid amount greater than 0.");
      return;
    }

    setSaving(true);
    try {
      const payload: RecordPartyPaymentPayload = {
        direction,
        purpose,
        amount: amt,
        date,
        paymentMethod: method,
        notes: notes.trim(),
      };

      await recordPartyPayment(selectedParty.id, payload);

      setSuccess(true);
      setAmount("");
      setNotes("");
      setMessage("Transaction recorded successfully.");

      // Refresh list
      loadList();

      if (returnTo) {
        setReturnPromptOpen(true);
      }
    } catch (e: any) {
      const msg =
        e?.response?.data?.message || e?.message || "Failed to record transaction.";
      setMessage(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[var(--bg-main)]">
      <div className="mx-auto flex h-full w-full max-w-6xl flex-col px-4 py-4 sm:px-6 sm:py-5">
        {/* Top Header */}
        <div className="mb-4 flex shrink-0 items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-600 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                Record Transaction
              </h1>
              <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                {selectedParty
                  ? `Single-account payment for ${selectedParty.name}.`
                  : "Record payment received or payout for any agency or driver."}
              </p>
            </div>
          </div>
          <Link
            to="/transaction-history"
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-[#1e2638] dark:text-slate-300 dark:hover:bg-white/5 sm:text-sm"
          >
            <History className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Ledger History</span>
          </Link>
        </div>

        {loadingLists ? (
          <div className="flex flex-1 items-center justify-center rounded-2xl border border-slate-200 bg-[var(--bg-card)] dark:border-[#1e2638]">
            <Loader2 className="h-7 w-7 animate-spin text-indigo-500" />
          </div>
        ) : (
          <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-[var(--bg-card)] shadow-sm dark:border-[#1e2638]">
            {/* Sub-header Banner */}
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 dark:border-[#1e2638] sm:px-5">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  Payment &amp; Settlement
                </h2>
                <p className="truncate text-xs text-slate-400 dark:text-slate-500">
                  {selectedParty
                    ? `Party: ${selectedParty.name} (${selectedParty.phone || "No phone"})`
                    : "Choose a party, then enter payment details"}
                </p>
              </div>

              {selectedParty && (
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-[var(--bg-main)] px-3 py-1.5 dark:border-[#252c4d]">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#8d94b8]">
                    Current Position:
                  </span>
                  <span
                    className={`rounded-md px-2 py-0.5 text-xs font-bold tabular-nums ${selectedParty.balance.pillCls}`}
                  >
                    {selectedParty.balance.pillText}
                  </span>
                </div>
              )}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
              <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-12 lg:gap-6">
                {/* Left Step 1: Select Party */}
                <div className="flex min-h-0 flex-col gap-4 lg:col-span-5">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      1. Select party
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
                      Search or filter agencies and drivers
                    </p>
                  </div>

                  {/* Filter Tabs */}
                  <div className="grid grid-cols-4 rounded-xl border border-slate-200 bg-slate-100 p-1 text-center dark:border-[#1e2638] dark:bg-[#060e20]">
                    {(
                      [
                        ["all", "All"],
                        ["agency", "Agencies"],
                        ["driver", "Drivers"],
                        ["both", "Agency-Driver"],
                      ] as const
                    ).map(([k, label]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setPartyTab(k)}
                        className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                          partyTab === k
                            ? "bg-[var(--bg-card)] text-indigo-600 shadow-xs dark:bg-[#131b2e] dark:text-indigo-300"
                            : "text-slate-500 hover:text-slate-700 dark:text-slate-400"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {/* Search Bar */}
                  <div>
                    <FieldLabel>Search party by name or phone</FieldLabel>
                    <SearchInput
                      value={nameQuery}
                      onChange={setNameQuery}
                      placeholder="Type name or phone…"
                      resultCount={filteredParties.length}
                    />
                  </div>

                  {/* Party List */}
                  <div className="max-h-64 space-y-1.5 overflow-y-auto rounded-xl border border-slate-100 bg-slate-50/70 p-1.5 dark:border-[#1e2638] dark:bg-white/[0.03] md:max-h-none md:min-h-[18rem] md:flex-1">
                    {filteredParties.length === 0 ? (
                      <p className="px-3 py-8 text-center text-xs text-slate-400">
                        No matches found
                      </p>
                    ) : (
                      filteredParties.map((p) => {
                        const sel = p.id === selectedPartyId;
                        const isBoth =
                          p.roles.includes("agency") && p.roles.includes("driver");
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setSelectedPartyId(p.id)}
                            className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                              sel
                                ? "border-2 border-indigo-500/80 bg-indigo-50 shadow-sm dark:bg-indigo-500/10 dark:border-indigo-500/70"
                                : "border border-transparent bg-[var(--bg-card)] hover:border-slate-200 dark:hover:border-white/10 dark:hover:bg-white/[0.04]"
                            }`}
                          >
                            <div
                              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                                sel
                                  ? "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300"
                                  : isBoth
                                    ? "bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20"
                                    : p.roles.includes("agency")
                                      ? "bg-sky-100 text-sky-700 dark:bg-sky-500/20"
                                      : "bg-purple-100 text-purple-700 dark:bg-purple-500/20"
                              }`}
                            >
                              {isBoth ? (
                                <Users className="h-4 w-4" />
                              ) : p.roles.includes("agency") ? (
                                <Building2 className="h-4 w-4" />
                              ) : (
                                <User className="h-4 w-4" />
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1.5">
                                <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                                  {p.name}
                                </p>
                                <span
                                  className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${p.balance.pillCls}`}
                                >
                                  {p.balance.pillText}
                                </span>
                              </div>
                              <p className="truncate font-mono text-xs text-slate-400 dark:text-slate-500">
                                {p.phone || "No phone"}
                                {isBoth && " · Dual-Role"}
                              </p>
                            </div>

                            {sel && (
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-indigo-500 dark:text-indigo-400" />
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Right Step 2: Payment Details */}
                <div className="flex flex-col gap-4 border-t border-slate-100 pt-6 dark:border-[#1e2638] lg:col-span-7 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      2. Transaction details
                    </h3>
                    <p className="mt-0.5 truncate text-xs text-slate-400 dark:text-slate-500">
                      {selectedParty
                        ? `Recording for ${selectedParty.name}`
                        : "Select a party first"}
                    </p>
                  </div>

                  {/* Direction Buttons (Credit / Debit) */}
                  <div>
                    <FieldLabel>Transaction Flow (Credit / Debit)</FieldLabel>
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => handleDirectionChange("in")}
                        className={`flex items-center justify-center gap-2.5 rounded-xl border px-3 py-3 text-left transition ${
                          direction === "in"
                            ? "border-emerald-500/80 bg-emerald-50 text-emerald-700 shadow-xs dark:bg-emerald-950/30 dark:text-emerald-400"
                            : "border-slate-200 bg-[var(--bg-elevated)] text-slate-500 hover:border-emerald-500/40 hover:text-emerald-600 dark:border-[#1e2638] dark:text-slate-400"
                        }`}
                      >
                        <ArrowDownLeft className="h-4 w-4 shrink-0" />
                        <div>
                          <div className="text-sm font-bold leading-tight">
                            Credit / Money In
                          </div>
                          <div className="text-[11px] font-normal opacity-80">
                            Received from entity
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDirectionChange("out")}
                        className={`flex items-center justify-center gap-2.5 rounded-xl border px-3 py-3 text-left transition ${
                          direction === "out"
                            ? "border-indigo-500/80 bg-indigo-50 text-indigo-700 shadow-xs dark:bg-[#242a57] dark:text-[#a5b4fc]"
                            : "border-slate-200 bg-[var(--bg-elevated)] text-slate-500 hover:border-indigo-500/40 hover:text-indigo-600 dark:border-[#1e2638] dark:text-slate-400"
                        }`}
                      >
                        <ArrowUpRight className="h-4 w-4 shrink-0" />
                        <div>
                          <div className="text-sm font-bold leading-tight">
                            Debit / Money Out
                          </div>
                          <div className="text-[11px] font-normal opacity-80">
                            Paid to entity
                          </div>
                        </div>
                      </button>
                    </div>
                  </div>

                  {/* Purpose Dropdown */}
                  <div>
                    <FieldLabel>Transaction Reason / Category</FieldLabel>
                    <select
                      value={purpose}
                      onChange={(e) => setPurpose(e.target.value as Purpose)}
                      className={fieldCls}
                    >
                      {purposeOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label} — {opt.desc}
                        </option>
                      ))}
                    </select>
                    <p className="mt-1 text-xs text-slate-400">
                      {purposeOptions.find((o) => o.value === purpose)?.desc}
                    </p>
                  </div>

                  {/* Amount Input & Quick Chips */}
                  <div>
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Amount (₹)
                      </span>
                      {selectedParty && (
                        <span className="text-xs text-slate-500">
                          Net position:{" "}
                          <strong className="text-slate-800 dark:text-white">
                            {selectedParty.balance.pillText}
                          </strong>
                        </span>
                      )}
                    </div>

                    <input
                      type="number"
                      min="1"
                      step="any"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder="Enter amount in ₹…"
                      className={`${fieldCls} text-base font-bold`}
                    />

                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {QUICK_AMOUNTS.map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => addQuickAmount(n)}
                          className="rounded-lg border border-slate-200 bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 dark:border-[#1e2638] dark:text-slate-300 dark:hover:bg-white/5"
                        >
                          +{n.toLocaleString("en-IN")}
                        </button>
                      ))}
                      {selectedParty &&
                        Math.abs(selectedParty.balance.netBalance) > 0 && (
                          <button
                            type="button"
                            onClick={setFullDue}
                            className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-600 transition hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300"
                          >
                            Full Balance (
                            {fmtCurrency(
                              Math.abs(selectedParty.balance.netBalance),
                            )}
                            )
                          </button>
                        )}
                    </div>
                  </div>

                  {/* Real-time Balance after saving Preview */}
                  {selectedParty && projectedBalance && (
                    <div className="rounded-xl border border-slate-200 bg-[var(--bg-main)] p-3 text-xs dark:border-[#252c4d]">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">Current Position:</span>
                        <span>{selectedParty.balance.pillText}</span>
                      </div>
                      <div className="mt-1 flex items-center justify-between font-semibold">
                        <span className="text-slate-700 dark:text-slate-200">
                          Projected Position after saving:
                        </span>
                        <span className={projectedBalance.cls}>
                          {projectedBalance.text}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Date & Payment Method */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <FieldLabel>Date</FieldLabel>
                      <DatePicker
                        value={date}
                        onChange={setDate}
                        className={fieldCls}
                      />
                    </div>
                    <div>
                      <FieldLabel>Payment Method</FieldLabel>
                      <select
                        value={method}
                        onChange={(e) => setMethod(e.target.value)}
                        className={fieldCls}
                      >
                        {PAYMENT_METHODS.map((m) => (
                          <option key={m.value} value={m.value}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Notes */}
                  <div>
                    <FieldLabel>Notes (Optional)</FieldLabel>
                    <textarea
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Add reference, UPI transaction ID, cheque number, or notes…"
                      className={fieldCls}
                    />
                  </div>

                  {/* Feedback Message */}
                  {message && (
                    <div
                      className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                        success
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/30 dark:text-emerald-300"
                          : "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-300"
                      }`}
                    >
                      {message}
                    </div>
                  )}

                  {/* Submit Button */}
                  <div className="mt-2 flex items-center justify-end gap-3">
                    <button
                      type="button"
                      disabled={saving || !selectedParty}
                      onClick={submit}
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 text-sm font-bold text-white shadow-md transition hover:bg-indigo-700 disabled:opacity-50"
                    >
                      {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                      Record Payment
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}
      </div>

      {/* Return to Prompt */}
      {returnPromptOpen && returnTo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-[var(--bg-card)] p-5 shadow-xl dark:border-[#1e2638]">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Transaction Saved
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Return to previous screen or continue recording transactions?
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReturnPromptOpen(false)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold dark:border-[#1e2638]"
              >
                Stay here
              </button>
              <button
                type="button"
                onClick={() => navigate(returnTo)}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white"
              >
                Return now
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
