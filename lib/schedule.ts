import { isoWeekday } from "@/lib/workdays";

/** Clock-in overrides keyed by day of week ("0" = Sunday … "6" = Saturday). */
export type WeekdayClockInBy = Partial<Record<string, string>>;

export type WorkSchedule = {
  clock_in_by: string;
  clock_out_after: string;
  wednesday_clock_in_by: string | null;
  weekday_clock_in_by: WeekdayClockInBy | null;
};

export const DEFAULT_SCHEDULE: WorkSchedule = {
  clock_in_by: "10:45:00",
  clock_out_after: "19:00:00",
  wednesday_clock_in_by: null,
  weekday_clock_in_by: null,
};

const WORK_WEEKDAYS = [1, 2, 3, 4, 5, 6];
const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKDAY_LONG = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

function parseWeekdayClockInBy(value: unknown): WeekdayClockInBy | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const out: WeekdayClockInBy = {};
  for (const [key, time] of Object.entries(value)) {
    if (/^[0-6]$/.test(key) && typeof time === "string" && TIME_PATTERN.test(time)) {
      out[key] = time;
    }
  }
  return Object.keys(out).length ? out : null;
}

export function scheduleFromProfile(
  profile?: {
    clock_in_by?: string | null;
    clock_out_after?: string | null;
    wednesday_clock_in_by?: string | null;
    weekday_clock_in_by?: unknown;
  } | null
): WorkSchedule {
  return {
    clock_in_by: profile?.clock_in_by || DEFAULT_SCHEDULE.clock_in_by,
    clock_out_after:
      profile?.clock_out_after || DEFAULT_SCHEDULE.clock_out_after,
    wednesday_clock_in_by: profile?.wednesday_clock_in_by ?? null,
    weekday_clock_in_by: parseWeekdayClockInBy(profile?.weekday_clock_in_by),
  };
}

/** Same order as private.evaluate_attendance: weekday override, Wednesday, default. */
function clockInByForWeekday(schedule: WorkSchedule, weekday: number) {
  const override = schedule.weekday_clock_in_by?.[String(weekday)];
  if (override) return override;
  if (weekday === 3 && schedule.wednesday_clock_in_by) {
    return schedule.wednesday_clock_in_by;
  }
  return schedule.clock_in_by;
}

export function clockInByForDate(schedule: WorkSchedule, isoDate: string) {
  return clockInByForWeekday(schedule, isoWeekday(isoDate));
}

function sameMinute(a: string, b: string) {
  return a.slice(0, 5) === b.slice(0, 5);
}

/** Mon–Sat days whose clock-in time is not the usual clock_in_by. */
function exceptionWeekdays(schedule: WorkSchedule) {
  return WORK_WEEKDAYS.filter(
    (day) => !sameMinute(clockInByForWeekday(schedule, day), schedule.clock_in_by)
  );
}

/** [3, 4, 5] → "Wed–Fri"; [1, 2, 6] → "Mon, Tue, Sat". */
function weekdayListLabel(days: number[]) {
  const runs: number[][] = [];
  for (const day of days) {
    const run = runs[runs.length - 1];
    if (run && run[run.length - 1] === day - 1) run.push(day);
    else runs.push([day]);
  }
  return runs
    .flatMap((run) =>
      run.length >= 3
        ? [`${WEEKDAY_SHORT[run[0]]}–${WEEKDAY_SHORT[run[run.length - 1]]}`]
        : run.map((day) => WEEKDAY_SHORT[day])
    )
    .join(", ");
}

/** Groups days by clock-in time: [{ time: "15:45:00", days: [3, 4, 5] }]. */
function groupWeekdaysByTime(schedule: WorkSchedule, days: number[]) {
  const groups: { time: string; days: number[] }[] = [];
  for (const day of days) {
    const time = clockInByForWeekday(schedule, day);
    const group = groups.find((item) => sameMinute(item.time, time));
    if (group) group.days.push(day);
    else groups.push({ time, days: [day] });
  }
  return groups;
}

