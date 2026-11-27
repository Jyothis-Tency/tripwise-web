export const ApiEndpoints = {
  // Base URL is configured in axios.ts; this file mirrors Flutter ApiConstants paths.

  // AUTH
  ownerLogin: '/auth/owner/login',
  ownerLogout: '/auth/owner/logout',
  ownerForgotPassword: '/auth/owner/forgot-password',
  ownerResetPassword: '/auth/owner/reset-password',
  adminLogin: '/admin/auth/login',
  adminLogout: '/admin/auth/logout',
  adminMe: '/admin/auth/me',
  adminDashboardStats: '/admin/dashboard/stats',
  adminOwners: '/admin/owners',
  adminOwnerById: (id: string) => `/admin/owners/${id}`,
  adminOwnerCredentials: (id: string) => `/admin/owners/${id}/credentials`,
  adminDrivers: '/admin/drivers',
  adminDriverById: (id: string) => `/admin/drivers/${id}`,
  adminAuditLogs: '/admin/audit-logs',
  adminAuditLogStats: '/admin/audit-logs/stats',

  // OWNER PROFILE
  ownerProfile: '/owners/profile',
  ownerChangePassword: '/owners/password',
  ownerTripConfirmationTemplate: '/owners/trip-confirmation-template',

  // DASHBOARD
  dashboardOverview: '/owners/dashboard/overview',
  dashboardOngoingTrips: '/owners/dashboard/ongoing-trips',
  dashboardUpcomingTrips: '/owners/dashboard/upcoming-trips',
  dashboardAlerts: '/owners/dashboard/alerts',

  // VEHICLES
  vehicles: '/owners/vehicles',
  vehicleById: (id: string) => `/owners/vehicles/${id}`,
  vehicleHistory: (id: string) => `/owners/vehicles/${id}/history`,
  vehicleExpenses: (id: string) => `/owners/vehicles/${id}/expenses`,
  vehicleExpenseAction: (vehicleId: string, expenseId: string) => `/owners/vehicles/${vehicleId}/expenses/${expenseId}`,
  assignDriver: (vehicleId: string) => `/owners/vehicles/assign-driver/${vehicleId}`,
  unassignDriver: (vehicleId: string) => `/owners/vehicles/unassign-driver/${vehicleId}`,

  // DRIVERS
  drivers: '/owners/drivers',
  driverById: (id: string) => `/owners/drivers/${id}`,
  driverBlock: (id: string) => `/owners/drivers/${id}/block`,
  driverUnblock: (id: string) => `/owners/drivers/${id}/unblock`,
  driverSalary: (id: string) => `/owners/drivers/${id}/salary`,
  driverTrips: (id: string) => `/owners/drivers/${id}/trips`,
  driverSalaryTransactions: (driverId: string) => `/owners/drivers/${driverId}/salary/transactions`,
  driverSalaryTransactionById: (id: string) => `/owners/driver-salary/${id}`,

  // TRIPS
  trips: '/owners/trips',
  tripById: (id: string) => `/owners/trips/${id}`,
  tripCashIn: (id: string) => `/owners/trips/${id}/cash-in`,
  /** Vehicle module trip cancel (matches owner.js PUT /vehicles/trip/cancel/:id). */
  tripCancel: (id: string) => `/owners/vehicles/trip/cancel/${id}`,
  assignDriverToTrip: (tripId: string) => `/owners/trips/${tripId}/assign-driver`,
  unassignDriverFromTrip: (tripId: string) => `/owners/trips/${tripId}/unassign-driver`,
  switchTripVehicle: (tripId: string) => `/owners/trips/${tripId}/switch-vehicle`,

  // HISTORY
  historyTrips: '/owners/trips/history',

  // ANALYTICS
  analyticsOverview: '/owners/analytics/overview',
  extraCommissions: '/owners/analytics/extra-commissions',

  // REPORTS
  reportsCatalog: '/owners/reports/catalog',
  reportsRun: '/owners/reports/run',

  // TRACKING
  trackingVehicles: '/owners/tracking/vehicles',
  trackingVehicleById: (id: string) => `/owners/tracking/vehicles/${id}`,

  // AGENCIES
  agencies: '/owners/agencies',
  agencyById: (id: string) => `/owners/agencies/${id}`,

  // CASH IN / CASH OUT
  cashInCashOutSummary: '/owners/cash-in-cash-out/summary',
  cashInCashOutAgencyDetail: (agencyId: string) =>
    `/owners/cash-in-cash-out/agencies/${agencyId}/detail`,
  cashInCashOutDriverDetail: (driverId: string) =>
    `/owners/cash-in-cash-out/drivers/${driverId}/detail`,
  agencyProfitPayoutPayments: (agencyId: string) =>
    `/owners/agencies/${agencyId}/agency-profit-payout-payments`,
  cashInCashOutAgencyAdjustments: (agencyId: string) =>
    `/owners/cash-in-cash-out/agencies/${agencyId}/adjustments`,
  cashInCashOutDriverAdjustments: (driverId: string) =>
    `/owners/cash-in-cash-out/drivers/${driverId}/adjustments`,

  // BULK ENTRY
  bulkEntryTrips: '/owners/bulk-entry/trips',
  bulkEntrySync: '/owners/bulk-entry/sync',
  bulkEntryTransfer: '/owners/bulk-entry/transfer',
  bulkEntryTripById: (id: string) => `/owners/bulk-entry/trips/${id}`,

  // GUEST BULK (owner)
  guestBulkInvites: '/owners/guest-bulk/invites',
  guestBulkInviteForAgency: '/owners/guest-bulk/invites/for-agency',
  guestBulkInviteById: (id: string) => `/owners/guest-bulk/invites/${id}`,
  guestBulkInviteRevoke: (id: string) =>
    `/owners/guest-bulk/invites/${id}/revoke`,
  guestBulkInviteUnrevoke: (id: string) =>
    `/owners/guest-bulk/invites/${id}/unrevoke`,
  guestBulkInviteRotateToken: (id: string) =>
    `/owners/guest-bulk/invites/${id}/rotate-token`,
  guestBulkInviteUsers: (id: string) =>
    `/owners/guest-bulk/invites/${id}/users`,
  guestBulkInviteUserBlock: (id: string, userId: string) =>
    `/owners/guest-bulk/invites/${id}/users/${userId}/block`,
  guestBulkInviteUserUnblock: (id: string, userId: string) =>
    `/owners/guest-bulk/invites/${id}/users/${userId}/unblock`,
  guestBulkSubmissions: '/owners/guest-bulk/submissions',
  guestBulkSubmissionAccept: (id: string) =>
    `/owners/guest-bulk/submissions/${id}/accept`,
  guestBulkSubmissionReject: (id: string) =>
    `/owners/guest-bulk/submissions/${id}/reject`,

  // GUEST BULK (public token)
  guestBulkByToken: (token: string) => `/guest/bulk/${token}`,
  guestBulkJoin: (token: string) => `/guest/bulk/${token}/join`,
  guestBulkCreateAgency: (token: string) => `/guest/bulk/${token}/agencies`,
  guestBulkSync: (token: string) => `/guest/bulk/${token}/sync`,
  guestBulkApprove: (token: string) => `/guest/bulk/${token}/approve`,
  guestBulkSubmit: (token: string) => `/guest/bulk/${token}/submit`,

  // NORMAL ENTRY
  normalEntry: '/owners/normal-entry',
  normalEntryTrips: '/owners/normal-entry/trips',
  normalEntryTripById: (id: string) => `/owners/normal-entry/trips/${id}`,
  normalEntrySync: '/owners/normal-entry/sync',

  // REMINDERS
  reminders: '/owners/reminders',
  reminderById: (id: string) => `/owners/reminders/${id}`,
  completeReminder: (id: string) => `/owners/reminders/${id}/complete`,

  // EXPENSES (Personal)
  expenses: '/owners/expenses',
  expenseById: (id: string) => `/owners/expenses/${id}`,
  expenseCategories: '/owners/expenses/categories',

  // EXPENSES (Trip)
  tripsWithExpenses: '/owners/trips/expenses',
  tripExpenses: (tripId: string) => `/owners/trips/${tripId}/expenses`,
  tripExpenseById: (tripId: string, expenseId: string) => `/owners/trips/${tripId}/expenses/${expenseId}`,

  // PARTIES (Single-Account Khata)
  parties: '/owners/parties',
  partyLedger: (partyId: string) => `/owners/parties/${partyId}/ledger`,
  partyPayments: (partyId: string) => `/owners/parties/${partyId}/payments`,
  partyLink: '/owners/parties/link',
  partyDuplicates: '/owners/parties/duplicates',

  // ACCOUNTS (owner cash book)
  accountsOptions: '/owners/accounts/options',
  accountsStatement: '/owners/accounts/statement',
  accountsConfig: '/owners/accounts/config',
  accountsExport: '/owners/accounts/export',
  accountsReport: '/owners/accounts/report',
  accountsBalanceCheck: '/owners/accounts/balance-check',
  accountsEntries: '/owners/accounts/entries',
  accountsEntryById: (id: string) => `/owners/accounts/entries/${id}`,
};
