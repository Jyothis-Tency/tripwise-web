import type { BulkTripRow } from "./api";

/**
 * Plain-language problems with one bulk trip row. Vehicle number is optional
 * (it can be added later), so it is never reported here.
 *
 * A row with nothing typed into it is a blank placeholder and has no issues.
 */
export function bulkRowIssues(
  r: Partial<BulkTripRow>,
  driverName: string,
): string[] {
  const has = (v: unknown) => String(v ?? "").trim() !== "";
  const hasContent =
    has(r.startDate) ||
    has(r.endDate) ||
    has(r.startKm) ||
    has(r.endKm) ||
    has(r.startTime) ||
    has(r.endTime) ||
    Number(r.toll) > 0 ||
    Number(r.advancePaid) > 0 ||
    Number(r.grandTotal) > 0 ||
    has(r.notes);
  if (!hasContent) return [];

  const issues: string[] = [];
  if (!driverName.trim()) {
    issues.push("Driver name is required — this trip is not saved until it is entered.");
  }
  if (!has(r.startDate)) issues.push("Start date is required.");
  const gt = Number(r.grandTotal) || 0;
  const adv = Number(r.advancePaid) || 0;
  if (gt <= 0) {
    issues.push(
      adv > 0
        ? "Grand Total is required — the advance is recorded, but the agency is not billed until you enter it."
        : "Grand Total is required — without it the agency is not billed for this trip.",
    );
  } else if (adv > gt) {
    issues.push("Advance is more than the Grand Total.");
  }
  if (has(r.startKm) && has(r.endKm) && Number(r.endKm) < Number(r.startKm)) {
    issues.push("End KM is less than Start KM.");
  }
  if (has(r.startDate) && has(r.endDate) && String(r.endDate) < String(r.startDate)) {
    issues.push("End date is before Start date.");
  }
  return issues;
}
