-- Kinjal and Kaushik clock-in change:
--   Mon–Thu: clock in by 3:45 PM IST.
--   Fri, Sat: clock in by 2:45 PM IST.
--   Clock out at or after 7:00 PM IST every working day.
-- Late after the clock-in minute is a half day unless a delay notice covers it.
-- Saturdays still follow the company weekly-off rule (2nd and 4th Saturdays are working days).
-- Replaces the earlier Mon/Tue/Sat 2:45 and Wed–Fri 3:45 split.
-- Safe to re-run in the SQL editor.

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
