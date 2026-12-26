import { notFound, redirect } from "next/navigation";
import { AdminPersonProfile } from "@/components/admin-person-profile";
import type {
  Attendance,
  DelayNotice,
  LeaveRequest,
  Profile,
  Task,
} from "@/lib/database.types";
import { closeOpenAttendance } from "@/lib/close-open-attendance";
import { isUuid } from "@/lib/person";
import { requireProfile } from "@/lib/require-profile";
import { startOfMonth, todayIstDate } from "@/lib/time";

export const dynamic = "force-dynamic";

const profileFields =
  "id, full_name, email, role, created_at, clock_in_by, clock_out_after, wednesday_clock_in_by, weekday_clock_in_by, remote_ok, casual_total, sick_total, comp_off_total" as const;

const attendanceFields =
  "id, user_id, work_date, clock_in, clock_out, status, status_reason, status_overridden, auto_clocked_out, exclude_from_leave" as const;

export default async function AdminPersonPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { supabase, user, isAdmin } = await requireProfile();

  if (!isAdmin) {
    redirect("/");
  }

  const { id } = await params;
  if (!isUuid(id)) {
    notFound();
  }

  await closeOpenAttendance();

  const today = todayIstDate();
  const monthStart = startOfMonth(today);

  const { data: person, error: personError } = await supabase
    .from("profiles")
    .select(profileFields)
    .eq("id", id)
    .maybeSingle();

  if (personError || !person) {
    notFound();
  }

  const [
    attendanceResult,
    { data: leaves, error: leaveError },
    { data: delays },
    { data: tasks },
  ] = await Promise.all([
    supabase
      .from("attendance")
      .select(attendanceFields)
      .eq("user_id", id)
      .order("work_date", { ascending: false }),
    supabase
      .from("leave_requests")
      .select("id, user_id, kind, from_date, to_date, reason, status, created_at")
      .eq("user_id", id)
      .order("from_date", { ascending: false }),
    supabase
      .from("delay_notices")
      .select("id, user_id, work_date, eta, reason, message, created_at")
      .eq("user_id", id)
      .order("work_date", { ascending: false }),
    supabase
      .from("tasks")
      .select("id, user_id, title, priority, status, due_date, created_at")
      .eq("user_id", id)
      .order("created_at", { ascending: false }),
  ]);

  let attendance = (attendanceResult.data ?? []) as Attendance[];
  if (attendanceResult.error) {
    const fallback = await supabase
      .from("attendance")
      .select(
        "id, user_id, work_date, clock_in, clock_out, status, status_reason"
      )
      .eq("user_id", id)
      .order("work_date", { ascending: false });
    attendance = ((fallback.data ?? []) as Omit<
      Attendance,
      "status_overridden" | "auto_clocked_out"
    >[]).map((row) => ({
      ...row,
      status_overridden: false,
      auto_clocked_out: false,
    })) as Attendance[];
  }

  return (
    <main>
      <AdminPersonProfile
        person={person as Profile}
        currentUserId={user.id}
        attendance={attendance}
        leaves={leaveError ? [] : ((leaves ?? []) as LeaveRequest[])}
        delays={(delays ?? []) as DelayNotice[]}
        tasks={(tasks ?? []) as Task[]}
        today={today}
        monthStart={monthStart}
      />
    </main>
  );
}
