"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { deleteEmployee } from "@/app/actions/employees";
import { setProfileRemote, setProfileRole } from "@/app/actions/roles";
import type { UserRole } from "@/lib/database.types";

export function RoleSwitch({
  userId,
  role,
  isSelf,
}: {
  userId: string;
  role: UserRole;
  isSelf: boolean;
}) {
  const [pending, startTransition] = useTransition();

  function onChange(next: UserRole) {
    if (next === role) return;
    startTransition(async () => {
      const result = await setProfileRole(userId, next);
      if (result.error) toast.error(result.error);
    });
  }

  return (
    <label className="flex items-center gap-2 text-sm text-muted-foreground">
      Role
      <select
        value={role}
        disabled={pending}
        aria-label={isSelf ? "Your role" : "Employee role"}
        onChange={(event) => onChange(event.target.value as UserRole)}
        className="h-10 cursor-pointer rounded-2xl border border-border bg-transparent px-3 text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
      >
        <option value="employee">Employee</option>
        <option value="admin">Admin</option>
      </select>
    </label>
  );
}

export function RemoteSwitch({
  userId,
  remoteOk,
}: {
  userId: string;
  remoteOk: boolean;
}) {
  const [pending, startTransition] = useTransition();

  function onChange(next: boolean) {
    if (next === remoteOk) return;
    startTransition(async () => {
      const result = await setProfileRemote(userId, next);
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success(
        next
          ? "Remote clock on. No office GPS or IP needed."
          : "Remote clock off. Office GPS and IP required."
      );
    });
  }

  return (
    <label className="flex items-center gap-2 text-sm text-muted-foreground">
      Work from home
      <select
        value={remoteOk ? "yes" : "no"}
        disabled={pending}
        aria-label="Work from home clock access"
        onChange={(event) => onChange(event.target.value === "yes")}
        className="h-10 cursor-pointer rounded-2xl border border-border bg-transparent px-3 text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
      >
        <option value="no">Office only</option>
        <option value="yes">Remote OK</option>
      </select>
    </label>
  );
}

export function RemoveEmployee({
  userId,
  name,
  redirectTo,
}: {
  userId: string;
  name: string;
  redirectTo?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function onRemove() {
    const confirmed = window.confirm(
      `Remove ${name}? They will not be able to sign in.`
    );
    if (!confirmed) return;

    startTransition(async () => {
      const result = await deleteEmployee(userId);
      if (result.error) {
        toast.error(result.error);
        return;
      }
      if (redirectTo) router.push(redirectTo);
    });
  }

  return (
    <button
      type="button"
      onClick={onRemove}
      disabled={pending}
      className="h-10 cursor-pointer rounded-2xl px-3 text-sm text-[#b5432f] transition-colors hover:bg-[#f8ece9] disabled:opacity-50"
    >
      {pending ? "Removing…" : "Remove"}
    </button>
  );
}
