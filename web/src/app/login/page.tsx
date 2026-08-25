import { redirect } from "next/navigation";
import { isAuthed } from "@/lib/auth";
import { SeviLockup } from "@/components/brand";
import { LoginForm } from "./login-form";

export default async function LoginPage() {
  if (await isAuthed()) redirect("/");
  return (
    <main className="flex flex-1 items-center justify-center px-6">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-8 shadow-sm">
        <div className="mb-6">
          <SeviLockup />
          <p className="mt-4 text-sm text-muted">
            Office dashboard · அலுவலக டாஷ்போர்டு · Enter the shared passcode
          </p>
        </div>
        <LoginForm />
      </div>
    </main>
  );
}
