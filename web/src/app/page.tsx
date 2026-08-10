import { redirect } from "next/navigation";
import { isAuthed, signOut } from "@/lib/auth";
import { listIssues } from "@/lib/queries";
import { ageInDays } from "@/lib/reference";
import { IssuesBoard } from "@/components/issues-board";

export const dynamic = "force-dynamic";

async function logoutAction() {
  "use server";
  await signOut();
  redirect("/login");
}

export default async function DashboardPage() {
  if (!(await isAuthed())) redirect("/login");

  const issues = await listIssues();
  const open = issues.filter(
    (i) => i.status !== "resolved" && i.status !== "closed_no_action",
  );
  const oldestOpenAge = open.reduce(
    (max, i) => Math.max(max, ageInDays(i.createdAt)),
    0,
  );

  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-10 border-b border-border bg-surface/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5">
              <span className="inline-block h-3 w-3 rounded-full bg-teal" />
              <span className="inline-block h-3 w-3 rounded-full bg-gold" />
            </div>
            <div>
              <h1 className="text-sm font-semibold leading-tight text-foreground">
                Office dashboard
              </h1>
              <p className="text-xs text-muted">அலுவலக டாஷ்போர்டு</p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right">
              <p className="text-sm font-semibold text-foreground">
                {open.length} open
              </p>
              <p className="text-xs text-muted">
                oldest {oldestOpenAge}d
              </p>
            </div>
            <form action={logoutAction}>
              <button
                type="submit"
                className="min-h-[36px] cursor-pointer rounded-lg border border-border px-3 py-1.5 text-sm text-muted transition-colors hover:bg-teal-tint hover:text-teal-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal"
              >
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-5">
        <p className="mb-4 rounded-lg bg-gold-tint px-3 py-2 text-[13px] text-gold-dark">
          Demo system · seeded data only · nothing here is a real citizen report.
        </p>
        <IssuesBoard issues={issues} />
      </main>
    </div>
  );
}
