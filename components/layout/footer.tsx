import Link from "next/link";
import { ORG } from "@/lib/constants";

export default function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="mt-auto bg-[var(--gov-navy-dark)] text-white/80 text-xs">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 grid gap-4 sm:grid-cols-3">
        <div>
          <p className="font-semibold text-white text-sm">{ORG.department}</p>
          <p className="mt-1">{ORG.system}</p>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 sm:justify-center">
          <Link href="/" className="hover:text-white">Dashboard</Link>
          <Link href="/records" className="hover:text-white">Records</Link>
          <Link href="/hospitals" className="hover:text-white">Hospitals</Link>
          <Link href="/reports" className="hover:text-white">Reports</Link>
          <Link href="/submit" className="hover:text-white">Add Record</Link>
        </div>
        <p className="sm:text-right">{ORG.footerNote}</p>
      </div>
      <div className="border-t border-white/10">
        <p className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 text-[11px] text-white/60">
          © {year} {ORG.department}. All rights reserved.
        </p>
      </div>
      <div className="gov-tricolour h-1" />
    </footer>
  );
}
