import Link from "next/link";
import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth";
import { cartCount } from "@/lib/cart";
import { isCreator } from "@/lib/data";
import { Avatar } from "./Avatar";
import { HideOnPath } from "./HideOnPath";
import { Logo, Mark } from "./Logo";
import { NavLink } from "./NavLink";

// Wide screens put the sections next to the logo; phones get them in the
// bottom tab bar (TabBar) and keep a slim bar up top, pinned like an app's.
// Posting tools appear as the screen widens; anything hidden here is also
// reachable from the tab bar, the Settings page (from your profile), the dashboard or the footer.
export function Header() {
  return (
    <header className="site-header sticky top-0 z-40 border-b border-line bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur md:static md:bg-white md:backdrop-blur-none">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4 sm:max-md:gap-6 sm:max-md:px-8 md:h-[72px] lg:gap-10 lg:px-8">
        <Link href="/" aria-label="Unprompters home" className="shrink-0">
          {/* Phones show the mark with a bold wordmark, like an app's title bar. */}
          <span className="inline-flex items-center gap-2 text-ink md:hidden">
            <Mark className="h-[26px] w-[26px]" />
            <span className="hidden text-[19px] font-extrabold tracking-[-0.02em] min-[384px]:inline">Unprompters</span>
          </span>
          <span className="hidden md:inline-flex">
            <Logo />
          </span>
        </Link>
        <nav className="hidden items-center gap-4 whitespace-nowrap text-[15px] text-ink md:flex lg:gap-8">
          <NavLink href="/explore">Explore</NavLink>
          <NavLink href="/marketplace">Marketplace</NavLink>
          <NavLink href="/journal">Journal</NavLink>
          <NavLink href="/standard" className="hidden xl:inline">
            How scoring works
          </NavLink>
          <NavLink href="/ai-writing-check" className="hidden xl:inline">AI Checker</NavLink>
        </nav>
        <div className="ml-auto">
          <Suspense fallback={<div className="h-11 w-36" />}>
            <UserMenu />
          </Suspense>
        </div>
      </div>
    </header>
  );
}

async function UserMenu() {
  const user = await getCurrentUser();

  if (!user) {
    return (
      <div className="flex items-center gap-3.5 whitespace-nowrap sm:gap-6">
        <HideOnPath path="/login">
          <Link href="/login" className="text-[13px] font-semibold uppercase tracking-[0.08em] hover:opacity-60 max-md:text-[15px] max-md:normal-case max-md:tracking-normal">
            Log in
          </Link>
        </HideOnPath>
        <HideOnPath path={["/start", "/signup"]}>
          <Link href="/start" className="btn-primary px-4 py-2.5 sm:px-5 sm:py-3">
            Get started
          </Link>
        </HideOnPath>
      </div>
    );
  }

  // People here to explore don't see posting tools until they've shared something.
  // Settings, from their profile, keeps a way in for when they do.
  const [creator, inCart] = await Promise.all([isCreator(user.id), cartCount(user.id)]);

  return (
    <div className="flex items-center gap-3.5 whitespace-nowrap sm:gap-6">
      {creator && (
        <>
          <HideOnPath path="/journal/new">
            <Link href="/journal/new" className="btn-ghost hidden px-5 py-3 lg:inline-flex">
              Share
            </Link>
          </HideOnPath>
          {/* Sharing and selling are both "post something" pages; neither needs a Sell button on top. */}
          <HideOnPath path={["/sell", "/journal/new"]}>
            {/* A light outlined pill on phones, so the feed stays the loudest thing on screen. */}
            <Link
              href="/sell"
              className="inline-flex h-9 items-center rounded-full border-[1.5px] border-ink px-3.5 text-[13px] font-bold uppercase tracking-[0.06em] max-md:text-sm max-md:font-semibold max-md:normal-case max-md:tracking-normal text-ink transition-[scale] duration-150 ease-out active:scale-[0.97] md:hidden"
            >
              Sell
            </Link>
            <Link href="/sell" className="btn-primary hidden px-5 py-3 md:inline-flex">
              Sell
            </Link>
          </HideOnPath>
        </>
      )}
      {/* Only once there's something in it. An empty cart is on the Settings page. */}
      {inCart > 0 && (
        <Link href="/cart" aria-label={`Cart, ${inCart} ${inCart === 1 ? "thing" : "things"}`} className="relative -m-1.5 p-1.5 hover:opacity-60">
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M2.5 4h2.8l2.4 11.2h10.6L20.5 7.5H6" />
            <circle cx="9" cy="19.2" r="1.3" />
            <circle cx="17" cy="19.2" r="1.3" />
          </svg>
          <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-ink px-1 text-[11px] font-bold leading-none text-paper tabular-nums">{inCart}</span>
        </Link>
      )}
      {/* Straight to your profile, as in phone apps. Settings (editing, chat, cart, logging out) open from the menu button there. */}
      <Link href={`/u/${user.handle}`} aria-label="Your profile" className="block rounded-full hover:opacity-80">
        <Avatar name={user.name} file={user.avatarFile} className="h-8 w-8 text-xs ring-[1.5px] ring-ink md:h-10 md:w-10 md:text-sm md:ring-0" />
      </Link>
    </div>
  );
}
