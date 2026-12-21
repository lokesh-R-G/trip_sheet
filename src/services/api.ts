/**
 * Centralized API Client for Trip Sheet Management System
 * Connects frontend views to backend REST endpoints at /api/v1
 */

const API_BASE = '/api/v1';

let onUnauthorizedHandler: (() => void) | null = null;

export function setOnUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorizedHandler = handler;
}

function getCsrfTokenFromCookie(): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith('ts_csrf='));
  if (!match) return null;
  try {
    return decodeURIComponent(match.slice('ts_csrf='.length));
  } catch {
    return match.slice('ts_csrf='.length);
  }
}

export class ApiError extends Error {
  public statusCode: number;
  public code?: string;
  public details?: any[];

  constructor(message: string, statusCode: number, code?: string, details?: any[]) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const url = endpoint.startsWith('http') ? endpoint : `${API_BASE}${endpoint}`;
  const headers = new Headers(options.headers || {});

  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }

  const method = (options.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    const csrf = getCsrfTokenFromCookie();
    if (csrf && !headers.has('x-csrf-token')) {
      headers.set('x-csrf-token', csrf);
    }
  }

  // Supply default actor header for legacy operational endpoints until Phase 7 cutover
  if (!endpoint.startsWith('/auth') && !endpoint.startsWith('/users') && !headers.has('x-actor-id')) {
    headers.set('x-actor-id', 'OperationsOfficer');
  }

  const response = await fetch(url, {
    ...options,
    credentials: 'include',
    headers,
  });

  const text = await response.text();
  let json: any = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }

  if (!response.ok) {
    if (response.status === 401 && !endpoint.startsWith('/auth/login') && onUnauthorizedHandler) {
      onUnauthorizedHandler();
    }
    const errorMsg = json?.error?.message || json?.message || `Request failed with HTTP ${response.status}`;
    const errorCode = json?.error?.code || json?.code;
    const errorDetails = json?.error?.details || json?.details;
    throw new ApiError(errorMsg, response.status, errorCode, errorDetails);
  }

  // Backend standard response format is { success: true, data: ..., meta?: ... }
  return json?.data !== undefined ? json.data : json;
}

