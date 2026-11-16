import type { AgencyCashInCashOutDetail } from "../cash-in-cash-out/api";
import { vehicleAgencyLedgerMargin } from "./vehicleAgencyLedgerMargin";

export type AgencyTxType =
  | "Bulk Duty"
  | "Vehicle Trip"
  | "Payment Received"
  | "Payout to Agency"
  | "Offset"
  | "Bulk"
  | "Vehicle"
  | "Cash in"
  | "Cash out";

export type AgencyTxTripDetail =
  | { kind: "vehicle"; tripId: string }
  | {
      kind: "bulk";
      tripIds: string[];
      agencyId?: string;
      agencyName?: string;
    };

export type AgencyTxRow = {
  id: string;
  date: string | null;
  amount: number;
  type: AgencyTxType;
  flow: "in" | "out";
  method: string;
  notes: string;
  sortTime: number;
  tripDetail?: AgencyTxTripDetail;
};

function parseTime(value: string | null | undefined): number {
  if (value == null || value === "") return NaN;
  const t = new Date(value).getTime();
  return Number.isFinite(t) ? t : NaN;
}

function sortTime(date: string | null | undefined, id: string): number {
  const t = parseTime(date);
  if (Number.isFinite(t)) return t;
  const hex = id.replace(/\D/g, "").slice(0, 8);
  const n = parseInt(hex, 16);
  return Number.isFinite(n) ? n : 0;
}

