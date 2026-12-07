import apiClient from '../../services/axios';
import { ApiEndpoints } from '../../services/apiEndpoints';
import {
  fetchAllPages,
  DEFAULT_LIST_PAGE_SIZE,
} from '../../lib/fetchAllPages';
import {
  normalizeHistoryTripDriver,
  normalizeHistoryTripVehicle,
} from './historyTripDisplay';

// ─── Types ────────────────────────────────────────────────────────────────────

export type ExtraBataLine = { _id?: string; amount: number; reason: string };

/** Extra bata lines are added on top of the vehicle-based bata. */
export interface HistoryTrip {
  _id: string;
  id?: string;
  tripNumber?: string;
  status: string;
  date?: string;
  startDate?: string;
  /** Backend field used across owner trip endpoints. */
  expectedEndDate?: string;
  endDate?: string;
  from?: string;
  to?: string;
  pickup?: string;
  drop?: string;
  distance?: string | number;
  customer?: string;
  priority?: string;
  agencyName?: string;
  notes?: string;
  startingNote?: string;
  completionNote?: string;
  isCompleted?: boolean;
  startTime?: string;
  endTime?: string;
  startKilometers?: number;
  endKilometers?: number;
  /** Bulk trips store hours explicitly; vehicle trips usually derive duration. */
  hours?: number;
  grandTotal?: number;
  driver?: {
    _id?: string;
    firstName?: string;
    lastName?: string;
    phone?: string;
    email?: string;
  } | string;
  vehicle?: {
    _id?: string;
    vehicleNumber?: string;
    vehicleModel?: string;
    vehicleType?: string;
    commission?: number;
  } | string;
  careOf?: { name?: string; phone?: string };
  agencyCost?: number;
  cabCost?: number;
  driver_salary?: number;
  driverBata?: number;
  extraBata?: ExtraBataLine[];
  extraPersonalExpenses?: number;
  totalPersonalExpense?: number;
  totalDriverSalary?: number;
  advance?: number;
  /** All trip line expenses (fuel + non-fuel). */
  totalExpenses?: number;
  /** Sum of fuel-type expense lines only. */
  fuelExpense?: number;
  /** Sum of non-fuel expense lines (toll, parking, etc.). */
  extraExpenses?: number;
  /** extraExpenses + cabCost */
  totalCabCost?: number;
  expenses?: { type?: string; amount?: number; description?: string }[];
  toll?: number;
  vehicleType?: string;
  mobileNumber?: string;
  balanceAmount?: number;
  agencyProfit?: number;
  paidAmount?: number;
  paymentSummary?: {
    totalAmount?: number;
    paidAmount?: number;
    remainingBalance?: number;
    paymentStatus?: 'paid' | 'partial' | 'unpaid';
  };
  /** Cash-in vs agency profit (Vehicles / Transaction Payments). */
  cashInSummary?: {
    due: number;
    paid: number;
    remaining: number;
    status: 'paid' | 'partial' | 'unpaid';
  };
  createdAt?: string;
  updatedAt?: string;
}