export function formatClockTime(value: string) {
  const [hourRaw, minuteRaw] = value.split(":");
  const hour = Number(hourRaw);
  const minute = Number(minuteRaw);
  if (Number.isNaN(hour) || Number.isNaN(minute)) return value;

  const date = new Date(Date.UTC(2020, 0, 1, hour, minute));
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

export function isDefaultSchedule(schedule: WorkSchedule) {
  return (
    schedule.clock_in_by.startsWith("10:45") &&
    schedule.clock_out_after.startsWith("19:00") &&
    exceptionWeekdays(schedule).length === 0
  );
}

export function scheduleForNewEmployee(fullName: string, email: string) {
  const haystack = `${fullName} ${email}`.toLowerCase();
  if (haystack.includes("sneha")) {
    return {
      clock_in_by: "15:45:00",
      clock_out_after: "19:00:00",
      wednesday_clock_in_by: "16:45:00",
      weekday_clock_in_by: null,
    };
  }
  if (haystack.includes("aditya")) {
    return {
      clock_in_by: "14:15:00",
      clock_out_after: "18:00:00",
      wednesday_clock_in_by: null,
      weekday_clock_in_by: null,
    };
  }
  if (haystack.includes("sumati")) {
    return {
      clock_in_by: "11:00:00",
      clock_out_after: "16:00:00",
      wednesday_clock_in_by: null,
      weekday_clock_in_by: null,
    };
  }
  if (haystack.includes("khushi")) {
    // 11:00 AM – 7:00 PM. Late after 11:00 is a half day, same as everyone else.
    return {
      clock_in_by: "11:00:00",
      clock_out_after: "19:00:00",
      wednesday_clock_in_by: null,
      weekday_clock_in_by: null,
    };
  }
  if (haystack.includes("kinjal") || haystack.includes("kaushik")) {
    // Mon–Thu 3:45 PM; Fri and Sat 2:45 PM; out at 7:00 PM.
    return {
      clock_in_by: "15:45:00",
      clock_out_after: "19:00:00",
      wednesday_clock_in_by: null,
      weekday_clock_in_by: { "5": "14:45:00", "6": "14:45:00" },
    };
  }
  return {};
}

export function clockRuleCopy(schedule: WorkSchedule, isoDate: string) {
  const todayIn = formatClockTime(clockInByForDate(schedule, isoDate));
  const out = formatClockTime(schedule.clock_out_after);
  const exceptions = exceptionWeekdays(schedule);

  if (!exceptions.length) {
    return `Clock in by ${todayIn} IST for a full day. Clock out at or after ${out} IST.`;
  }

  const weekday = isoWeekday(isoDate);
  const todayIsException = exceptions.includes(weekday);
  let otherDays: string;

  if (todayIsException && exceptions.length === 1) {
    otherDays = `${formatClockTime(schedule.clock_in_by)} other days`;
  } else {
    const others = WORK_WEEKDAYS.filter((day) => day !== weekday);
    otherDays = groupWeekdaysByTime(schedule, others)
      .filter((group) => !sameMinute(group.time, clockInByForDate(schedule, isoDate)))
      .map((group) =>
        group.days.length === 1
          ? `${formatClockTime(group.time)} on ${WEEKDAY_LONG[group.days[0]]}s`
          : `${formatClockTime(group.time)} on ${weekdayListLabel(group.days)}`
      )
      .join(", ");
  }

  return `Clock in by ${todayIn} IST for a full day (${otherDays}). Clock out at or after ${out} IST.`;
}

export function scheduleSummary(schedule: WorkSchedule) {
  const inTime = formatClockTime(schedule.clock_in_by);
  const outTime = formatClockTime(schedule.clock_out_after);
  const exceptions = exceptionWeekdays(schedule);
  if (!exceptions.length) {
    return `${inTime} – ${outTime}`;
  }
  const extra = groupWeekdaysByTime(schedule, exceptions)
    .map((group) => `${weekdayListLabel(group.days)} ${formatClockTime(group.time)}`)
    .join(" · ");
  return `${inTime} – ${outTime} · ${extra}`;
}
