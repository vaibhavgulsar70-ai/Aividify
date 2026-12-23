import type { Metadata } from "next";
import { AuthForm } from "@/components/app/auth-form";
import { safeNext } from "@/lib/safe-next";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; problem?: string }> }) {
  const { next, problem } = await searchParams;
  return <AuthForm kind="login" next={safeNext(next)} notice={problem === "link" ? "That link has expired or was opened in a different browser. Sign in, or request a new one." : undefined} />;
}