export interface HistoryPagination {
  page: number;
  limit: number;
  total: number;
  pages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

export interface HistoryPaymentSummary {
  totalAmount: number;
  totalPaid: number;
  totalOutstanding: number;
  totalReceived?: number;
  totalRemaining?: number;
}

export interface HistoryParams {
  page?: number;
  limit?: number;
  status?: string;
  /** Filter by computed payment status (paid | partial | unpaid). Combines with trip status. */
  paymentStatus?: string;
  month?: string;      // e.g. "2024-03"
  search?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  driver?: string;
  vehicle?: string;
  /** Case-insensitive exact match on trip agency name */
  agencyName?: string;
  startDate?: string;  // YYYY-MM-DD
  endDate?: string;    // YYYY-MM-DD
  tripSource?: 'vehicle' | 'bulk';
}

export interface TripPayment {
  _id: string;
  amount: number;
  paymentDate: string;
  paymentMethod: string;
  referenceNumber?: string;
  notes?: string;
  createdAt: string;
}

export interface HistoryPayoutAgency {
  _id: string;
  id?: string;
  name: string;
  phone?: string;
  totalAmount?: number;
  paidAmount?: number;
  remainingAmount?: number;
}

export interface HistoryPayoutPayment {
  _id: string;
  amount: number;
  paymentDate: string;
  paymentMethod: string;
  notes?: string;
}

export interface HistoryAgencyPayoutSummary {
  grandTotal: number;
  totalReceived: number;
  remaining: number;
  payments: HistoryPayoutPayment[];
}

export interface HistoryPayoutAgencyTrip {
  _id: string;
  tripId?: string;
  tripNumber: string;
  driverName: string;
  from: string;
  to: string;
  startDate: string;
  expectedEndDate?: string;
  agencyCost: number;
  cabCost: number;
  agencyProfit: number;
  advance: number;
  paidAmount?: number;
  remainingAmount?: number;
  paymentStatus?: 'paid' | 'partial' | 'unpaid';
}

// ─── API Calls ────────────────────────────────────────────────────────────────

export async function fetchTripHistory(params: HistoryParams = {}): Promise<{
  trips: HistoryTrip[];
  pagination: HistoryPagination;
  paymentSummary: HistoryPaymentSummary;
  allTimePaymentSummary?: HistoryPaymentSummary;
}> {
  // Strip empty/undefined params before sending
  const clean: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') clean[k] = v as string | number;
  }
  const res = await apiClient.get(ApiEndpoints.historyTrips, { params: clean });
  const data = res.data?.data ?? {};
  const tripsRaw: unknown[] = Array.isArray(data.trips) ? data.trips : [];
  return {
    trips: tripsRaw.map((t) => mapRawTripToHistoryTrip(t)),
    pagination: data.pagination ?? { page: 1, limit: 10, total: 0, pages: 1, hasNext: false, hasPrev: false },
    paymentSummary: data.paymentSummary ?? { totalAmount: 0, totalPaid: 0, totalOutstanding: 0 },
    allTimePaymentSummary: data.allTimePaymentSummary,
  };
}

/** Load all trips matching filters (for exports / full financial reports). */
export async function fetchAllTripHistory(
  params: HistoryParams = {},
): Promise<{
  trips: HistoryTrip[];
  complete: boolean;
  paymentSummary: HistoryPaymentSummary;
  allTimePaymentSummary?: HistoryPaymentSummary;
}> {
  let paymentSummary: HistoryPaymentSummary | null = null;
  let allTimePaymentSummary: HistoryPaymentSummary | undefined;

  const result = await fetchAllPages(
    async (page, limit) => {
      const res = await fetchTripHistory({ ...params, page, limit });
      if (!paymentSummary) {
        paymentSummary = res.paymentSummary;
        allTimePaymentSummary = res.allTimePaymentSummary;
      }
      return { items: res.trips, pagination: res.pagination };
    },
    {
      pageSize: DEFAULT_LIST_PAGE_SIZE,
      // Reports / exports must load every matching trip — no safety truncate.
      maxRows: Number.MAX_SAFE_INTEGER,
    },
  );

  // Prefer totals computed from the full loaded set (accurate for multi-page exports)
  const aggregated: HistoryPaymentSummary = {
    totalAmount: 0,
    totalPaid: 0,
    totalOutstanding: 0,
  };
  for (const trip of result.items) {
    aggregated.totalAmount +=
      Number(trip.paymentSummary?.totalAmount ?? trip.agencyCost) || 0;
    aggregated.totalPaid +=
      Number(trip.paymentSummary?.paidAmount ?? trip.paidAmount) || 0;
    aggregated.totalOutstanding +=
      Number(
        trip.paymentSummary?.remainingBalance ?? trip.balanceAmount,
      ) || 0;
  }

  return {
    trips: result.items,
    complete: result.complete,
    paymentSummary:
      result.items.length > 0
        ? aggregated
        : paymentSummary ?? {
            totalAmount: 0,
            totalPaid: 0,
            totalOutstanding: 0,
          },
    allTimePaymentSummary,
  };
}

