/**
 * Tripwise Plain-Language Label Dictionary & Currency Formatter
 * Reference: TRIPWISE_FIX_AND_SIMPLIFY_SPEC.md (Section B2 & B3)
 * Non-technical fleet owner friendly terms.
 */

/**
 * Format rupees with Indian digit grouping. Hides .00 decimals.
 * Examples:
 *   formatRupees(5000) => "₹5,000"
 *   formatRupees(150000) => "₹1,50,000"
 *   formatRupees(2296.5) => "₹2,296.50"
 */
export function formatRupees(amount: number | string | null | undefined): string {
  if (amount == null || amount === '') return '₹0';
  const num = typeof amount === 'number' ? amount : parseFloat(amount);
  if (isNaN(num)) return '₹0';

  const abs = Math.abs(num);
  const formatted = abs.toLocaleString('en-IN', {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });

  return `₹${formatted}`;
}

export const LABELS_EN = {
  // Navigation & Headers
  pageTitleHistory: 'Account',
  pageTitleTransaction: 'Add money entry',
  accountOf: (name: string) => `Account of ${name}`,
  seeAccount: 'See account',
  addAnother: 'Add another',
  addMoneyEntry: 'Add money entry',

  // People & Roles
  person: 'Person',
  searchPlaceholder: 'Search name or phone',
  filter: 'Filter',
  pendingOnly: 'Pending only',
  all: 'All',
  agencies: 'Agencies',
  drivers: 'Drivers',
  roleAgency: 'Agency',
  roleDriver: 'Driver',
  roleDual: 'Agency + Driver',

  // Hero Card & Calculation
  howIsThisCalculated: 'How is this calculated?',
  finalBalance: 'Final balance',
  totalBills: 'Total bills',
  driverEarned: 'Driver earned',
  moneyReceived: 'Money received',
  moneyGiven: 'Money given',
  noBalance: 'No balance',

  // Balance sentences & pills
  toGetPill: (amount: string) => `To get ${amount}`,
  toGivePill: (amount: string) => `To give ${amount}`,
  owesYouSentence: (name: string, amount: string) => `${name} will give you ${amount}`,
  youOweSentence: (name: string, amount: string) => `You will give ${name} ${amount}`,
  extraPaidSentence: (name: string, amount: string) =>
    `${name} paid ${amount} extra. You will give back ${amount}, or adjust it in the next bill.`,

  // Left List Aggregates
  toGetSummary: (total: string, count: number) =>
    `To get ${total} from ${count} ${count === 1 ? 'person' : 'people'}`,
  toGiveSummary: (total: string, count: number) =>
    `To give ${total} to ${count} ${count === 1 ? 'person' : 'people'}`,

  // Transaction Ledger Breakdown Items
  bata: 'Bata',
  driverOwnExpenses: "Driver's own expenses",
  driverOwnExpensesTooltip: 'Money the driver spent from his pocket. You need to return it.',
  bulkDuty: 'Bulk duty',
  vehicleTrip: 'Vehicle trip',
  moneyGivenToAgency: 'Money given to agency',
  salaryBataPaid: 'Salary / bata paid',
  advanceGiven: 'Advance given',
  advanceBack: 'Advance back',

  // Transaction Page Flow
  who: 'Who?',
  whatHappened: 'What happened?',
  forLabel: 'For',
  amount: 'Amount',
  date: 'Date',
  today: 'Today',
  yesterday: 'Yesterday',
  moreDetails: 'More details (Paid by, Note)',
  paidBy: 'Paid by',
  note: 'Note',
  notePlaceholder: 'Add an optional note…',
  balanceAfterEntry: 'Balance after this entry',
  afterThisEntryPrefix: 'After this entry: ',

  // Methods
  methodCash: 'Cash',
  methodUpi: 'UPI',
  methodBank: 'Bank',
  methodCheque: 'Cheque',

  // Buttons & Confirmations
  saveReceived: (amount: string) => `Save ${amount} received`,
  saveGiven: (amount: string) => `Save ${amount} given`,
  savedSuccess: (_name: string, sentence: string) => `Saved. ${sentence}.`,

  // Tabs
  tabEverything: 'Everything',
  tabAsAgency: 'As Agency',
  tabAsDriver: 'As Driver',

  // Warnings
  overpayWarning: (extra: string) =>
    `This is ${extra} more than he owes. After this you will give him ${extra}.`,
  salaryCapWarning: (name: string, max: string) =>
    `You only owe ${name} ${max} for salary. Use Advance if you want to give more.`,
};

export type LabelDictionary = typeof LABELS_EN;

/**
 * Hook for labels supporting future i18n (e.g. Malayalam, Hindi)
 */
export function useLabels(): LabelDictionary {
  return LABELS_EN;
}

/**
 * Returns formatted sentence for a given party balance state
 */
export function formatPartySentence(
  name: string,
  netBalance: number,
  direction?: 'party_owes_owner' | 'owner_owes_party' | 'settled',
  roles: string[] = [],
): string {
  const formatted = formatRupees(Math.abs(netBalance));
  const isAgencyOrDual = roles.includes('agency');

  if (isAgencyOrDual) {
    return LABELS_EN.owesYouSentence(name, formatted);
  }

  if (roles.includes('driver')) {
    return LABELS_EN.youOweSentence(name, formatted);
  }

  const dir = direction ?? (netBalance > 0.01 ? 'party_owes_owner' : netBalance < -0.01 ? 'owner_owes_party' : 'settled');
  if (dir === 'party_owes_owner') {
    return LABELS_EN.owesYouSentence(name, formatted);
  }
  if (dir === 'owner_owes_party') {
    return LABELS_EN.youOweSentence(name, formatted);
  }
  return LABELS_EN.noBalance;
}

/**
 * Friendly display name for payment method
 */
export function formatPaymentMethod(method?: string): string {
  if (!method) return LABELS_EN.methodCash;
  const m = method.toLowerCase();
  if (m === 'upi') return LABELS_EN.methodUpi;
  if (m === 'bank' || m === 'bank_transfer' || m === 'neft' || m === 'rtgs') return LABELS_EN.methodBank;
  if (m === 'cheque' || m === 'check') return LABELS_EN.methodCheque;
  return LABELS_EN.methodCash;
}
