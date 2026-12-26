-- Leave totals can include half days, and only an admin can change them.
-- Safe to re-run in the SQL editor.

alter table public.profiles
  drop constraint if exists profiles_casual_total_check,
  drop constraint if exists profiles_sick_total_check,
  drop constraint if exists profiles_comp_off_total_check;

alter table public.profiles
  alter column casual_total type numeric(5,1) using casual_total::numeric,
  alter column sick_total type numeric(5,1) using sick_total::numeric,
  alter column comp_off_total type numeric(5,1) using comp_off_total::numeric;

alter table public.profiles
  alter column casual_total set default 0,
  alter column sick_total set default 0,
  alter column comp_off_total set default 0;

alter table public.profiles
  add constraint profiles_casual_total_check check (casual_total >= 0),
  add constraint profiles_sick_total_check check (sick_total >= 0),
  add constraint profiles_comp_off_total_check check (comp_off_total >= 0);

create or replace function private.protect_profile_leave_totals()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and (
       new.casual_total is distinct from old.casual_total
       or new.sick_total is distinct from old.sick_total
       or new.comp_off_total is distinct from old.comp_off_total
     ) then
    if auth.uid() is null then
      return new;
    end if;

    if not private.is_admin() then
      raise exception 'Only an admin can change leave balances';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists protect_profile_leave_totals on public.profiles;
create trigger protect_profile_leave_totals
  before update on public.profiles
  for each row execute function private.protect_profile_leave_totals();

notify pgrst, 'reload schema';
