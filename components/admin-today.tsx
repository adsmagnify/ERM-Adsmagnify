import Link from "next/link";
import { AdminDayStatus } from "@/components/admin-day-status";
import {
  AdminMonthCalendar,
  type DayPresence,
} from "@/components/admin-month-calendar";
import { ExportAttendanceButton } from "@/components/export-attendance-button";
import { SendDailyReportButton } from "@/components/send-daily-report-button";
import { PersonLink } from "@/components/person-link";
import { StatusPill } from "@/components/status-pill";
import { dayDisplayStatus, leaveOnDate } from "@/lib/attendance-display";
import type { Attendance, DelayNotice, LeaveRequest, Profile } from "@/lib/database.types";
import {
  formatIstDate,
  formatIstTime,
  formatWorkedHours,
  todayIstDate,
} from "@/lib/time";
import { isWeeklyOff, weeklyOffReason } from "@/lib/workdays";

type AdminTodayProps = {
  people: Profile[];
  attendance: Attendance[];
  delays?: DelayNotice[];
  leaves?: LeaveRequest[];
  workDate: string;
  presence: Record<string, DayPresence>;
};

const statusRank = {
  "In progress": 0,
  "Full day": 1,
  "Half day": 2,
  Leave: 3,
  "Not started": 4,
  Off: 5,
  Holiday: 6,
} as const;

function hoursLabel(row: Attendance | null, workDate: string) {
  if (!row?.clock_in) return "—";
  if (row.clock_out) {
    return formatWorkedHours(row.clock_in, row.clock_out);
  }
  if (workDate !== todayIstDate()) return "In progress";
  return `${formatWorkedHours(row.clock_in, new Date().toISOString())} so far`;
}

