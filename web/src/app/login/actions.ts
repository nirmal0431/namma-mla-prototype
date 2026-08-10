"use server";

import { redirect } from "next/navigation";
import { signIn } from "@/lib/auth";

export async function login(
  _prev: { error?: string } | undefined,
  formData: FormData,
): Promise<{ error?: string }> {
  const passcode = String(formData.get("passcode") ?? "");
  const ok = await signIn(passcode);
  if (!ok) return { error: "Wrong passcode." };
  redirect("/");
}
