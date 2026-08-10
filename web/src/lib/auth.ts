// Shared-passcode gate for the prototype dashboard. NOT a user system — one
// passcode, one cookie. Real auth is a v2 requirement, gated on real citizen
// data existing. See CONTEXT.md ("shared passcode (prototype only)").

import { cookies } from "next/headers";

const COOKIE_NAME = "namma_staff";

function expectedToken(): string {
  const passcode = process.env.DASHBOARD_PASSCODE;
  if (!passcode) {
    throw new Error(
      "DASHBOARD_PASSCODE is not set. Add it to web/.env.local before using the dashboard.",
    );
  }
  return passcode;
}

// True when the request carries a valid staff cookie.
export async function isAuthed(): Promise<boolean> {
  const store = await cookies();
  return store.get(COOKIE_NAME)?.value === expectedToken();
}

// Verify a submitted passcode and set the session cookie. Returns success.
export async function signIn(submitted: string): Promise<boolean> {
  if (submitted !== expectedToken()) return false;
  const store = await cookies();
  store.set(COOKIE_NAME, expectedToken(), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 12, // 12h — a work shift
  });
  return true;
}

export async function signOut(): Promise<void> {
  const store = await cookies();
  store.delete(COOKIE_NAME);
}
