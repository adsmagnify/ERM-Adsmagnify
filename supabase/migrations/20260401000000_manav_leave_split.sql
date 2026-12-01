-- Manav: his approved 4-day Casual leave request becomes 2 days Casual + 2 days Sick.
--   First 2 working days of the request stay Casual.
--   Last 2 working days move to a new approved Sick request (same reason).
-- Allotment: CL total 2 (2 used, 0 left), SL total 3 (2 used, 1 left).
-- The leave sync trigger updates his Leave attendance rows to match.
-- Safe to re-run in the SQL editor: a second run sees the split and changes nothing.
-- If his 4-day Casual request can't be found, it stops with an error and changes nothing.

do $$
declare
  v_user uuid;
  v_count integer;
  v_req public.leave_requests%rowtype;
  v_days date[];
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

  -- Already split on an earlier run (the Sick part keeps the original created_at).
  if exists (
    select 1
    from public.leave_requests c
    join public.leave_requests s
      on s.user_id = c.user_id
     and s.created_at = c.created_at
     and s.id <> c.id
    where c.user_id = v_user
      and c.kind = 'Casual'
      and c.status = 'Approved'
      and s.kind = 'Sick'
      and s.status = 'Approved'
  ) then
    raise notice 'Manav''s leave is already split into Casual + Sick. Nothing to change.';
    return;
  end if;

  -- Approved Casual requests covering exactly 4 working days
  -- (Sundays, 1st/3rd/5th Saturdays and company holidays do not count).
  select count(*) into v_count
  from public.leave_requests l
  where l.user_id = v_user
    and l.kind = 'Casual'
    and l.status = 'Approved'
    and (
      select count(*)
      from pg_catalog.generate_series(l.from_date, l.to_date, interval '1 day') g(d)
      where extract(dow from g.d) <> 0
        and not (
          extract(dow from g.d) = 6
          and ((extract(day from g.d)::int - 1) / 7) + 1 in (1, 3, 5)
        )
        and not exists (
          select 1 from public.holidays h where h.work_date = g.d::date
        )
    ) = 4;

  if v_count <> 1 then
    raise exception
      'Expected one approved 4-working-day Casual leave request for Manav, found %. Nothing changed.',
      v_count;
  end if;

  select l.* into v_req
  from public.leave_requests l
  where l.user_id = v_user
    and l.kind = 'Casual'
    and l.status = 'Approved'
    and (
      select count(*)
      from pg_catalog.generate_series(l.from_date, l.to_date, interval '1 day') g(d)
      where extract(dow from g.d) <> 0
        and not (
          extract(dow from g.d) = 6
          and ((extract(day from g.d)::int - 1) / 7) + 1 in (1, 3, 5)
        )
        and not exists (
          select 1 from public.holidays h where h.work_date = g.d::date
        )
    ) = 4;

  select array_agg(g.d::date order by g.d) into v_days
  from pg_catalog.generate_series(v_req.from_date, v_req.to_date, interval '1 day') g(d)
  where extract(dow from g.d) <> 0
    and not (
      extract(dow from g.d) = 6
      and ((extract(day from g.d)::int - 1) / 7) + 1 in (1, 3, 5)
    )
    and not exists (
      select 1 from public.holidays h where h.work_date = g.d::date
    );

  -- Casual: first 2 working days.
  update public.leave_requests
  set to_date = v_days[2]
  where id = v_req.id;

  -- Sick: last 2 working days.
  insert into public.leave_requests (
    user_id,
    kind,
    from_date,
    to_date,
    reason,
    status,
    created_at
  )
  values (
    v_user,
    'Sick',
    v_days[3],
    v_req.to_date,
    v_req.reason,
    'Approved',
    v_req.created_at
  );

  raise notice 'Manav: Casual % to %, Sick % to %.',
    v_req.from_date, v_days[2], v_days[3], v_req.to_date;
end;
$$;

update public.profiles
set casual_total = 2, sick_total = 3
where full_name ilike '%manav%'
   or split_part(coalesce(email, ''), '@', 1) ilike '%manav%';

notify pgrst, 'reload schema';

-- Result: Manav's balance for this year, worked out the way the app does it
-- (approved working days per kind; each half day adds 0.5 Casual).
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
