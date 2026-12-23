"use client";
import { Button } from "@/components/ui";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="grid min-h-[70dvh] place-content-center justify-items-center gap-4 px-6 text-center">
      <h1 className="text-3xl font-bold">Something broke on our side</h1>
      <p className="max-w-[46ch] text-soft">Your work and credits are safe. Try again, and tell support if it keeps happening.{error.digest && ` Mention code ${error.digest}.`}</p>
      <Button variant="primary" onClick={reset}>Try again</Button>
    </main>
  );
}
