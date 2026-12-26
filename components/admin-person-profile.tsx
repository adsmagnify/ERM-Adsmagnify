import Link from "next/link";
import { AdminDayStatus } from "@/components/admin-day-status";
import { AdminLeaveBalanceForm } from "@/components/admin-leave-balance-form";
import { AdminLeaveStatus } from "@/components/admin-leave-status";
import {
  RemoteSwitch,
  RemoveEmployee,
  RoleSwitch,
} from "@/components/admin-team-actions";
import { LeaveBalanceTable } from "@/components/leave-balance-table";
import { StatusPill } from "@/components/status-pill";
import { TaskBoard } from "@/components/task-board";
import { dayDisplayStatus, leaveOnDate } from "@/lib/attendance-display";
import type {
  Attendance,
  DelayNotice,
  LeaveRequest,
  Profile,
  Task,
} from "@/lib/database.types";
import { LEAVE_KIND_COLORS, leaveTotalsFromProfile } from "@/lib/leave-balance";
import { personName } from "@/lib/person";
import {
  isDefaultSchedule,
  scheduleFromProfile,
  scheduleSummary,
} from "@/lib/schedule";
import {
  addDays,
  formatIstDate,
  formatIstDateRange,
  formatIstTime,
  formatWorkedHours,
} from "@/lib/time";

