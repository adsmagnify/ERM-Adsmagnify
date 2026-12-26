"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { setEmployeeLeaveBalance } from "@/app/actions/admin-leave";
import { Field, fieldInputClass, SubmitButton } from "@/components/form-field";
import type { LeaveRequest, Profile } from "@/lib/database.types";
import {
  LEAVE_KIND_SHORT,
  LEAVE_KINDS,
  leaveRemaining,
  leaveTotalsFromProfile,
  type LeaveAttendanceDay,
} from "@/lib/leave-balance";

function formatCount(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function AdminLeaveBalanceForm({
  people,
  leaves,
  attendance,
}: {
  people: Profile[];
  leaves: LeaveRequest[];
  attendance: (LeaveAttendanceDay & { user_id: string })[];
}) {
  const [pending, startTransition] = useTransition();
  const employees = useMemo(
    () =>
      people
        .filter((person) => person.role === "employee")
        .sort((a, b) =>
          (a.full_name?.trim() || a.email || "").localeCompare(
            b.full_name?.trim() || b.email || ""
          )
        ),
    [people]
  );
  const [userId, setUserId] = useState(employees[0]?.id ?? "");

  const selected = employees.find((person) => person.id === userId) ?? null;
  const remaining = selected
    ? leaveRemaining(
        leaves.filter((row) => row.user_id === selected.id),
        leaveTotalsFromProfile(selected),
        attendance.filter((row) => row.user_id === selected.id)
      )
    : { Casual: 0, Sick: 0, "Comp Off": 0 };

  const [casual, setCasual] = useState(formatCount(remaining.Casual));
  const [sick, setSick] = useState(formatCount(remaining.Sick));
  const [compOff, setCompOff] = useState(formatCount(remaining["Comp Off"]));
  const [password, setPassword] = useState("");

  function chooseEmployee(nextId: string) {
    setUserId(nextId);
    const person = employees.find((item) => item.id === nextId);
    if (!person) return;
    const next = leaveRemaining(
      leaves.filter((row) => row.user_id === person.id),
      leaveTotalsFromProfile(person),
      attendance.filter((row) => row.user_id === person.id)
    );
    setCasual(formatCount(next.Casual));
    setSick(formatCount(next.Sick));
    setCompOff(formatCount(next["Comp Off"]));
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);

    if (!userId) {
      toast.error("Choose an employee.");
      return;
    }

    if (!password) {
      toast.error("Enter your password to confirm this change.");
      return;
    }

    startTransition(async () => {
      const result = await setEmployeeLeaveBalance(formData);
      setPassword("");
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Leave balance saved.");
    });
  }

  return (
    <form
      onSubmit={onSubmit}
      className="rounded-[20px] border border-border bg-white p-6 sm:p-8"
    >
      <h2 className="font-heading text-xl font-semibold">Set leave balance</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        Set how many leaves this person has now. Enter your password to confirm.
        An admin login alone cannot change these counts.
      </p>

      <div className="mt-6">
        <Field label="Employee" htmlFor="user_id">
          <select
            id="user_id"
            name="user_id"
            required
            value={userId}
            onChange={(event) => chooseEmployee(event.target.value)}
            className={fieldInputClass}
          >
            {employees.length === 0 ? (
              <option value="">No employees yet</option>
            ) : (
              employees.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.full_name?.trim() || person.email || "Employee"}
                </option>
              ))
            )}
          </select>
        </Field>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-3">
        <Field label={`Casual (${LEAVE_KIND_SHORT.Casual}) now`} htmlFor="casual">
          <input
            id="casual"
            name="casual"
            type="number"
            min={0}
            max={365}
            step={0.5}
            required
            value={casual}
            onChange={(event) => setCasual(event.target.value)}
            className={fieldInputClass}
          />
        </Field>
        <Field label={`Sick (${LEAVE_KIND_SHORT.Sick}) now`} htmlFor="sick">
          <input
            id="sick"
            name="sick"
            type="number"
            min={0}
            max={365}
            step={0.5}
            required
            value={sick}
            onChange={(event) => setSick(event.target.value)}
            className={fieldInputClass}
          />
        </Field>
        <Field
          label={`Comp off (${LEAVE_KIND_SHORT["Comp Off"]}) now`}
          htmlFor="comp_off"
        >
          <input
            id="comp_off"
            name="comp_off"
            type="number"
            min={0}
            max={365}
            step={0.5}
            required
            value={compOff}
            onChange={(event) => setCompOff(event.target.value)}
            className={fieldInputClass}
          />
        </Field>
      </div>

      <p className="mt-3 text-sm text-muted-foreground">
        {LEAVE_KINDS.map((kind) => `${LEAVE_KIND_SHORT[kind]} ${formatCount(remaining[kind])}`).join(" · ")}{" "}
        left right now.
      </p>

      <div className="mt-5">
        <Field label="Confirm with your password" htmlFor="leave_balance_password">
          <input
            id="leave_balance_password"
            name="password"
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className={fieldInputClass}
          />
        </Field>
      </div>

      <SubmitButton
        disabled={pending || employees.length === 0}
        className="mt-5 w-full sm:w-auto"
      >
        {pending ? "Saving…" : "Save balance"}
      </SubmitButton>
    </form>
  );
}
