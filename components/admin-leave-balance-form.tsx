"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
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
  person,
  leaves,
  attendance,
}: {
  person: Profile;
  leaves: LeaveRequest[];
  attendance: LeaveAttendanceDay[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const remaining = leaveRemaining(
    leaves,
    leaveTotalsFromProfile(person),
    attendance
  );

  const [casual, setCasual] = useState(formatCount(remaining.Casual));
  const [sick, setSick] = useState(formatCount(remaining.Sick));
  const [compOff, setCompOff] = useState(formatCount(remaining["Comp Off"]));
  const [password, setPassword] = useState("");

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);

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
      router.refresh();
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

      <input type="hidden" name="user_id" value={person.id} />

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

      <SubmitButton disabled={pending} className="mt-5 w-full sm:w-auto">
        {pending ? "Saving…" : "Save balance"}
      </SubmitButton>
    </form>
  );
}
