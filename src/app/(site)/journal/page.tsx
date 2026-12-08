import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PostGrid, PostGridSkeleton } from "@/components/PostCard";
import { ShowMore } from "@/components/ShowMore";
import { getCurrentUser } from "@/lib/auth";
import { CATEGORIES, categoryLabel, isCategory } from "@/lib/categories";
import { usedCategories } from "@/lib/data";
import { searchPosts } from "@/lib/journal";
import { batches, firstBatches } from "@/lib/paging";

export const metadata: Metadata = {
  title: "Journal",
  description: "Articles, poems, art, films, process notes and ideas from the people who make them. Every post shows how much AI was involved.",
  alternates: { canonical: "/journal" },
};

type Params = Record<string, string | string[] | undefined>;

// Stagger delay for the intro animations in globals.css.
const d = (ms: number) => ({ "--d": `${ms}ms` }) as React.CSSProperties;

export default function JournalPage({ searchParams }: { searchParams: Promise<Params> }) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-12">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4 sm:mb-8">
        <div>
          <h1 className="intro-rise text-[28px] font-light sm:text-5xl">Journal</h1>
          <p className="intro-rise mt-2 max-w-2xl text-ink-soft sm:mt-3 sm:text-lg" style={d(80)}>
            Articles, poems, sketches, films, process notes and ideas from the people who make them. Every post shows
            how much AI was involved.
          </p>
        </div>
        <Link href="/journal/new" className="btn-ghost intro-rise" style={d(220)}>
          Share your work
        </Link>
      </div>
      <Suspense fallback={<PostGridSkeleton />}>
        <Feed searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function one(v: string | string[] | undefined) {
  return Array.isArray(v) ? v[0] : v;
}

// One batch of posts; "Show more" adds another (lib/paging.ts).
const BATCH = 60;

function feedHref(params: { tab?: string; category?: string; q?: string; more?: number }) {
  const qs = new URLSearchParams();
  if (params.tab === "following") qs.set("tab", "following");
  if (params.category) qs.set("category", params.category);
  if (params.q) qs.set("q", params.q);
  if (params.more) qs.set("more", String(params.more));
  return qs.size ? `/journal?${qs}` : "/journal";
}

async function Feed({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const q = one(params.q)?.trim().slice(0, 100) ?? "";
  const rawCategory = one(params.category) ?? "";
  const category = isCategory(rawCategory) ? rawCategory : "";
  const tab = one(params.tab) === "following" ? "following" : "everyone";
  const user = await getCurrentUser();

  const shown = batches(params.more);
  const [found, available] = await Promise.all([
    tab === "following" && !user
      ? []
      : searchPosts({ q, category, followedBy: tab === "following" ? user!.id : undefined, limit: shown * BATCH + 1 }),
    usedCategories("journal"),
  ]);
  const { items: posts, more } = firstBatches(found, shown * BATCH);
  // Chips for categories with posts in them, plus the one picked, so it can be cleared.
  const chips = CATEGORIES.filter((c) => available.includes(c.id) || c.id === category);

  return (
    <>
      <div className="intro-rise mb-6 flex flex-wrap items-center gap-6 border-b border-line" style={d(280)}>
        {(["everyone", "following"] as const).map((t) => (
          <Link
            key={t}
            href={feedHref({ tab: t, category, q })}
            aria-current={tab === t ? "page" : undefined}
            className={`-mb-px border-b-2 pb-3 text-[15px] font-semibold ${
              tab === t ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {t === "everyone" ? "Everyone" : "Following"}
          </Link>
        ))}
        <form className="mb-3 ml-auto flex w-full gap-2 sm:w-auto" role="search">
          {tab === "following" && <input type="hidden" name="tab" value="following" />}
          {category && <input type="hidden" name="category" value={category} />}
          <input name="q" type="search" enterKeyHint="search" defaultValue={q} placeholder="Search posts" className="field sm:w-64" aria-label="Search posts" />
          {/* Phones submit with the keyboard's search key. */}
          <button className="btn-ghost max-sm:hidden">Search</button>
        </form>
      </div>

      <div className="intro-rise mb-6 flex gap-2 overflow-x-auto no-scrollbar pb-1" style={d(340)}>
        <Chip href={feedHref({ tab, q })} active={!category}>
          All
        </Chip>
        {chips.map((c) => (
          <Chip key={c.id} href={feedHref({ tab, category: c.id, q })} active={category === c.id}>
            {c.label}
          </Chip>
        ))}
      </div>

      {tab === "following" && !user ? (
        <div className="card p-10 text-center">
          <p className="font-display text-xl font-medium">Follow people to build your own feed.</p>
          <p className="mt-2 text-ink-soft">
            <Link href="/login?next=%2Fjournal%3Ftab%3Dfollowing" className="link font-semibold text-ink">
              Log in
            </Link>{" "}
            to see posts from the creators you follow.
          </p>
        </div>
      ) : posts.length > 0 ? (
        <>
          <PostGrid posts={posts} reveal story />
          {more && <ShowMore href={feedHref({ tab, category, q, more: shown + 1 })} />}
        </>
      ) : (
        <div className="card p-10 text-center">
          <p className="font-display text-xl font-medium">
            {tab === "following" ? "Nothing from the people you follow yet." : category ? `No ${categoryLabel(category).toLowerCase()} posts yet.` : "No posts yet."}
          </p>
          <p className="mt-2 text-ink-soft">
            {tab === "following" ? (
              <>
                Find creators on the{" "}
                <Link href="/journal" className="link font-semibold text-ink">
                  Everyone
                </Link>{" "}
                tab and follow them from their profile.
              </>
            ) : (
              <>
                <Link href="/journal/new" className="link font-semibold text-ink">
                  Write the first one
                </Link>
                .
              </>
            )}
          </p>
        </div>
      )}
    </>
  );
}

function Chip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-[color,background-color,border-color,scale] duration-150 ease-out active:scale-[0.97] ${
        active ? "border-ink bg-ink text-paper" : "border-line text-ink-soft hover:border-ink"
      }`}
    >
      {children}
    </Link>
  );
}
