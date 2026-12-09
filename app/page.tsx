"use client";

import Link from "next/link";
import { FilePlus2, FileUp } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import PageHeader from "@/components/layout/page-header";
import KpiStrip from "@/components/dashboard/kpi-strip";
import AttentionStrip from "@/components/dashboard/attention-strip";
import MonthlyChart from "@/components/dashboard/monthly-chart";
import { ActionBreakdown, DistrictBreakdown, SourceBreakdown, StageBreakdown } from "@/components/dashboard/breakdowns";
import TopHospitals from "@/components/dashboard/top-hospitals";
import RecentSubmissions from "@/components/dashboard/recent-submissions";

export default function DashboardPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description="Overview of show cause records of empanelled hospitals. Click any figure or bar to open the matching records."
        actions={
          <>
            <Link href="/import" className={buttonVariants({ variant: "outline", size: "lg" })}>
              <FileUp /> Bulk Upload
            </Link>
            <Link href="/submit" className={buttonVariants({ size: "lg" })}>
              <FilePlus2 /> Add Record
            </Link>
          </>
        }
      />

      <AttentionStrip />

      <KpiStrip />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <MonthlyChart className="lg:col-span-2" />
        <SourceBreakdown />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <StageBreakdown />
        <ActionBreakdown />
        <DistrictBreakdown />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <TopHospitals />
        <RecentSubmissions />
      </div>
    </div>
  );
}
