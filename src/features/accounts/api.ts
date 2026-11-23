import { apiClient } from "../../services/axios";
import { ApiEndpoints } from "../../services/apiEndpoints";

/* ── Types ─────────────────────────────────────────────── */

export type AccountType = "cash" | "bank" | "upi" | "other";

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  cash: "Cash",
  bank: "Bank",
  upi: "UPI",
  other: "Other",
};

/** One of the owner's money accounts (Cash, UPI, "Primary bank", ...). `key` is its stable id. */
export interface AccountInfo {
  key: string;
  name: string;
  type: AccountType;
  openingBalance: number;
  archived: boolean;
  /** Present on statements: the balance right now. */
  balance?: number;
}

export type AccountDirection = "in" | "out" | "transfer";
export type AccountRowSource = "trip" | "personal";
export type AccountKindFilter = "all" | "trip" | "personal";
export type AccountDirectionFilter = "all" | AccountDirection;
/** "all", or an account key. */
export type AccountFilter = string;
export type AccountBalances = Record<string, number>;

export interface AccountRow {
  id: string;
  /** Present for personal rows only (used for edit / delete). */
  entryId?: string;
  source: AccountRowSource;
  /** IST calendar day, YYYY-MM-DD */
  dayKey: string;
  direction: AccountDirection;
  amount: number;
  label: string;
  category?: string;
  categoryKey?: string;
  partyName: string | null;
  method: string;
  /** Key of the account this row affects (for a transfer: the source account). */
  account: string;
  /** Transfers only: key of the destination account. */
  toAccount?: string | null;
  notes: string;
  editable: boolean;
  runningBalance: number;
  accountBalances: AccountBalances;
  refs: {
    paymentId?: string | null;
    salaryId?: string | null;
    partyId?: string | null;
    agencyId?: string | null;
    driverId?: string | null;
    tripId?: string | null;
  };
}

export interface AccountSummary {
  tripIn: number;
  tripOut: number;
  personalIn: number;
  personalOut: number;
  transferIn: number;
  transferOut: number;
  totalIn: number;
  totalOut: number;
  net: number;
}

