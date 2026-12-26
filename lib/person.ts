export function personName(person: {
  full_name?: string | null;
  email?: string | null;
}) {
  return person.full_name?.trim() || person.email || "Employee";
}

export function personProfileHref(userId: string) {
  return `/admin/people/${userId}`;
}

export function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value
  );
}