// ==========================================
// 10. DRIVER ATTENDANCE API
// ==========================================
export const attendanceApi = {
  list: async (params?: {
    driverId?: string;
    date?: string;
    startDate?: string;
    endDate?: string;
    status?: string;
    source?: string;
    page?: number;
    limit?: number;
  }) => {
    const q = new URLSearchParams();
    if (params?.driverId) q.append('driverId', params.driverId);
    if (params?.date) q.append('date', params.date);
    if (params?.startDate) q.append('startDate', params.startDate);
    if (params?.endDate) q.append('endDate', params.endDate);
    if (params?.status) q.append('status', params.status);
    if (params?.source) q.append('source', params.source);
    if (params?.page) q.append('page', String(params.page));
    if (params?.limit) q.append('limit', String(params.limit || 50));
    return request<any[]>(`/attendances?${q.toString()}`);
  },
  getById: async (id: string) => {
    return request<any>(`/attendances/${id}`);
  },
  mark: async (data: {
    driverId: string;
    attendanceDate: string;
    status: string;
    checkInTime?: string | null;
    checkOutTime?: string | null;
    source?: string;
    remarks?: string | null;
    approvedBy?: string | null;
  }) => {
    return request<any>('/attendances', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  bulkMark: async (data: {
    attendanceDate: string;
    records: Array<{
      driverId: string;
      status: string;
      checkInTime?: string | null;
      checkOutTime?: string | null;
      source?: string;
      remarks?: string | null;
      approvedBy?: string | null;
    }>;
  }) => {
    return request<{ recorded: any[]; skipped: any[] }>('/attendances/bulk', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  update: async (
    id: string,
    updates: {
      status?: string;
      checkInTime?: string | null;
      checkOutTime?: string | null;
      remarks?: string | null;
      approvedBy?: string | null;
      reason: string;
    }
  ) => {
    return request<any>(`/attendances/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  },
  getMonthlySummary: async (month: string, driverId?: string) => {
    const q = new URLSearchParams({ month });
    if (driverId) q.append('driverId', driverId);
    return request<any>(`/attendances/summary/monthly?${q.toString()}`);
  },
  getAuditHistory: async (id: string) => {
    return request<any[]>(`/attendances/${id}/audit`);
  },
};

export const driverApi = {
  list: async (params?: { status?: string; search?: string; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.status) q.append('status', params.status);
    if (params?.search) q.append('search', params.search);
    if (params?.page) q.append('page', String(params.page));
    if (params?.limit) q.append('limit', String(params.limit || 50));
    return request<any[]>(`/drivers?${q.toString()}`);
  },
  getById: async (id: string) => {
    return request<any>(`/drivers/${id}`);
  },
  create: async (data: any) => {
    return request<any>('/drivers', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  update: async (id: string, updates: any) => {
    return request<any>(`/drivers/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  },
  changeStatus: async (id: string, status: string, reason?: string) => {
    return request<any>(`/drivers/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, reason }),
    });
  },
};

// ==========================================
// 2. VEHICLE API
// ==========================================
export const vehicleApi = {
  list: async (params?: { status?: string; search?: string }) => {
    const q = new URLSearchParams();
    if (params?.status) q.append('status', params.status);
    if (params?.search) q.append('search', params.search);
    return request<any[]>(`/vehicles?${q.toString()}`);
  },
  getById: async (id: string) => {
    return request<any>(`/vehicles/${id}`);
  },
  getLatestOdometer: async (id: string) => {
    return request<{
      vehicleId: string;
      externalVehicleId: string;
      registrationNumber: string;
      latestAuthoritativeOdometer: number;
      effectiveDate: string;
      source: string;
      isBaselineAvailable: boolean;
    }>(`/vehicles/${id}/latest-odometer`);
  },
};

// ==========================================
// 3. TRIP API
// ==========================================
export const tripApi = {
  list: async (params?: { status?: string; driverId?: string; vehicleId?: string; search?: string; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.status) q.append('status', params.status);
    if (params?.driverId) q.append('driverId', params.driverId);
    if (params?.vehicleId) q.append('vehicleId', params.vehicleId);
    if (params?.search) q.append('search', params.search);
    if (params?.page) q.append('page', String(params.page));
    if (params?.limit) q.append('limit', String(params.limit || 50));
    return request<any[]>(`/trips?${q.toString()}`);
  },
  getById: async (id: string) => {
    return request<any>(`/trips/${id}`);
  },
  create: async (data: any) => {
    return request<any>('/trips', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  update: async (id: string, updates: any) => {
    return request<any>(`/trips/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  },
  transition: async (id: string, targetStatus: string, expectedVersion: number, reason?: string) => {
    return request<any>(`/trips/${id}/transition`, {
      method: 'POST',
      body: JSON.stringify({ targetStatus, expectedVersion, reason }),
    });
  },
  addRouteSegment: async (tripId: string, segment: any) => {
    return request<any>(`/trips/${tripId}/segments`, {
      method: 'POST',
      body: JSON.stringify(segment),
    });
  },
  updateRouteSegment: async (tripId: string, segmentId: string, updates: any) => {
    return request<any>(`/trips/${tripId}/segments/${segmentId}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  },
  deleteRouteSegment: async (tripId: string, segmentId: string) => {
    return request<any>(`/trips/${tripId}/segments/${segmentId}`, {
      method: 'DELETE',
    });
  },
  saveFuelRecord: async (
    tripId: string,
    data: {
      openingFuelQuantity?: number | null;
      closingFuelQuantity?: number | null;
      manuallyReportedLitres?: number | null;
      measurementMethod?: 'calculated_balance' | 'manual_slip' | 'fuel_sensor';
    }
  ) => {
    return request<any>(`/trips/${tripId}/fuel`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  addFuelAddition: async (
    tripId: string,
    data: {
      fuelTopUpId?: string | null;
      litres: number;
      source?: string;
      receiptReference?: string | null;
      additionDateTime: string;
      verified?: boolean;
      notes?: string | null;
    }
  ) => {
    return request<any>(`/trips/${tripId}/fuel/additions`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
};

// ==========================================
// 4. ADVANCES API
// ==========================================
export const advanceApi = {
  list: async (params?: { driverId?: string; tripId?: string; transactionType?: string; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.driverId) q.append('driverId', params.driverId);
    if (params?.tripId) q.append('tripId', params.tripId);
    if (params?.transactionType) q.append('transactionType', params.transactionType);
    if (params?.page) q.append('page', String(params.page));
    if (params?.limit) q.append('limit', String(params.limit || 50));
    return request<any[]>(`/advances?${q.toString()}`);
  },
  getDriverSummary: async (driverId: string) => {
    return request<any>(`/advances/driver/${driverId}/summary`);
  },
  getDriverLedger: async (
    driverId: string,
    params?: {
      startDate?: string;
      endDate?: string;
      tripId?: string;
      transactionType?: string;
      page?: number;
      limit?: number;
    }
  ) => {
    const q = new URLSearchParams();
    if (params?.startDate) q.append('startDate', params.startDate);
    if (params?.endDate) q.append('endDate', params.endDate);
    if (params?.tripId) q.append('tripId', params.tripId);
    if (params?.transactionType) q.append('transactionType', params.transactionType);
    if (params?.page) q.append('page', String(params.page));
    if (params?.limit) q.append('limit', String(params.limit || 50));
    return request<any>(`/advances/driver/${driverId}/ledger?${q.toString()}`);
  },
  create: async (data: any) => {
    return request<any>('/advances', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  allocateToTrip: async (tripId: string, amount: number | string) => {
    return request<any>(`/advances/trips/${tripId}/allocate`, {
      method: 'POST',
      body: JSON.stringify({ amount }),
    });
  },
  releaseAllocation: async (allocationId: string, reason: string) => {
    return request<any>(`/advances/allocations/${allocationId}/release`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },
};

// ==========================================
// 5. EXPENSES API
// ==========================================
export const expenseApi = {
  list: async (params?: { tripId?: string; category?: string; approvalStatus?: string; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.tripId) q.append('tripId', params.tripId);
    if (params?.category) q.append('category', params.category);
    if (params?.approvalStatus) q.append('approvalStatus', params.approvalStatus);
    if (params?.page) q.append('page', String(params.page));
    if (params?.limit) q.append('limit', String(params.limit || 100));
    return request<any[]>(`/expenses?${q.toString()}`);
  },
  submit: async (data: any) => {
    return request<any>('/expenses', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  review: async (id: string, reviewInput: { action: 'approve' | 'reject' | 'adjust' | 'return_for_correction'; approvedAmount?: number; adjustedAmount?: number; comments?: string; rejectionReason?: string }) => {
    return request<any>(`/expenses/${id}/review`, {
      method: 'POST',
      body: JSON.stringify(reviewInput),
    });
  },
};

// ==========================================
// 6. SETTLEMENT API
// ==========================================
export const settlementApi = {
  getCalculation: async (tripId: string) => {
    return request<any>(`/settlements/trip/${tripId}`);
  },
  finalize: async (tripId: string, input?: { expectedVersion?: number; settledDate?: string; notes?: string }) => {
    return request<any>(`/settlements/trip/${tripId}/finalize`, {
      method: 'POST',
      body: JSON.stringify(input || {}),
    });
  },
  reopen: async (tripId: string, reason: string) => {
    return request<any>(`/settlements/trip/${tripId}/reopen`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },
  recordCashReturn: async (tripId: string, data: { amount: number | string; referenceNumber: string; transactionDate: string; paymentMethod?: string; notes?: string }) => {
    return request<any>(`/settlements/trip/${tripId}/return`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
};

// ==========================================
// 7. FUEL & BENCHMARKS API
// ==========================================
export const fuelApi = {
  listTopUps: async (params?: { vehicleId?: string; driverId?: string }) => {
    const q = new URLSearchParams();
    if (params?.vehicleId) q.append('vehicleId', params.vehicleId);
    if (params?.driverId) q.append('driverId', params.driverId);
    return request<any[]>(`/fuel-topups?${q.toString()}`);
  },
  createTopUp: async (data: any) => {
    return request<any>('/fuel-topups', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  listBenchmarks: async () => {
    return request<any[]>('/benchmarks');
  },
  createBenchmark: async (data: any) => {
    return request<any>('/benchmarks', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  listDeductions: async () => {
    return request<any[]>('/fuel-deductions');
  },
  proposeDeduction: async (tripId: string) => {
    return request<any>('/fuel-deductions/propose', {
      method: 'POST',
      body: JSON.stringify({ tripId }),
    });
  },
  reviewDeduction: async (id: string, action: 'approve' | 'reject' | 'adjust', data?: any) => {
    return request<any>(`/fuel-deductions/${id}/review`, {
      method: 'POST',
      body: JSON.stringify({ action, ...data }),
    });
  },
};

// ==========================================
// 8. SALARY STRUCTURES API
// ==========================================
export const salaryStructureApi = {
  list: async () => {
    return request<any[]>('/salary-structures');
  },
  getById: async (id: string) => {
    return request<any>(`/salary-structures/${id}`);
  },
  create: async (data: any) => {
    return request<any>('/salary-structures', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  assign: async (data: { driverId: string; salaryStructureId: string; effectiveFrom: string; effectiveTo?: string | null }) => {
    return request<any>('/salary-structures/assign', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
};

// ==========================================
// 9. PAYROLL API
// ==========================================
export const payrollApi = {
  list: async () => {
    return request<any[]>('/payroll');
  },
  getByMonth: async (month: string) => {
    return request<any>(`/payroll/month/${month}`);
  },
  generate: async (month: string, options?: { calculationMethod?: string; roundOffMethod?: string; pfCeilingAmount?: number }) => {
    return request<any>('/payroll/generate', {
      method: 'POST',
      body: JSON.stringify({ month, ...options }),
    });
  },
  approveRecord: async (recordId: string, notes?: string) => {
    return request<any>(`/payroll/records/${recordId}/approve`, {
      method: 'POST',
      body: JSON.stringify({ notes }),
    });
  },
  finalize: async (id: string) => {
    return request<any>(`/payroll/${id}/finalize`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },
};

// ==========================================
// 10. INTEGRATION JOBS API
// ==========================================
export const integrationJobApi = {
  list: async () => {
    return request<any[]>('/integration-jobs');
  },
  retry: async (id: string) => {
    return request<any>(`/integration-jobs/${id}/retry`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },
};

// ==========================================
// 11. AUDIT LOGS API
// ==========================================
export const auditApi = {
  list: async (params?: { entityType?: string; entityId?: string; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.entityType) q.append('entityType', params.entityType);
    if (params?.entityId) q.append('entityId', params.entityId);
    if (params?.limit) q.append('limit', String(params.limit || 50));
    return request<any[]>(`/audit-logs?${q.toString()}`);
  },
};

// ==========================================
// 12. USERS (IAM PHASE 1) API
// ==========================================
async function requestWithMeta<T>(endpoint: string, options: RequestInit = {}): Promise<{ data: T; meta?: { total: number; page: number; limit: number } }> {
  const url = `${API_BASE}${endpoint}`;
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  const method = (options.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    const csrf = getCsrfTokenFromCookie();
    if (csrf && !headers.has('x-csrf-token')) {
      headers.set('x-csrf-token', csrf);
    }
  }
  const response = await fetch(url, { ...options, credentials: 'include', headers });
  const text = await response.text();
  let json: any = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }
  if (!response.ok) {
    if (response.status === 401 && onUnauthorizedHandler) {
      onUnauthorizedHandler();
    }
    throw new ApiError(
      json?.error?.message || json?.message || `Request failed with HTTP ${response.status}`,
      response.status,
      json?.error?.code || json?.code,
      json?.error?.details || json?.details
    );
  }
  return { data: json?.data, meta: json?.meta };
}

// ==========================================
// 13. AUTHENTICATION API (PHASE 2)
// ==========================================
export interface AuthApiResponse {
  user: {
    id: string;
    userCode: string;
    fullName: string;
    email: string;
    driverId: string | null;
    isBootstrapAdmin: boolean;
  };
  mustChangePassword: boolean;
  session: {
    expiresAt: string;
    absoluteExpiresAt: string;
  };
  sessionWarningMinutes?: number;
}

export const authApi = {
  login: async (userCode: string, password: string) => {
    return request<AuthApiResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ userCode, password }),
    });
  },
  me: async () => {
    return request<AuthApiResponse>('/auth/me');
  },
  permissions: async () => {
    return request<{
      userId: string;
      userCode: string;
      driverId: string | null;
      authVersion: number;
      isBootstrapAdmin: boolean;
      roles: Array<{ id: string; code: string; displayName: string; isSystemProtected: boolean }>;
      permissions: Record<string, string[]>;
      assignedDriverIds: string[];
      assignedVehicleIds: string[];
    }>('/auth/permissions');
  },
  changePassword: async (data: {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
  }) => {
    return request<AuthApiResponse>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  logout: async () => {
    return request<{ loggedOut: boolean }>('/auth/logout', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },
  requestActivation: async (userCode: string) => {
    return request<{ accepted: boolean; message: string }>('/auth/activation/request', {
      method: 'POST',
      body: JSON.stringify({ userCode }),
    });
  },
  completeActivation: async (data: {
    userCode: string;
    otp: string;
    newPassword: string;
    confirmPassword: string;
  }) => {
    return request<{ activated: boolean; userCode: string }>('/auth/activation/complete', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  forgotPassword: async (userCode: string) => {
    return request<{ accepted: boolean; message: string }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ userCode }),
    });
  },
  completePasswordReset: async (data: {
    userCode: string;
    otp: string;
    newPassword: string;
    confirmPassword: string;
  }) => {
    return request<{ reset: boolean; userCode: string }>('/auth/reset-password/complete', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  touchActivity: async () => {
    return request<{ session: { expiresAt: string; absoluteExpiresAt: string; lastActivityAt: string } }>(
      '/auth/activity',
      { method: 'POST', body: JSON.stringify({}) }
    );
  },
  listSessions: async () => {
    return request<any[]>('/auth/sessions');
  },
  revokeSession: async (sessionId: string) => {
    return request<{ revoked: boolean; currentSessionRevoked: boolean }>(
      `/auth/sessions/${sessionId}`,
      { method: 'DELETE' }
    );
  },
  revokeOtherSessions: async () => {
    return request<{ revokedCount: number }>('/auth/sessions/revoke-others', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },
};

// ==========================================
// 14. SECURITY SETTINGS & ADMIN SESSIONS API (PHASE 4)
// ==========================================
export const securitySettingsApi = {
  get: async () => request<any>('/security-settings'),
  update: async (payload: Record<string, unknown>) =>
    request<any>('/security-settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  emailReadiness: async () => request<any>('/security-settings/email-readiness'),
  verifySmtp: async () =>
    request<{ verified: boolean; code: string; checkedAt: string; missingKeys?: string[] }>(
      '/security-settings/verify-smtp',
      { method: 'POST', body: JSON.stringify({}) }
    ),
};

export const adminSessionsApi = {
  list: async (params?: { page?: number; limit?: number; search?: string; state?: string }) => {
    const q = new URLSearchParams();
    if (params?.page) q.append('page', String(params.page));
    if (params?.limit) q.append('limit', String(params.limit));
    if (params?.search) q.append('search', params.search);
    if (params?.state) q.append('state', params.state);
    const qs = q.toString();
    return requestWithMeta<any[]>(`/admin/sessions${qs ? `?${qs}` : ''}`);
  },
  revoke: async (sessionId: string, reason: string) =>
    request<{ revoked: boolean }>(`/admin/sessions/${sessionId}/revoke`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  revokeAllForUser: async (userId: string, reason: string) =>
    request<{ revokedCount: number }>(`/admin/users/${userId}/sessions/revoke-all`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
};

export const usersApi = {
  list: async (params?: { page?: number; limit?: number; search?: string; status?: string }) => {
    const q = new URLSearchParams();
    if (params?.page) q.append('page', String(params.page));
    if (params?.limit) q.append('limit', String(params.limit));
    if (params?.search) q.append('search', params.search);
    if (params?.status) q.append('status', params.status);
    const qs = q.toString();
    return requestWithMeta<any[]>(`/users${qs ? `?${qs}` : ''}`);
  },
  getById: async (id: string) => {
    return request<any>(`/users/${id}`);
  },
  create: async (data: {
    userCode: string;
    fullName: string;
    email: string;
    phone?: string | null;
    driverId?: string | null;
  }) => {
    return request<any>('/users', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  update: async (
    id: string,
    data: {
      fullName?: string;
      email?: string;
      phone?: string | null;
      driverId?: string | null;
    }
  ) => {
    return request<any>(`/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },
  changeStatus: async (id: string, data: { status: string; reason?: string }) => {
    return request<any>(`/users/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },
  resendActivation: async (id: string) => {
    return request<any>(`/users/${id}/resend-activation`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },
  getRoles: async (id: string) => {
    return request<{ activeRoles: any[]; history: any[] }>(`/users/${id}/roles`);
  },
  updateRoles: async (id: string, data: { roleIds: string[]; reason: string }) => {
    return request<{ activeRoles: any[]; history: any[] }>(`/users/${id}/roles`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },
  getResourceScopes: async (id: string) => {
    return request<{
      activeAssignments: Array<{
        id: string;
        scopeCode: string;
        resourceType: 'driver' | 'vehicle';
        resourceId: string;
        assignedAt: string;
        reason: string | null;
      }>;
      history: any[];
    }>(`/users/${id}/resource-scopes`);
  },
  updateResourceScopes: async (
    id: string,
    data: {
      assignments: Array<{ resourceType: 'driver' | 'vehicle'; resourceId: string }>;
      reason: string;
    }
  ) => {
    return request<any>(`/users/${id}/resource-scopes`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },
  getEffectivePermissions: async (id: string) => {
    return request<any>(`/users/${id}/effective-permissions`);
  },
};

export const rolesApi = {
  list: async (params?: { page?: number; limit?: number; search?: string; status?: string }) => {
    const q = new URLSearchParams();
    if (params?.page) q.append('page', String(params.page));
    if (params?.limit) q.append('limit', String(params.limit));
    if (params?.search) q.append('search', params.search);
    if (params?.status) q.append('status', params.status);
    const qs = q.toString();
    return requestWithMeta<any[]>(`/roles${qs ? `?${qs}` : ''}`);
  },
  getById: async (id: string) => {
    return request<any>(`/roles/${id}`);
  },
  create: async (data: {
    code: string;
    name: string;
    description?: string | null;
    reason: string;
  }) => {
    return request<any>('/roles', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  update: async (
    id: string,
    data: { name?: string; description?: string | null; expectedVersion: number; reason: string }
  ) => {
    return request<any>(`/roles/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },
  archive: async (id: string, expectedVersion: number, reason: string) => {
    return request<any>(`/roles/${id}/archive`, {
      method: 'POST',
      body: JSON.stringify({ expectedVersion, reason }),
    });
  },
  restore: async (id: string, expectedVersion: number, reason: string) => {
    return request<any>(`/roles/${id}/restore`, {
      method: 'POST',
      body: JSON.stringify({ expectedVersion, reason }),
    });
  },
  getPermissions: async (id: string) => {
    return request<any>(`/roles/${id}/permissions`);
  },
  updatePermissions: async (
    id: string,
    data: {
      expectedVersion: number;
      reason: string;
      grants: Array<{ permissionCode: string; scopeCodes: string[] }>;
    }
  ) => {
    return request<any>(`/roles/${id}/permissions`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },
  getUsers: async (id: string) => {
    return request<any[]>(`/roles/${id}/users`);
  },
};

export const permissionsApi = {
  list: async () => {
    return request<any[]>('/permissions');
  },
};

export const accessScopesApi = {
  list: async () => {
    return request<any[]>('/access-scopes');
  },
};
