import { redirect } from "next/navigation";
import { isAuthed } from "@/lib/auth";
import { getOfficeIntelligence } from "@/lib/queries";
import { OfficeIntelligenceView } from "@/components/office-intelligence";
import { PageShell, PrivateChip } from "@/components/page-shell";

export const dynamic = "force-dynamic";

export default async function InsightsPage() {
  if (!(await isAuthed())) redirect("/login");

  const data = await getOfficeIntelligence();

  return (
    <PageShell
      title="Office intelligence"
      titleTa="அலுவலக நுண்ணறிவு"
      headerAside={<PrivateChip />}
    >
      <OfficeIntelligenceView data={data} />
    </PageShell>
  );
}
