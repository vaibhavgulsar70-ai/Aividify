"use client";
import clsx from "clsx";
import { BadgeDollarSign, Clapperboard, Coins, Film, Gauge, LifeBuoy, LogOut, Menu, Megaphone, ScissorsLineDashed, ScrollText, Shield, UserRound, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { signOut } from "@/app/(auth)/actions";
import { Logo } from "@/components/ui";
import { number } from "@/lib/format";

const GROUPS = [
  { name: "Create", items: [
    { href: "/studio/text", match: /^\/studio(?!\/(story|ads))/, label: "Studio", icon: Clapperboard },
    { href: "/studio/story", label: "Story to video", icon: ScrollText },
    { href: "/studio/ads", label: "Advertisements", icon: Megaphone },
    { href: "/editor", label: "Video editor", icon: ScissorsLineDashed },
  ] },
  { name: "Library", items: [
    { href: "/dashboard", label: "Dashboard", icon: Gauge },
    { href: "/creations", label: "My creations", icon: Film },
  ] },
  { name: "Account", items: [
    { href: "/pricing", label: "Plans", icon: BadgeDollarSign },
    { href: "/credits", label: "Credits", icon: Coins },
    { href: "/profile", label: "Profile", icon: UserRound },
    { href: "/help", label: "Help and support", icon: LifeBuoy },
  ] },
];

export function Shell({ children, credits, planName, isAdmin, announcement }: { children: React.ReactNode; credits: number; planName: string; isAdmin: boolean; announcement: string }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const groups = isAdmin ? [...GROUPS, { name: "Platform", items: [{ href: "/admin", label: "Admin", icon: Shield }] }] : GROUPS;

  const nav = (
    <nav aria-label="App" className="flex-1 space-y-6 overflow-y-auto px-3 py-4">
      {groups.map((group) => (
        <div key={group.name}>
          <p className="mb-1.5 px-3 text-[13px] text-faint">{group.name}</p>
          {group.items.map((item) => {
            const active = "match" in item && item.match instanceof RegExp ? item.match.test(path) : path === item.href || path.startsWith(`${item.href}/`);
            return (
              <Link key={item.href} href={item.href} onClick={() => setOpen(false)} aria-current={active ? "page" : undefined}
                className={clsx("flex h-10 items-center gap-3 rounded-lg px-3 text-[15px] transition", active ? "bg-raised font-medium text-ink shadow-[inset_0_0_0_1px_rgb(154_107_255/0.35)]" : "text-soft hover:bg-raised/50 hover:text-ink")}>
                <item.icon className={clsx("size-[18px]", active && "text-violet")} strokeWidth={1.8} />{item.label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
  const foot = (
    <div className="space-y-2 border-t border-line/60 p-3">
      <Link href="/credits" className="block rounded-xl bg-raised/60 px-3.5 py-3 hover:bg-raised">
        <span className="block text-[13px] text-faint">{planName} plan</span>
        <span className="font-display text-xl font-bold tabular-nums">{number(credits)}</span> <span className="text-soft">credits</span>
      </Link>
      <form action={signOut}>
        <button type="submit" className="flex h-10 w-full items-center gap-3 rounded-lg px-3 text-[15px] text-soft hover:bg-raised/50 hover:text-ink"><LogOut className="size-[18px]" />Sign out</button>
      </form>
    </div>
  );

  return (
    <div className="studio-ground min-h-dvh lg:pl-60">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-line/60 bg-void/60 backdrop-blur-xl lg:flex">
        <Link href="/dashboard" className="px-5 pt-5" aria-label="Aividify dashboard"><Logo /></Link>
        {nav}{foot}
      </aside>
      <div className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line/60 bg-void/80 px-4 backdrop-blur-xl lg:hidden">
        <Link href="/dashboard" aria-label="Aividify dashboard"><Logo /></Link>
        <div className="flex items-center gap-2">
          <Link href="/credits" className="rounded-lg bg-raised px-2.5 py-1 text-sm tabular-nums">{number(credits)} credits</Link>
          <button type="button" aria-label="Open menu" aria-expanded={open} onClick={() => setOpen(true)} className="grid size-11 place-items-center"><Menu className="size-6" /></button>
        </div>
      </div>
      {open && (
        <div className="fixed inset-0 z-40 bg-void/80 lg:hidden" onClick={() => setOpen(false)}>
          <div className="ml-auto flex h-full w-72 max-w-[85vw] flex-col border-l border-line bg-navy" onClick={(e) => e.stopPropagation()}>
            <button type="button" aria-label="Close menu" onClick={() => setOpen(false)} className="mt-1.5 mr-3 grid size-11 place-items-center self-end"><X className="size-6" /></button>
            {nav}{foot}
          </div>
        </div>
      )}
      {announcement && <p role="status" className="border-b border-violet/30 bg-violet/12 px-5 py-2.5 text-center text-[15px]">{announcement}</p>}
      <main className="mx-auto w-full max-w-[1400px] px-4 py-7 sm:px-7 lg:py-9">{children}</main>
    </div>
  );
}