export function AdminToday({
  people,
  attendance,
  delays = [],
  leaves = [],
  workDate,
  presence,
}: AdminTodayProps) {
  const today = todayIstDate();
  const viewingToday = workDate === today;
  const employees = people.filter((person) => person.role === "employee");

  const rows = employees
    .map((person) => {
      const attendanceRow =
        attendance.find(
          (item) => item.user_id === person.id && item.work_date === workDate
        ) ?? null;
      const delay =
        delays.find(
          (item) => item.user_id === person.id && item.work_date === workDate
        ) ?? null;
      const leave = leaveOnDate(
        leaves.filter((item) => item.user_id === person.id),
        workDate
      );
      const display = dayDisplayStatus(attendanceRow, null, workDate, leave);
      return {
        person,
        attendance: attendanceRow,
        delay,
        leave,
        name: person.full_name?.trim() || person.email || "Employee",
        ...display,
      };
    })
    .sort((a, b) => {
      const rank = statusRank[a.status] - statusRank[b.status];
      if (rank !== 0) return rank;
      return a.name.localeCompare(b.name);
    });

  const offDay = isWeeklyOff(workDate);
  const holidayDay = rows.some((row) => row.status === "Holiday");
  const counts = {
    inOffice: rows.filter((row) => row.status === "In progress").length,
    notStarted: rows.filter((row) => row.status === "Not started").length,
    leave: rows.filter((row) => row.status === "Leave").length,
    off: rows.filter((row) => row.status === "Off").length,
    holiday: rows.filter((row) => row.status === "Holiday").length,
    fullDay: rows.filter((row) => row.status === "Full day").length,
    halfDay: rows.filter((row) => row.status === "Half day").length,
  };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-6 pb-20 pt-10 sm:px-10 lg:px-12">
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm text-muted-foreground">
            {formatIstDate(workDate, { weekday: "long", month: "long" })}
          </p>
          <h2 className="font-heading mt-1 text-xl font-medium">
            {viewingToday ? "Team today" : "Team"}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {holidayDay
              ? "Company holiday. Not marked absent."
              : offDay
                ? weeklyOffReason(workDate)
                : "Open any date for in and out times. After clock out you can switch Half day and Full day."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ExportAttendanceButton />
          <SendDailyReportButton workDate={workDate} />
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] xl:items-start">
        <AdminMonthCalendar workDate={workDate} presence={presence} />
        <section className="grid grid-cols-2 gap-3">
          <Stat
            label={viewingToday ? "In office" : "In progress"}
            value={counts.inOffice}
          />
          <Stat
            label={
              holidayDay
                ? "Holiday"
                : offDay
                  ? "Off"
                  : viewingToday
                    ? "Not in yet"
                    : "No clock-in"
            }
            value={
              holidayDay
                ? counts.holiday
                : offDay
                  ? counts.off
                  : counts.notStarted
            }
          />
          <Stat label="Full day" value={counts.fullDay} />
          <Stat label="Half day" value={counts.halfDay} tone="warn" />
          <Stat label="Leave" value={counts.leave} />
        </section>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-[20px] border border-border bg-white px-6 py-10 text-sm text-muted-foreground">
          No employees yet.{" "}
          <Link
            href="/admin/people"
            className="text-foreground underline-offset-4 hover:underline"
          >
            Create a login
          </Link>{" "}
          to see attendance here.
        </p>
      ) : (
        <section className="overflow-hidden rounded-[20px] border border-border bg-white">
          <ul className="lg:hidden">
            {rows.map((row, index) => (
              <li
                key={row.person.id}
                className={index === 0 ? "px-5 py-5" : "border-t border-border px-5 py-5"}
              >
                <PersonCell row={row} />
                <div className="mt-4 flex flex-col gap-3">
                  <TimeCell label="In" value={formatIstTime(row.attendance?.clock_in ?? null)} />
                  <TimeCell label="Out" value={formatIstTime(row.attendance?.clock_out ?? null)} />
                  <TimeCell label="Hours" value={hoursLabel(row.attendance, workDate)} />
                  <div className="flex items-center justify-between gap-4">
                    <p className="text-sm text-muted-foreground">Status</p>
                    <StatusCell row={row} />
                  </div>
                </div>
              </li>
            ))}
          </ul>

          <table className="hidden w-full table-fixed lg:table">
            <colgroup>
              <col />
              <col className="w-[7.5rem]" />
              <col className="w-[7.5rem]" />
              <col className="w-[7.5rem]" />
              <col className="w-[9.5rem]" />
            </colgroup>
            <thead>
              <tr className="border-b border-border text-sm text-muted-foreground">
                <th className="px-6 py-3 text-left font-normal">Name</th>
                <th className="px-3 py-3 text-right font-normal">In</th>
                <th className="px-3 py-3 text-right font-normal">Out</th>
                <th className="px-3 py-3 text-right font-normal">Hours</th>
                <th className="px-6 py-3 text-right font-normal">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((row) => (
                <tr key={row.person.id}>
                  <td className="px-6 py-5 align-middle">
                    <PersonCell row={row} />
                  </td>
                  <td className="px-3 py-5 text-right align-middle text-base tabular-nums">
                    {formatIstTime(row.attendance?.clock_in ?? null)}
                  </td>
                  <td className="px-3 py-5 text-right align-middle text-base tabular-nums">
                    {formatIstTime(row.attendance?.clock_out ?? null)}
                  </td>
                  <td className="px-3 py-5 text-right align-middle text-base tabular-nums">
                    {hoursLabel(row.attendance, workDate)}
                  </td>
                  <td className="px-6 py-5 text-right align-middle">
                    <div className="flex justify-end">
                      <StatusCell row={row} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}

type TeamRow = {
  person: Profile;
  attendance: Attendance | null;
  delay: DelayNotice | null;
  leave: LeaveRequest | null;
  name: string;
  status: "Not started" | "In progress" | "Full day" | "Half day" | "Off" | "Holiday" | "Leave";
  reason: string | null;
};

function PersonCell({ row }: { row: TeamRow }) {
  return (
    <div className="min-w-0">
      <p className="font-heading truncate text-lg font-medium">
        <PersonLink userId={row.person.id}>{row.name}</PersonLink>
      </p>
      <p className="mt-1 truncate text-sm text-muted-foreground">
        {row.person.email}
      </p>
      {row.delay ? (
        <p className="mt-1 text-sm text-muted-foreground">
          Delay · ETA {formatIstTime(row.delay.eta)}
        </p>
      ) : null}
      {row.status === "Half day" && row.reason ? (
        <p className="mt-1 text-sm text-[#b5432f]">{row.reason}</p>
      ) : null}
      {row.attendance?.status_overridden ? (
        <p className="mt-1 text-sm text-muted-foreground">Set by admin</p>
      ) : null}
      {row.attendance?.auto_clocked_out ? (
        <p className="mt-1 text-sm text-muted-foreground">Auto out · 9:00 PM</p>
      ) : null}
    </div>
  );
}

function StatusCell({ row }: { row: TeamRow }) {
  if (
    row.attendance?.clock_out &&
    (row.status === "Full day" || row.status === "Half day")
  ) {
    return (
      <AdminDayStatus attendanceId={row.attendance.id} status={row.status} />
    );
  }

  return (
    <StatusPill
      className="items-end"
      status={row.status}
      reason={
        row.status === "Off" || row.status === "Leave" ? row.reason : undefined
      }
    />
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: "warn";
}) {
  return (
    <div className="rounded-[20px] border border-border bg-white px-5 py-5">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p
        className={`font-heading mt-2 text-3xl font-medium tracking-tight ${
          tone === "warn" && value > 0 ? "text-[#b5432f]" : ""
        }`}
      >
        {value}
      </p>
    </div>
  );
}

function TimeCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 lg:block">
      <p className="text-sm text-muted-foreground lg:hidden">{label}</p>
      <p className="text-base tabular-nums text-foreground">{value}</p>
    </div>
  );
}
