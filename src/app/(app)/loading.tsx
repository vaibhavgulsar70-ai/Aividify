export default function Loading() {
  return (
    <div role="status" aria-label="Loading" className="space-y-5">
      <div className="h-9 w-56 animate-pulse rounded-lg bg-raised" />
      <div className="grid gap-5 lg:grid-cols-2"><div className="h-64 animate-pulse rounded-2xl bg-raised/50" /><div className="h-64 animate-pulse rounded-2xl bg-raised/50" /></div>
    </div>
  );
}
