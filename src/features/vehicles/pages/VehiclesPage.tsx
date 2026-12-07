import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Car,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  History,
  Pencil,
  Plus,
  Search,
  User,
  UserCheck,
  UserPlus,
  AlertTriangle,
  // Calculator,
  ArrowLeft,
  ArrowRightLeft,
  Calendar,
  X,
  Check,
  Loader2,
  Wallet,
} from "lucide-react";
import { AgencyNameCombobox } from "../../../components/AgencyNameCombobox";
import { resolveAgencyLabelFromName } from "../../../lib/agencyDisplay";
import { fetchAgencies, type Agency } from "../../bulk-entry/api";
import { DatePicker } from "../../../components/ui/DatePicker";
import { TimePicker12h } from "../../../components/ui/TimePicker12h";
import { ExtraBataEditor } from "../../history/components/ExtraBataEditor";
import { todayIsoInAppTz } from "../../../lib/datePickerUtils";
import { isoToHHmmInTz } from "../../../lib/timePickerUtils";
import {
  // computeAgencyProfitPreview,
  computeDriverSalaryBreakdown,
  getHistoryTripExpenseBreakdown,
  resolveTripAgencyProfitDisplay,
} from "../../history/tripExpenseBreakdown";
import {
  loadVehiclesUi,
  saveVehiclesUi,
  type VehicleDetailTabId,
} from "../vehiclesUiStorage";
import {
  fetchVehicles,
  fetchVehicleById,
  fetchVehicleHistoryDetailed,
  fetchDriversList,
  createVehicle,
  updateVehicle,
  assignDriverToVehicle,
  unassignDriverFromVehicle,
  assignDriverToTrip,
  unassignDriverFromTripApi,
  createTrip,
  updateTrip,
  fetchTripById,
  cancelTrip,
  switchTripVehicle,
  fetchTripCashInPayments,
  recordTripCashIn,
  type Vehicle,
  type TripItem,
  type DriverItem,
  type HistoryTripItem,
  type VehicleHistoryResponse,
  type TripCashInPayment,
} from "../api";
import { VehicleListCard } from "../components/VehicleListCard";
import { EditTripModal } from "../../history/components/EditTripModal";
import { fetchHistoryTripById, type HistoryTrip } from "../../history/api";

// ═══════════════════════════════════════════════════════════════════════════════
// UTILITIES
// ═══════════════════════════════════════════════════════════════════════════════

const VEHICLE_TYPES = ["Car", "Traveller", "Bus", "Van"];
const VEHICLE_STATUSES = ["Available", "On Trip", "Maintenance", "Inactive"];

function statusBadgeCls(status?: string) {
  switch ((status ?? "").toLowerCase()) {
    case "available":
      return "bg-green-100 text-green-700 border-green-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30";
    case "on trip":
    case "on_trip":
      return "bg-indigo-100 text-indigo-700 border-indigo-200 dark:bg-indigo-500/20 dark:text-indigo-300 dark:border-indigo-500/30";
    case "maintenance":
    case "under maintenance":
      return "bg-orange-100 text-orange-700 border-orange-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30";
    case "inactive":
      return "bg-slate-100 text-slate-600 border-slate-200 dark:bg-white/5 dark:text-slate-400 dark:border-white/10";
    case "scheduled":
      return "bg-indigo-100 text-indigo-700 border-indigo-200 dark:bg-indigo-500/20 dark:text-indigo-300 dark:border-indigo-500/30";
    case "in_progress":
    case "in progress":
      return "bg-indigo-100 text-indigo-700 border-indigo-200 dark:bg-indigo-500/20 dark:text-indigo-300 dark:border-indigo-500/30";
    case "completed":
      return "bg-green-100 text-green-700 border-green-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30";
    case "cancelled":
      return "bg-red-100 text-red-700 border-red-200 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/30";
    default:
      return "bg-slate-100 text-slate-600 border-slate-200 dark:bg-white/5 dark:text-slate-400 dark:border-white/10";
  }
}

function canSwitchTripVehicle(status?: string) {
  const s = (status ?? "").toLowerCase().replace(/\s+/g, "_");
  return s === "scheduled" || s === "in_progress";
}

function formatDate(d?: string) {
  if (!d) return "—";
  try {
    const raw = String(d).trim();
    const isoDay = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    const dmy = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
    if (isoDay) {
      const y = Number(isoDay[1]);
      const m = Number(isoDay[2]);
      const day = Number(isoDay[3]);
      return new Date(y, m - 1, day).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
    }
    if (dmy) {
      let year = Number(dmy[3]);
      if (year < 100) year += 2000;
      const day = Number(dmy[1]);
      const m = Number(dmy[2]);
      return new Date(year, m - 1, day).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
    }
    return new Date(d).toLocaleDateString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return d;
  }
}

function formatTimeIst(v?: string | Date | null) {
  if (!v) return "—";
  try {
    const d = new Date(String(v));
    if (Number.isNaN(d.getTime())) return String(v);
    return d.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return String(v);
  }
}

function driverDisplayName(d: DriverItem) {
  return (
    (d.fullName ??
      d.name ??
      `${d.firstName ?? ""} ${d.lastName ?? ""}`.trim()) ||
    "Unknown"
  );
}

