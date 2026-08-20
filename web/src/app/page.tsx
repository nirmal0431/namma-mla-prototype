import { redirect } from "next/navigation";
import { isAuthed } from "@/lib/auth";
import { listIssues, listPendingIntakes } from "@/lib/queries";
import { ageInDays } from "@/lib/reference";
import { copilotEnabled } from "@/lib/config";
import { IssuesBoard } from "@/components/issues-board";
import { PendingLocationQueue } from "@/components/pending-location-queue";
import { ConnectionBanner } from "@/components/connection-banner";
import { PageShell, OldestOpenStat } from "@/components/page-shell";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  if (!(await isAuthed())) redirect("/login");

  const issues = await listIssues();
  const pending = await listPendingIntakes();
  const open = issues.filter(
    (i) => i.status !== "resolved" && i.status !== "closed_no_action",
  );
  const oldestOpenAge = open.reduce(
    (max, i) => Math.max(max, ageInDays(i.createdAt)),
    0,
  );

  return (
    <PageShell
      title="Office dashboard"
      titleTa="அலுவலக டாஷ்போர்டு"
      headerAside={<OldestOpenStat days={oldestOpenAge} />}
      topSlot={<ConnectionBanner />}
    >
      <PendingLocationQueue pending={pending} />
      <IssuesBoard issues={issues} copilotEnabled={copilotEnabled()} />
    </PageShell>
  );
}
