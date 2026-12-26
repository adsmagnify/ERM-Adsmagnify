import type { LeaveKind, LeaveRequest } from "@/lib/database.types";
import { addDays, todayIstDate } from "@/lib/time";
import { isOffDay } from "@/lib/workdays";

export const LEAVE_KINDS: LeaveKind[] = ["Casual", "Sick", "Comp Off"];

export const LEAVE_KIND_SHORT: Record<LeaveKind, string> = {
  Casual: "CL",
  Sick: "SL",
  "Comp Off": "CO",
};

export const LEAVE_KIND_COLORS: Record<
  LeaveKind,
  { fill: string; font: string; className: string }
> = {
  Casual: {
    fill: "FFE7F3EE",
    font: "FF1F7A5A",
    className: "bg-[#e7f3ee] text-[#1f7a5a]",
  },
  Sick: {
    fill: "FFF8ECE9",
    font: "FFB5432F",
    className: "bg-[#f8ece9] text-[#b5432f]",
  },
  "Comp Off": {
    fill: "FFECE8F3",
    font: "FF5B4A7A",
    className: "bg-[#ece8f3] text-[#5b4a7a]",
  },
};

export type LeaveTotals = Record<LeaveKind, number>;

export const EMPTY_LEAVE_TOTALS: LeaveTotals = {
  Casual: 0,
  Sick: 0,
  "Comp Off": 0,
};

export type LeaveBalanceRow = {
  kind: LeaveKind;
  short: string;
  total: number;
  used: number;
  pending: number;
  remaining: number;
};

export function leaveYear(isoDate = todayIstDate()) {
  return Number(isoDate.slice(0, 4));
}

/** Current leave month as YYYY-MM, in IST. */
export function leaveMonth(isoDate = todayIstDate()) {
  return isoDate.slice(0, 7);
}

/** Whole days or half days, from 0 to 365. */
export function parseLeaveCount(value: string) {
  if (!/^\d+(\.\d+)?$/.test(value)) return null;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || amount > 365) return null;
  if (Math.round(amount * 2) !== amount * 2) return null;
  return amount;
}

export function leaveTotalsFromProfile(profile?: {
  casual_total?: number | null;
  sick_total?: number | null;
  comp_off_total?: number | null;
} | null): LeaveTotals {
  return {
    Casual: Math.max(0, Number(profile?.casual_total ?? 0)),
    Sick: Math.max(0, Number(profile?.sick_total ?? 0)),
    "Comp Off": Math.max(0, Number(profile?.comp_off_total ?? 0)),
  };
}

/** Working days in a date range, skipping weekly offs and company holidays. */
export function workingDaysBetween(fromDate: string, toDate: string) {
  if (toDate < fromDate) return 0;

  let count = 0;
  let cursor = fromDate;
  while (cursor <= toDate) {
    if (!isOffDay(cursor)) count += 1;
    cursor = addDays(cursor, 1);
  }
  return count;
}

function daysInYear(fromDate: string, toDate: string, year: number) {
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;
  const start = fromDate < yearStart ? yearStart : fromDate;
  const end = toDate > yearEnd ? yearEnd : toDate;
  if (end < start) return 0;
  return workingDaysBetween(start, end);
}

export type LeaveAttendanceDay = {
  work_date: string;
  status: string | null;
  status_reason?: string | null;
  /** True = this day is not charged against leave. */
  exclude_from_leave?: boolean | null;
};

function isHalfDay(row: LeaveAttendanceDay) {
  return row.status === "Half day";
}

function chargedHalfDay(row: LeaveAttendanceDay) {
  return isHalfDay(row) && !row.exclude_from_leave;
}

export type LeaveUsageEntry = {
  id: string;
  kind: LeaveKind;
  label: string;
  detail: string;
  days: number;
  state: "Used" | "Pending";
  sortDate: string;
};

/** Half days before this month still count as 0.5 casual leave. */
export function countHalfDayLeave(
  attendance: LeaveAttendanceDay[],
  year = leaveYear(),
  month = leaveMonth()
) {
  const yearPrefix = `${year}-`;
  return (
    attendance.filter(
      (row) =>
        chargedHalfDay(row) &&
        row.work_date.startsWith(yearPrefix) &&
        !row.work_date.startsWith(month)
    ).length * 0.5
  );
}

