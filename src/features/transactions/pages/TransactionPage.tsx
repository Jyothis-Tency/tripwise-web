import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  History,
  Loader2,
  Search,
  Wallet,
} from "lucide-react";
import {
  fetchParties,
  recordPartyPayment,
  type PartyItem,
  type RecordPartyPaymentPayload,
} from "../api";
import { DatePicker } from "../../../components/ui/DatePicker";
import { todayIsoInAppTz } from "../../../lib/datePickerUtils";
import {
  formatPartySentence,
  formatRupees,
  useLabels,
} from "../labels.en";

type Direction = "in" | "out";
type Purpose =
  | "agency_payment"
  | "agency_payout"
  | "salary"
  | "advance_given"
  | "advance_returned";

const QUICK_AMOUNTS = [500, 1000, 2000, 5000] as const;

function getYesterdayIso(todayIso: string): string {
  const d = new Date(todayIso);
  d.setDate(d.getDate() - 1);
  return d.toISOString().slice(0, 10);
}

export function TransactionPage() {
  const labels = useLabels();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const prefillEntity = searchParams.get("entity");
  const prefillId = searchParams.get("id")?.trim() || "";
  const prefillPartyId = searchParams.get("partyId")?.trim() || "";

  // Parties & Picker State
  const [parties, setParties] = useState<PartyItem[]>([]);
  const [selectedPartyId, setSelectedPartyId] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState("");
  const [loadingParties, setLoadingParties] = useState(true);

  // Form State
  const [direction, setDirection] = useState<Direction>("in");
  const [purpose, setPurpose] = useState<Purpose>("agency_payment");
  const [amount, setAmount] = useState("");
  const todayStr = useMemo(() => todayIsoInAppTz(), []);
  const yesterdayStr = useMemo(() => getYesterdayIso(todayStr), [todayStr]);
  const [date, setDate] = useState(() => todayIsoInAppTz());
  const [method, setMethod] = useState("cash");
  const [notes, setNotes] = useState("");
  const [moreDetailsOpen, setMoreDetailsOpen] = useState(true);
  const [customDateOpen, setCustomDateOpen] = useState(false);

  // Submission State
  const [saving, setSaving] = useState(false);
  // One key per attempt: a double click / retry never records the payment twice.
  const idempotencyKeyRef = useRef<string>(
    typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
  );
  const newIdempotencyKey = () => {
    idempotencyKeyRef.current =
      typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
  };
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedSuccessSentence, setSavedSuccessSentence] = useState<string | null>(null);

  // Load parties
  const loadList = useCallback(async () => {
    setLoadingParties(true);
    try {
      const data = await fetchParties();
      setParties(data);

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
      } else if (data.length > 0 && !selectedPartyId) {
        setSelectedPartyId(data[0].id);
      }
    } catch {
      setErrorMessage("Failed to load people list.");
    } finally {
      setLoadingParties(false);
    }
  }, [prefillPartyId, prefillId, prefillEntity, selectedPartyId]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  const selectedParty = useMemo(() => {
    return parties.find((p) => p.id === selectedPartyId) || null;
  }, [parties, selectedPartyId]);

  // Rule 2: Smart default direction when person changes
  useEffect(() => {
    if (!selectedParty) return;
    const net = selectedParty.balance?.netBalance || 0;
    const hasAg = selectedParty.roles.includes("agency");
    const hasDr = selectedParty.roles.includes("driver");

    if (net > 0.01) {
      // Person will give you money -> preselect Money received
      setDirection("in");
      if (hasAg) setPurpose("agency_payment");
      else setPurpose("advance_returned");
    } else if (net < -0.01) {
      // You will give them money -> preselect Money given
      setDirection("out");
      if (hasDr) setPurpose("salary");
      else setPurpose("agency_payout");
    } else {
      // Settled
      if (hasAg && !hasDr) {
        setDirection("in");
        setPurpose("agency_payment");
      } else if (hasDr && !hasAg) {
        setDirection("out");
        setPurpose("salary");
      } else {
        setDirection("in");
        setPurpose("agency_payment");
      }
    }
  }, [selectedParty]);

  // Update purpose options based on Direction & Person roles
  const purposeConfig = useMemo(() => {
    if (!selectedParty) return { hideFor: true, autoPurpose: "agency_payment" as Purpose, options: [] };
    const hasAg = selectedParty.roles.includes("agency");
    const hasDr = selectedParty.roles.includes("driver");

    if (hasAg && !hasDr) {
      // Agency only
      if (direction === "in") {
        const opts = [
          { value: "agency_payment" as Purpose, label: "Payment for trips" },
        ];
        return { hideFor: false, autoPurpose: "agency_payment" as Purpose, options: opts };
      } else {
        const opts = [
          { value: "agency_payout" as Purpose, label: "Money for agency" },
        ];
        return { hideFor: false, autoPurpose: "agency_payout" as Purpose, options: opts };
      }
    }

    if (hasDr && !hasAg) {
      // Driver only
      if (direction === "in") {
        const opts = [
          { value: "advance_returned" as Purpose, label: "Advance back" },
        ];
        return { hideFor: false, autoPurpose: "advance_returned" as Purpose, options: opts };
      } else {
        const opts = [
          { value: "salary" as Purpose, label: "Salary / bata" },
          { value: "advance_given" as Purpose, label: "Advance" },
        ];
        return { hideFor: false, autoPurpose: "salary" as Purpose, options: opts };
      }
    }

    // Agency + Driver (Dual-role)
    if (direction === "in") {
      const opts = [
        { value: "agency_payment" as Purpose, label: "Payment from agency" },
        { value: "advance_returned" as Purpose, label: "Driver gave advance back" },
      ];
      return { hideFor: false, autoPurpose: "agency_payment" as Purpose, options: opts };
    } else {
      const opts = [
        { value: "salary" as Purpose, label: "Salary / bata" },
        { value: "advance_given" as Purpose, label: "Advance" },
        { value: "agency_payout" as Purpose, label: "Money given to agency" },
      ];
      return { hideFor: false, autoPurpose: "salary" as Purpose, options: opts };
    }
  }, [selectedParty, direction]);

  // Synchronize purpose when direction or person changes
  useEffect(() => {
    if (purposeConfig.hideFor) {
      setPurpose(purposeConfig.autoPurpose);
    } else {
      const exists = purposeConfig.options.some((o) => o.value === purpose);
      if (!exists) {
        setPurpose(purposeConfig.autoPurpose);
      }
    }
  }, [purposeConfig, purpose]);

  // Filtered people for picker - show all matching parties
  const filteredParties = useMemo(() => {
    if (!searchQuery.trim()) return parties;
    const q = searchQuery.trim().toLowerCase();
    return parties.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.phone.includes(q) ||
        p.phoneNormalized.includes(q),
    );
  }, [parties, searchQuery]);

  // Quick Amount Helpers
  const addQuickAmount = (n: number) => {
    const cur = Number(amount) || 0;
    setAmount(String(cur + n));
  };

  // Rule 8 / A6: "Full balance" chip
  const fullBalanceChip = useMemo(() => {
    if (!selectedParty) return null;
    const net = selectedParty.balance?.netBalance || 0;

    if (direction === "in" && net > 0.01) {
      return {
        label: `Full ${formatRupees(net)}`,
        value: net,
      };
    }
    if (direction === "out" && net < -0.01) {
      const absVal = Math.abs(net);
      return {
        label: `Full ${formatRupees(absVal)}`,
        value: absVal,
      };
    }
    return null;
  }, [selectedParty, direction]);

  // Real-time Projected Balance and Sentence Confirmation (Rule 4 & 5)
  const projection = useMemo(() => {
    if (!selectedParty) return null;
    const amt = parseFloat(amount) || 0;
    const curNet = selectedParty.balance?.netBalance || 0;
    const personName = selectedParty.name;

    // Positive = party owes owner; Negative = owner owes party
    const nextNet = direction === "in" ? curNet - amt : curNet + amt;

    // Sentence confirmation: Agency & Dual-role -> "will give you", Pure Driver -> "You will give"
    let afterSentence = "Settled";
    if (nextNet > 0.01) {
      afterSentence = `${personName} will give you ${formatRupees(Math.abs(nextNet))}`;
    } else if (nextNet < -0.01) {
      afterSentence = `You will give ${personName} ${formatRupees(Math.abs(nextNet))}`;
    }

    // Warnings (Rule 5)
    let warning: string | null = null;
    let isHardStop = false;

    // 1. Receiving more than owed
    if (direction === "in" && curNet > 0.01 && amt > curNet) {
      const extra = formatRupees(amt - curNet);
      warning = `This is ${extra} more than he owes. After this you will give him ${extra}.`;
    }

    // 2. Salary above what you owe the driver (hard cap)
    if (direction === "out" && purpose === "salary") {
      const driverPayable = selectedParty.balance?.driverPayable || 0;
      if (amt > driverPayable) {
        isHardStop = true;
        warning = `You only owe ${personName} ${formatRupees(driverPayable)} for salary. Use Advance if you want to give more.`;
      }
    }

    return {
      nextNet,
      afterSentence,
      warning,
      isHardStop,
    };
  }, [selectedParty, amount, direction, purpose]);

  // Submission
  const handleSubmit = async () => {
    setErrorMessage(null);
    if (!selectedParty) {
      setErrorMessage("Please select a person first.");
      return;
    }

    if (!/^\d+(\.\d{1,2})?$/.test(amount.trim())) {
      setErrorMessage("Enter an amount greater than 0 with at most 2 decimals.");
      return;
    }
    const numAmt = parseFloat(amount);
    if (!numAmt || numAmt <= 0) {
      setErrorMessage("Enter an amount greater than 0.");
      return;
    }

    if (projection?.isHardStop) {
      setErrorMessage(projection.warning || "Cannot submit transaction.");
      return;
    }

    setSaving(true);
    try {
      const payload: RecordPartyPaymentPayload = {
        direction,
        purpose,
        amount: numAmt,
        date,
        paymentMethod: method,
        notes: notes.trim(),
        idempotencyKey: idempotencyKeyRef.current,
      };

      const res = await recordPartyPayment(selectedParty.id, payload);

      const balAfter = res?.balanceAfter;
      let successSentence = projection?.afterSentence || "No balance";
      if (balAfter && balAfter.sentence) {
        successSentence = balAfter.sentence;
      }

      setSavedSuccessSentence(`${selectedParty.name}: ${successSentence}`);
      setAmount("");
      setNotes("");
      newIdempotencyKey();

      // Refresh list to update balances
      loadList();
    } catch (e: any) {
      setErrorMessage(e?.response?.data?.message || "Failed to record transaction.");
    } finally {
      setSaving(false);
    }
  };

  const handleAddAnother = () => {
    setSavedSuccessSentence(null);
    setAmount("");
    setNotes("");
    setErrorMessage(null);
  };

  return (
    <div className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-[var(--bg-main)] text-slate-800 dark:text-[#eef0ff]">
      <div className="mx-auto flex h-full min-h-0 w-full max-w-6xl flex-1 flex-col px-4 py-3">
        {/* Top Header */}
        <div className="flex items-center justify-between gap-3 mb-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
              <Wallet className="h-5 w-5" />
            </div>
            <h1 className="text-xl font-black text-slate-900 dark:text-white">
              {labels.pageTitleTransaction}
            </h1>
          </div>

          {selectedPartyId && (
            <Link
              to={`/transaction-history?partyId=${selectedPartyId}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-[var(--bg-card)] px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-[#252c4d] dark:text-[#c8cce8] dark:hover:bg-[#202646]"
            >
              <History className="h-3.5 w-3.5" />
              <span>{labels.seeAccount}</span>
            </Link>
          )}
        </div>

        {/* Saved Success Confirmation Screen */}
        {savedSuccessSentence ? (
          <div className="mx-auto max-w-md rounded-2xl border border-emerald-200 bg-emerald-50/70 p-6 text-center dark:border-emerald-500/30 dark:bg-emerald-500/10 space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300">
              <Check className="h-6 w-6 stroke-[3]" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-emerald-950 dark:text-emerald-100">
                Transaction Saved
              </h2>
              <p className="mt-1 text-sm font-medium text-emerald-800 dark:text-emerald-200">
                {savedSuccessSentence}
              </p>
            </div>

            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleAddAnother}
                className="rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-indigo-700"
              >
                {labels.addAnother}
              </button>
              {selectedPartyId && (
                <button
                  type="button"
                  onClick={() => navigate(`/transaction-history?partyId=${selectedPartyId}`)}
                  className="rounded-xl border border-slate-300 bg-[var(--bg-card)] px-5 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-[#252c4d] dark:text-white"
                >
                  {labels.seeAccount}
                </button>
              )}
            </div>
          </div>
        ) : (
          /* 2-column desktop layout: left = WHO, right = form */
          <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 md:grid-cols-[2fr_3fr] md:grid-rows-[minmax(0,1fr)] overflow-hidden">
            {/* 1. Who? Section */}
            <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-[var(--bg-card)] p-4 shadow-xs dark:border-[#252c4d] min-h-0 h-full overflow-hidden">
              <label className="block shrink-0 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-[#8d94b8]">
                {labels.who}
              </label>

              {/* Search input */}
              <div className="relative shrink-0">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={labels.searchPlaceholder}
                  className="w-full rounded-xl border border-slate-200 bg-[var(--bg-main)] py-2.5 pl-9 pr-4 text-xs font-medium outline-none focus:border-indigo-500 dark:border-[#252c4d] dark:text-white"
                />
              </div>

              {/* People Picker List */}
              <div className="divide-y divide-slate-100 dark:divide-[#252c4d] min-h-0 flex-1 overflow-y-auto rounded-xl border border-slate-100 dark:border-[#252c4d]">
                {loadingParties ? (
                  <div className="py-6 text-center text-xs text-slate-400">
                    <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                  </div>
                ) : filteredParties.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-400">
                    No matching people found.
                  </div>
                ) : (
                  filteredParties.map((p) => {
                    const isSelected = p.id === selectedPartyId;
                    const hasAgency = p.roles.includes("agency");
                    const hasDriver = p.roles.includes("driver");

                    return (
                      <div
                        key={p.id}
                        onClick={() => setSelectedPartyId(p.id)}
                        className={`flex items-center justify-between p-3 cursor-pointer transition ${
                          isSelected
                            ? "bg-indigo-50/70 dark:bg-[#242a57]"
                            : "hover:bg-[var(--bg-main)]"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                              isSelected
                                ? "border-indigo-600 bg-indigo-600 text-white"
                                : "border-slate-300 dark:border-slate-600"
                            }`}
                          >
                            {isSelected && <Check className="h-3 w-3 stroke-[3]" />}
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

              {/* Status Sentence for Selected Person */}
              {selectedParty && (
                <div className="shrink-0 rounded-xl bg-slate-50 p-3 text-xs font-semibold text-slate-700 dark:bg-[#1a203d] dark:text-[#c8cce8]">
                  {formatPartySentence(
                    selectedParty.name,
                    selectedParty.balance?.netBalance || 0,
                    selectedParty.balance?.direction,
                    selectedParty.roles,
                  )}
                </div>
              )}
            </div>

            {/* RIGHT COLUMN: form sections */}
            <div className="flex min-h-0 flex-col gap-3 overflow-y-auto pr-0.5">

            {/* 2. What happened? (Direction & For) */}
            <div className="rounded-2xl border border-slate-200 bg-[var(--bg-card)] p-4 shadow-xs dark:border-[#252c4d] space-y-3">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-[#8d94b8]">
                {labels.whatHappened}
              </label>

              {/* Direction Buttons */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setDirection("in")}
                  className={`flex items-center justify-center gap-2 rounded-xl border p-2.5 text-xs sm:text-sm font-bold transition ${
                    direction === "in"
                      ? "border-emerald-500 bg-emerald-50 text-emerald-800 shadow-xs dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500"
                      : "border-slate-200 bg-[var(--bg-main)] text-slate-600 hover:bg-slate-100 dark:border-[#252c4d] dark:text-[#8d94b8]"
                  }`}
                >
                  <ArrowDown className="h-4 w-4" />
                  <span>{labels.moneyReceived}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setDirection("out")}
                  className={`flex items-center justify-center gap-2 rounded-xl border p-2.5 text-xs sm:text-sm font-bold transition ${
                    direction === "out"
                      ? "border-amber-500 bg-amber-50 text-amber-800 shadow-xs dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500"
                      : "border-slate-200 bg-[var(--bg-main)] text-slate-600 hover:bg-slate-100 dark:border-[#252c4d] dark:text-[#8d94b8]"
                  }`}
                >
                  <ArrowUp className="h-4 w-4" />
                  <span>{labels.moneyGiven}</span>
                </button>
              </div>

              {/* For Chips (Rule 1: Hidden when only one sensible choice exists) */}
              {!purposeConfig.hideFor && purposeConfig.options.length > 1 && (
                <div className="pt-2">
                  <span className="block text-xs font-bold text-slate-500 dark:text-[#8d94b8] mb-2">
                    {labels.forLabel}
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {purposeConfig.options.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setPurpose(opt.value)}
                        className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                          purpose === opt.value
                            ? "bg-indigo-600 text-white shadow-xs"
                            : "border border-slate-200 bg-[var(--bg-main)] text-slate-600 hover:bg-slate-200 dark:border-[#252c4d] dark:text-[#c8cce8]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* 3. Amount & Quick Chips */}
            <div className="rounded-2xl border border-slate-200 bg-[var(--bg-card)] p-4 shadow-xs dark:border-[#252c4d] space-y-3">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-[#8d94b8]">
                {labels.amount}
              </label>

              {/* Big amount input */}
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-2xl font-bold text-slate-400">
                  ₹
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-xl border border-slate-200 bg-[var(--bg-main)] py-2 pl-9 pr-4 text-2xl font-black outline-none focus:border-indigo-500 dark:border-[#252c4d] dark:text-white"
                />
              </div>

              {/* Quick Amount Chips */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {QUICK_AMOUNTS.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => addQuickAmount(amt)}
                    className="rounded-lg border border-slate-200 bg-[var(--bg-main)] px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-indigo-50 hover:text-indigo-600 dark:border-[#252c4d] dark:text-[#c8cce8]"
                  >
                    +₹{amt.toLocaleString("en-IN")}
                  </button>
                ))}

                {/* Rule 8: "Full balance" chip */}
                {fullBalanceChip && (
                  <button
                    type="button"
                    onClick={() => setAmount(String(fullBalanceChip.value))}
                    className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300"
                  >
                    {fullBalanceChip.label}
                  </button>
                )}
              </div>
            </div>

            {/* 4. Date & More Details (Rule 3) */}
            <div className="rounded-2xl border border-slate-200 bg-[var(--bg-card)] p-4 shadow-xs dark:border-[#252c4d] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-500 dark:text-[#8d94b8]">
                    {labels.date}:
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setDate(todayStr);
                      setCustomDateOpen(false);
                    }}
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                      date === todayStr && !customDateOpen
                        ? "bg-indigo-600 text-white"
                        : "border border-slate-200 bg-[var(--bg-main)] text-slate-600 hover:bg-slate-100 dark:border-[#252c4d] dark:text-[#c8cce8]"
                    }`}
                  >
                    {labels.today}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDate(yesterdayStr);
                      setCustomDateOpen(false);
                    }}
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                      date === yesterdayStr && !customDateOpen
                        ? "bg-indigo-600 text-white"
                        : "border border-slate-200 bg-[var(--bg-main)] text-slate-600 hover:bg-slate-100 dark:border-[#252c4d] dark:text-[#c8cce8]"
                    }`}
                  >
                    {labels.yesterday}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomDateOpen((o) => !o)}
                    className="text-xs font-semibold text-indigo-600 underline dark:text-[#a5b4fc]"
                  >
                    Other
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setMoreDetailsOpen((o) => !o)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-700 dark:text-[#a5b4fc]"
                >
                  {moreDetailsOpen ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                  <span>{labels.moreDetails}</span>
                </button>
              </div>

              {customDateOpen && (
                <div className="pt-2">
                  <DatePicker
                    value={date}
                    onChange={(d) => {
                      setDate(d);
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-[var(--bg-main)] p-2 text-xs dark:border-[#252c4d]"
                  />
                </div>
              )}

              {/* Collapsible More Details */}
              {moreDetailsOpen && (
                <div className="pt-3 border-t border-slate-100 dark:border-[#252c4d] grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-bold text-slate-500 dark:text-[#8d94b8] mb-1.5">
                      {labels.paidBy}
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {[
                        { val: "cash", label: labels.methodCash },
                        { val: "upi", label: labels.methodUpi },
                        { val: "bank_transfer", label: labels.methodBank },
                        { val: "cheque", label: labels.methodCheque },
                      ].map((m) => (
                        <button
                          key={m.val}
                          type="button"
                          onClick={() => setMethod(m.val)}
                          className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                            method === m.val
                              ? "bg-indigo-600 text-white shadow-xs"
                              : "border border-slate-200 bg-[var(--bg-main)] text-slate-600 hover:bg-slate-200 dark:border-[#252c4d] dark:text-[#c8cce8]"
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-500 dark:text-[#8d94b8] mb-1.5">
                      {labels.note}
                    </label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder={labels.notePlaceholder}
                      className="w-full rounded-xl border border-slate-200 bg-[var(--bg-main)] px-3 py-2 text-xs outline-none focus:border-indigo-500 dark:border-[#252c4d] dark:text-white"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* 5. Real-Time Sentence Confirmation & Warnings (Rule 4 & 5) */}
            {selectedParty && amount && parseFloat(amount) > 0 && (
              <div className="space-y-2">
                {/* Warning in plain words */}
                {projection?.warning && (
                  <div
                    className={`rounded-xl p-3 text-xs font-semibold ${
                      projection.isHardStop
                        ? "border border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                        : "border border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
                    }`}
                  >
                    {projection.warning}
                  </div>
                )}

                {/* Sentence confirmation */}
                {!projection?.isHardStop && (
                  <div className="rounded-xl bg-indigo-50/70 p-3.5 text-xs font-bold text-indigo-900 dark:bg-[#242a57] dark:text-[#c8cce8]">
                    {labels.afterThisEntryPrefix}
                    <span className="text-slate-900 dark:text-white">
                      {projection?.afterSentence}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Error message */}
            {errorMessage && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-bold text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-400">
                {errorMessage}
              </div>
            )}

            {/* Save Button (Rule 4: Sentence confirmation button text) */}
            <div className="pt-2">
              <button
                type="button"
                onClick={handleSubmit}
                disabled={saving || !selectedParty || !amount || parseFloat(amount) <= 0 || Boolean(projection?.isHardStop)}
                className={`w-full rounded-2xl py-3 text-sm font-extrabold text-white shadow-md transition ${
                  saving || !selectedParty || !amount || parseFloat(amount) <= 0 || Boolean(projection?.isHardStop)
                    ? "bg-slate-300 cursor-not-allowed dark:bg-[#252c4d] dark:text-slate-500"
                    : "bg-indigo-600 hover:bg-indigo-700 active:scale-[0.99]"
                }`}
              >
                {saving ? (
                  <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                ) : amount && parseFloat(amount) > 0 ? (
                  direction === "in"
                    ? labels.saveReceived(formatRupees(parseFloat(amount)))
                    : labels.saveGiven(formatRupees(parseFloat(amount)))
                ) : (
                  "Save transaction"
                )}
              </button>
            </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
