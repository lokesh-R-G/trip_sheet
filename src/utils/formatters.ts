export function formatCurrency(amount: number = 0, currency: string = '₹'): string {
  const isNegative = amount < 0;
  const abs = Math.abs(amount);
  const formatted = new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 2,
    minimumFractionDigits: 0
  }).format(abs);

  return `${isNegative ? '-' : ''}${currency}${formatted}`;
}

export function formatKm(distance: number = 0): string {
  return `${new Intl.NumberFormat('en-IN').format(Math.round(distance))} km`;
}

export function formatLitres(litres: number = 0): string {
  return `${Number(litres.toFixed(1))} L`;
}

export function formatMileage(mileage?: number): string {
  if (mileage === undefined || mileage === null || isNaN(mileage) || mileage <= 0) {
    return '—';
  }
  return `${mileage.toFixed(2)} km/L`;
}

export function formatDate(dateString?: string): string {
  if (!dateString) return '—';
  try {
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return dateString;
    return d.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  } catch {
    return dateString;
  }
}

export function formatDateTime(dateTimeString?: string): string {
  if (!dateTimeString) return '—';
  try {
    const d = new Date(dateTimeString);
    if (isNaN(d.getTime())) return dateTimeString;
    return d.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  } catch {
    return dateTimeString;
  }
}

/**
 * Combines explicit YYYY-MM-DD and HH:mm operator inputs into a timezone-aware ISO-8601 string
 * preserving the operator's local date, time, and offset (e.g. 2026-12-16T10:30:00+05:30).
 * Returns null if either value is missing or invalid.
 */
export function combineLocalDateAndTimeToIso(dateStr: string, timeStr: string): string | null {
  const dMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateStr || '').trim());
  const tMatch = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec((timeStr || '').trim());
  if (!dMatch || !tMatch) return null;

  const year = Number(dMatch[1]);
  const month = Number(dMatch[2]);
  const day = Number(dMatch[3]);
  const hour = Number(tMatch[1]);
  const minute = Number(tMatch[2]);
  const second = tMatch[3] ? Number(tMatch[3]) : 0;

  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59) return null;

  const localDate = new Date(year, month - 1, day, hour, minute, second, 0);
  if (
    isNaN(localDate.getTime()) ||
    localDate.getFullYear() !== year ||
    localDate.getMonth() !== month - 1 ||
    localDate.getDate() !== day ||
    localDate.getHours() !== hour ||
    localDate.getMinutes() !== minute
  ) {
    return null;
  }

  const offsetMinutes = -localDate.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const absOffset = Math.abs(offsetMinutes);
  const offsetHours = String(Math.floor(absOffset / 60)).padStart(2, '0');
  const offsetMins = String(absOffset % 60).padStart(2, '0');

  const pad2 = (n: number) => String(n).padStart(2, '0');
  return `${year}-${pad2(month)}-${pad2(day)}T${pad2(hour)}:${pad2(minute)}:${pad2(second)}${sign}${offsetHours}:${offsetMins}`;
}

export function getStatusBadgeClasses(status?: string | null): string {
  if (!status) {
    return 'bg-gray-100 text-gray-700 border-gray-200';
  }
  switch (status.toString().trim().toLowerCase()) {
    case 'active':
    case 'verified':
    case 'completed':
    case 'approved':
    case 'connected':
    case 'synced':
    case 'settled':
    case 'eligible':
    case 'finalized':
    case 'valid':
    case 'paid':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';

    case 'in_progress':
    case 'processing':
    case 'provisional':
    case 'partially_settled':
    case 'pending_review':
    case 'under_review':
    case 'scheduled':
    case 'pending':
    case 'pending_verification':
    case 'last_sync':
    case 'idle':
      return 'bg-amber-50 text-amber-800 border-amber-200';

    case 'on_hold':
    case 'discrepancy_held':
    case 'discrepancy':
    case 'rejected':
    case 'failed':
    case 'sync_failed':
    case 'suspended':
    case 'in_maintenance':
    case 'cancelled':
    case 'unverified':
      return 'bg-rose-50 text-rose-800 border-rose-200';

    case 'draft':
    case 'inactive':
    case 'written_off':
    case 'decommissioned':
    case 'resigned':
    case 'unpaid':
    default:
      return 'bg-gray-100 text-gray-700 border-gray-200';
  }
}
