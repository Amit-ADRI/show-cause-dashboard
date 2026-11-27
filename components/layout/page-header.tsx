import Link from "next/link";
import { ChevronRight } from "lucide-react";

interface Crumb {
  label: string;
  href?: string;
}

interface PageHeaderProps {
  title: string;
  description?: string;
  breadcrumbs?: Crumb[];
  actions?: React.ReactNode;
}

/** Government-style page title with breadcrumb trail and saffron accent bar. */
export default function PageHeader({
  title,
  description,
  breadcrumbs,
  actions,
}: PageHeaderProps) {
  const crumbs: Crumb[] = [{ label: "Home", href: "/" }, ...(breadcrumbs ?? [])];

  return (
    <div className="space-y-3">
      {breadcrumbs && (
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
          {crumbs.map((c, i) => (
            <span key={i} className="inline-flex items-center gap-1">
              {i > 0 && <ChevronRight className="size-3" />}
              {c.href && i < crumbs.length - 1 ? (
                <Link href={c.href} className="hover:text-primary hover:underline">
                  {c.label}
                </Link>
              ) : (
                <span className="text-foreground font-medium">{c.label}</span>
              )}
            </span>
          ))}
        </nav>
      )}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="border-l-4 border-[var(--gov-saffron)] pl-3">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--gov-navy)]">
            {title}
          </h1>
          {description && (
            <p className="text-sm text-muted-foreground mt-0.5">{description}</p>
          )}
        </div>
        {actions && <div className="flex items-center gap-2 no-print">{actions}</div>}
      </div>
    </div>
  );
}
