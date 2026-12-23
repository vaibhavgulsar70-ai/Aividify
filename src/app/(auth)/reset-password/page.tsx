import type { Metadata } from "next";
import { AuthForm } from "@/components/app/auth-form";

export const metadata: Metadata = { title: "New password" };

export default function ResetPage() {
  return <AuthForm kind="reset" />;
}
