import type { ReactNode } from "react";
import Link from "next/link";
import { personProfileHref } from "@/lib/person";
import { cn } from "@/lib/utils";

export function PersonLink({
  userId,
  children,
  className,
}: {
  userId: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Link
      href={personProfileHref(userId)}
      className={cn(
        "underline-offset-4 hover:underline focus-visible:underline",
        className
      )}
    >
      {children}
    </Link>
  );
}
