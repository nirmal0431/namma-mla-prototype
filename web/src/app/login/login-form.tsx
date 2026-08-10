"use client";

import { useActionState } from "react";
import { login } from "./actions";

export function LoginForm() {
  const [state, action, pending] = useActionState(login, undefined);
  return (
    <form action={action} className="flex flex-col gap-3">
      <input
        type="password"
        name="passcode"
        autoFocus
        placeholder="Passcode"
        aria-label="Passcode"
        className="rounded-lg border border-border bg-background px-3 py-2 text-foreground outline-none focus:border-teal focus:ring-2 focus:ring-teal-tint"
      />
      {state?.error ? (
        <p className="text-sm text-[var(--danger)]">{state.error}</p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="min-h-[44px] cursor-pointer rounded-lg bg-teal px-3 py-2 font-medium text-white transition-colors hover:bg-teal-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal focus-visible:ring-offset-2 disabled:opacity-60"
      >
        {pending ? "Checking…" : "Enter"}
      </button>
    </form>
  );
}