/** This month's half days. Listed for the accountant and not deducted. */
export function halfDaysForReview<T extends LeaveAttendanceDay>(
  attendance: T[],
  month = leaveMonth()
) {
  return attendance
    .filter((row) => isHalfDay(row) && row.work_date.startsWith(month))
    .sort((a, b) => a.work_date.localeCompare(b.work_date));
}

/** Line items that make up used and pending leave for the year. */
export function leaveUsageEntries(
  leaves: LeaveRequest[],
  attendance: LeaveAttendanceDay[] = [],
  year = leaveYear(),
  month = leaveMonth()
): LeaveUsageEntry[] {
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;
  const entries: LeaveUsageEntry[] = [];

  for (const leave of leaves) {
    if (leave.status !== "Approved" && leave.status !== "Pending") continue;
    const days = daysInYear(leave.from_date, leave.to_date, year);
    if (days <= 0) continue;
    entries.push({
      id: `leave-${leave.id}`,
      kind: leave.kind,
      label:
        leave.from_date === leave.to_date
          ? leave.from_date
          : `${leave.from_date} – ${leave.to_date}`,
      detail: leave.reason?.trim() || `${leave.kind} leave`,
      days,
      state: leave.status === "Approved" ? "Used" : "Pending",
      sortDate: leave.from_date,
    });
  }

  for (const row of attendance) {
    if (!chargedHalfDay(row)) continue;
    if (row.work_date < yearStart || row.work_date > yearEnd) continue;
    if (row.work_date.startsWith(month)) continue;
    entries.push({
      id: `half-${row.work_date}`,
      kind: "Casual",
      label: row.work_date,
      detail: row.status_reason
        ? `Half day · ${row.status_reason}`
        : "Half day",
      days: 0.5,
      state: "Used",
      sortDate: row.work_date,
    });
  }

  return entries.sort((a, b) => {
    const byDate = b.sortDate.localeCompare(a.sortDate);
    if (byDate !== 0) return byDate;
    return a.state.localeCompare(b.state);
  });
}

export function leaveBalance(
  leaves: LeaveRequest[],
  totals: LeaveTotals = EMPTY_LEAVE_TOTALS,
  year = leaveYear(),
  halfDaysAsCasual = 0
): LeaveBalanceRow[] {
  return LEAVE_KINDS.map((kind) => {
    const forKind = leaves.filter((row) => row.kind === kind);
    const used =
      forKind
        .filter((row) => row.status === "Approved")
        .reduce(
          (sum, row) => sum + daysInYear(row.from_date, row.to_date, year),
          0
        ) + (kind === "Casual" ? halfDaysAsCasual : 0);
    const pending = forKind
      .filter((row) => row.status === "Pending")
      .reduce(
        (sum, row) => sum + daysInYear(row.from_date, row.to_date, year),
        0
      );
    const total = totals[kind] ?? 0;
    return {
      kind,
      short: LEAVE_KIND_SHORT[kind],
      total,
      used,
      pending,
      remaining: Math.max(0, total - used),
    };
  });
}

/** Leaves still available now, after approved leave and earlier half days. */
export function leaveRemaining(
  leaves: LeaveRequest[],
  totals: LeaveTotals = EMPTY_LEAVE_TOTALS,
  attendance: LeaveAttendanceDay[] = [],
  year = leaveYear(),
  month = leaveMonth()
): LeaveTotals {
  const rows = leaveBalance(
    leaves,
    totals,
    year,
    countHalfDayLeave(attendance, year, month)
  );
  return {
    Casual: rows.find((row) => row.kind === "Casual")?.remaining ?? 0,
    Sick: rows.find((row) => row.kind === "Sick")?.remaining ?? 0,
    "Comp Off": rows.find((row) => row.kind === "Comp Off")?.remaining ?? 0,
  };
}

/** Used leave this year, including earlier half days counted as casual leave. */
export function leaveUsed(
  leaves: LeaveRequest[],
  attendance: LeaveAttendanceDay[] = [],
  year = leaveYear(),
  month = leaveMonth()
): LeaveTotals {
  const rows = leaveBalance(
    leaves,
    EMPTY_LEAVE_TOTALS,
    year,
    countHalfDayLeave(attendance, year, month)
  );
  return {
    Casual: rows.find((row) => row.kind === "Casual")?.used ?? 0,
    Sick: rows.find((row) => row.kind === "Sick")?.used ?? 0,
    "Comp Off": rows.find((row) => row.kind === "Comp Off")?.used ?? 0,
  };
}
