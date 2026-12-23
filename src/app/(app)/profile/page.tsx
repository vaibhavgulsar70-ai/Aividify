import type { Metadata } from "next";
import { DeleteAccount, ProfileForm } from "@/components/app/profile-forms";
import { Badge, ButtonLink, PageHeader, Panel } from "@/components/ui";
import { getAccount } from "@/lib/auth";
import { date, number, resolutionLabel } from "@/lib/format";

export const metadata: Metadata = { title: "Profile" };

export default async function ProfilePage() {
  const { profile, plan, subscription } = await getAccount();
  const limits = [
    ["Monthly credits", number(plan.monthly_credits)], ["Generations per day", number(plan.daily_generations)], ["At the same time", plan.max_concurrent_jobs],
    ["Highest resolution", resolutionLabel(plan.max_resolution)], ["Longest shot", `${plan.max_duration} seconds`], [subscription.cancel_at_period_end ? "Ends" : "Renews", date(subscription.current_period_end)],
  ];
  return (
    <>
      <PageHeader title="Profile">Member since {date(profile.created_at)}</PageHeader>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <ProfileForm name={profile.full_name} company={profile.company} email={profile.email} />
        <div className="space-y-5">
          <Panel>
            <div className="flex items-center justify-between"><h2 className="text-xl font-semibold">{plan.name} plan</h2><Badge tone={subscription.status === "active" ? "good" : "warn"}>{subscription.status.replace("_", " ")}</Badge></div>
            <dl className="mt-4 divide-y divide-line/60">{limits.map(([k, v]) => <div key={k} className="flex justify-between py-2.5"><dt className="text-soft">{k}</dt><dd className="font-medium">{v}</dd></div>)}</dl>
            <ButtonLink href="/pricing" className="mt-4 w-full">Change plan</ButtonLink>
          </Panel>
          <Panel><h2 className="text-xl font-semibold">Password</h2><p className="mt-1 mb-4 text-soft">Changing it signs you out on your other devices.</p><ButtonLink href="/reset-password">Change password</ButtonLink></Panel>
          <Panel><h2 className="text-xl font-semibold">Delete account</h2><p className="mt-1 mb-4 text-soft">Erases everything you have made and uploaded.</p><DeleteAccount /></Panel>
        </div>
      </div>
    </>
  );
}
