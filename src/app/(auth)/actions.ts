"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { env, isSupabaseConfigured } from "@/lib/env";
import { ApiError, rateLimit } from "@/lib/http";
import { setting } from "@/lib/jobs/worker";
import { safeNext } from "@/lib/safe-next";

export interface FormState {
  error?: string;
  done?: string;
  email?: string;
}

const email = z.email("Enter a valid email address.").max(254).transform((e) => e.toLowerCase());
const password = z.string().min(8, "Use at least 8 characters.").max(72, "Use at most 72 characters.")
  .refine((p) => /[a-zA-Z]/.test(p) && /\d/.test(p), "Use at least one letter and one number.");

async function guard(kind: string, who: string, limit: number) {
  if (!isSupabaseConfigured()) throw new ApiError(503, "NOT_CONFIGURED", "Sign-in isn't connected yet. Add the Supabase values described in the README.");
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  await rateLimit(`${kind}:ip:${ip}`, limit * 5, 900);
  await rateLimit(`${kind}:${who}`, limit, 900);
}

const message = (error: unknown) => {
  if (error instanceof ApiError) return error.message;
  if (error instanceof z.ZodError) return error.issues[0].message;
  console.error("[auth]", error);
  return "Something went wrong. Please try again.";
};

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const typed = String(form.get("email") ?? "");
  try {
    const address = email.parse(typed.trim());
    await guard("login", address, 10);
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithPassword({ email: address, password: String(form.get("password") ?? "") });
    if (error?.code === "email_not_confirmed") return { error: "Confirm your email first. We sent you a link when you registered.", email: typed };
    if (error) return { error: "That email and password don't match.", email: typed };
  } catch (error) {
    return { error: message(error), email: typed };
  }
  redirect(safeNext(form.get("next")));
}

export async function register(_: FormState, form: FormData): Promise<FormState> {
  const typed = String(form.get("email") ?? "");
  let signedIn = false;
  try {
    const address = email.parse(typed.trim());
    const secret = password.parse(form.get("password"));
    const name = z.string().trim().min(1, "Enter your name.").max(120).parse(form.get("name"));
    await guard("register", address, 5);
    if (!(await setting("signups_enabled", true))) return { error: "New registrations are closed right now.", email: typed };
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signUp({
      email: address, password: secret,
      options: { data: { full_name: name }, emailRedirectTo: `${env.appUrl}/auth/callback?next=/dashboard` },
    });
    if (error?.code === "weak_password") return { error: "Choose a stronger password.", email: typed };
    // An address that already has an account gets the same answer, so nobody can test who is registered.
    if (error && error.code !== "user_already_exists") throw error;
    signedIn = Boolean(data.session);
  } catch (error) {
    return { error: message(error), email: typed };
  }
  if (signedIn) redirect("/dashboard");
  return { done: "Check your inbox. We sent a link to confirm your email address." };
}

export async function requestReset(_: FormState, form: FormData): Promise<FormState> {
  try {
    const address = email.parse(String(form.get("email") ?? "").trim());
    await guard("reset", address, 4);
    const supabase = await createClient();
    const { error } = await supabase.auth.resetPasswordForEmail(address, { redirectTo: `${env.appUrl}/auth/callback?next=/reset-password` });
    if (error) console.error("[auth] reset", error.message);
    return { done: "If that address has an account, a reset link is on its way." };
  } catch (error) {
    return { error: message(error) };
  }
}

export async function updatePassword(_: FormState, form: FormData): Promise<FormState> {
  try {
    const secret = password.parse(form.get("password"));
    if (secret !== form.get("confirm")) return { error: "The two passwords don't match." };
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    if (!data.user) return { error: "This link has expired. Request a new one." };
    const { error } = await supabase.auth.updateUser({ password: secret });
    if (error?.code === "same_password") return { error: "Choose a password you haven't used here before." };
    if (error) throw error;
    await supabase.auth.signOut({ scope: "others" });
  } catch (error) {
    return { error: message(error) };
  }
  redirect("/dashboard");
}

export async function signOut() {
  await (await createClient()).auth.signOut({ scope: "local" });
  redirect("/");
}
