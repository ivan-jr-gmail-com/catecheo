import Link from "next/link";

export function AppSidebar({
  links,
}: {
  links: { href: string; label: string }[];
}) {
  if (links.length === 0) return null;

  return (
    <nav className="theme-navy border-b md:w-56 md:shrink-0 md:border-r md:border-b-0">
      <ul className="flex gap-1 overflow-x-auto px-2 py-2 md:flex-col md:px-3 md:py-4">
        {links.map((link) => (
          <li key={link.href} className="shrink-0 md:shrink">
            <Link
              href={link.href}
              className="inline-flex h-11 items-center rounded-lg px-3 text-base no-underline hover:bg-navy-2 hover:no-underline md:w-full"
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
