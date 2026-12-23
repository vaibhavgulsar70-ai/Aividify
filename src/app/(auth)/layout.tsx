import Link from "next/link";
import { Logo } from "@/components/ui";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="studio-ground flex min-h-dvh flex-col px-5 py-6">
      <Link href="/" className="self-start" aria-label="Aividify home"><Logo className="text-xl" /></Link>
      <div className="m-auto w-full max-w-md py-10">{children}</div>
    </main>
  );
}