export async function deleteTrip(id: string): Promise<void> {
  await apiClient.delete(`/owners/trips/${id}`);
}

/** Mirrors backend `recordTripPayment` → `tripSummary`. */
export interface RecordPaymentTripSummary {
  tripId: string;
  tripNumber?: string;
  totalAmount: number;
  paidAmount: number;
  advance?: number;
  remainingBalance: number;
  paymentStatus: string;
}

export async function recordPayment(tripId: string, payload: {
  amount: number;
  paymentMethod: string;
  referenceNumber?: string;
  notes?: string;
  paymentDate?: string;
}): Promise<RecordPaymentTripSummary> {
  const res = await apiClient.post(`/owners/trips/${tripId}/payments`, payload);
  const raw = res.data?.data?.tripSummary ?? res.data?.tripSummary;
  if (!raw || raw.tripId == null) {
    throw new Error('Invalid payment response');
  }
  return {
    tripId: String(raw.tripId),
    tripNumber: raw.tripNumber,
    totalAmount: Number(raw.totalAmount) || 0,
    paidAmount: Number(raw.paidAmount) || 0,
    advance: raw.advance != null ? Number(raw.advance) : undefined,
    remainingBalance: Number(raw.remainingBalance) || 0,
    paymentStatus: String(raw.paymentStatus ?? 'unpaid'),
  };
}

export async function fetchPaymentHistory(tripId: string): Promise<{
  payments: TripPayment[];
  summary: { totalAmount: number; totalPaid: number; remainingBalance: number; paymentStatus: string };
}> {
  const res = await apiClient.get(`/owners/trips/${tripId}/payments`);
  const raw = res.data?.data ?? {};
  const summary = raw.summary ?? {};
  return {
    payments: raw.payments ?? [],
    summary: {
      totalAmount: Number(summary.totalAmount) || 0,
      // Backend currently returns `paidAmount`; keep fallback for compatibility.
      totalPaid: Number(summary.totalPaid ?? summary.paidAmount) || 0,
      remainingBalance: Number(summary.remainingBalance) || 0,
      paymentStatus: summary.paymentStatus ?? 'unpaid',
    },
  };
}

export async function updateTripFields(tripId: string, fields: Partial<HistoryTrip>): Promise<HistoryTrip> {
  const res = await apiClient.patch(`/owners/trips/${tripId}/fields`, { fields });
  const raw = res.data?.data;
  return raw ? mapRawTripToHistoryTrip(raw) : raw;
}