function tripDriverName(t: TripItem) {
  const dr = t.driver;
  if (!dr) return null;
  return (
    (dr.fullName ??
      dr.name ??
      `${dr.firstName ?? ""} ${dr.lastName ?? ""}`.trim()) ||
    null
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// SHARED UI
// ═══════════════════════════════════════════════════════════════════════════════

const inputCls =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none transition-colors placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-white/10 dark:bg-white/5 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-indigo-400 dark:focus:ring-indigo-500/30";

const compactCls =
  "rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none transition-colors focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-white/10 dark:bg-white/5 dark:text-slate-100";

function Field({
  label,
  id,
  required,
  children,
}: {
  label: string;
  id: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <label
        htmlFor={id}
        className="text-xs font-medium text-slate-600 dark:text-slate-400"
      >
        {label}
        {required && <span className="ml-0.5 text-red-500">*</span>}
      </label>
      {children}
    </div>
  );
}

interface ModalShellProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}
function ModalShell({
  title,
  onClose,
  children,
  maxWidth = "max-w-lg",
}: ModalShellProps) {
  const backdropRef = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={backdropRef}
      onClick={(e) => e.target === backdropRef.current && onClose()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4 dark:bg-black/60"
    >
      <div
        className={`w-full ${maxWidth} flex max-h-[90vh] flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-[#1e2638] dark:bg-[#0e121d]`}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-white/10">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-white/5 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

const NUMBER_FIELDS = new Set([
  "distance",
  "agencyCost",
  "cabCost",
  "driver_salary",
  "advance",
  "startKilometers",
  "endKilometers",
  "amount",
  "fare",
  "agencyProfit",
  "totalPersonalExpense",
  "totalExpenses",
]);

function EditableGridField({
  label,
  value,
  fieldKey,
  tripId,
  highlight,
  isCurrency,
  timeEditSeed,
  displayOverride,
  onSaved,
}: {
  label: string;
  value: string | number;
  fieldKey: string;
  tripId: string;
  highlight?: boolean;
  isCurrency?: boolean;
  /** HH:mm for startTime/endTime inline edit (from ISO) */
  timeEditSeed?: string;
  /** Shown when not editing (e.g. agency name + phone) */
  displayOverride?: string;
  onSaved?: (updatedTrip: TripItem) => void;
}) {
  const rawValue = value == null || value === "" ? "—" : String(value);
  const initialValue = displayOverride?.trim() || rawValue;
  const [editing, setEditing] = useState(false);
  const [displayValue, setDisplayValue] = useState(initialValue);
  const [editValue, setEditValue] = useState(rawValue === "—" ? "" : rawValue);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const raw = value == null || value === "" ? "—" : String(value);
    const shown = displayOverride?.trim() || raw;
    setDisplayValue(shown);
    setEditValue(raw === "—" ? "" : raw);
  }, [value, displayOverride]);

  const handleSave = async () => {
    setSaving(true);
    try {
      let val: string | number = editValue;
      if (NUMBER_FIELDS.has(fieldKey)) {
        const parsed = Number(editValue);
        if (editValue.trim() === "" || !Number.isFinite(parsed))
          throw new Error("Enter a valid number");
        if (parsed < 0) throw new Error("Negative values are not allowed");
        val = parsed;
      }
      const updatedTrip = await updateTrip(tripId, { [fieldKey]: val });
      setDisplayValue(
        NUMBER_FIELDS.has(fieldKey) ? String(val) : editValue || "—",
      );
      setEditing(false);
      onSaved?.(updatedTrip);
    } catch (err: any) {
      alert(
        err?.message ||
          err?.response?.data?.message ||
          "Failed to update field",
      );
    } finally {
      setSaving(false);
    }
  };

  const cancel = () => {
    setEditValue(displayValue === "—" ? "" : displayValue);
    setEditing(false);
  };

  const isTimeField = fieldKey === "startTime" || fieldKey === "endTime";

  if (editing) {
  return (
      <div className="col-span-1">
        <span className="mb-0.5 block text-[10px] uppercase tracking-wide text-slate-400 sm:text-[11px] dark:text-slate-500">
          {label}
        </span>
        <div className="mt-0.5 flex flex-wrap items-center gap-1">
          {isTimeField ? (
            <TimePicker12h
              value={editValue}
              allowEmpty
              disabled={saving}
              onChange={(v) => setEditValue(v)}
              className="min-w-0 flex-1"
            />
          ) : (
            <input
              autoFocus
              type={NUMBER_FIELDS.has(fieldKey) ? "number" : "text"}
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSave();
                if (e.key === "Escape") cancel();
              }}
              className="w-full min-w-[70px] rounded border border-indigo-300 bg-white px-1.5 py-0.5 text-xs outline-none focus:ring-1 focus:ring-indigo-200 dark:border-indigo-500/40 dark:bg-white/5 dark:text-slate-100 dark:focus:ring-indigo-500/30"
              disabled={saving}
            />
          )}
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="text-emerald-600 p-0.5 hover:text-emerald-700"
          >
            {saving ? "..." : <Check className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={cancel}
            className="text-slate-400 p-0.5 hover:text-slate-600"
          >
            <X className="h-3.5 w-3.5" />
            </button>
          </div>
          </div>
    );
  }
  return (
    <div className="group col-span-1">
      <span className="mb-0.5 block text-slate-400 dark:text-slate-500">
        {label}
      </span>
      <div className="flex items-center gap-1">
        <span
          className={`${highlight ? "font-bold text-indigo-700 dark:text-indigo-300" : "font-medium text-slate-700 dark:text-slate-200"} truncate`}
        >
          {isCurrency && displayValue !== "—" && !isNaN(Number(displayValue))
            ? `₹${Number(displayValue).toLocaleString("en-IN")}`
            : displayValue}
        </span>
        <button
          type="button"
          onClick={() => {
            let seed =
              displayValue === "—"
                ? ""
                : String(displayValue).replace(/^₹/, "").replace(/,/g, "");
            if (isTimeField && timeEditSeed !== undefined) {
              seed = timeEditSeed;
            }
            setEditValue(seed);
            setEditing(true);
          }}
          className="p-0.5 text-slate-400 opacity-100 transition-opacity hover:text-indigo-500 lg:opacity-0 lg:group-hover:opacity-100 dark:hover:text-indigo-300"
          title="Edit inline"
        >
          <Pencil className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// ADD / EDIT VEHICLE MODAL
// ═══════════════════════════════════════════════════════════════════════════════

function VehicleModal({
  vehicle,
  onClose,
  onSaved,
}: {
  vehicle?: Vehicle | null;
  onClose: () => void;
  onSaved: (v: Vehicle) => void;
}) {
  const isEdit = !!vehicle;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    vehicleNumber: vehicle?.vehicleNumber ?? "",
    vehicleType: vehicle?.vehicleType ?? "",
    vehicleModel: vehicle?.vehicleModel ?? "",
    vehicleYear: vehicle?.vehicleYear ?? "",
    seats: vehicle?.seats?.toString() ?? "",
    commission: vehicle?.commission?.toString() ?? "",
    status: vehicle?.status ?? "Available",
  });

  const set =
    (k: keyof typeof form, upper?: boolean) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setForm((prev) => ({
        ...prev,
        [k]: upper ? e.target.value.toUpperCase() : e.target.value,
      }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.vehicleNumber.trim()) {
      setError("Vehicle number is required");
      return;
    }
    if (!form.vehicleType) {
      setError("Vehicle type is required");
      return;
    }
    if (!form.vehicleModel.trim()) {
      setError("Vehicle name is required");
      return;
    }
    if (!form.vehicleYear.trim()) {
      setError("Year is required");
      return;
    }
    if (!form.commission.trim()) {
      setError("Driver Bata is required");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload = {
        vehicleNumber: form.vehicleNumber.trim(),
        vehicleType: form.vehicleType,
        vehicleModel: form.vehicleModel.trim(),
        vehicleYear: form.vehicleYear ? parseInt(form.vehicleYear) : undefined,
        seats: form.seats ? parseInt(form.seats) : undefined,
        commission: form.commission ? parseFloat(form.commission) : undefined,
        ...(isEdit ? { status: form.status } : {}),
      };
      const saved =
        isEdit && vehicle
          ? await updateVehicle(vehicle._id, payload)
          : await createVehicle(payload as any);
      onSaved(saved);
      onClose();
    } catch (err: any) {
      setError(err?.response?.data?.message ?? "Failed to save vehicle");
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title={isEdit ? "Edit Vehicle" : "Add New Vehicle"}
      onClose={onClose}
    >
      <form onSubmit={submit} className="space-y-3 p-4 sm:p-6">
        {error && (
          <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">
            {error}
          </p>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
          <Field label="Vehicle Number" id="vnum" required>
            <input
              id="vnum"
              value={form.vehicleNumber}
              onChange={set("vehicleNumber", true)}
              required
              className={inputCls}
              placeholder="e.g. KL01AB1234"
              style={{ textTransform: "uppercase" }}
            />
          </Field>
          <Field label="Vehicle Type" id="vtype" required>
            <select
              id="vtype"
              value={form.vehicleType}
              onChange={set("vehicleType")}
              className={inputCls}
            >
              <option value="">Select type...</option>
              {VEHICLE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t.toUpperCase()}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Vehicle Name" id="vmodel" required>
            <input
              id="vmodel"
              value={form.vehicleModel}
              onChange={set("vehicleModel", true)}
              required
              className={inputCls}
              placeholder="e.g. INNOVA"
              style={{ textTransform: "uppercase" }}
            />
          </Field>
          <Field label="Year" id="vyear" required>
            <input
              id="vyear"
              value={form.vehicleYear}
              onChange={set("vehicleYear")}
              type="number"
              required
              className={inputCls}
              placeholder="e.g. 2022"
            />
          </Field>
          <Field label="Seats (optional)" id="vseats">
            <input
              id="vseats"
              value={form.seats}
              onChange={set("seats")}
              type="number"
              className={inputCls}
              placeholder="e.g. 7"
            />
          </Field>
          <Field label="Driver Bata (%)" id="vcomm" required>
            <input
              id="vcomm"
              value={form.commission}
              onChange={set("commission")}
              type="number"
              step="0.1"
              required
              className={inputCls}
              placeholder="e.g. 10"
            />
          </Field>
          {isEdit && (
            <Field label="Status" id="vstatus">
              <select
                id="vstatus"
                value={form.status}
                onChange={set("status")}
                className={inputCls}
              >
                {VEHICLE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 dark:bg-indigo-500 dark:hover:bg-indigo-400"
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// TRIP FORM MODAL (Start / Update)
// ═══════════════════════════════════════════════════════════════════════════════

function UpdateTripWrapper({
  vehicleId,
  tripId,
  onClose,
  onSaved,
}: {
  vehicleId: string;
  tripId: string;
  onClose: () => void;
  onSaved: (t: TripItem) => void;
}) {
  const [trip, setTrip] = useState<TripItem | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchTripById(tripId)
      .then(setTrip)
      .catch((err: any) =>
        setError(err?.response?.data?.message ?? "Failed to load trip details"),
      );
  }, [tripId]);

  if (error) {
    return (
      <ModalShell title="Error" onClose={onClose} maxWidth="max-w-md">
        <div className="p-6 text-center text-red-600">{error}</div>
      </ModalShell>
    );
  }
  if (!trip) {
    return (
      <ModalShell title="Loading..." onClose={onClose} maxWidth="max-w-md">
        <div className="p-8 flex justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-indigo-500" />
        </div>
      </ModalShell>
    );
  }

  return (
    <TripFormModal
      vehicleId={vehicleId}
      trip={trip}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}

export function TripFormModal({
  vehicleId,
  trip,
  onClose,
  onSaved,
}: {
  vehicleId: string;
  trip?: TripItem | null;
  onClose: () => void;
  onSaved: (t: TripItem) => void;
}) {
  const isUpdate = !!trip;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [agencyId, setAgencyId] = useState<string | undefined>(undefined);
  
  const [form, setForm] = useState({
    from: trip?.from ?? "",
    to: trip?.to ?? "",
    startDate:
      trip?.startDate ??
      (trip?.departureDate ? trip.departureDate.split("T")[0] : ""),
    expectedEndDate: trip?.expectedEndDate ?? "",
    distance: trip?.distance?.toString() ?? "",
    customer: trip?.customer ?? "",
    agencyName: trip?.agencyName ?? "",
    agencyCost: trip?.agencyCost?.toString() ?? trip?.amount?.toString() ?? "",
    cabCost: trip?.cabCost?.toString() ?? "",
    advance: trip?.advance?.toString() ?? "",
    notes: trip?.notes ?? "",
  });

  const set =
    (k: keyof typeof form) =>
    (
      e: React.ChangeEvent<
        HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
      >,
    ) =>
      setForm((prev) => ({ ...prev, [k]: e.target.value }));

  /* Commented out Owner profit preview
  const profitPreview = computeAgencyProfitPreview(
    form.agencyCost,
    form.cabCost,
  );
  */

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.from.trim() || !form.to.trim()) {
      setError("From and To locations are required");
      return;
    }
    if (!form.agencyName.trim()) {
      setError("Agency name is required");
      return;
    }
    if (!isUpdate) {
      const agencyCostNum = Number(form.agencyCost);
      const cabCostNum = Number(form.cabCost);
      if (
        !form.agencyCost.trim() ||
        !Number.isFinite(agencyCostNum) ||
        agencyCostNum <= 0
      ) {
        setError("Agency cost must be greater than 0");
        return;
      }
      if (
        !form.cabCost.trim() ||
        !Number.isFinite(cabCostNum) ||
        cabCostNum <= 0
      ) {
        setError("Cab cost must be greater than 0");
        return;
      }
    }
    setSaving(true);
    setError(null);
    try {
      const payload = {
        from: form.from.trim(),
        to: form.to.trim(),
        startDate: form.startDate || undefined,
        expectedEndDate: form.expectedEndDate || undefined,
        departureDate: form.startDate || undefined, // Fallback for old fields
        distance: form.distance ? parseFloat(form.distance) : undefined,
        customer: form.customer.trim() || undefined,
        agencyName: form.agencyName.trim(),
        ...(agencyId ? { agencyId } : {}),
        agencyCost: form.agencyCost ? parseFloat(form.agencyCost) : undefined,
        cabCost: form.cabCost ? parseFloat(form.cabCost) : undefined,
        advance: form.advance ? parseFloat(form.advance) : undefined,
        amount: form.agencyCost ? parseFloat(form.agencyCost) : undefined, // Fallback
        notes: form.notes.trim() || undefined,
      };
      const saved =
        isUpdate && trip
        ? await updateTrip(trip._id, payload)
        : await createTrip({ vehicleId, ...payload });
      onSaved(saved);
      onClose();
    } catch (err: any) {
      setError(err?.response?.data?.message ?? "Failed to save trip");
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title={isUpdate ? "Update Trip Details" : "Start New Trip"}
      onClose={onClose}
      maxWidth="max-w-2xl"
    >
      <form onSubmit={submit} className="flex flex-col">
        <div className="p-4 sm:p-6 space-y-4">
          {error && (
            <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">
              {error}
            </p>
          )}
          
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            <Field label="From" id="tfrom" required>
              <input
                id="tfrom"
                value={form.from}
                onChange={set("from")}
                required
                className={inputCls}
                placeholder="Origin city"
              />
            </Field>
            <Field label="To" id="tto" required>
              <input
                id="tto"
                value={form.to}
                onChange={set("to")}
                required
                className={inputCls}
                placeholder="Destination city"
              />
            </Field>

            <Field label="Start Date" id="tstartdate">
              <DatePicker
                id="tstartdate"
                value={form.startDate}
                onChange={(v) =>
                  setForm((prev) => {
                    const expectedEndDate =
                      prev.expectedEndDate &&
                      v &&
                      prev.expectedEndDate < v
                        ? v
                        : prev.expectedEndDate;
                    return { ...prev, startDate: v, expectedEndDate };
                  })
                }
                className={inputCls}
              />
            </Field>
            <Field label="Expected End Date" id="tenddate">
              <DatePicker
                id="tenddate"
                value={form.expectedEndDate}
                min={form.startDate || undefined}
                onChange={(v) =>
                  setForm((prev) => ({ ...prev, expectedEndDate: v }))
                }
                className={inputCls}
              />
            </Field>

            <Field label="Distance (km)" id="tdist">
              <input
                id="tdist"
                type="number"
                value={form.distance}
                onChange={set("distance")}
                className={inputCls}
                placeholder="0"
              />
            </Field>
            <Field label="Customer (Optional)" id="tcus">
              <input
                id="tcus"
                value={form.customer}
                onChange={set("customer")}
                className={inputCls}
                placeholder="Customer Name (Optional)"
              />
            </Field>

            <Field label="Agency Name" id="tagn" required>
              <AgencyNameCombobox
                id="tagn"
                required
                value={form.agencyName}
                selectedAgencyId={agencyId}
                onChange={(agencyName) => {
                  setAgencyId(undefined);
                  setForm((prev) => ({ ...prev, agencyName }));
                }}
                onAgencySelect={(agency) =>
                  setAgencyId(agency._id ?? agency.id)
                }
                inputClassName={inputCls}
                extraSuggestionNames={
                  trip?.agencyName?.trim() ? [trip.agencyName.trim()] : []
                }
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            <Field label="Agency Cost (₹)" id="tagenC">
              <input
                id="tagenC"
                type="number"
                step="0.01"
                value={form.agencyCost}
                onChange={set("agencyCost")}
                className={inputCls}
                placeholder="0.00"
              />
            </Field>
            <Field label="Cab Cost (₹)" id="tcabC">
              <input
                id="tcabC"
                type="number"
                step="0.01"
                value={form.cabCost}
                onChange={set("cabCost")}
                className={inputCls}
                placeholder="0.00"
              />
            </Field>
            <Field label="Advance (₹)" id="tadvance">
              <input
                id="tadvance"
                type="number"
                step="0.01"
                value={form.advance}
                onChange={set("advance")}
                className={inputCls}
                placeholder="0.00"
              />
            </Field>
          </div>

          {/* Commented out Owner profit
          <div className="flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300">
            <Calculator className="h-5 w-5 shrink-0" />
            <span className="text-sm font-semibold">
              Owner profit: ₹
              {profitPreview.toLocaleString("en-IN", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </span>
          </div>
          */}

          <Field label="Notes (optional)" id="tnotes">
            <textarea
              id="tnotes"
              value={form.notes}
              onChange={set("notes") as any}
              className={`${inputCls} resize-none`}
              rows={2}
              placeholder="Additional details..."
            />
          </Field>
        </div>

        <div className="flex shrink-0 justify-end gap-2 rounded-b-xl border-t border-slate-100 bg-slate-50 p-4 dark:border-white/10 dark:bg-white/5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || !form.agencyName.trim()}
            className="rounded-lg bg-indigo-600 px-6 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 dark:bg-indigo-500 dark:hover:bg-indigo-400"
          >
            {saving ? "Saving…" : isUpdate ? "Update Trip" : "Start Trip"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// CANCEL TRIP CONFIRM
// ═══════════════════════════════════════════════════════════════════════════════

function CancelTripModal({
  tripId,
  onClose,
  onCancelled,
}: {
  tripId: string;
  onClose: () => void;
  onCancelled: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    setLoading(true);
    setError(null);
    try {
      await cancelTrip(tripId);
      onCancelled();
      onClose();
    } catch (err: any) {
      setError(err?.response?.data?.message ?? "Failed to cancel trip");
      setLoading(false);
    }
  };

  return (
    <ModalShell title="Cancel Trip" onClose={onClose} maxWidth="max-w-sm">
      <div className="p-6 space-y-4">
        <div className="flex items-start gap-3">
          <AlertTriangle className="h-6 w-6 text-red-500 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-medium text-slate-900 dark:text-white">
              Are you sure?
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              This will cancel the trip. This action cannot be undone.
            </p>
          </div>
        </div>
        {error && (
          <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
          >
            Keep Trip
          </button>
          <button
            type="button"
            onClick={confirm}
            disabled={loading}
            className="rounded-lg bg-red-500 px-5 py-2 text-sm font-semibold text-white hover:bg-red-600 disabled:opacity-50"
          >
            {loading ? "Cancelling…" : "Cancel Trip"}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// SWITCH VEHICLE MODAL
// ═══════════════════════════════════════════════════════════════════════════════

function SwitchVehicleModal({
  tripId,
  currentVehicleId,
  onClose,
  onSwitched,
}: {
  tripId: string;
  currentVehicleId: string;
  onClose: () => void;
  onSwitched: () => void;
}) {
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchVehicles({ page: 1, limit: 200 })
      .then((res) => setVehicles(res.items))
      .catch(() => setError("Failed to load vehicles"))
      .finally(() => setLoading(false));
  }, []);

  const filtered = vehicles.filter((v) => {
    if (v._id === currentVehicleId) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const num = (v.vehicleNumber ?? "").toLowerCase();
    const model = (v.vehicleModel ?? "").toLowerCase();
    const type = (v.vehicleType ?? "").toLowerCase();
    return num.includes(q) || model.includes(q) || type.includes(q);
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId) {
      setError("Select a vehicle");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await switchTripVehicle(tripId, selectedId);
      onSwitched();
      onClose();
    } catch (err: any) {
      setError(err?.response?.data?.message ?? "Failed to switch vehicle");
      setSaving(false);
    }
  };

  const vehicleLabel = (v: Vehicle) => {
    const meta = [v.vehicleType, v.vehicleModel].filter(Boolean).join(" ");
    return meta ? `${v.vehicleNumber} — ${meta}` : v.vehicleNumber;
  };

  return (
    <ModalShell title="Switch Vehicle" onClose={onClose} maxWidth="max-w-md">
      <form
        onSubmit={submit}
        className="flex flex-col"
        style={{ maxHeight: "65vh" }}
      >
        <div className="px-4 pt-4 pb-2 shrink-0">
          <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
            Move this trip to another vehicle in your fleet. Only scheduled and
            in-progress trips can be switched.
          </p>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by number, name, or type…"
              className={`${inputCls} pl-8`}
              autoFocus
            />
          </div>
          {error && (
            <p className="mt-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">
              {error}
            </p>
          )}
        </div>

        <div
          className="mx-4 mb-2 max-h-60 min-h-48 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/50 dark:border-white/10 dark:bg-white/5"
          role="listbox"
          aria-label="Fleet vehicles"
        >
          {loading ? (
            <div className="space-y-1.5 p-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="h-11 animate-pulse rounded-lg bg-slate-100"
                />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <p className="px-3 py-8 text-center text-xs text-slate-400">
              No other vehicles match your search
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 p-1">
              {filtered.map((v) => {
                const isSelected = selectedId === v._id;
                return (
                  <li key={v._id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => setSelectedId(v._id)}
                      className={`flex w-full items-center justify-between gap-2 rounded-md px-3 py-2.5 text-left text-sm transition ${
                        isSelected
                          ? "bg-indigo-100 text-indigo-900 ring-1 ring-indigo-300 dark:bg-indigo-500/20 dark:text-indigo-200 dark:ring-indigo-500/40"
                          : "text-slate-800 hover:bg-white dark:text-slate-200 dark:hover:bg-white/5"
                      }`}
                    >
                      <span className="font-medium">{vehicleLabel(v)}</span>
                      {v.status && (
                        <span
                          className={`shrink-0 text-[10px] rounded-full border px-2 py-0.5 capitalize ${statusBadgeCls(v.status)}`}
                        >
                          {v.status}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex shrink-0 justify-end gap-2 border-t border-slate-100 px-4 py-4 dark:border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || !selectedId || loading}
            className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 dark:bg-indigo-500 dark:hover:bg-indigo-400"
          >
            {saving ? "Switching…" : "Switch Vehicle"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// DRIVER ASSIGNMENT MODAL
// ═══════════════════════════════════════════════════════════════════════════════

function DriverAssignModal({
  vehicleId,
  tripId,
  currentDriverName,
  onClose,
  onAssigned,
}: {
  vehicleId: string;
  tripId?: string;
  currentDriverName?: string;
  onClose: () => void;
  onAssigned: (name: string) => void;
}) {
  const [drivers, setDrivers] = useState<DriverItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [assigning, setAssigning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchDriversList()
      .then(setDrivers)
      .catch(() => setError("Failed to load drivers"))
      .finally(() => setLoading(false));
  }, []);

  const filtered = drivers.filter((d) => {
    const n = driverDisplayName(d).toLowerCase();
    return n.includes(search.toLowerCase());
  });

  const assign = async (driver: DriverItem) => {
    setAssigning(driver._id);
    setError(null);
    try {
      if (tripId) {
        await assignDriverToTrip(tripId, driver._id);
      } else {
        await assignDriverToVehicle(vehicleId, driver._id);
      }
      onAssigned(driverDisplayName(driver));
      onClose();
    } catch (err: any) {
      setError(err?.response?.data?.message ?? "Failed to assign driver");
      setAssigning(null);
    }
  };

  const hasDriver =
    currentDriverName &&
    currentDriverName.toLowerCase() !== "unassigned" &&
    currentDriverName.trim() !== "";

  return (
    <ModalShell
      title={hasDriver ? "Change Driver" : "Assign Driver"}
      onClose={onClose}
      maxWidth="max-w-md"
    >
      <div className="flex flex-col" style={{ maxHeight: "60vh" }}>
        <div className="px-4 pt-4 pb-2">
          {hasDriver && (
            <div className="mb-3 flex items-center gap-2 rounded-lg border border-indigo-100 bg-indigo-50 px-3 py-2 text-xs text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300">
              <UserCheck className="h-4 w-4 shrink-0" />
              <span>
                Current driver: <strong>{currentDriverName}</strong>
              </span>
            </div>
          )}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search drivers..."
              className={`${inputCls} pl-8`}
            />
          </div>
          {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
        </div>
        <div className="flex-1 overflow-y-auto px-4 pb-4 space-y-1.5">
          {loading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-12 animate-pulse rounded-lg bg-slate-100"
              />
            ))
          ) : filtered.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-400">
              No drivers found
            </p>
          ) : (
            filtered.map((driver) => {
              const name = driverDisplayName(driver);
              const isCurrent = name === currentDriverName;
              return (
                <button
                  key={driver._id}
                  type="button"
                  onClick={() => assign(driver)}
                  disabled={!!assigning}
                  className={`flex w-full items-center justify-between rounded-lg border px-3 py-2.5 text-left transition hover:bg-slate-50 disabled:opacity-60 dark:hover:bg-white/5 ${
                    isCurrent
                      ? "border-indigo-300 bg-indigo-50 dark:border-indigo-500/40 dark:bg-indigo-500/15"
                      : "border-slate-200 dark:border-white/10"
                  }`}
                >
                  <div>
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                      {name}
                    </p>
                    {driver.phone && (
                      <p className="text-xs text-slate-400">{driver.phone}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {isCurrent && (
                      <span className="text-xs text-indigo-500 dark:text-indigo-300">
                        Current
                      </span>
                    )}
                    {assigning === driver._id ? (
                      <span className="text-xs text-slate-400">Assigning…</span>
                    ) : (
                      <UserPlus className="h-4 w-4 text-slate-400" />
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </ModalShell>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// VEHICLE HISTORY (inline tab)
// ═══════════════════════════════════════════════════════════════════════════════

const TRIP_CASH_IN_METHODS = [
  "cash",
  "bank_transfer",
  "cheque",
  "online",
  "upi",
  "other",
] as const;

function TripCashInModal({
  trip,
  resolveAgencyLabel,
  onClose,
  onSuccess,
}: {
  trip: HistoryTripItem;
  resolveAgencyLabel: (agencyName?: string) => string;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const cost = Number(trip.agencyCost);
  const totalDue = Math.max(
    0,
    Math.round(
      Number.isFinite(cost) && cost > 0
        ? cost
        : Number(trip.cashInSummary?.due) || resolveTripAgencyProfitDisplay(trip),
    ),
  );
  const route = [trip.from, trip.to].filter(Boolean).join(" → ");
  const tripLabel = trip.tripNumber ? `Trip ${trip.tripNumber}` : "Vehicle trip";
  const defaultNotes = ["Cash in", tripLabel, route].filter(Boolean).join(" · ");

  const [amount, setAmount] = useState("");
  const [amountReady, setAmountReady] = useState(false);
  const [paymentDate, setPaymentDate] = useState(() => todayIsoInAppTz());
  const [paymentMethod, setPaymentMethod] =
    useState<(typeof TRIP_CASH_IN_METHODS)[number]>("cash");
  const [notes, setNotes] = useState(defaultNotes);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<TripCashInPayment[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setHistoryLoading(true);
      setAmountReady(false);
      try {
        const rows = await fetchTripCashInPayments(trip._id);
        if (cancelled) return;
        setHistory(rows);
        const paid = rows.reduce((s, p) => s + (Number(p.amount) || 0), 0);
        const remaining = Math.max(0, Math.round(totalDue - paid));
        setAmount(remaining > 0 ? String(remaining) : "");
        setAmountReady(true);
      } catch {
        if (cancelled) return;
        setHistory([]);
        setAmount(totalDue > 0 ? String(totalDue) : "");
        setAmountReady(true);
      } finally {
        if (!cancelled) setHistoryLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [trip._id, totalDue]);

  const paidTotal = history.reduce(
    (s, p) => s + (Number(p.amount) || 0),
    0,
  );
  const remainingTotal = Math.max(0, Math.round(totalDue - paidTotal));

  const fmtInr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

  const submit = async () => {
    const n = Number(amount);
    if (!Number.isFinite(n) || n <= 0) {
      setError("Enter a valid amount greater than 0");
      return;
    }
    if (!String(trip.agencyName || "").trim()) {
      setError("This trip has no agency. Set an agency before marking cash in.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await recordTripCashIn(trip._id, {
        amount: n,
        paymentDate: paymentDate || undefined,
        paymentMethod,
        notes: notes.trim() || defaultNotes,
      });
      onSuccess();
    } catch (e: any) {
      setError(
        e?.response?.data?.message ?? e?.message ?? "Failed to mark cash in",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title="Payments · Cash in" onClose={onClose} maxWidth="max-w-md">
      <div className="space-y-4 px-6 py-4">
        <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3 text-xs dark:border-white/10 dark:bg-white/5">
          <div className="font-semibold text-slate-900 dark:text-white">
            {tripLabel}
          </div>
          <div className="mt-1 text-slate-600 dark:text-slate-400">
            {route || "—"}
          </div>
          <div className="mt-1 text-slate-600 dark:text-slate-400">
            Agency: {resolveAgencyLabel(trip.agencyName) || trip.agencyName || "—"}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 p-2.5 dark:border-indigo-500/30 dark:bg-indigo-500/10">
            <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
              Total
            </div>
            <div className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
              {fmtInr(totalDue)}
            </div>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-2.5 dark:border-emerald-500/30 dark:bg-emerald-500/10">
            <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              Paid
            </div>
            <div className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
              {historyLoading ? "…" : fmtInr(paidTotal)}
            </div>
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 dark:border-amber-500/30 dark:bg-amber-500/10">
            <div className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
              Remaining
            </div>
            <div className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
              {historyLoading ? "…" : fmtInr(remainingTotal)}
            </div>
          </div>
        </div>

        <Field label="Amount (₹)" id="trip-cashin-amount" required>
          <input
            id="trip-cashin-amount"
            type="number"
            min={0}
            step="1"
            className={inputCls}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            disabled={!amountReady}
            placeholder={historyLoading ? "Loading…" : "0"}
          />
        </Field>

        <Field label="Date" id="trip-cashin-date">
          <DatePicker
            value={paymentDate}
            onChange={setPaymentDate}
            className={inputCls}
          />
        </Field>

        <Field label="Method" id="trip-cashin-method">
          <select
            id="trip-cashin-method"
            className={inputCls}
            value={paymentMethod}
            onChange={(e) =>
              setPaymentMethod(
                e.target.value as (typeof TRIP_CASH_IN_METHODS)[number],
              )
            }
          >
            {TRIP_CASH_IN_METHODS.map((m) => (
              <option key={m} value={m}>
                {m.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Notes" id="trip-cashin-notes">
          <input
            id="trip-cashin-notes"
            className={inputCls}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Cash in · trip details"
          />
        </Field>

        {error && <p className="text-xs text-red-600">{error}</p>}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void submit()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Wallet className="h-4 w-4" />
            )}
            Mark cash in
          </button>
          </div>

        <div className="border-t border-slate-100 pt-3 dark:border-white/10">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              Cash in for this trip
            </span>
            <span className="font-medium text-emerald-700 dark:text-emerald-300">
              {fmtInr(paidTotal)}
            </span>
          </div>
          {historyLoading ? (
            <p className="mt-2 text-xs text-slate-400">Loading…</p>
          ) : history.length === 0 ? (
            <p className="mt-2 text-xs text-slate-400">No cash in recorded yet.</p>
          ) : (
            <ul className="mt-2 max-h-36 space-y-1.5 overflow-y-auto">
              {history.map((p) => (
                <li
                  key={p._id}
                  className="rounded-lg border border-slate-100 px-2.5 py-1.5 text-[11px] dark:border-white/10"
                >
                  <div className="flex justify-between gap-2 font-medium text-slate-800 dark:text-slate-200">
                    <span>
                      ₹{Math.round(Number(p.amount) || 0).toLocaleString("en-IN")}
                    </span>
                    <span className="text-slate-500">
                      {formatDate(p.paymentDate ?? undefined)}
                    </span>
                  </div>
                  {p.notes ? (
                    <div className="mt-0.5 truncate text-slate-500">{p.notes}</div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </ModalShell>
  );
}

function VehicleHistoryTab({
  vehicle,
  resolveAgencyLabel,
  view,
}: {
  view: "history" | "statistics";
  vehicle: Vehicle;
  resolveAgencyLabel: (agencyName?: string) => string;
}) {
  const STATUS_OPTIONS = [
    "all",
    "completed",
    "in_progress",
    "scheduled",
    "cancelled",
  ] as const;

  const [selectedStatus, setSelectedStatus] =
    useState<(typeof STATUS_OPTIONS)[number]>("all");
  const [startDate, setStartDate] = useState<string>(""); // YYYY-MM-DD
  const [endDate, setEndDate] = useState<string>(""); // YYYY-MM-DD

  const [page, setPage] = useState<number>(1);
  const limit = 10;

  const [historyData, setHistoryData] = useState<VehicleHistoryResponse | null>(
    null,
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [editingTrip, setEditingTrip] = useState<HistoryTrip | null>(null);
  const [editTripFallbacks, setEditTripFallbacks] = useState<{
    driverName?: string;
    vehicleNumber?: string;
  }>({});
  const [editTripLoadingId, setEditTripLoadingId] = useState<string | null>(
    null,
  );
  const [paymentsTrip, setPaymentsTrip] = useState<HistoryTripItem | null>(
    null,
  );

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const isStats = view === "statistics";
      // History = paginated trip list. Statistics = totals only. Both use the same filters.
      const res = await fetchVehicleHistoryDetailed({
        vehicleId: vehicle._id,
        page: isStats ? 1 : page,
        limit: isStats ? 1 : limit,
        status: selectedStatus,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      });
      setHistoryData(res);
    } catch (e: any) {
      setError(
        e?.response?.data?.message ?? e?.message ?? "Failed to load history",
      );
    } finally {
      setLoading(false);
    }
  }, [vehicle._id, view, page, limit, selectedStatus, startDate, endDate]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const trips = historyData?.trips ?? [];
  const pagination = historyData?.pagination;
  const tripStats = historyData?.tripStats;
  const financialStats = historyData?.financialStats;

  const formatMoney0 = (v: any) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return "—";
    return `₹${Math.round(n).toLocaleString("en-IN")}`;
  };

  const resolveDriverName = (t: HistoryTripItem) => {
    if (typeof t.driverName === "string" && t.driverName.trim())
      return t.driverName;
    const dr = t.driver;
    if (!dr) return "—";
    if (typeof dr === "string") return dr;
    const first = dr.firstName ?? "";
    const last = dr.lastName ?? "";
    const nm = `${first} ${last}`.trim();
    return nm || "—";
  };

  const kmTravelledText = (t: HistoryTripItem) => {
    const s = Number(t.startKilometers);
    const e = Number(t.endKilometers);
    const hasS = Number.isFinite(s);
    const hasE = Number.isFinite(e);
    if (hasS && hasE) return `${Math.max(e - s, 0)} km travelled`;
    if (hasS) return `Start: ${s} km`;
    if (hasE) return `End: ${e} km`;
    return "—";
  };

  const openEditTrip = async (row: HistoryTripItem) => {
    setEditTripLoadingId(row._id);
    setEditTripFallbacks({
      driverName: resolveDriverName(row),
      vehicleNumber:
        (typeof row.vehicle === "object" && row.vehicle?.vehicleNumber) ||
        vehicle.vehicleNumber,
    });
    try {
      const full = await fetchHistoryTripById(row._id);
      setEditingTrip(full);
    } catch {
      alert("Could not load trip details for editing.");
      setEditTripFallbacks({});
    } finally {
      setEditTripLoadingId(null);
    }
  };

  const canPrev = (pagination?.current ?? 1) > 1;
  const canNext =
    pagination?.pages != null
      ? (pagination.current ?? 1) < pagination.pages
      : false;

  const filterBar = (
    <div className="flex flex-wrap items-center justify-end gap-2">
          <select
            value={selectedStatus}
            onChange={(e) => {
              setSelectedStatus(e.target.value as any);
              setPage(1);
            }}
            aria-label="Status"
            className={compactCls + " w-auto"}
          >
            <option value="all">All status</option>
            <option value="completed">Completed</option>
            <option value="in_progress">In Progress</option>
            <option value="scheduled">Scheduled</option>
            <option value="cancelled">Cancelled</option>
          </select>

          <div className="w-[140px]">
            <DatePicker
              value={startDate}
              onChange={(v) => {
                setStartDate(v);
                setPage(1);
                if (v && endDate && endDate < v) setEndDate("");
              }}
              placeholder="From date"
              compact
              aria-label="From date"
            />
          </div>
          <span className="text-xs text-slate-400">–</span>
          <div className="w-[140px]">
            <DatePicker
              value={endDate}
              min={startDate || undefined}
              onChange={(v) => {
                setEndDate(v);
                setPage(1);
                if (v && startDate && v < startDate) setStartDate("");
              }}
              placeholder="To date"
              compact
              aria-label="To date"
            />
          </div>

          {(startDate || endDate || selectedStatus !== "all") && (
            <button
              type="button"
              onClick={() => {
                setStartDate("");
                setEndDate("");
                setSelectedStatus("all");
                setPage(1);
              }}
              className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-300"
            >
              Clear
            </button>
          )}

          {tripStats?.completed != null && (
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">
              {tripStats?.completed ?? 0} completed trips
            </span>
          )}
        </div>
  );

  return (
    <div className="space-y-4">
      {editingTrip && (
        <EditTripModal
          trip={editingTrip}
          resolveAgencyLabel={resolveAgencyLabel}
          driverNameFallback={editTripFallbacks.driverName}
          vehicleNumberFallback={editTripFallbacks.vehicleNumber}
          onClose={() => {
            setEditingTrip(null);
            setEditTripFallbacks({});
          }}
          onSuccess={() => {
            setEditingTrip(null);
            setEditTripFallbacks({});
            void loadHistory();
          }}
        />
      )}

      {paymentsTrip && (
        <TripCashInModal
          trip={paymentsTrip}
          resolveAgencyLabel={resolveAgencyLabel}
          onClose={() => setPaymentsTrip(null)}
          onSuccess={() => {
            setPaymentsTrip(null);
            void loadHistory();
          }}
        />
      )}

      {/* Statistics (filters + cards) */}
      {view === "statistics" && (
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Statistics</h3>
      {filterBar}
        </div>
        {financialStats && (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            {(
              [
                {
                  label: "Total trips",
                  value: String(
                    financialStats.completedTrips ??
                      tripStats?.completed ??
                      tripStats?.total ??
                      0,
                  ),
                },
                {
                  label: "Total agency cost",
                  value: formatMoney0(
                    financialStats.billedRevenue ?? financialStats.totalRevenue,
                  ),
                },
                {
                  label: "Total cab cost",
                  value: formatMoney0(
                    financialStats.cabFare ?? financialStats.totalRevenue,
                  ),
                },
                {
                  label: "Driver Salary",
                  value: formatMoney0(financialStats.totalDriverSalary),
                },
                /* Commented out Owner Revenue
                {
                  label: "Owner Revenue",
                  value: formatMoney0(financialStats.ownerRevenue),
                },
                */
                {
                  label: "Trip Expense",
                  value: formatMoney0(financialStats.totalExpenses),
                },
                {
                  label: "Fuel Expense",
                  value: formatMoney0(financialStats.fuelExpense ?? 0),
                },
                {
                  label: "Vehicle Expenses",
                  value: formatMoney0(financialStats.vehicleExpenses ?? 0),
                },
              ] as const
            ).map((stat) => (
              <div
                key={stat.label}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-[#1e2638] dark:bg-[#0e121d]/80"
              >
                <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  {stat.label}
                </div>
                <div className="mt-1 text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                  {stat.value}
                </div>
              </div>
            ))}
          </div>
        )}
        {loading && !financialStats && (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-[66px] animate-pulse rounded-xl border border-slate-200 bg-white dark:border-[#1e2638] dark:bg-[#0e121d]/80"
              />
            ))}
          </div>
        )}
        {error && <p className="py-2 text-center text-xs text-red-500">{error}</p>}
      </section>
      )}

      {/* Content */}
      {view === "history" && (
      <>
        <div className="flex justify-end">{filterBar}</div>
        {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="animate-pulse rounded-xl border border-slate-200 bg-white p-4 dark:border-[#1e2638] dark:bg-[#0e121d]/80"
            >
              <div className="h-4 w-1/2 rounded bg-slate-100 dark:bg-white/10" />
              <div className="mt-3 h-3 w-2/3 rounded bg-slate-100 dark:bg-white/10" />
              <div className="mt-3 h-3 w-1/3 rounded bg-slate-100 dark:bg-white/10" />
            </div>
          ))}
        </div>
        ) : error ? (
          <p className="py-6 text-center text-xs text-red-500">{error}</p>
      ) : trips.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/40 py-12 text-center dark:border-white/10 dark:bg-white/5">
          <History className="h-10 w-10 text-slate-300 dark:text-slate-600" />
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            No trip history found
          </p>
          </div>
        ) : (
        <div className="space-y-3">
          {trips.map((t, idx) => {
            const currentPage = pagination?.current ?? page;
            const offset = (currentPage - 1) * limit;
            const rowNumber = offset + idx + 1;
            const status = (t.status ?? "—").toString();
            return (
              <section
                key={t._id}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-[#1e2638] dark:bg-[#0e121d]/80"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-3">
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-indigo-200 bg-indigo-50 text-[11px] font-bold text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300">
                        {rowNumber}
          </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                          {t.tripNumber ?? "—"}
                        </div>
                        <div className="mt-0.5 text-[12px] text-slate-500 dark:text-slate-400">
                          {t.from && t.to ? `${t.from} → ${t.to}` : "—"}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setPaymentsTrip(t)}
                      className="flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 transition hover:border-emerald-300 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/20"
                      title="Mark cash in for this trip"
                    >
                      <Wallet className="h-3.5 w-3.5" />
                      Payments
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditTrip(t)}
                      disabled={editTripLoadingId === t._id}
                      className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:border-indigo-500/40 dark:hover:bg-indigo-500/10 dark:hover:text-indigo-300"
                      title="Edit trip details"
                    >
                      {editTripLoadingId === t._id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Pencil className="h-3.5 w-3.5" />
                      )}
                      Edit
                    </button>
                    <span
                      className={`rounded-full border px-2 py-0.5 capitalize text-[11px] ${statusBadgeCls(status)}`}
                    >
                      {status.replaceAll("_", " ")}
                    </span>
      </div>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    <div>Distance: {t.distance ?? "—"}</div>
                    <div className="mt-1 font-medium text-indigo-700 dark:text-indigo-300">
                      {kmTravelledText(t)}
                    </div>
                    <div className="mt-1 truncate">
                      Agency:{" "}
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        {resolveAgencyLabel(t.agencyName) ||
                          t.agencyName ||
                          "—"}
                      </span>
                    </div>
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    <div>
                      Date: {formatDate(t.startDate ?? t.departureDate)}
                    </div>
                    <div className="mt-1 flex items-center gap-2">
                      <UserCheck className="h-4 w-4 shrink-0 text-slate-400" />
                      <span className="truncate">
                        Driver: {resolveDriverName(t)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="rounded-lg border border-sky-200 bg-sky-50/60 p-2 dark:border-sky-500/30 dark:bg-sky-500/10">
                    <div className="text-[11px] font-semibold text-sky-800 dark:text-sky-300">
                      Agency Cost
                    </div>
                    <div className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                      {formatMoney0(t.agencyCost)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-violet-200 bg-violet-50/60 p-2 dark:border-violet-500/30 dark:bg-violet-500/10">
                    <div className="text-[11px] font-semibold text-violet-800 dark:text-violet-300">
                      Total Cab Cost
                    </div>
                    <div className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                      {formatMoney0(t.cabCost)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-2 dark:border-emerald-500/30 dark:bg-emerald-500/10">
                    <div className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                      Driver Salary
                    </div>
                    <div className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                      {formatMoney0(computeDriverSalaryBreakdown(t).totalSalary)}
                    </div>
                    <div className="mt-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                      {computeDriverSalaryBreakdown(t).bracketText}
                    </div>
                  </div>
                  <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-2 dark:border-amber-500/30 dark:bg-amber-500/10">
                    <div className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                      Trip Expense
                    </div>
                    <div className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                      {formatMoney0(
                        getHistoryTripExpenseBreakdown(t).extraExpenses,
                      )}
                    </div>
                  </div>
                  {/* Commented out Owner profit
                  <div className="rounded-lg border border-indigo-200 bg-indigo-50/60 p-2 dark:border-indigo-500/30 dark:bg-indigo-500/10">
                    <div className="text-[11px] font-semibold text-indigo-800 dark:text-indigo-300">
                      Owner profit
                    </div>
                    <div className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                      {formatMoney0(resolveTripAgencyProfitDisplay(t))}
                    </div>
                  </div>
                  */}
                </div>
      </section>
            );
          })}
        </div>
      )}
      </>
      )}

      {/* Pagination */}
      {view === "history" && pagination && (pagination.pages ?? 1) > 1 && (
        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            onClick={() => canPrev && setPage((p) => Math.max(1, p - 1))}
            disabled={!canPrev}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10"
          >
            Prev
          </button>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Page {pagination.current ?? page} of {pagination.pages ?? 1}
          </div>
          <button
            type="button"
            onClick={() => canNext && setPage((p) => p + 1)}
            disabled={!canNext}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// TABS — LIVE TRIP / UPCOMING TRIPS
// ═══════════════════════════════════════════════════════════════════════════════

interface TripDriverTabProps {
  mode: "live" | "upcoming";
  vehicle: Vehicle;
  resolveAgencyLabel: (agencyName?: string) => string;
  onUpdateTrip: (tripId: string) => void;
  onCancelTrip: (tripId: string) => void;
  onAssignDriver: (tripId?: string) => void;
  onUnassignDriver: (tripId?: string) => void;
  onSwitchVehicle: (tripId: string) => void;
  onTripUpdated?: (updated: TripItem) => void;
}

function TripDriverTab({
  mode,
  vehicle,
  resolveAgencyLabel,
  onUpdateTrip,
  onCancelTrip,
  onAssignDriver,
  onUnassignDriver,
  onSwitchVehicle,
  onTripUpdated,
}: TripDriverTabProps) {
  const commPct = vehicle.commission
    ? Number(vehicle.commission) < 1
      ? Math.round(Number(vehicle.commission) * 100)
      : Number(vehicle.commission)
    : 0;
  const [unassigning, setUnassigning] = useState(false);
  const [uErr, setUErr] = useState<string | null>(null);
  const [expandedTripId, setExpandedTripId] = useState<string | null>(null);
  const toggleExpand = (id: string) =>
    setExpandedTripId((p) => (p === id ? null : id));

  const allTrips: TripItem[] = Array.isArray(vehicle.trips)
    ? vehicle.trips
    : [];

  // Derive active trip on the client by preferring the most recent in_progress trip,
  // then fall back to server-provided activeTrip/currentTrip for backward compatibility.
  const inProgressTrips = allTrips
    .filter((t) => (t.status ?? "").toLowerCase() === "in_progress")
    .sort((a, b) => {
      const da = a.departureDate ? new Date(a.departureDate).getTime() : 0;
      const db = b.departureDate ? new Date(b.departureDate).getTime() : 0;
      return db - da;
    });

  const derivedActive: any = inProgressTrips[0] ?? null;
  const activeTrip: any =
    derivedActive ?? vehicle.activeTrip ?? vehicle.currentTrip ?? null;
  const hasActiveTrip =
    activeTrip &&
    typeof activeTrip === "object" &&
    !["cancelled", "completed"].includes(
      (activeTrip.status ?? "").toLowerCase(),
    );

  const scheduledTrips: TripItem[] = allTrips.filter(
    (t) => !["cancelled", "completed"].includes((t.status ?? "").toLowerCase()),
  );

  const handleUnassign = async (tripId?: string) => {
    setUnassigning(true);
    setUErr(null);
    try {
      if (tripId) {
        await unassignDriverFromTripApi(tripId);
      } else {
        await unassignDriverFromVehicle(vehicle._id);
      }
      onUnassignDriver(tripId);
    } catch (err: any) {
      setUErr(err?.response?.data?.message ?? "Failed to unassign driver");
    } finally {
      setUnassigning(false);
    }
  };

  const upcomingTrips = scheduledTrips.filter((t) => t._id !== activeTrip?._id);
  const activeTripDriver = activeTrip
    ? tripDriverName(activeTrip as TripItem)
    : null;

  if (mode === "live") {
  return (
    <div className="space-y-4">
        {uErr && <p className="text-xs text-red-500">{uErr}</p>}
        {hasActiveTrip ? (
          <section
            className={`overflow-hidden rounded-xl border ${expandedTripId === activeTrip._id ? "border-indigo-300 shadow-sm dark:border-indigo-500/50" : "border-indigo-100 dark:border-indigo-500/25"} bg-indigo-50 dark:bg-indigo-500/10`}
          >
            <div
              className="cursor-pointer p-4 transition-colors hover:bg-indigo-100/50 dark:hover:bg-indigo-500/15"
              onClick={() => toggleExpand(activeTrip._id)}
            >
              <div className="mb-2 flex items-start justify-between">
              <div>
                  <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-indigo-400 dark:text-indigo-300">
                    {expandedTripId === activeTrip._id ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                    Live trip
                  </p>
                  {activeTrip.tripNumber && (
                    <p className="mt-0.5 text-sm font-bold text-slate-800 dark:text-white">
                      Trip #{activeTrip.tripNumber}
                    </p>
                  )}
            </div>
                <span
                  className={`rounded-full border px-2 py-0.5 text-xs capitalize ${statusBadgeCls(activeTrip.status)}`}
                >
                  {activeTrip.status ?? "—"}
            </span>
          </div>
              <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
            {activeTrip.from && activeTrip.to && (
              <p className="flex items-center gap-1 font-medium">
                <span>{activeTrip.from}</span>
                <ChevronRight className="h-3.5 w-3.5 text-indigo-400" />
                <span>{activeTrip.to}</span>
              </p>
            )}
                {activeTrip.departureDate && (
                  <p className="flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 text-slate-400" />
                    {formatDate(activeTrip.departureDate)}
                  </p>
                )}
                <p className="flex items-center gap-1.5">
                  <User className="h-3.5 w-3.5 text-slate-400" />
                  Driver: {activeTripDriver ?? "Unassigned"}
                </p>
          </div>
            </div>

            {expandedTripId === activeTrip._id && (
              <div className="border-t border-indigo-100/50 px-4 pb-4 pt-1 dark:border-indigo-500/20">
                <div className="mb-3 grid grid-cols-2 gap-x-4 gap-y-3 pt-3 text-xs text-slate-600 sm:grid-cols-3 dark:text-slate-300">
                  <EditableGridField
                    tripId={activeTrip._id}
                    fieldKey="customer"
                    label="Customer"
                    value={activeTrip.customer || "—"}
                  />
                  <EditableGridField
                    tripId={activeTrip._id}
                    fieldKey="agencyName"
                    label="Agency"
                    value={activeTrip.agencyName || "—"}
                    displayOverride={resolveAgencyLabel(activeTrip.agencyName)}
                  />
                  <EditableGridField
                    tripId={activeTrip._id}
                    fieldKey="distance"
                    label="Distance"
                    value={
                      activeTrip.distance ? String(activeTrip.distance) : "—"
                    }
                  />
                  <EditableGridField
                    tripId={activeTrip._id}
                    fieldKey="startDate"
                    label="Start Date"
                    value={activeTrip.startDate || "—"}
                  />
                  <EditableGridField
                    tripId={activeTrip._id}
                    fieldKey="expectedEndDate"
                    label="End Date"
                    value={activeTrip.expectedEndDate || "—"}
                  />
                  <EditableGridField
                    tripId={activeTrip._id}
                    fieldKey="startTime"
                    label="Start Time"
                    value={formatTimeIst(activeTrip.startTime ?? null)}
                    timeEditSeed={isoToHHmmInTz(activeTrip.startTime)}
                  />
                  <EditableGridField
                    tripId={activeTrip._id}
                    fieldKey="endTime"
                    label="End Time"
                    value={formatTimeIst(activeTrip.endTime ?? null)}
                    timeEditSeed={isoToHHmmInTz(activeTrip.endTime)}
                  />
                  {activeTrip.actualStartTime && (
                    <div>
                      <span className="text-slate-400 block mb-0.5">
                        Actual Start
                      </span>
                      <span>{formatTimeIst(activeTrip.actualStartTime)}</span>
                    </div>
                  )}
                  {activeTrip.actualEndTime && (
                    <div>
                      <span className="text-slate-400 block mb-0.5">
                        Actual End
                      </span>
                      <span>{formatTimeIst(activeTrip.actualEndTime)}</span>
                    </div>
                  )}
                  <EditableGridField
                    tripId={activeTrip._id}
                    fieldKey="startKilometers"
                    label="Start KM"
                    value={
                      activeTrip.startKilometers != null
                        ? String(activeTrip.startKilometers)
                        : "—"
                    }
                  />
                  <EditableGridField
                    tripId={activeTrip._id}
                    fieldKey="endKilometers"
                    label="End KM"
                    value={
                      activeTrip.endKilometers != null
                        ? String(activeTrip.endKilometers)
                        : "—"
                    }
                  />
                  {activeTrip.careOf?.name && (
                    <div>
                      <span className="text-slate-400 block mb-0.5">
                        Care Of
                      </span>
                      {activeTrip.careOf.name}{" "}
                      {activeTrip.careOf.phone
                        ? `(${activeTrip.careOf.phone})`
                        : ""}
                    </div>
                  )}
                  <EditableGridField
                    tripId={activeTrip._id}
                    fieldKey="priority"
                    label="Priority"
                    value={activeTrip.priority || "—"}
                  />
                  <div className="col-span-2 sm:col-span-3">
                    <EditableGridField
                      tripId={activeTrip._id}
                      fieldKey="notes"
                      label="Notes"
                      value={activeTrip.notes || "—"}
                    />
                  </div>
                  {activeTrip.startingNote && (
                    <div className="col-span-2 sm:col-span-3">
                      <span className="text-slate-400 block mb-0.5">
                        Starting Note
                      </span>
                      <p className="whitespace-pre-wrap">
                        {activeTrip.startingNote}
                      </p>
                    </div>
                  )}
                  {activeTrip.completionNote && (
                    <div className="col-span-2 sm:col-span-3">
                      <span className="text-slate-400 block mb-0.5">
                        Completion Note
                      </span>
                      <p className="whitespace-pre-wrap">
                        {activeTrip.completionNote}
                      </p>
                    </div>
                  )}
                  <div className="col-span-2 mt-2 grid grid-cols-2 gap-2 border-t border-indigo-100/30 pt-3 text-[11px] sm:col-span-3 md:grid-cols-4 lg:grid-cols-7 dark:border-indigo-500/20">
                    <EditableGridField
                      tripId={activeTrip._id}
                      fieldKey="agencyCost"
                      label="AGENCY COST"
                      value={
                        activeTrip.agencyCost ??
                        activeTrip.amount ??
                        activeTrip.fare ??
                        0
                      }
                      isCurrency
                      onSaved={onTripUpdated}
                    />
                    <EditableGridField
                      tripId={activeTrip._id}
                      fieldKey="advance"
                      label="ADVANCE"
                      value={activeTrip.advance || 0}
                      isCurrency
                      onSaved={onTripUpdated}
                    />
                    <EditableGridField
                      tripId={activeTrip._id}
                      fieldKey="driver_salary"
                      label="BATA"
                      value={
                        activeTrip.driver_salary && Number(activeTrip.driver_salary) > 0
                          ? activeTrip.driver_salary
                          : commPct > 0 && Number(activeTrip.cabCost) > 0
                            ? Math.round((commPct / 100) * Number(activeTrip.cabCost))
                            : activeTrip.driver_salary || 0
                      }
                      isCurrency
                      onSaved={onTripUpdated}
                    />
                    <div className="col-span-full">
                      <ExtraBataEditor
                        tripId={activeTrip._id}
                        lines={activeTrip.extraBata}
                        onSaved={() => onTripUpdated?.(activeTrip)}
                      />
                    </div>
                    <div>
                      <span className="text-slate-400 block mb-0.5 uppercase">
                        Personal Exp.
                      </span>
                      <span className="font-semibold text-slate-700">
                        ₹
                        {Number(
                          activeTrip.totalPersonalExpense || 0,
                        ).toLocaleString("en-IN")}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block mb-0.5 uppercase">
                        Trip Exp.
                      </span>
                      <span className="font-semibold text-slate-700">
                        ₹
                        {Number(activeTrip.totalExpenses || 0).toLocaleString(
                          "en-IN",
                        )}
                      </span>
                    </div>
                    <EditableGridField
                      tripId={activeTrip._id}
                      fieldKey="cabCost"
                      label="CAB COST"
                      value={activeTrip.cabCost || 0}
                      isCurrency
                      onSaved={onTripUpdated}
                    />
                    {/* Commented out Owner profit
                    <div>
                      <span className="mb-0.5 block uppercase text-indigo-500 dark:text-indigo-400">
                        Owner profit
                      </span>
                      <span className="font-bold text-indigo-700 dark:text-indigo-300">
                        ₹
                        {resolveTripAgencyProfitDisplay(
                          activeTrip,
                        ).toLocaleString("en-IN")}
                      </span>
                    </div>
                    */}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 border-t border-indigo-100/50 pt-2 dark:border-indigo-500/20">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateTrip(
                        activeTrip._id ?? activeTrip.id ?? activeTrip.tripId,
                      )
                    }
                    className="flex-1 rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-50 dark:border-indigo-500/40 dark:bg-white/5 dark:text-indigo-300 dark:hover:bg-indigo-500/15"
                  >
              Update
            </button>
                  <button
                    type="button"
                    onClick={() =>
                      onCancelTrip(
                        activeTrip._id ?? activeTrip.id ?? activeTrip.tripId,
                      )
                    }
                    className="flex-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-red-500/30 dark:bg-white/5 dark:text-red-300 dark:hover:bg-red-500/10"
                  >
              Cancel Trip
            </button>
                  {canSwitchTripVehicle(activeTrip.status) && (
                    <button
                      type="button"
                      onClick={() =>
                        onSwitchVehicle(
                          activeTrip._id ?? activeTrip.id ?? activeTrip.tripId,
                        )
                      }
                      className="flex items-center justify-center gap-1 rounded-lg border border-amber-200 bg-white px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-50 dark:border-amber-500/30 dark:bg-white/5 dark:text-amber-300 dark:hover:bg-amber-500/10"
                    >
                      <ArrowRightLeft className="h-3.5 w-3.5" />
                      Switch Vehicle
                    </button>
                  )}
                  {activeTripDriver ? (
                    <button
                      type="button"
                      onClick={() =>
                        handleUnassign(
                          activeTrip._id ?? activeTrip.id ?? activeTrip.tripId,
                        )
                      }
                      disabled={unassigning}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10"
                    >
                      Unassign Driver
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        onAssignDriver(
                          activeTrip._id ?? activeTrip.id ?? activeTrip.tripId,
                        )
                      }
                      className="rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-medium text-indigo-600 hover:bg-indigo-50 dark:border-indigo-500/30 dark:bg-white/5 dark:text-indigo-300 dark:hover:bg-indigo-500/15"
                    >
                      Assign Driver
                    </button>
                  )}
          </div>
              </div>
            )}
        </section>
        ) : (
          <div className="flex flex-col items-center rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/40 py-12 text-center dark:border-white/10 dark:bg-white/5">
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              No live trip on this vehicle
            </p>
            <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
              When a trip is in progress, it will show here.
            </p>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {uErr && <p className="text-xs text-red-500">{uErr}</p>}
      <div className="flex items-center justify-between pt-2">
        <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Upcoming trips
        </h4>
        <Link
          to="/create-trip"
          className="flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-600 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300 dark:hover:bg-indigo-500/20"
        >
          <Plus className="h-3.5 w-3.5" /> Create New Trip
        </Link>
      </div>

      {upcomingTrips.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/40 py-10 text-center dark:border-white/10 dark:bg-white/5">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            No scheduled trips
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {upcomingTrips.map((trip) => {
            const drName = tripDriverName(trip);
            return (
              <section
                key={trip._id}
                className={`overflow-hidden rounded-xl border transition-all ${expandedTripId === trip._id ? "border-slate-300 shadow-sm dark:border-white/20" : "border-slate-200 dark:border-[#1e2638]"} bg-white dark:bg-[#0e121d]/80`}
              >
                <div
                  className="cursor-pointer p-4 transition-colors hover:bg-slate-50 dark:hover:bg-white/5"
                  onClick={() => toggleExpand(trip._id)}
                >
                  <div className="mb-2 flex items-start justify-between">
                    <div className="flex items-start gap-2">
                      {expandedTripId === trip._id ? (
                        <ChevronUp className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                      ) : (
                        <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                      )}
                  <div>
                        {trip.tripNumber && (
                          <p className="text-sm font-bold text-slate-800 dark:text-white">
                            Trip #{trip.tripNumber}
                          </p>
                        )}
                    {trip.from && trip.to && (
                          <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
                        <span>{trip.from}</span>
                        <ChevronRight className="h-3 w-3 text-slate-400" />
                        <span>{trip.to}</span>
                      </p>
                    )}
                  </div>
                    </div>
                    <span
                      className={`ml-2 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs capitalize ${statusBadgeCls(trip.status)}`}
                    >
                      {trip.status ?? "—"}
                  </span>
                </div>
                  <div className="space-y-0.5 pl-6 text-xs text-slate-500 dark:text-slate-400">
                    {trip.departureDate && (
                      <p className="flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 text-slate-400" />
                        {formatDate(trip.departureDate)}
                      </p>
                    )}
                    <p className="flex items-center gap-1.5">
                      <User className="h-3.5 w-3.5 text-slate-400" />
                      {drName ?? "Unassigned"}
                    </p>
                </div>
                </div>

                {expandedTripId === trip._id && (
                  <div className="border-t border-slate-100 px-4 pb-4 pt-1 dark:border-white/10">
                    <div className="mb-3 grid grid-cols-2 gap-x-4 gap-y-3 pl-2 pt-3 text-xs text-slate-600 sm:grid-cols-3 dark:text-slate-300">
                      <EditableGridField
                        tripId={trip._id}
                        fieldKey="customer"
                        label="Customer"
                        value={trip.customer || "—"}
                      />
                      <EditableGridField
                        tripId={trip._id}
                        fieldKey="agencyName"
                        label="Agency"
                        value={trip.agencyName || "—"}
                        displayOverride={resolveAgencyLabel(trip.agencyName)}
                      />
                      <EditableGridField
                        tripId={trip._id}
                        fieldKey="distance"
                        label="Distance"
                        value={trip.distance ? String(trip.distance) : "—"}
                      />
                      <EditableGridField
                        tripId={trip._id}
                        fieldKey="startDate"
                        label="Start Date"
                        value={trip.startDate || "—"}
                      />
                      <EditableGridField
                        tripId={trip._id}
                        fieldKey="expectedEndDate"
                        label="End Date"
                        value={trip.expectedEndDate || "—"}
                      />
                      <EditableGridField
                        tripId={trip._id}
                        fieldKey="startTime"
                        label="Start Time"
                        value={formatTimeIst(trip.startTime ?? null)}
                        timeEditSeed={isoToHHmmInTz(trip.startTime)}
                      />
                      <EditableGridField
                        tripId={trip._id}
                        fieldKey="endTime"
                        label="End Time"
                        value={formatTimeIst(trip.endTime ?? null)}
                        timeEditSeed={isoToHHmmInTz(trip.endTime)}
                      />
                      {trip.actualStartTime && (
                        <div>
                          <span className="text-slate-400 block mb-0.5">
                            Actual Start
                          </span>
                          <span>{formatTimeIst(trip.actualStartTime)}</span>
        </div>
      )}
                      {trip.actualEndTime && (
                        <div>
                          <span className="text-slate-400 block mb-0.5">
                            Actual End
                          </span>
                          <span>{formatTimeIst(trip.actualEndTime)}</span>
    </div>
                      )}
                      <EditableGridField
                        tripId={trip._id}
                        fieldKey="startKilometers"
                        label="Start KM"
                        value={
                          trip.startKilometers != null
                            ? String(trip.startKilometers)
                            : "—"
                        }
                      />
                      <EditableGridField
                        tripId={trip._id}
                        fieldKey="endKilometers"
                        label="End KM"
                        value={
                          trip.endKilometers != null
                            ? String(trip.endKilometers)
                            : "—"
                        }
                      />
                      {trip.careOf?.name && (
          <div>
                          <span className="text-slate-400 block mb-0.5">
                            Care Of
                          </span>
                          {trip.careOf.name}{" "}
                          {trip.careOf.phone ? `(${trip.careOf.phone})` : ""}
          </div>
                      )}
                      <EditableGridField
                        tripId={trip._id}
                        fieldKey="priority"
                        label="Priority"
                        value={trip.priority || "—"}
                      />
                      <div className="col-span-2 sm:col-span-3">
                        <EditableGridField
                          tripId={trip._id}
                          fieldKey="notes"
                          label="Notes"
                          value={trip.notes || "—"}
                        />
        </div>
                      {trip.startingNote && (
                        <div className="col-span-2 sm:col-span-3">
                          <span className="text-slate-400 block mb-0.5">
                            Starting Note
                          </span>
                          <p className="whitespace-pre-wrap">
                            {trip.startingNote}
                          </p>
      </div>
                      )}
                      {trip.completionNote && (
                        <div className="col-span-2 sm:col-span-3">
                          <span className="text-slate-400 block mb-0.5">
                            Completion Note
                          </span>
                          <p className="whitespace-pre-wrap">
                            {trip.completionNote}
                          </p>
          </div>
        )}
                      <div className="col-span-2 mt-2 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 sm:col-span-3 md:grid-cols-4 lg:grid-cols-7 dark:border-white/10">
                        <EditableGridField
                          tripId={trip._id}
                          fieldKey="agencyCost"
                          label="AGENCY COST"
                          value={
                            trip.agencyCost ??
                            trip.amount ??
                            (trip as any).fare ??
                            0
                          }
                          isCurrency
                          onSaved={onTripUpdated}
                        />
                        <EditableGridField
                          tripId={trip._id}
                          fieldKey="advance"
                          label="ADVANCE"
                          value={trip.advance || 0}
                          isCurrency
                          onSaved={onTripUpdated}
                        />
                        <EditableGridField
                          tripId={trip._id}
                          fieldKey="driver_salary"
                          label="BATA"
                          value={
                            trip.driver_salary && Number(trip.driver_salary) > 0
                              ? trip.driver_salary
                              : commPct > 0 && Number(trip.cabCost) > 0
                                ? Math.round((commPct / 100) * Number(trip.cabCost))
                                : trip.driver_salary || 0
                          }
                          isCurrency
                          onSaved={onTripUpdated}
                        />
                        <div className="col-span-full">
                          <ExtraBataEditor
                            tripId={trip._id}
                            lines={trip.extraBata}
                            onSaved={() => onTripUpdated?.(trip)}
                          />
                        </div>
                        <div>
                          <span className="text-slate-400 block mb-0.5 text-[10px] uppercase">
                            Personal Exp.
                          </span>
                          <span className="font-semibold text-slate-700">
                            ₹
                            {Number(
                              trip.totalPersonalExpense || 0,
                            ).toLocaleString("en-IN")}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block mb-0.5 text-[10px] uppercase">
                            Trip Exp.
                          </span>
                          <span className="font-semibold text-slate-700">
                            ₹
                            {Number(trip.totalExpenses || 0).toLocaleString(
                              "en-IN",
                            )}
                          </span>
                        </div>
                        <EditableGridField
                          tripId={trip._id}
                          fieldKey="cabCost"
                          label="CAB COST"
                          value={trip.cabCost || 0}
                          isCurrency
                          onSaved={onTripUpdated}
                        />
              {/* Commented out Owner profit
              <div>
                          <span className="mb-0.5 block text-[10px] uppercase text-slate-400 dark:text-slate-500">
                            Owner profit
                          </span>
                          <span className="font-bold text-indigo-700 dark:text-indigo-300">
                            ₹
                            {(
                              resolveTripAgencyProfitDisplay(trip)
                            ).toLocaleString("en-IN")}
                          </span>
              </div>
              */}
            </div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pl-2 pt-2 dark:border-white/10">
                      <button
                        type="button"
                        onClick={() => onUpdateTrip(trip._id)}
                        className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
                      >
                        Update
              </button>
                      <button
                        type="button"
                        onClick={() => onCancelTrip(trip._id)}
                        className="flex-1 rounded-lg border border-red-200 px-3 py-1.5 text-[11px] font-medium text-red-600 hover:bg-red-50 dark:border-red-500/30 dark:text-red-300 dark:hover:bg-red-500/10"
                      >
                        Cancel
                      </button>
                      {canSwitchTripVehicle(trip.status) && (
                        <button
                          type="button"
                          onClick={() => onSwitchVehicle(trip._id)}
                          className="flex items-center justify-center gap-1 rounded-lg border border-amber-200 px-3 py-1.5 text-[11px] font-medium text-amber-800 hover:bg-amber-50 dark:border-amber-500/30 dark:text-amber-300 dark:hover:bg-amber-500/10"
                        >
                          <ArrowRightLeft className="h-3 w-3" />
                          Switch Vehicle
                        </button>
                      )}
                      {drName ? (
                        <button
                          type="button"
                          onClick={() => handleUnassign(trip._id)}
                          disabled={unassigning}
                          className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
                        >
                          Unassign Driver
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onAssignDriver(trip._id)}
                          className="flex-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400"
                        >
                          Assign Driver
                        </button>
                      )}
            </div>
          </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// VEHICLE DETAIL PANEL
// ═══════════════════════════════════════════════════════════════════════════════

type DetailModal =
  | { kind: "updateTrip"; tripId: string }
  | { kind: "cancelTrip"; tripId: string }
  | { kind: "assignDriver"; tripId?: string }
  | { kind: "switchVehicle"; tripId: string };

interface VehicleDetailPanelProps {
  vehicle: Vehicle;
  onVehicleUpdated: (updated: Partial<Vehicle>) => void;
  onBackClicked: () => void;
  detailTab: VehicleDetailTabId;
  onDetailTabChange: (tab: VehicleDetailTabId) => void;
}

function VehicleDetailPanel({
  vehicle,
  onVehicleUpdated,
  onBackClicked,
  detailTab,
  onDetailTabChange,
}: VehicleDetailPanelProps) {
  const tab = detailTab;
  const setTab = onDetailTabChange;
  const [detailModal, setDetailModal] = useState<DetailModal | null>(null);
  const [ownerAgencies, setOwnerAgencies] = useState<Agency[]>([]);

  useEffect(() => {
    fetchAgencies(1, 500)
      .then((res) => setOwnerAgencies(res.agencies))
      .catch(() => setOwnerAgencies([]));
  }, []);

  const resolveAgencyLabel = useCallback(
    (agencyName?: string) =>
      resolveAgencyLabelFromName(agencyName, ownerAgencies),
    [ownerAgencies],
  );

  const closeDetailModal = () => setDetailModal(null);

  const getDisplayStatus = () => {
    const at = vehicle.activeTrip as any;
    if (at && typeof at === "object" && at.status) return at.status;
    const ct = vehicle.currentTrip as any;
    if (ct && typeof ct === "object" && ct.status) return ct.status;
    return vehicle.status;
  };

  const tabs: { key: "upcoming" | "live" | "history" | "statistics"; label: string }[] = [
    { key: "live", label: "Live Trip" },
    { key: "upcoming", label: "Upcoming Trips" },
    { key: "history", label: "History" },
    { key: "statistics", label: "Statistics" },
  ];

  const allTrips: TripItem[] = Array.isArray(vehicle.trips)
    ? vehicle.trips
    : [];
  const hasLiveTripTabBadge = (() => {
    const inProgress = allTrips.find(
      (t) => (t.status ?? "").toLowerCase() === "in_progress",
    );
    const active: any =
      inProgress ?? vehicle.activeTrip ?? vehicle.currentTrip ?? null;
  return (
      active &&
      typeof active === "object" &&
      !["cancelled", "completed"].includes((active.status ?? "").toLowerCase())
    );
  })();
  const upcomingTabCount = allTrips.filter((t) => {
    const s = (t.status ?? "").toLowerCase();
    if (["cancelled", "completed"].includes(s)) return false;
    const active: any =
      allTrips.find((x) => (x.status ?? "").toLowerCase() === "in_progress") ??
      vehicle.activeTrip ??
      vehicle.currentTrip;
    return !active || t._id !== (active as any)?._id;
  }).length;

  const tripCallbacks = {
    resolveAgencyLabel,
    onUpdateTrip: (tripId: string) =>
      setDetailModal({ kind: "updateTrip", tripId }),
    onCancelTrip: (tripId: string) =>
      setDetailModal({ kind: "cancelTrip", tripId }),
    onAssignDriver: (tripId?: string) =>
      setDetailModal({ kind: "assignDriver", tripId }),
    onUnassignDriver: (tripId?: string) => {
      if (tripId) onVehicleUpdated({ _updatedAt: Date.now() } as any);
      else onVehicleUpdated({ currentDriverName: undefined });
    },
    onSwitchVehicle: (tripId: string) =>
      setDetailModal({ kind: "switchVehicle", tripId }),
    onTripUpdated: (_updatedTrip: TripItem) => {
      onVehicleUpdated({ _updatedAt: Date.now() } as any);
    },
  };

  return (
    <div className="flex h-full flex-col bg-slate-50 dark:bg-[#0e121d]">
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 py-4 lg:px-6 dark:border-[#1e2638] dark:bg-[#0e121d]/80">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackClicked}
            className="-ml-2 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 md:hidden dark:text-slate-400 dark:hover:bg-white/5"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h3 className="text-xl font-bold text-slate-900 dark:text-white">
              {vehicle.vehicleNumber}
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {[vehicle.vehicleType, vehicle.vehicleModel]
                .filter(Boolean)
                .join(" – ")}
              {vehicle.vehicleYear ? ` (${vehicle.vehicleYear})` : ""}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span
            className={`rounded-full border px-3 py-0.5 text-xs font-semibold capitalize ${statusBadgeCls(getDisplayStatus())}`}
          >
            {getDisplayStatus() ?? "Unknown"}
          </span>
        </div>
      </div>

      {/* Tab bar */}
      <div className="hide-scrollbar flex shrink-0 overflow-x-auto border-b border-slate-200 bg-white dark:border-[#1e2638] dark:bg-[#0e121d]/80">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-3 text-xs font-semibold normal-case tracking-normal transition sm:flex-none sm:px-5 sm:text-sm ${
              tab === t.key
                ? "border-indigo-500 text-indigo-600 dark:border-indigo-400 dark:text-indigo-300"
                : "border-transparent text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300"
            }`}
          >
            {t.label}
            {t.key === "live" && hasLiveTripTabBadge && (
              <span className="h-2 w-2 rounded-full bg-indigo-500 dark:bg-indigo-400" />
            )}
            {t.key === "upcoming" && upcomingTabCount > 0 && (
              <span className="rounded-full border border-indigo-200 bg-indigo-50 px-1.5 text-[11px] font-bold text-indigo-600 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300">
                {upcomingTabCount}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="flex-1 overflow-y-auto p-4">
        {tab === "live" && (
          <TripDriverTab mode="live" vehicle={vehicle} {...tripCallbacks} />
        )}
        {tab === "upcoming" && (
          <TripDriverTab mode="upcoming" vehicle={vehicle} {...tripCallbacks} />
        )}
        {(tab === "history" || tab === "statistics") && (
          <VehicleHistoryTab
            view={tab}
            vehicle={vehicle}
            resolveAgencyLabel={resolveAgencyLabel}
          />
        )}
      </div>

      {/* Detail-level modals */}
      {detailModal?.kind === "updateTrip" && (
        <UpdateTripWrapper
          vehicleId={vehicle._id}
          tripId={detailModal.tripId}
          onClose={closeDetailModal}
          onSaved={() => {
            closeDetailModal();
            // Trigger a minor update to force a re-fetch of the vehicle data
            onVehicleUpdated({ _updatedAt: Date.now() } as any);
          }}
        />
      )}
      {detailModal?.kind === "cancelTrip" && (
        <CancelTripModal
          tripId={detailModal.tripId}
          onClose={closeDetailModal}
          onCancelled={() =>
            onVehicleUpdated({
              status: "Available",
              _updatedAt: Date.now(),
            } as any)
          }
        />
      )}
      {detailModal?.kind === "assignDriver" && (
        <DriverAssignModal
          vehicleId={vehicle._id}
          tripId={detailModal.tripId}
          currentDriverName={vehicle.currentDriverName}
          onClose={closeDetailModal}
          onAssigned={(name) => {
            if (detailModal.tripId) {
              // Assigned to a specific trip -> full refresh
              onVehicleUpdated({ _updatedAt: Date.now() } as any);
            } else {
              // Assigned to the vehicle -> partial update
              onVehicleUpdated({ currentDriverName: name });
            }
          }}
        />
      )}
      {detailModal?.kind === "switchVehicle" && (
        <SwitchVehicleModal
          tripId={detailModal.tripId}
          currentVehicleId={vehicle._id}
          onClose={closeDetailModal}
          onSwitched={() => onVehicleUpdated({ _updatedAt: Date.now() } as any)}
        />
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// MAIN PAGE
// ═══════════════════════════════════════════════════════════════════════════════

type PageModal = "add" | "edit" | null;

export function VehiclesPage() {
  const savedUi = useMemo(() => loadVehiclesUi(), []);
  const selectedIdRef = useRef<string | null>(savedUi.selectedVehicleId);

  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState(savedUi.search);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [detailTab, setDetailTab] = useState<VehicleDetailTabId>(
    savedUi.detailTab,
  );
  const [pageModal, setPageModal] = useState<PageModal>(null);

  const selectedVehicle =
    selectedIdx !== null ? (vehicles[selectedIdx] ?? null) : null;

  const load = useCallback(async (q: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchVehicles({ page: 1, limit: 50, search: q });
      const items = data.items ?? [];
      setVehicles(items);
      const keepId = selectedIdRef.current;
      if (keepId) {
        const idx = items.findIndex((v) => v._id === keepId);
        setSelectedIdx(idx >= 0 ? idx : null);
        if (idx < 0) selectedIdRef.current = null;
      } else {
      setSelectedIdx(null);
      }
    } catch (e: any) {
      setError(e?.response?.data?.message ?? "Failed to load vehicles");
      setVehicles([]);
      setSelectedIdx(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => load(search), 300);
    return () => clearTimeout(t);
  }, [search, load]);

  useEffect(() => {
    saveVehiclesUi({
      search,
      selectedVehicleId: selectedIdRef.current,
      detailTab,
    });
  }, [search, selectedIdx, detailTab, vehicles]);

  const selectVehicle = (i: number) => {
    setSelectedIdx(i);
    selectedIdRef.current = vehicles[i]?._id ?? null;
  };

  const clearSelection = () => {
    setSelectedIdx(null);
    selectedIdRef.current = null;
  };

  const handleSaved = (saved: Vehicle) => {
    setVehicles((prev) => {
      const idx = prev.findIndex((v) => v._id === saved._id);
      if (idx >= 0) {
        const n = [...prev];
        n[idx] = saved;
        selectedIdRef.current = saved._id;
        setSelectedIdx(idx);
        return n;
      }
      selectedIdRef.current = saved._id;
      setSelectedIdx(0);
      return [saved, ...prev];
    });
  };

  const handleVehicleUpdated = async (updated: Partial<Vehicle>) => {
    if (!selectedVehicle) return;
    if ("_updatedAt" in updated) {
      try {
        const fullVehicle = await fetchVehicleById(selectedVehicle._id);
        setVehicles((prev) =>
          prev.map((v) => (v._id === selectedVehicle._id ? fullVehicle : v)),
        );
      } catch (e) {
        console.error("Failed to refetch vehicle after update", e);
      }
    } else {
      setVehicles((prev) =>
        prev.map((v) =>
          v._id === selectedVehicle._id ? { ...v, ...updated } : v,
        ),
      );
    }
  };

  return (
    <div className="relative flex h-full overflow-hidden">
      {/* LEFT: vehicle list panel */}
      <div
        className={`flex w-full shrink-0 flex-col border-r border-slate-200 bg-white transition-all md:w-72 lg:w-80 dark:border-[#1e2638] dark:bg-[#0e121d]/80 ${selectedIdx !== null ? "hidden md:flex" : "flex"}`}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-[#1e2638]">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Trip Details
          </h2>
          <button
            type="button"
            onClick={() => setPageModal("add")}
            className="flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400"
          >
            <Plus className="h-3.5 w-3.5" />
            Add
          </button>
        </div>

        {/* Search */}
        <div className="relative border-b border-slate-100 px-3 py-2 dark:border-white/10">
          <Search className="absolute left-5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search vehicles..."
            className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pl-7 pr-3 text-xs text-slate-700 outline-none focus:border-indigo-400 focus:ring-1 focus:ring-indigo-400 dark:border-white/10 dark:bg-white/5 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-indigo-400"
          />
        </div>

        {/* List */}
        <div className="flex-1 space-y-1.5 overflow-y-auto p-3">
          {loading ? (
            Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-24 animate-pulse rounded-xl bg-slate-100 dark:bg-white/5"
              />
            ))
          ) : error ? (
            <p className="p-4 text-center text-xs text-red-500">{error}</p>
          ) : vehicles.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/40 py-12 text-center dark:border-white/10 dark:bg-white/5">
              <Car className="h-10 w-10 text-slate-300 dark:text-slate-600" />
              <p className="text-sm text-slate-400 dark:text-slate-500">
                No vehicles found
              </p>
              <button
                type="button"
                onClick={() => setPageModal("add")}
                className="text-xs text-indigo-500 underline dark:text-indigo-400"
              >
                Add your first vehicle
              </button>
            </div>
          ) : (
            vehicles.map((v, i) => (
              <VehicleListCard
                key={v._id}
                vehicle={v}
                isSelected={i === selectedIdx}
                onSelect={() => selectVehicle(i)}
                onEdit={() => {
                  selectVehicle(i);
                  setPageModal("edit");
                }}
              />
            ))
          )}
        </div>
      </div>

      {/* RIGHT: detail panel */}
      <div
        className={`flex-1 overflow-hidden transition-all dark:bg-[#0e121d] ${selectedIdx !== null ? "flex flex-col" : "hidden md:flex flex-col"}`}
      >
        {selectedVehicle ? (
          <VehicleDetailPanel
            vehicle={selectedVehicle}
            onVehicleUpdated={handleVehicleUpdated}
            onBackClicked={clearSelection}
            detailTab={detailTab}
            onDetailTabChange={setDetailTab}
          />
        ) : !loading ? (
          <div className="flex h-full items-center justify-center">
            <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/40 px-10 py-12 text-center dark:border-white/10 dark:bg-white/5">
              <Car className="mx-auto h-12 w-12 text-slate-300 dark:text-slate-600" />
              <p className="mt-3 text-sm font-medium text-slate-500 dark:text-slate-300">
                No vehicle selected
              </p>
              <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                Select a vehicle from the list to view details
              </p>
            </div>
          </div>
        ) : null}
      </div>

      {/* Page-level modals */}
      {pageModal === "add" && (
        <VehicleModal
          onClose={() => setPageModal(null)}
          onSaved={handleSaved}
        />
      )}
      {pageModal === "edit" && selectedVehicle && (
        <VehicleModal
          vehicle={selectedVehicle}
          onClose={() => setPageModal(null)}
          onSaved={handleSaved}
        />
      )}
    </div>
  );
}
