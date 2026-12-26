"use server";

import { createClient as createVerifierClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { getAuthUserId } from "@/lib/auth-user";
import type { LeaveRequest, LeaveStatus } from "@/lib/database.types";
import { leaveUsed, type LeaveAttendanceDay } from "@/lib/leave-balance";
import { sendLeaveEmail } from "@/lib/smtp";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export type AdminLeaveActionState = {
  error?: string;
  success?: boolean;
};

const statuses: LeaveStatus[] = ["Pending", "Approved", "Rejected"];
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseLeaveCount(value: string) {
  if (!/^\d+(\.\d+)?$/.test(value)) return null;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || amount > 365) return null;
  if (Math.round(amount * 2) !== amount * 2) return null;
  return amount;
}

function formString(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

async function requireAdminActor(): Promise<
  { error: string; actorId?: undefined } | { actorId: string; error?: undefined }
> {
  const supabase = await createClient();
  const actorId = await getAuthUserId(supabase);

  if (!actorId) {
    return { error: "You need to be signed in." };
  }

  const { data: actor } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", actorId)
    .maybeSingle();

  if (actor?.role !== "admin") {
    return { error: "Only an admin can do this." };
  }

  return { actorId };
}

async function verifyAdminPassword(actorId: string, password: string) {
  if (!password) {
    return { error: "Enter your password to confirm this change." };
  }

  const admin = createAdminClient();
  const { data: actor } = await admin
    .from("profiles")
    .select("email")
    .eq("id", actorId)
    .maybeSingle();

  const email = actor?.email?.trim();
  if (!email) {
    return { error: "Could not verify this admin account." };
  }

  const { url, key } = requireSupabaseEnv();
  const verifier = createVerifierClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await verifier.auth.signInWithPassword({
    email,
    password,
  });

  if (error || data.user?.id !== actorId) {
    return { error: "Password is incorrect." };
  }

  await verifier.auth.signOut();
  return {};
}

export async function setEmployeeLeaveBalance(
  formData: FormData
): Promise<AdminLeaveActionState> {
  const auth = await requireAdminActor();
  if (auth.error || !auth.actorId) {
    return { error: auth.error ?? "You need to be signed in." };
  }

  const passwordCheck = await verifyAdminPassword(
    auth.actorId,
    formString(formData, "password")
  );
  if (passwordCheck.error) return passwordCheck;

  const userId = formString(formData, "user_id");
  const casual = parseLeaveCount(formString(formData, "casual"));
  const sick = parseLeaveCount(formString(formData, "sick"));
  const compOff = parseLeaveCount(formString(formData, "comp_off"));

  if (!uuidPattern.test(userId)) {
    return { error: "Choose an employee." };
  }

  if (casual === null || sick === null || compOff === null) {
    return { error: "Enter leave counts as whole days or half days." };
  }

  const admin = createAdminClient();
  const { data: person, error: personError } = await admin
    .from("profiles")
    .select("id, role, casual_total, sick_total, comp_off_total")
    .eq("id", userId)
    .maybeSingle();

  if (personError) {
    return { error: personError.message };
  }

  if (!person || person.role !== "employee") {
    return { error: "Choose an employee." };
  }

  const [{ data: leaves, error: leaveError }, { data: attendance, error: attendanceError }] =
    await Promise.all([
      admin
        .from("leave_requests")
        .select("id, user_id, kind, from_date, to_date, reason, status, created_at")
        .eq("user_id", userId),
      admin
        .from("attendance")
        .select("work_date, status, status_reason, exclude_from_leave")
        .eq("user_id", userId),
    ]);

  if (leaveError) return { error: leaveError.message };
  if (attendanceError) return { error: attendanceError.message };

  const used = leaveUsed(
    (leaves ?? []) as LeaveRequest[],
    (attendance ?? []) as LeaveAttendanceDay[]
  );

  const { error } = await admin
    .from("profiles")
    .update({
      casual_total: casual + used.Casual,
      sick_total: sick + used.Sick,
      comp_off_total: compOff + used["Comp Off"],
    })
    .eq("id", userId);

  if (error) {
    return { error: error.message };
  }

  revalidatePath("/leaves");
  revalidatePath("/admin/leaves");
  revalidatePath("/admin");
  return { success: true };
}

export async function setLeaveStatus(leaveId: string, status: LeaveStatus) {
  if (!statuses.includes(status)) {
    return { error: "Choose Pending, Approved, or Rejected." };
  }

  const auth = await requireAdminActor();
  if (auth.error) {
    return {
      error:
        auth.error === "Only an admin can do this."
          ? "Only an admin can change leave status."
          : auth.error,
    };
  }

  const admin = createAdminClient();
  const { data: leaveRow, error: lookupError } = await admin
    .from("leave_requests")
    .select("id, user_id, kind, from_date, to_date, reason, status")
    .eq("id", leaveId)
    .maybeSingle();

  if (lookupError) {
    if (/leave_requests/i.test(lookupError.message) && /schema cache|could not find/i.test(lookupError.message)) {
      return {
        error:
          "Leave requests are not set up yet. Run supabase/migrations/20260316000000_leave_requests.sql in the Supabase SQL Editor, then try again.",
      };
    }
    return { error: lookupError.message };
  }

  if (!leaveRow) {
    return { error: "Leave request not found." };
  }

  const { error } = await admin
    .from("leave_requests")
    .update({ status })
    .eq("id", leaveId);

  if (error) {
    if (/leave_requests/i.test(error.message) && /schema cache|could not find/i.test(error.message)) {
      return {
        error:
          "Leave requests are not set up yet. Run supabase/migrations/20260316000000_leave_requests.sql in the Supabase SQL Editor, then try again.",
      };
    }
    return { error: error.message };
  }

  if (status === "Approved" || status === "Rejected") {
    const { data: person } = await admin
      .from("profiles")
      .select("full_name, email")
      .eq("id", leaveRow.user_id)
      .maybeSingle();

    await sendLeaveEmail({
      name: person?.full_name?.trim() || person?.email || "Employee",
      email: person?.email || "",
      kind: leaveRow.kind,
      fromDate: leaveRow.from_date,
      toDate: leaveRow.to_date,
      reason: leaveRow.reason,
      status,
    });
  }

  revalidatePath("/leaves");
  revalidatePath("/admin/leaves");
  revalidatePath("/admin");
  revalidatePath("/");
  return {};
}
