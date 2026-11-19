export interface AttendanceRecordLike {
  attendanceDate: Date | string;
  status: string;
  leaveClassification?: string | null;
}

export interface DriverAttendanceAggregation {
  calendarDaysInMonth: number;
  recordedDays: number;
  presentDays: number;
  absentDays: number;
  halfDays: number;
  restDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  unclassifiedLeaveDays: number;
  payableDays: number;
  lopDays: number;
  warnings: string[];
}

/**
 * Attendance-to-Payable-Days Aggregator.
 * Follows the approved operational rules:
 * - PRESENT = 1 payable day, 0 LOP.
 * - ABSENT = 0 payable days, 1 LOP.
 * - HALF_DAY = 0.5 payable day, 0.5 LOP.
 * - REST_DAY = 1 payable day, 0 LOP (authorized weekly rest).
 * - Approved PAID_LEAVE = 1 payable day, 0 LOP.
 * - Approved UNPAID_LEAVE = 0 payable days, 1 LOP.
 * - Unclassified ON_LEAVE = 0 payable days, 1 LOP with warning requiring explicit classification.
 */
export class DriverAttendanceAggregator {
  public static aggregate(
    month: string, // YYYY-MM
    records: AttendanceRecordLike[],
    salaryDivisorMethod: 'Fixed 30 Days' | 'Calendar Days' | 'Working Days' = 'Fixed 30 Days'
  ): DriverAttendanceAggregation {
    const [yearStr, monthStr] = month.split('-');
    const year = parseInt(yearStr, 10);
    const m = parseInt(monthStr, 10);
    const calendarDays = new Date(year, m, 0).getDate();

    let presentDays = 0;
    let absentDays = 0;
    let halfDays = 0;
    let restDays = 0;
    let paidLeaveDays = 0;
    let unpaidLeaveDays = 0;
    let unclassifiedLeaveDays = 0;
    const warnings: string[] = [];

    // Dedup by date string YYYY-MM-DD
    const recordsByDate = new Map<string, AttendanceRecordLike>();
    for (const r of records) {
      const dateStr = typeof r.attendanceDate === 'string'
        ? r.attendanceDate.split('T')[0]
        : r.attendanceDate.toISOString().split('T')[0];
      recordsByDate.set(dateStr, r);
    }

    for (const [, r] of recordsByDate) {
      const status = r.status.toLowerCase();
      if (status === 'present') {
        presentDays += 1;
      } else if (status === 'absent') {
        absentDays += 1;
      } else if (status === 'half_day') {
        halfDays += 1;
      } else if (status === 'rest_day') {
        restDays += 1;
      } else if (status === 'on_leave') {
        const leaveClass = (r.leaveClassification || '').toUpperCase();
        if (leaveClass === 'PAID_LEAVE') {
          paidLeaveDays += 1;
        } else if (leaveClass === 'UNPAID_LEAVE') {
          unpaidLeaveDays += 1;
        } else {
          unclassifiedLeaveDays += 1;
          warnings.push(`Unclassified leave on ${typeof r.attendanceDate === 'string' ? r.attendanceDate : r.attendanceDate.toISOString().split('T')[0]}: requires approval as PAID_LEAVE or UNPAID_LEAVE.`);
        }
      }
    }

    const recordedDays = recordsByDate.size;
    // Unrecorded days in the month are treated as unrecorded / absent if month is elapsed
    const unrecordedDays = Math.max(0, calendarDays - recordedDays);
    if (unrecordedDays > 0) {
      warnings.push(`${unrecordedDays} day(s) in ${month} have no recorded attendance.`);
    }

    // Direct payable days from attendance
    const payableDays = presentDays + (halfDays * 0.5) + restDays + paidLeaveDays;
    
    // LOP is explicit absences + unpaid leave + unclassified leave + (halfDays * 0.5)
    // plus any unrecorded days if evaluating full month
    const explicitLop = absentDays + (halfDays * 0.5) + unpaidLeaveDays + unclassifiedLeaveDays + unrecordedDays;

    return {
      calendarDaysInMonth: calendarDays,
      recordedDays,
      presentDays,
      absentDays,
      halfDays,
      restDays,
      paidLeaveDays,
      unpaidLeaveDays,
      unclassifiedLeaveDays,
      payableDays: Number(payableDays.toFixed(2)),
      lopDays: Number(explicitLop.toFixed(2)),
      warnings,
    };
  }
}
