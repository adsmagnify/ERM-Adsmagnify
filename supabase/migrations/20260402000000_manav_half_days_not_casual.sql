-- Manav: casual leave (CL) used should show 2.
-- His half days up to 1 Dec 2026 stay half days (attendance, calendar, daily report
-- and export are unchanged) but no longer count as 0.5 CL each.
-- Half days after 1 Dec 2026 count as usual. Nobody else is affected.
--
-- Adds attendance.exclude_from_leave: true = this day is not charged against leave.
-- Safe to re-run in the SQL editor.
-- Stops with an error and changes nothing if CL used would not come out at 2,
-- or if any other attendance value would change.

alter table public.attendance
  add column if not exists exclude_from_leave boolean not null default false;

do $$
declare
  v_user uuid;
  v_count integer;
  v_year integer := 2026;
  v_cutoff date := date '2026-12-01';
  v_before text;
  v_after text;
  v_waived integer;
  v_leave_days numeric;
  v_half_days numeric;
begin
  select count(*) into v_count
  from public.profiles p
  where p.full_name ilike '%manav%'
     or split_part(coalesce(p.email, ''), '@', 1) ilike '%manav%';

  if v_count <> 1 then
    raise exception 'Expected one Manav profile, found %. Nothing changed.', v_count;
  end if;

  select p.id into v_user
  from public.profiles p
  where p.full_name ilike '%manav%'
     or split_part(coalesce(p.email, ''), '@', 1) ilike '%manav%';

  -- Snapshot of everything except the new flag, to prove nothing else moves.
  select md5(coalesce(string_agg(
    concat_ws('|', a.id, a.work_date, a.status, a.status_reason, a.status_overridden,
              a.clock_in, a.clock_out, a.auto_clocked_out),
    ',' order by a.id), ''))
  into v_before
  from public.attendance a
  where a.user_id = v_user;

  update public.attendance a
  set exclude_from_leave = true
  where a.user_id = v_user
    and a.status = 'Half day'
    and a.work_date between make_date(v_year, 1, 1) and v_cutoff
    and not a.exclude_from_leave;

  get diagnostics v_waived = row_count;

  select md5(coalesce(string_agg(
    concat_ws('|', a.id, a.work_date, a.status, a.status_reason, a.status_overridden,
              a.clock_in, a.clock_out, a.auto_clocked_out),
    ',' order by a.id), ''))
  into v_after
  from public.attendance a
  where a.user_id = v_user;

  if v_after is distinct from v_before then
    raise exception 'Marking the half days would also change other attendance values. Nothing changed.';
  end if;

  -- CL used, the way the app counts it, up to the cutoff.
  select count(*)::numeric into v_leave_days
  from public.leave_requests l
  cross join lateral pg_catalog.generate_series(l.from_date, l.to_date, interval '1 day') g(d)
  where l.user_id = v_user
    and l.kind = 'Casual'
    and l.status = 'Approved'
    and extract(year from g.d)::int = v_year
    and extract(dow from g.d) <> 0
    and not (
      extract(dow from g.d) = 6
      and ((extract(day from g.d)::int - 1) / 7) + 1 in (1, 3, 5)
    )
    and not exists (
      select 1 from public.holidays h where h.work_date = g.d::date
    );

  select count(*) * 0.5 into v_half_days
  from public.attendance a
  where a.user_id = v_user
    and a.status = 'Half day'
    and not a.exclude_from_leave
    and a.work_date between make_date(v_year, 1, 1) and v_cutoff;

  if v_leave_days + v_half_days <> 2 then
    raise exception
      'Manav CL used would be % (% from approved casual leave, % from half days), not 2. Nothing changed.',
      v_leave_days + v_half_days, v_leave_days, v_half_days;
  end if;

  raise notice 'Manav: % half day(s) no longer count as CL. CL used is now 2.', v_waived;
end;
$$;

notify pgrst, 'reload schema';

-- Result: Manav's balance for this year, worked out the way the app does it.
with
  me as (
    select p.id, p.casual_total, p.sick_total, p.comp_off_total
    from public.profiles p
    where p.full_name ilike '%manav%'
       or split_part(coalesce(p.email, ''), '@', 1) ilike '%manav%'
  ),
  yr as (
    select extract(year from now() at time zone 'Asia/Kolkata')::int as y
  ),
  leave_days as (
    select l.kind::text as kind, count(*)::numeric as days
    from public.leave_requests l
    join me on me.id = l.user_id
    cross join yr
    cross join lateral pg_catalog.generate_series(l.from_date, l.to_date, interval '1 day') g(d)
    where l.status = 'Approved'
      and extract(year from g.d)::int = yr.y
      and extract(dow from g.d) <> 0
      and not (
        extract(dow from g.d) = 6
        and ((extract(day from g.d)::int - 1) / 7) + 1 in (1, 3, 5)
      )
      and not exists (
        select 1 from public.holidays h where h.work_date = g.d::date
      )
    group by l.kind
  ),
  half_days as (
    select count(*) * 0.5 as days
    from public.attendance a
    join me on me.id = a.user_id
    cross join yr
    where a.status = 'Half day'
      and not a.exclude_from_leave
      and extract(year from a.work_date)::int = yr.y
  ),
  kinds(kind, total) as (
    select 'Casual', me.casual_total from me
    union all select 'Sick', me.sick_total from me
    union all select 'Comp Off', me.comp_off_total from me
  )
select
  k.kind,
  k.total,
  coalesce(ld.days, 0)
    + case when k.kind = 'Casual' then (select days from half_days) else 0 end as used,
  greatest(
    0,
    k.total - coalesce(ld.days, 0)
      - case when k.kind = 'Casual' then (select days from half_days) else 0 end
  ) as remaining
from kinds k
left join leave_days ld on ld.kind = k.kind;
