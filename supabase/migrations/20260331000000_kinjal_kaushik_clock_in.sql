-- Kinjal and Kaushik (updated again in 20261209000000_kinjal_kaushik_clock_in.sql):
--   Mon–Thu: clock in by 3:45 PM IST.
--   Fri, Sat: clock in by 2:45 PM IST.
--   Clock out at or after 7:00 PM IST every working day.
-- Late after the clock-in minute is a half day unless a delay notice covers it.
-- Saturdays follow the company weekly-off rule (2nd and 4th Saturdays are working days).
--
-- Adds profiles.weekday_clock_in_by: per-weekday clock-in overrides as JSON,
-- keyed by day of week (0 = Sunday … 6 = Saturday), e.g. {"3": "15:45:00"}.
-- Order used: weekday_clock_in_by for that day, then wednesday_clock_in_by
-- on Wednesdays, then clock_in_by.
-- Safe to re-run in the SQL editor.

alter table public.profiles
  add column if not exists weekday_clock_in_by jsonb;

-- Keys must be "0"–"6" and values "HH:MM" or "HH:MM:SS".
-- Inline (no function) so every role that writes profiles can evaluate it.
alter table public.profiles
  drop constraint if exists profiles_weekday_clock_in_by_valid;
alter table public.profiles
  add constraint profiles_weekday_clock_in_by_valid
  check (
    case
      when weekday_clock_in_by is null then true
      when jsonb_typeof(weekday_clock_in_by) <> 'object' then false
      else not jsonb_path_exists(
        weekday_clock_in_by,
        '$.keyvalue() ? (!(@.key like_regex "^[0-6]$") || @.value.type() != "string" || !(@.value like_regex "^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$"))',
        '{}',
        true
      )
    end
  );

-- Same as 20260330000000_late_after_deadline_minute.sql, plus per-weekday clock-in.
create or replace function private.evaluate_attendance(
  p_user_id uuid,
  p_clock_in timestamptz,
  p_clock_out timestamptz
)
returns table (status text, status_reason text)
language plpgsql
stable
set search_path = ''
as $$
declare
  in_local timestamp;
  out_local timestamp;
  v_work_date date;
  v_dow integer;
  in_by time;
  out_after time;
  late boolean;
  left_early boolean;
  delay_covers boolean;
begin
  if p_clock_in is null or p_clock_out is null then
    status := null;
    status_reason := null;
    return next;
    return;
  end if;

  in_local := p_clock_in at time zone 'Asia/Kolkata';
  out_local := p_clock_out at time zone 'Asia/Kolkata';
  v_work_date := in_local::date;
  v_dow := extract(dow from in_local)::int;

  if v_dow = 0
     or (
       v_dow = 6
       and ((extract(day from in_local)::int - 1) / 7) + 1 in (1, 3, 5)
     )
  then
    status := 'Full day';
    status_reason := null;
    return next;
    return;
  end if;

  select
    coalesce(
      case
        when (p.weekday_clock_in_by ->> v_dow::text)
             ~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$'
          then (p.weekday_clock_in_by ->> v_dow::text)::time
      end,
      case when v_dow = 3 then p.wednesday_clock_in_by end,
      p.clock_in_by,
      time '10:45:00'
    ),
    coalesce(p.clock_out_after, time '19:00:00')
  into in_by, out_after
  from public.profiles p
  where p.id = p_user_id;

  if in_by is null then
    in_by := time '10:45:00';
  end if;
  if out_after is null then
    out_after := time '19:00:00';
  end if;

  -- Whole deadline minute counts as on time (2:45:59 ok; 2:46:00 late).
  late := date_trunc('minute', in_local)::time > in_by;
  left_early := out_local < (v_work_date::timestamp + out_after);

  if late then
    select exists (
      select 1
      from public.delay_notices d
      where d.user_id = p_user_id
        and d.work_date = v_work_date
        and p_clock_in <= d.eta
    )
    into delay_covers;

    if delay_covers then
      late := false;
    end if;
  end if;

  if late then
    status := 'Half day';
    status_reason := 'Late arrival';
  elsif left_early then
    status := 'Half day';
    status_reason := 'Left early';
  else
    status := 'Full day';
    status_reason := null;
  end if;

  return next;
end;
$$;

-- Only admins (or the SQL editor) can change any schedule column.
create or replace function private.protect_profile_schedule()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and (
       new.clock_in_by is distinct from old.clock_in_by
       or new.clock_out_after is distinct from old.clock_out_after
       or new.wednesday_clock_in_by is distinct from old.wednesday_clock_in_by
       or new.weekday_clock_in_by is distinct from old.weekday_clock_in_by
     ) then
    if auth.uid() is null then
      return new;
    end if;

    if not private.is_admin() then
      raise exception 'Only an admin can change schedules';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists protect_profile_schedule on public.profiles;
create trigger protect_profile_schedule
  before update on public.profiles
  for each row execute function private.protect_profile_schedule();

-- Kinjal and Kaushik: 3:45 PM Mon–Thu, 2:45 PM Fri and Sat, out at 7:00 PM.
update public.profiles
set
  clock_in_by = time '15:45:00',
  clock_out_after = time '19:00:00',
  wednesday_clock_in_by = null,
  weekday_clock_in_by = jsonb_build_object(
    '5', '14:45:00',
    '6', '14:45:00'
  )
where full_name ilike '%kinjal%'
   or split_part(coalesce(email, ''), '@', 1) ilike '%kinjal%'
   or full_name ilike '%kaushik%'
   or split_part(coalesce(email, ''), '@', 1) ilike '%kaushik%';

-- Re-score their closed days against the new hours.
-- Leave rows, missed-punch rows and admin overrides stay put.
update public.attendance
set status = status
where user_id in (
  select id
  from public.profiles
  where full_name ilike '%kinjal%'
     or split_part(coalesce(email, ''), '@', 1) ilike '%kinjal%'
     or full_name ilike '%kaushik%'
     or split_part(coalesce(email, ''), '@', 1) ilike '%kaushik%'
)
  and clock_in is not null
  and clock_out is not null
  and coalesce(status_overridden, false) = false;

notify pgrst, 'reload schema';

-- Check who was matched:
-- select full_name, email, clock_in_by, clock_out_after, weekday_clock_in_by
-- from public.profiles
-- where full_name ilike any (array['%kinjal%', '%kaushik%']);