export interface AccountStatement {
  configured: boolean;
  accounts: AccountInfo[];
  defaultBankKey: string | null;
  openingBalances: AccountBalances;
  openingBalance: number;
  openingDate: string | null;
  currentBalance: number;
  accountBalances: AccountBalances;
  account: string | null;
  balanceBeforePeriod: number;
  summary: AccountSummary;
  rows: AccountRow[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    pages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
}

export interface AccountOptions {
  categories: { value: string; label: string }[];
  /** Active accounts only. */
  accounts: { key: string; name: string; type: AccountType }[];
  defaultBankKey: string | null;
}

export interface AccountConfig {
  configured: boolean;
  openingDate: string | null;
  defaultBankKey: string | null;
  accounts: AccountInfo[];
}

export interface AccountReport {
  summary: AccountSummary;
  currentBalance: number;
  accountBalances: AccountBalances;
  byCategory: {
    key: string;
    label: string;
    source: AccountRowSource;
    in: number;
    out: number;
    count: number;
  }[];
  monthly: {
    month: string; // YYYY-MM
    tripIn: number;
    tripOut: number;
    personalIn: number;
    personalOut: number;
    totalIn: number;
    totalOut: number;
    net: number;
    closingBalance: number;
  }[];
}

export interface BalanceCheckResult {
  account: string;
  accountName: string;
  expected: number;
  actual: number;
  difference: number;
  matched: boolean;
  adjusted: boolean;
}

export interface AccountEntryPayload {
  type?: "entry" | "transfer";
  direction?: "in" | "out";
  amount: number | string;
  /** YYYY-MM-DD */
  date: string;
  category?: string;
  /** Key of the account the money is in (for a transfer: the source). */
  account: string;
  /** Transfers only. */
  toAccount?: string;
  notes?: string;
  idempotencyKey?: string;
}

export interface AccountConfigPayload {
  openingDate: string;
  defaultBankKey?: string | null;
  /** The full list. Existing accounts keep their key; new ones omit it. */
  accounts: {
    key?: string;
    name: string;
    type: AccountType;
    openingBalance: number | string;
    archived?: boolean;
  }[];
}

export interface AccountQuery {
  from?: string;
  to?: string;
  kind?: AccountKindFilter;
  direction?: AccountDirectionFilter;
  account?: AccountFilter;
  search?: string;
  page?: number;
  limit?: number;
}

/* ── Helpers ───────────────────────────────────────────── */

function unwrap<T>(res: { data?: { data?: T } }): T {
  return (res?.data?.data ?? (res?.data as unknown)) as T;
}

function toQuery(params: AccountQuery): string {
  const qp = new URLSearchParams();
  if (params.from) qp.set("from", params.from);
  if (params.to) qp.set("to", params.to);
  if (params.kind && params.kind !== "all") qp.set("kind", params.kind);
  if (params.direction && params.direction !== "all") qp.set("direction", params.direction);
  if (params.account && params.account !== "all") qp.set("account", params.account);
  if (params.search) qp.set("search", params.search);
  if (params.page) qp.set("page", String(params.page));
  if (params.limit) qp.set("limit", String(params.limit));
  const qs = qp.toString();
  return qs ? `?${qs}` : "";
}

/** Display name for an account key (falls back to the key for unknown accounts). */
export function accountName(accounts: { key: string; name: string }[] | undefined, key: string): string {
  return accounts?.find((a) => a.key === key)?.name ?? key;
}

/* ── API ───────────────────────────────────────────────── */

export async function fetchAccountStatement(params: AccountQuery): Promise<AccountStatement> {
  const res = await apiClient.get(`${ApiEndpoints.accountsStatement}${toQuery(params)}`);
  return unwrap<AccountStatement>(res);
}

/** Every matching row, unpaginated (CSV / PDF export). */
export async function fetchAccountExport(params: AccountQuery): Promise<AccountStatement> {
  const res = await apiClient.get(`${ApiEndpoints.accountsExport}${toQuery(params)}`);
  return unwrap<AccountStatement>(res);
}

export async function fetchAccountReport(params: AccountQuery): Promise<AccountReport> {
  const res = await apiClient.get(`${ApiEndpoints.accountsReport}${toQuery(params)}`);
  return unwrap<AccountReport>(res);
}

export async function fetchAccountOptions(): Promise<AccountOptions> {
  const res = await apiClient.get(ApiEndpoints.accountsOptions);
  return unwrap<AccountOptions>(res);
}

export async function fetchAccountConfig(): Promise<AccountConfig> {
  const res = await apiClient.get(ApiEndpoints.accountsConfig);
  return unwrap<AccountConfig>(res);
}

export async function saveAccountConfig(payload: AccountConfigPayload): Promise<void> {
  await apiClient.put(ApiEndpoints.accountsConfig, payload);
}

export async function createAccountEntry(payload: AccountEntryPayload): Promise<void> {
  await apiClient.post(ApiEndpoints.accountsEntries, payload);
}

export async function updateAccountEntry(
  id: string,
  payload: Partial<AccountEntryPayload>,
): Promise<void> {
  await apiClient.put(ApiEndpoints.accountsEntryById(id), payload);
}

export async function deleteAccountEntry(id: string): Promise<void> {
  await apiClient.delete(ApiEndpoints.accountsEntryById(id));
}

export async function checkAccountBalance(payload: {
  account: string;
  actualBalance: string;
  adjust: boolean;
  notes?: string;
}): Promise<BalanceCheckResult> {
  const res = await apiClient.post(ApiEndpoints.accountsBalanceCheck, payload);
  return unwrap<BalanceCheckResult>(res);
}

/** Server error message when available. */
export function apiErrorMessage(err: unknown, fallback = "Something went wrong"): string {
  const e = err as { response?: { data?: { message?: string } }; message?: string };
  return e?.response?.data?.message || e?.message || fallback;
}

export function fmtINR(v: number): string {
  const n = Number(v) || 0;
  return `${n < 0 ? "−" : ""}₹${Math.abs(n).toLocaleString("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}
