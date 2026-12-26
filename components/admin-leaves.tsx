import { AdminLeaveStatus } from "@/components/admin-leave-status";
import { LeaveBalanceTable } from "@/components/leave-balance-table";
import { PersonLink } from "@/components/person-link";
import type { LeaveRequest, Profile } from "@/lib/database.types";
import { LEAVE_KIND_COLORS, leaveTotalsFromProfile, leaveYear } from "@/lib/leave-balance";
import { formatIstDateRange } from "@/lib/time";

const statusRank = {
  Pending: 0,
  Approved: 1,
  Rejected: 2,
} as const;

export function AdminLeaves({
  people,
  leaves,
  attendance = [],
}: {
  people: Profile[];
  leaves: LeaveRequest[];
  attendance?: {
    user_id: string;
    work_date: string;
    status: string | null;
    status_reason?: string | null;
    exclude_from_leave?: boolean | null;
  }[];
}) {
  const year = leaveYear();
  const employees = people
    .filter((person) => person.role === "employee")
    .sort((a, b) =>
      (a.full_name?.trim() || a.email || "").localeCompare(
        b.full_name?.trim() || b.email || ""
      )
    );

  const names = Object.fromEntries(
    people.map((person) => [
      person.id,
      person.full_name?.trim() || person.email || "Employee",
    ])
  );

  const rows = [...leaves].sort((a, b) => {
    const rank = statusRank[a.status] - statusRank[b.status];
    if (rank !== 0) return rank;
    return b.from_date.localeCompare(a.from_date);
  });

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-6 pb-20 pt-10 sm:px-10 lg:px-12">
      <section>
        <h2 className="font-heading text-xl font-medium">Leave requests</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Approve or reject casual and sick leave. Open a person to see their
          full leave record and set their balance.
        </p>
      </section>

      {rows.length === 0 ? (
        <p className="rounded-[20px] border border-border bg-white px-6 py-10 text-sm text-muted-foreground">
          No leave requests yet.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((row) => (
            <li
              key={row.id}
              className="rounded-[20px] border border-border bg-white px-5 py-5 sm:px-6"
            >
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <p className="font-heading truncate text-lg font-medium">
                    <PersonLink userId={row.user_id}>
                      {names[row.user_id] ?? "Employee"}
                    </PersonLink>
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-1 text-sm font-medium ${LEAVE_KIND_COLORS[row.kind].className}`}
                    >
                      {row.kind}
                    </span>
                    <span className="mx-2 text-border">·</span>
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

      <section className="flex flex-col gap-5">
        <div>
          <h2 className="font-heading text-xl font-medium">
            Team leave balances · {year}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Total, used, pending, and remaining for each employee. Half days
            before this month count as 0.5 casual leave. This month’s half days
            are not deducted. The accountant decides those from the Excel sheet.
            Used updates when you approve a request.
          </p>
        </div>

        {employees.length === 0 ? (
          <p className="rounded-[20px] border border-border bg-white px-6 py-10 text-sm text-muted-foreground">
            No employees yet.
          </p>
        ) : (
          <div className="flex flex-col gap-4">
            {employees.map((person) => {
              const name =
                person.full_name?.trim() || person.email || "Employee";
              const theirLeaves = leaves.filter(
                (row) => row.user_id === person.id
              );
              const theirAttendance = attendance.filter(
                (row) => row.user_id === person.id
              );
              return (
                <div key={person.id} className="flex flex-col gap-3">
                  <p className="px-1 text-sm">
                    <PersonLink
                      userId={person.id}
                      className="font-medium text-foreground"
                    >
                      Open {name}’s profile
                    </PersonLink>
                  </p>
                  <LeaveBalanceTable
                    leaves={theirLeaves}
                    attendance={theirAttendance}
                    totals={leaveTotalsFromProfile(person)}
                    title={`${name} · ${year}`}
                    description={
                      person.email
                        ? `${person.email}. Earlier half days count as 0.5 CL. This month’s half days are not deducted. Weekly offs are not counted.`
                        : "Earlier half days count as 0.5 CL. This month’s half days are not deducted. Weekly offs are not counted."
                    }
                  />
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