export function AdminPersonProfile({
  person,
  currentUserId,
  attendance,
  leaves,
  delays,
  tasks,
  today,
  monthStart,
}: {
  person: Profile;
  currentUserId: string;
  attendance: Attendance[];
  leaves: LeaveRequest[];
  delays: DelayNotice[];
  tasks: Task[];
  today: string;
  monthStart: string;
}) {
  const name = personName(person);
  const schedule = scheduleFromProfile(person);
  const isEmployee = person.role === "employee";
  const todayRow =
    attendance.find((row) => row.work_date === today) ?? null;
  const todayLeave = leaveOnDate(leaves, today);
  const todayDelay =
    delays.find((row) => row.work_date === today) ?? null;
  const todayDisplay = dayDisplayStatus(todayRow, schedule, today, todayLeave);
  const monthDays = datesFrom(monthStart, today);
  const monthAttendance = monthDays.map((date) => {
    const row = attendance.find((item) => item.work_date === date) ?? null;
    const leave = leaveOnDate(leaves, date);
    return {
      date,
      row,
      ...dayDisplayStatus(row, schedule, date, leave),
    };
  });
  const leaveRows = [...leaves].sort((a, b) => {
    const rank =
      (a.status === "Pending" ? 0 : a.status === "Approved" ? 1 : 2) -
      (b.status === "Pending" ? 0 : b.status === "Approved" ? 1 : 2);
    if (rank !== 0) return rank;
    return b.from_date.localeCompare(a.from_date);
  });

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-6 pb-20 pt-10 sm:px-10 lg:px-12">
      <section>
        <Link
          href="/admin/people"
          className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          ← People
        </Link>
        <h2 className="font-heading mt-4 text-3xl font-medium tracking-tight">
          {name}
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">{person.email}</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {person.role === "admin" ? "Admin" : "Employee"}
          {isEmployee
            ? ` · ${
                isDefaultSchedule(schedule)
                  ? "10:45 AM – 7:00 PM"
                  : scheduleSummary(schedule)
              }`
            : ""}
          {isEmployee
            ? person.remote_ok
              ? " · Work from home"
              : " · Office only"
            : ""}
        </p>
      </section>

      <section className="rounded-[20px] border border-border bg-white px-5 py-6 sm:px-6">
        <h3 className="font-heading text-lg font-medium">Account</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Role, clock access, and login for this person.
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <RoleSwitch
            userId={person.id}
            role={person.role}
            isSelf={person.id === currentUserId}
          />
          {isEmployee ? (
            <RemoteSwitch
              userId={person.id}
              remoteOk={Boolean(person.remote_ok)}
            />
          ) : null}
          {person.id !== currentUserId ? (
            <RemoveEmployee
              userId={person.id}
              name={name}
              redirectTo="/admin/people"
            />
          ) : null}
        </div>
      </section>

      {isEmployee ? (
        <>
          <section className="rounded-[20px] border border-border bg-white px-5 py-6 sm:px-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h3 className="font-heading text-lg font-medium">Today</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  {formatIstDate(today, { weekday: "long", month: "long" })}
                </p>
                {todayDelay ? (
                  <p className="mt-2 text-sm text-muted-foreground">
                    Delay · ETA {formatIstTime(todayDelay.eta)} · {todayDelay.reason}
                  </p>
                ) : null}
              </div>
              {todayRow?.clock_out &&
              (todayDisplay.status === "Full day" ||
                todayDisplay.status === "Half day") ? (
                <AdminDayStatus
                  attendanceId={todayRow.id}
                  status={todayDisplay.status}
                />
              ) : (
                <StatusPill
                  className="items-start sm:items-end"
                  status={todayDisplay.status}
                  reason={
                    todayDisplay.status === "Off" ||
                    todayDisplay.status === "Leave" ||
                    todayDisplay.status === "Holiday"
                      ? todayDisplay.reason
                      : todayDisplay.status === "Half day"
                        ? todayDisplay.reason
                        : undefined
                  }
                />
              )}
            </div>
            <div className="mt-6 grid grid-cols-3 gap-3">
              <TodayStat
                label="In"
                value={formatIstTime(todayRow?.clock_in ?? null)}
              />
              <TodayStat
                label="Out"
                value={formatIstTime(todayRow?.clock_out ?? null)}
              />
              <TodayStat
                label="Hours"
                value={
                  todayRow?.clock_in && todayRow.clock_out
                    ? formatWorkedHours(todayRow.clock_in, todayRow.clock_out)
                    : todayRow?.clock_in
                      ? `${formatWorkedHours(todayRow.clock_in, new Date().toISOString())} so far`
                      : "—"
                }
              />
            </div>
          </section>

          <LeaveBalanceTable
            leaves={leaves}
            attendance={attendance}
            totals={leaveTotalsFromProfile(person)}
            title={`${name} · leave`}
            description="Total, used, pending, and remaining. Half days before this month count as 0.5 casual leave. This month’s half days are not deducted."
          />

          <AdminLeaveBalanceForm
            person={person}
            leaves={leaves}
            attendance={attendance}
          />

          <section>
            <h3 className="font-heading text-xl font-medium">Leave requests</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Every casual, sick, and comp off request for this person.
            </p>
            {leaveRows.length === 0 ? (
              <p className="mt-5 rounded-[20px] border border-border bg-white px-6 py-10 text-sm text-muted-foreground">
                No leave requests yet.
              </p>
            ) : (
              <ul className="mt-5 flex flex-col gap-3">
                {leaveRows.map((row) => (
                  <li
                    key={row.id}
                    className="rounded-[20px] border border-border bg-white px-5 py-5 sm:px-6"
                  >
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <p className="font-heading text-lg font-medium">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-1 text-sm font-medium ${LEAVE_KIND_COLORS[row.kind].className}`}
                          >
                            {row.kind}
                          </span>
                        </p>
                        <p className="mt-2 text-sm text-muted-foreground">
                          {formatIstDateRange(row.from_date, row.to_date)}
                        </p>
                        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                          {row.reason}
                        </p>
                      </div>
                      <AdminLeaveStatus leaveId={row.id} status={row.status} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="overflow-hidden rounded-[20px] border border-border bg-white">
            <div className="px-5 py-6 sm:px-6">
              <h3 className="font-heading text-lg font-medium">
                Attendance this month
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                In, out, and status for each day so far.
              </p>
            </div>
            <ul className="lg:hidden">
              {monthAttendance
                .slice()
                .reverse()
                .map((day) => (
                  <li
                    key={day.date}
                    className="border-t border-border px-5 py-5"
                  >
                    <p className="font-medium">{formatIstDate(day.date)}</p>
                    <div className="mt-3 flex flex-col gap-2 text-sm">
                      <p>In {formatIstTime(day.row?.clock_in ?? null)}</p>
                      <p>Out {formatIstTime(day.row?.clock_out ?? null)}</p>
                      <p>
                        Hours{" "}
                        {day.row?.clock_in && day.row.clock_out
                          ? formatWorkedHours(day.row.clock_in, day.row.clock_out)
                          : "—"}
                      </p>
                      <StatusPill
                        className="items-start"
                        status={day.status}
                        reason={
                          day.status === "Half day" ||
                          day.status === "Leave" ||
                          day.status === "Off" ||
                          day.status === "Holiday"
                            ? day.reason
                            : undefined
                        }
                      />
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
                <col className="w-[13rem]" />
              </colgroup>
              <thead>
                <tr className="border-t border-border text-sm text-muted-foreground">
                  <th className="px-6 py-3 text-left font-normal">Date</th>
                  <th className="px-3 py-3 text-right font-normal">In</th>
                  <th className="px-3 py-3 text-right font-normal">Out</th>
                  <th className="px-3 py-3 text-right font-normal">Hours</th>
                  <th className="px-6 py-3 text-right font-normal">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {monthAttendance
                  .slice()
                  .reverse()
                  .map((day) => {
                    const reason =
                      day.status === "Off" ||
                      day.status === "Leave" ||
                      day.status === "Holiday" ||
                      day.status === "Half day"
                        ? day.reason
                        : null;
                    return (
                      <tr key={day.date}>
                        <td className="px-6 py-4 align-middle whitespace-nowrap">
                          {formatIstDate(day.date)}
                        </td>
                        <td className="px-3 py-4 text-right align-middle tabular-nums whitespace-nowrap">
                          {formatIstTime(day.row?.clock_in ?? null)}
                        </td>
                        <td className="px-3 py-4 text-right align-middle tabular-nums whitespace-nowrap">
                          {formatIstTime(day.row?.clock_out ?? null)}
                        </td>
                        <td className="px-3 py-4 text-right align-middle tabular-nums whitespace-nowrap">
                          {day.row?.clock_in && day.row.clock_out
                            ? formatWorkedHours(
                                day.row.clock_in,
                                day.row.clock_out
                              )
                            : "—"}
                        </td>
                        <td className="px-6 py-4 text-right align-middle">
                          <div className="flex flex-col items-end gap-1">
                            {day.row?.clock_out &&
                            (day.status === "Full day" ||
                              day.status === "Half day") ? (
                              <AdminDayStatus
                                attendanceId={day.row.id}
                                status={day.status}
                              />
                            ) : (
                              <StatusPill status={day.status} />
                            )}
                            {reason ? (
                              <p className="text-right text-sm text-muted-foreground">
                                {reason}
                              </p>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </section>

          <section>
            <h3 className="font-heading text-xl font-medium">Delay forms</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Late emails this person has sent.
            </p>
            {delays.length === 0 ? (
              <p className="mt-5 rounded-[20px] border border-border bg-white px-6 py-10 text-sm text-muted-foreground">
                No delay forms yet.
              </p>
            ) : (
              <ul className="mt-5 flex flex-col gap-3">
                {delays.map((row) => (
                  <li
                    key={row.id}
                    className="rounded-[20px] border border-border bg-white px-5 py-5 sm:px-6"
                  >
                    <p className="text-sm text-muted-foreground">
                      {formatIstDate(row.work_date)}
                      <span className="mx-2 text-border">·</span>
                      ETA {formatIstTime(row.eta)}
                    </p>
                    <p className="mt-3 text-sm font-medium">{row.reason}</p>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                      {row.message}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <h3 className="font-heading text-xl font-medium">Tasks</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              This person’s board.
            </p>
            <div className="mt-5">
              <TaskBoard tasks={tasks} />
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}

function TodayStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-muted px-4 py-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-base tabular-nums">{value}</p>
    </div>
  );
}

function datesFrom(from: string, to: string) {
  const dates: string[] = [];
  let cursor = from;
  while (cursor <= to) {
    dates.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return dates;
}
