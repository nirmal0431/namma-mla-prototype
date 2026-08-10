import { redirect } from "next/navigation";
import { isAuthed } from "@/lib/auth";
import { LoginForm } from "./login-form";

export default async function LoginPage() {
  if (await isAuthed()) redirect("/");
  return (
    <main className="flex flex-1 items-center justify-center px-6">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-8 shadow-sm">
        <div className="mb-6">
          <div className="flex items-center gap-2">
            <span className="inline-block h-3 w-3 rounded-full bg-teal" />
            <span className="inline-block h-3 w-3 rounded-full bg-gold" />
          </div>
          <h1 className="mt-3 text-xl font-semibold text-foreground">
            Office dashboard
          </h1>
          <p className="mt-1 text-sm text-muted">
            அலுவலக டாஷ்போர்டு · Enter the shared passcode
          </p>
        </div>
        <LoginForm />
        <p className="mt-6 text-xs text-muted">
          Demo system. Seeded data only — no real citizen information.
        </p>
      </div>
    </main>
  );
}
