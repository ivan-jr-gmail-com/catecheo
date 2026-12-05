import Link from "next/link";

const items = [
  ["settings", "/settings"],
  ["groups", "/groups"],
  ["cycles", "/cycles"],
  ["staff", "/staff"],
] as const;

export function ParishNav({
  current,
  labels,
}: {
  current: (typeof items)[number][0];
  labels: Record<(typeof items)[number][0], string>;
}) {
  return (
    <nav className="flex flex-wrap gap-2">
      {items.map(([key, href]) => (
        <Link
          key={key}
          href={href}
          aria-current={current === key ? "page" : undefined}
          className={
            current === key
              ? "inline-flex h-11 items-center rounded-lg bg-primary px-3 text-base text-primary-foreground no-underline hover:no-underline"
              : "inline-flex h-11 items-center rounded-lg border border-border bg-card px-3 text-base text-foreground no-underline hover:bg-accent hover:no-underline"
          }
        >
          {labels[key]}
        </Link>
      ))}
    </nav>
  );
}
