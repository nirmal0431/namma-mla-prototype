import { redirect } from "next/navigation";
import { isAuthed } from "@/lib/auth";
import { getPeriodReport, isPeriodPreset } from "@/lib/queries";
import { ReportBrief } from "@/components/report-brief";
import { PageShell, PrivateChip } from "@/components/page-shell";

export const dynamic = "force-dynamic";

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>;
}) {
  if (!(await isAuthed())) redirect("/login");

  const { period } = await searchParams;
  const report = await getPeriodReport(
    isPeriodPreset(period) ? period : "this_week",
  );

  return (
    <PageShell title="Reports" titleTa="அறிக்கைகள்" headerAside={<PrivateChip />}>
      <ReportBrief report={report} />
    </PageShell>
  );
}
