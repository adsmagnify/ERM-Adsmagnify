-- Khushi works 11:00 AM – 7:00 PM IST.
-- Clock in by 11:00 AM for a full day. The 11:00 minute is still on time;
-- 11:01 onward is a half day (late arrival) unless a delay notice covers it.
-- Clock out before 7:00 PM is a half day (left early).
-- Safe to re-run in the SQL editor.

update public.profiles
set
  clock_in_by = time '11:00:00',
  clock_out_after = time '19:00:00',
  wednesday_clock_in_by = null,
  weekday_clock_in_by = null
where full_name ilike '%khushi%'
   or split_part(coalesce(email, ''), '@', 1) ilike '%khushi%';

-- Re-score closed days against the new hours.
-- Leave rows, missed-punch rows and admin overrides stay put.
update public.attendance
set status = status
where user_id in (
  select id
  from public.profiles
  where full_name ilike '%khushi%'
     or split_part(coalesce(email, ''), '@', 1) ilike '%khushi%'
)
  and clock_in is not null
  and clock_out is not null
  and coalesce(status_overridden, false) = false;

notify pgrst, 'reload schema';

-- Check who was matched:
-- select full_name, email, clock_in_by, clock_out_after
-- from public.profiles
-- where full_name ilike '%khushi%'
--    or split_part(coalesce(email, ''), '@', 1) ilike '%khushi%';