function formatShortDate(value: string | null | undefined): string {
  const t = parseTime(value);
  if (!Number.isFinite(t)) return "";
  return new Date(t).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

type BulkCashInRow =
  AgencyCashInCashOutDetail["tables"]["bulkTripsCashIn"][number];

type BulkLedgerGroup = BulkCashInRow & { tripCount: number; tripIds: string[] };

function aggregateBulkTripRows(trips: BulkCashInRow[]): BulkLedgerGroup {
  const tripIds = trips.map((t) => String(t._id));
  if (trips.length === 1) return { ...trips[0], tripCount: 1, tripIds };

  const grandTotal = trips.reduce((s, t) => s + (Number(t.grandTotal) || 0), 0);
  const startMs = trips
    .map((t) => parseTime(t.startDate || t.date))
    .filter(Number.isFinite);
  const endMs = trips
    .map((t) => parseTime(t.endDate || t.startDate || t.date))
    .filter(Number.isFinite);
  const firstStart = startMs.length
    ? new Date(Math.min(...startMs)).toISOString()
    : trips[0].startDate;
  const lastEnd = endMs.length
    ? new Date(Math.max(...endMs)).toISOString()
    : trips[trips.length - 1].endDate;
  const latestSort = trips.reduce((best, t) => {
    const tb = parseTime(t.endDate || t.startDate || t.date);
    return tb > best ? tb : best;
  }, 0);
  const sortDate =
    latestSort > 0
      ? new Date(latestSort).toISOString()
      : trips[trips.length - 1].date;

  const groupId = String(trips[0].clientGroupId || "").trim();
  const stableId = groupId
    ? `cg-${groupId}`
    : `grp-${trips.map((t) => t._id).join("-")}`;

  return {
    ...trips[0],
    _id: stableId,
    grandTotal,
    startDate: firstStart ?? trips[0].startDate,
    endDate: lastEnd ?? trips[trips.length - 1].endDate,
    date: sortDate ?? trips[trips.length - 1].date,
    advancePaid: trips.reduce((s, t) => s + (Number(t.advancePaid) || 0), 0),
    status: trips[trips.length - 1].status,
    entryMode: "bulk",
    tripCount: trips.length,
    tripIds,
  };
}

/**
 * One transaction-history row per bulk entry card (`clientGroupId`).
 * Trips without a stored group id stay one row per trip (legacy data).
 */
export function groupBulkTripsForLedger(
  rows: BulkCashInRow[],
): BulkLedgerGroup[] {
  if (!rows.length) return [];

  const byGroupId = new Map<string, BulkCashInRow[]>();
  const legacy: BulkCashInRow[] = [];

  for (const row of rows) {
    const gid = String(row.clientGroupId || "").trim();
    if (gid) {
      const list = byGroupId.get(gid) || [];
      list.push(row);
      byGroupId.set(gid, list);
    } else {
      legacy.push(row);
    }
  }

  const grouped: BulkLedgerGroup[] = [];
  for (const trips of byGroupId.values()) {
    grouped.push(aggregateBulkTripRows(trips));
  }
  for (const row of legacy) {
    grouped.push({ ...row, tripCount: 1, tripIds: [String(row._id)] });
  }

  return grouped;
}

function bulkGroupNotes(row: BulkCashInRow, tripCount: number): string {
  const driver = row.driverName?.trim() || "Driver";
  const vehicle = row.vehicleNumber?.trim() || "Vehicle";
  const from = formatShortDate(row.startDate || row.date);
  const to = formatShortDate(row.endDate || row.startDate || row.date);
  const range =
    from && to && from !== to ? `${from} → ${to}` : from || to || "";
  const parts = [`${driver}`, vehicle];
  if (range) parts.push(range);
  if (tripCount > 1) parts.push(`${tripCount} trips`);
  return parts.join(" · ");
}

export function buildAgencyTxRows(
  detail: AgencyCashInCashOutDetail,
): AgencyTxRow[] {
  const tables = detail?.tables;
  if (!tables) return [];

  const bulkGroups = groupBulkTripsForLedger(tables.bulkTripsCashIn ?? []).filter(
    (row) => (Number(row.grandTotal) || 0) > 0,
  );

  const bulkRows: AgencyTxRow[] = bulkGroups.map((row) => {
    const tripCount = row.tripCount;
    const stableKey = String(row.clientGroupId || "").trim()
      ? `bulk-cg-${row.clientGroupId}`
      : `bulk-${row._id}`;
    return {
      id: stableKey,
      date: row.date,
      amount: Number(row.grandTotal) || 0,
      type: "Bulk Duty",
      flow: "in",
      method: "—",
      notes: bulkGroupNotes(row, tripCount),
      sortTime: sortTime(row.date, row._id),
      tripDetail: { kind: "bulk", tripIds: row.tripIds },
    };
  });

  const receipts: AgencyTxRow[] = (tables.bulkReceiptPayments ?? []).map(
    (r) => {
      const rawNotes = String(r.notes || "").trim();
      const notes = rawNotes
        ? /^cash\s*in\b/i.test(rawNotes)
          ? rawNotes
          : `Cash in · ${rawNotes}`
        : "Payment received";
      return {
        id: `in-${r._id}`,
        date: r.paymentDate,
        amount: r.amount,
        type: "Payment Received",
        flow: "in",
        method: r.paymentMethod || "—",
        notes,
        sortTime: sortTime(r.paymentDate, r._id),
      };
    },
  );

  // Vehicle trip amount = agency cost collected from the agency.
  const vehicleRows: AgencyTxRow[] = (tables.vehicleTripsAgencyProfit ?? [])
    .filter((t) => String(t.status || "").toLowerCase() === "completed")
    .map((t) => {
      const amount = vehicleAgencyLedgerMargin(t);
      const route = [t.from, t.to].filter(Boolean).join(" → ");
      const tripLabel = t.tripNumber ? `Trip ${t.tripNumber}` : "Vehicle trip";
      const costNote =
        amount > 0
          ? `Agency cost ₹${amount.toLocaleString("en-IN")}`
          : "Agency cost";
      return {
        id: `vehicle-${t._id}`,
        date: t.date,
        amount,
        type: "Vehicle Trip",
        flow: "in",
        method: "—",
        notes: [tripLabel, route, costNote].filter(Boolean).join(" · "),
        sortTime: sortTime(t.date, t._id),
        tripDetail: { kind: "vehicle", tripId: String(t._id) },
      };
    });

  const payouts: AgencyTxRow[] = (tables.agencyProfitPayoutPayments ?? []).map(
    (r) => ({
      id: `out-${r._id}`,
      date: r.paymentDate,
      amount: r.amount,
      type: "Payout to Agency",
      flow: "out",
      method: r.paymentMethod || "—",
      notes: r.notes || "Payout to agency",
      sortTime: sortTime(r.paymentDate, r._id),
    }),
  );

  return [...bulkRows, ...receipts, ...vehicleRows, ...payouts];
}
