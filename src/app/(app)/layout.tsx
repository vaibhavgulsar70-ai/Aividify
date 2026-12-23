import { Shell } from "@/components/app/shell";
import { Notice } from "@/components/ui";
import { getAccount } from "@/lib/auth";
import { setting } from "@/lib/jobs/worker";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [{ profile, plan, credits }, announcement] = await Promise.all([getAccount(), setting("announcement", "")]);
  return (
    <Shell credits={credits} planName={plan.name} isAdmin={profile.role === "admin"} announcement={announcement}>
      {profile.suspended && <div className="mb-6"><Notice tone="bad">Your account is suspended. You can still see your work, but you can&apos;t create or change anything. Email the team if this is a mistake.</Notice></div>}
      {children}
    </Shell>
  );
}