/** Full trip document for edit modal (Trip Details module). */
export function mapRawTripToHistoryTrip(t: any): HistoryTrip {
  return {
    _id: String(t._id ?? t.id ?? ''),
    id: t.id,
    tripNumber: t.tripNumber,
    status: String(t.status ?? ''),
    date: t.date,
    startDate: t.startDate,
    expectedEndDate: t.expectedEndDate,
    endDate: t.endDate ?? t.expectedEndDate,
    from: t.from,
    to: t.to,
    pickup: t.pickup,
    drop: t.drop,
    distance: t.distance,
    customer: t.customer,
    priority: t.priority,
    agencyName: t.agencyName,
    notes: t.notes,
    startingNote: t.startingNote,
    completionNote: t.completionNote,
    isCompleted:
      typeof t.isCompleted === "boolean" ? t.isCompleted : undefined,
    startTime: t.startTime,
    endTime: t.endTime,
    startKilometers: t.startKilometers ?? t.startKm,
    endKilometers: t.endKilometers ?? t.endKm,
    hours: t.hours,
    // Only real bulk grandTotal — never copy paymentSummary.totalAmount (vehicle trips).
    grandTotal: t.grandTotal,
    driver: normalizeHistoryTripDriver(t.driver, t.driverName),
    vehicle: normalizeHistoryTripVehicle(t.vehicle, t.vehicleNumber),
    careOf: t.careOf,
    agencyCost: t.agencyCost,
    cabCost: t.cabCost,
    driver_salary: t.driver_salary ?? t.driverSalary,
    driverBata: t.driverBata ?? t.driver_bata,
    extraBata: t.extraBata,
    toll: t.toll,
    vehicleType: t.vehicleType,
    mobileNumber: t.mobileNumber,
    balanceAmount: t.balanceAmount,
    extraPersonalExpenses:
      t.extraPersonalExpenses ??
      t.totalPersonalExpense ??
      t.personalExpenses ??
      t.personalExpense,
    totalPersonalExpense:
      t.totalPersonalExpense ??
      t.extraPersonalExpenses ??
      t.personalExpenses,
    totalDriverSalary: t.totalDriverSalary,
    advance: t.advance,
    totalExpenses: t.totalExpenses,
    fuelExpense: t.fuelExpense,
    extraExpenses: t.extraExpenses,
    totalCabCost: t.totalCabCost,
    expenses: t.expenses,
    agencyProfit: t.agencyProfit ?? t.ownerProfit,
    paidAmount: t.paidAmount ?? t.paymentSummary?.paidAmount,
    paymentSummary: t.paymentSummary,
    cashInSummary: t.cashInSummary
      ? {
          due: Number(t.cashInSummary.due) || 0,
          paid: Number(t.cashInSummary.paid) || 0,
          remaining: Number(t.cashInSummary.remaining) || 0,
          status:
            t.cashInSummary.status === 'paid' ||
            t.cashInSummary.status === 'partial' ||
            t.cashInSummary.status === 'unpaid'
              ? t.cashInSummary.status
              : 'unpaid',
        }
      : undefined,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}

export async function fetchHistoryTripById(tripId: string): Promise<HistoryTrip> {
  const res = await apiClient.get(ApiEndpoints.tripById(tripId));
  const raw = res.data?.data ?? res.data;
  if (raw && typeof raw === 'object') {
    return mapRawTripToHistoryTrip(raw);
  }
  return mapRawTripToHistoryTrip(raw ?? {});
}

export async function fetchMainTripPayoutAgencies(): Promise<HistoryPayoutAgency[]> {
  const res = await apiClient.get('/owners/history/payout-agencies');
  const raw: any = res.data ?? {};
  const list: any[] = raw.data ?? [];
  return list.map((a: any) => ({
    _id: a._id ?? a.id,
    id: a.id ?? a._id,
    name: a.name ?? '',
    phone: a.phone ?? '',
    totalAmount: Number(a.totalAmount) || 0,
    paidAmount: Number(a.paidAmount) || 0,
    remainingAmount: Number(a.remainingAmount) || 0,
  }));
}

export async function fetchHistoryAgencyPayoutSummary(
  agencyId: string,
): Promise<HistoryAgencyPayoutSummary> {
  const res = await apiClient.get(`/owners/agencies/${agencyId}/payout-summary`, {
    params: { source: 'main' },
  });
  const raw: any = res.data ?? {};
  return raw.data ?? {
    grandTotal: 0,
    totalReceived: 0,
    remaining: 0,
    payments: [],
  };
}

export async function addHistoryAgencyPayoutPayment(
  agencyId: string,
  payload: {
    amount: number;
    paymentDate?: string;
    paymentMethod?: string;
    notes?: string;
  },
): Promise<HistoryPayoutPayment> {
  const res = await apiClient.post(`/owners/agencies/${agencyId}/payout-payments`, {
    ...payload,
    source: 'main',
  });
  const raw: any = res.data ?? {};
  return raw.data ?? raw;
}

export async function deleteHistoryPayoutPayment(paymentId: string): Promise<void> {
  await apiClient.delete(`/owners/payout-payments/${paymentId}`);
}

export async function fetchMainTripPayoutAgencyTrips(
  agencyId: string,
): Promise<HistoryPayoutAgencyTrip[]> {
  const res = await apiClient.get(`/owners/history/payout-agencies/${agencyId}/trips`);
  const raw: any = res.data ?? {};
  return raw.data ?? [];
}
