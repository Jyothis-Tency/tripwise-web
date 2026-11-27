import apiClient from "../../services/axios";
import { ApiEndpoints } from "../../services/apiEndpoints";

/** Thin wrappers — money ledgers reuse Cash In / Cash Out backends. */
export {
  fetchCashInCashOutAgencyDetail,
  fetchCashInCashOutDriverDetail,
  recordAgencyProfitPayout,
  type AgencyCashInCashOutDetail,
  type DriverCashInCashOutDetail,
} from "../cash-in-cash-out/api";

export {
  fetchAgencies,
  fetchAllAgencies,
  addAgencyPayoutPayment,
  addDriverPayoutPayment,
  type Agency,
} from "../bulk-entry/api";

export {
  fetchDrivers,
  createSalaryTransaction,
  type Driver,
} from "../drivers/api";

export interface PartyBalance {
  /** true while balances are still being calculated (light list) */
  pending?: boolean;
  agencyOutstanding: number;
  driverPayable: number;
  netBalance: number;
  direction: 'party_owes_owner' | 'owner_owes_party' | 'settled';
  pillText: string;
  pillCls: string;
  agencyBilled: number;
  agencyReceived: number;
  driverEarned: number;
  driverPaid: number;
}

export interface PartyItem {
  id: string;
  partyId: string | null;
  agencyId: string | null;
  driverId: string | null;
  name: string;
  phone: string;
  phoneNormalized: string;
  roles: Array<'agency' | 'driver'>;
  isLinkedParty: boolean;
  balance: PartyBalance;
}

export interface PartyLedgerRow {
  id: string;
  date: string;
  role: 'agency' | 'driver' | 'other';
  type: string;
  purpose: string;
  direction: 'in' | 'out';
  method: string;
  notes: string;
  amount: number;
  effect: 'increases' | 'decreases';
  runningBalance: number;
  refs?: {
    tripId?: string;
    agencyTripId?: string;
    paymentId?: string;
    salaryId?: string;
  };
}

export interface HeroBreakdownItem {
  label: string;
  amount: number;
  sign?: '+' | '−';
}

export interface HeroSummary {
  billed: number;
  earned: number;
  moneyReceived: number;
  moneyGiven: number;
  net: number;
  direction: 'party_owes_owner' | 'owner_owes_party' | 'settled';
  sentence: string;
  pillText: string;
  pillCls: string;
  breakdown: HeroBreakdownItem[];
}

export interface PartyLedgerResponse {
  party: {
    id: string;
    displayName: string;
    phone: string;
    roles: Array<'agency' | 'driver'>;
    agencyId: string | null;
    driverId: string | null;
  };
  hero?: HeroSummary;
  summary?: any;
  totals: {
    billed: number;
    earned: number;
    received: number;
    paidOut: number;
    agency: {
      billed: number;
      paymentsReceived: number;
      payoutsToAgency: number;
      outstanding: number;
    };
    driver: {
      earned: number;
      bata?: number;
      tripBata: number;
      bulkDutyBata: number;
      reimbursements: number;
      driverExpenses?: number;
      salaryPaid: number;
      advancesGiven: number;
      advancesReturned: number;
      payable: number;
    };
  };
  net: {
    amount: number;
    direction: 'party_owes_owner' | 'owner_owes_party' | 'settled';
  };
  rows: PartyLedgerRow[];
}

export interface RecordPartyPaymentPayload {
  direction: 'in' | 'out';
  purpose: 'agency_payment' | 'agency_payout' | 'salary' | 'advance_given' | 'advance_returned';
  amount: number;
  date?: string;
  paymentMethod?: string;
  notes?: string;
  idempotencyKey?: string;
}

export async function fetchParties(params?: {
  search?: string;
  role?: string;
  outstandingOnly?: boolean;
  light?: boolean;
}): Promise<PartyItem[]> {
  const res = await apiClient.get(ApiEndpoints.parties, { params });
  const raw: any = res.data ?? {};
  return (raw.data ?? raw) as PartyItem[];
}

export async function fetchPartyLedger(
  partyId: string,
  params?: { role?: string; month?: string; from?: string; to?: string },
): Promise<PartyLedgerResponse> {
  const res = await apiClient.get(ApiEndpoints.partyLedger(partyId), { params });
  const raw: any = res.data ?? {};
  return (raw.data ?? raw) as PartyLedgerResponse;
}

export async function recordPartyPayment(
  partyId: string,
  payload: RecordPartyPaymentPayload,
): Promise<any> {
  const res = await apiClient.post(ApiEndpoints.partyPayments(partyId), payload);
  return res.data;
}

export async function linkParty(payload: {
  agencyId: string;
  driverId: string;
  displayName?: string;
}): Promise<any> {
  const res = await apiClient.post(ApiEndpoints.partyLink, payload);
  return res.data;
}

