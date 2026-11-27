import { cn } from "@/lib/utils";

interface PanelProps {
  title?: React.ReactNode;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  contentClassName?: string;
  children: React.ReactNode;
}

/** Frosted glass panel (see `glass` in globals.css) with a light heading row. */
export default function Panel({
  title,
  icon,
  action,
  className,
  contentClassName,
  children,
}: PanelProps) {
  return (
    <section
      className={cn(
        "glass text-card-foreground rounded-2xl overflow-hidden",
        className
      )}
    >
      {title && (
        <div className="flex items-center justify-between gap-3 px-5 py-3 border-b border-[var(--gov-navy)]/10 bg-white/35">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--gov-navy)]">
            {icon}
            {title}
          </h2>
          {action}
        </div>
      )}
      <div className={cn("p-5", contentClassName)}>{children}</div>
    </section>
  );
}

export function PanelEmpty({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-center h-60 text-muted-foreground text-sm">
      {children}
    </div>
  );
}
