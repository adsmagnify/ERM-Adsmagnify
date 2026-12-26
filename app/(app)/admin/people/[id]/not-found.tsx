import Link from "next/link";

export default function PersonNotFound() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-6 pb-20 pt-10 sm:px-10 lg:px-12">
      <h2 className="font-heading text-xl font-medium">Person not found</h2>
      <p className="text-sm text-muted-foreground">
        That profile is not in People.
      </p>
      <Link
        href="/admin/people"
        className="text-sm text-foreground underline-offset-4 hover:underline"
      >
        Back to People
      </Link>
    </main>
  );
}
