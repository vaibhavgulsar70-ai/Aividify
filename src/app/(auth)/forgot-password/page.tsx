import type { Metadata } from "next";
import { AuthForm } from "@/components/app/auth-form";

export const metadata: Metadata = { title: "Reset password" };

export default function ForgotPage() {
  return <AuthForm kind="forgot" />;
}
