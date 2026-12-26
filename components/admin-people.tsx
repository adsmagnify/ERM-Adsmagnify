import Link from "next/link";
import { CreateEmployeeForm } from "@/components/create-employee-form";
import { OfficeNetworkCard } from "@/components/office-network-card";
import type { Profile } from "@/lib/database.types";
import type { OfficeSettings } from "@/lib/office";
import { personName, personProfileHref } from "@/lib/person";
import {
  isDefaultSchedule,
  scheduleFromProfile,
  scheduleSummary,
} from "@/lib/schedule";

export function AdminPeople({
  people,
  office,
  currentIp,
}: {
  people: Profile[];
  office: OfficeSettings | null;
  currentIp: string | null;
}) {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-6 pb-20 pt-10 sm:px-10 lg:px-12">
      <section>
        <h2 className="font-heading text-xl font-medium">Logins</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Create accounts, then open a person to see their attendance, leave,
          tasks, and account.
        </p>
      </section>

      <CreateEmployeeForm />

      <OfficeNetworkCard office={office} currentIp={currentIp} />

      <section>
        <h2 className="font-heading text-xl font-medium">Everyone</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {people.length} {people.length === 1 ? "person" : "people"}. Open a
          profile to see all of their information.
        </p>
        <ul className="mt-6 flex flex-col gap-3">
          {people.map((person) => {
            const name = personName(person);
            const schedule = scheduleFromProfile(person);
            return (
              <li key={person.id}>
                <Link
                  href={personProfileHref(person.id)}
                  className="block rounded-[20px] border border-border bg-white px-5 py-5 transition-colors hover:border-foreground/20 sm:px-6"
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="font-heading truncate text-lg font-medium">
                        {name}
                      </p>
                      <p className="mt-1 truncate text-sm text-muted-foreground">
                        {person.email}
                      </p>
                      {person.role === "employee" ? (
                        <p className="mt-1 text-sm text-muted-foreground">
                          {isDefaultSchedule(schedule)
                            ? "10:45 AM – 7:00 PM"
                            : scheduleSummary(schedule)}
                          {person.remote_ok ? " · Work from home" : ""}
                        </p>
                      ) : (
                        <p className="mt-1 text-sm text-muted-foreground">
                          Admin
                        </p>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground">Open profile</p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
