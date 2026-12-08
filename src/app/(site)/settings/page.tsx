import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Avatar } from "@/components/Avatar";
import { LogoutButton } from "@/components/LogoutButton";
import { requireUser } from "@/lib/auth";
import { isCreator } from "@/lib/data";
import { devAccountsEnabled } from "@/lib/dev-accounts";

export const metadata: Metadata = { title: "Settings", robots: { index: false } };

// Reached from the menu button on your own profile, as in phone apps. It holds
// everything the old account dropdown did, as a full page that's easy to tap.
export default function SettingsPage() {
  return (
    <div className="mx-auto max-w-xl px-4 pb-12 pt-4 sm:px-6 sm:pt-10">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-field" />}>
        <Settings />
      </Suspense>
    </div>
  );
}

type Row = { href: string; label: string; icon: React.ReactNode; hint?: string };

async function Settings() {
  const user = await requireUser("/settings");
  const [creator, devAccounts] = await Promise.all([isCreator(user.id), devAccountsEnabled()]);

  const groups: { title: string; rows: Row[] }[] = [
    {
      title: "Your account",
      rows: [
        { href: "/dashboard/profile", label: "Edit profile", hint: "Photo, name, bio, links, login and notifications", icon: <Icon d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0" /> },
        { href: "/dashboard", label: creator ? "Dashboard" : "Your account", hint: creator ? "Views, sales, orders and your listings" : "Orders, purchases and questions", icon: <Icon d="M4 20V10M10 20V4M16 20v-7M22 20H2" /> },
        { href: "/saved", label: "Saved", icon: <Icon d="M6 3h12v18l-6-5-6 5z" /> },
      ],
    },
    {
      title: "Activity",
      rows: [
        { href: "/chat", label: "Chat", icon: <Icon d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /> },
        { href: "/cart", label: "Cart", icon: <Icon d="M2.5 4h2.8l2.4 11.2h10.6L20.5 7.5H6M9 19.2h.01M17 19.2h.01" /> },
        creator
          ? { href: "/sell", label: "Sell something", icon: <Icon d="M5 8h14l-1 12H6L5 8zM9 8V6a3 3 0 0 1 6 0v2" /> }
          : { href: "/journal/new", label: "Share your work", icon: <Icon d="M12 5v14M5 12h14" /> },
      ],
    },
    {
      title: "Tools",
      rows: [
        { href: "/ai-writing-check", label: "AI Checker", hint: "Does a piece of writing look AI-generated?", icon: <Icon d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4" /> },
        ...(user.role === "admin" ? [{ href: "/admin", label: "Review queue", icon: <Icon d="M9 12l2 2 4-4M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z" /> }] : []),
      ],
    },
    {
      title: "About Unprompters",
      rows: [
        { href: "/about", label: "About", icon: <Icon d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01" /> },
        { href: "/standard", label: "How scoring works", icon: <Icon d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z" /> },
        { href: "/terms", label: "Terms", icon: <Icon d="M7 3h7l5 5v13H7zM14 3v5h5" /> },
        { href: "/privacy", label: "Privacy", icon: <Icon d="M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4" /> },
        { href: "/refunds", label: "Refunds", icon: <Icon d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5" /> },
        { href: "/contact", label: "Contact", icon: <Icon d="M4 6h16v12H4zM4 7l8 6 8-6" /> },
      ],
    },
  ];

  return (
    <>
      <div className="flex items-center gap-2">
        <Link href={`/u/${user.handle}`} aria-label="Back to your profile" className="-ml-2 grid h-10 w-10 place-items-center rounded-full hover:bg-field">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </Link>
        <h1 className="text-xl font-semibold">Settings</h1>
      </div>

      <Link href={`/u/${user.handle}`} className="mt-4 flex items-center gap-3 rounded-xl border border-line p-3 hover:bg-field">
        <Avatar name={user.name} file={user.avatarFile} className="h-12 w-12 shrink-0 text-lg" />
        <span className="min-w-0">
          <span className="block truncate font-semibold">{user.name}</span>
          <span className="block truncate text-sm text-muted">@{user.handle}</span>
        </span>
      </Link>

      {groups.map((g) => (
        <section key={g.title} className="mt-6">
          <h2 className="px-1 text-[13px] font-semibold text-muted">{g.title}</h2>
          <ul className="mt-1.5 divide-y divide-line overflow-hidden rounded-xl border border-line">
            {g.rows.map((r) => (
              <li key={r.href}>
                <Link href={r.href} className="flex min-h-14 items-center gap-3 px-3.5 py-2.5 hover:bg-field active:bg-field">
                  <span className="text-ink-soft">{r.icon}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px]">{r.label}</span>
                    {r.hint && <span className="block truncate text-[13px] text-muted">{r.hint}</span>}
                  </span>
                  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M9 5l7 7-7 7" />
                  </svg>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <section className="mt-6 overflow-hidden rounded-xl border border-line">
        {devAccounts && (
          <Link href="/login" className="flex min-h-14 items-center border-b border-line px-3.5 text-[15px] hover:bg-field">
            Switch test account
          </Link>
        )}
        <LogoutButton className="flex min-h-14 w-full items-center px-3.5 text-left text-[15px] font-semibold text-heavy hover:bg-field" />
      </section>
    </>
  );
}

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}
