"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Landmark,
  LayoutDashboard,
  FileText,
  Building2,
  FilePlus2,
  ChartNoAxesColumn,
  Menu,
  X,
  ShieldCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ORG } from "@/lib/constants";

const navLinks = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/records", label: "Records", icon: FileText },
  { href: "/hospitals", label: "Hospitals", icon: Building2 },
  { href: "/reports", label: "Reports", icon: ChartNoAxesColumn },
  { href: "/submit", label: "Add Record", icon: FilePlus2 },
];

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

export default function Header() {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  const today = new Date().toLocaleDateString("en-IN", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  });

  return (
    <header className="sticky top-0 z-50 shadow-sm">
      {/* Tricolour strip */}
      <div className="gov-tricolour h-1" />

      {/* Utility bar */}
      <div className="bg-[var(--gov-navy-dark)] text-white/85 text-[11px] sm:text-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-7 flex items-center justify-between gap-4">
          <span className="truncate">{ORG.department}</span>
          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden md:inline" suppressHydrationWarning>
              {today}
            </span>
            <span className="inline-flex items-center gap-1 font-medium text-[var(--gov-saffron)]">
              <ShieldCheck className="size-3.5" />
              Official Use Only
            </span>
          </div>
        </div>
      </div>

      {/* Identity bar */}
      <div className="glass-strong border-b border-white/60">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-[72px] flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-3 min-w-0">
            <div className="size-10 sm:size-12 shrink-0 rounded-full bg-[var(--gov-navy)] ring-2 ring-[var(--gov-saffron)] ring-offset-2 flex items-center justify-center">
              <Landmark className="size-5 sm:size-6 text-white" />
            </div>
            <div className="min-w-0">
              <p className="font-bold text-[15px] sm:text-lg leading-tight text-[var(--gov-navy)] truncate">
                {ORG.system}
              </p>
              <p className="text-[11px] sm:text-xs text-muted-foreground truncate">
                {ORG.tagline}
              </p>
            </div>
          </Link>

          <button
            className="md:hidden p-2 rounded-md text-[var(--gov-navy)] hover:bg-secondary"
            onClick={() => setMenuOpen(!menuOpen)}
            aria-label="Toggle menu"
            aria-expanded={menuOpen}
          >
            {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>

      {/* Primary navigation */}
      <nav className="hidden md:block bg-[var(--gov-navy)]/92 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-stretch">
          {navLinks.map(({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex items-center gap-2 px-4 h-11 text-sm font-medium border-b-[3px] transition-colors",
                  active
                    ? "border-[var(--gov-saffron)] text-white bg-white/10"
                    : "border-transparent text-white/80 hover:text-white hover:bg-white/5"
                )}
              >
                <Icon className="size-4" />
                {label}
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Mobile navigation */}
      {menuOpen && (
        <nav className="md:hidden bg-[var(--gov-navy)]/95 backdrop-blur-xl px-2 py-2">
          {navLinks.map(({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                onClick={() => setMenuOpen(false)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2.5 px-3 py-2.5 rounded-md text-sm font-medium border-l-[3px]",
                  active
                    ? "border-[var(--gov-saffron)] bg-white/10 text-white"
                    : "border-transparent text-white/80 hover:bg-white/5"
                )}
              >
                <Icon className="size-4" />
                {label}
              </Link>
            );
          })}
        </nav>
      )}
    </header>
  );
}
