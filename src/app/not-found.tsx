import { ButtonLink, Logo } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="studio-ground grid min-h-dvh place-content-center justify-items-center gap-4 px-6 text-center">
      <Logo />
      <h1 className="mt-4 text-4xl font-bold">This page isn&apos;t here</h1>
      <p className="max-w-[44ch] text-soft">It may have been deleted, or the address might have a typo.</p>
      <ButtonLink href="/dashboard" variant="primary">Go to the dashboard</ButtonLink>
    </main>
  );
}
