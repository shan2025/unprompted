import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Avatar } from "@/components/Avatar";
import { CopyLink } from "@/components/CopyLink";
import { GridSkeleton } from "@/components/ListingCard";
import { BagIcon, GridIcon, GridTile } from "@/components/GridTile";
import { BookmarkIcon } from "@/components/SaveButton";
import { listSaved } from "@/lib/saves";
import { SiteIcon } from "@/components/SiteIcon";
import { FoundingBadge } from "@/components/FoundingBadge";
import { FollowButton } from "@/components/Social";
import { JsonLd } from "@/components/JsonLd";
import { fileUrl } from "@/lib/structured-data";
import { getCurrentUser } from "@/lib/auth";
import { getCreator, hasRealWork } from "@/lib/data";
import { formatDate, siteUrl } from "@/lib/format";
import { linkLabel, siteName } from "@/lib/links";
import { followCounts, followPage, followPageSize, isFollowing, listFollowMembers, searchPosts, type FollowDirection } from "@/lib/journal";

type Props = { params: Promise<{ handle: string }>; searchParams: Promise<{ tab?: string; people?: string; page?: string }> };

// The name and bio give search engines and share previews something to show.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle } = await params;
  const data = await getCreator(handle.toLowerCase());
  if (!data) return { title: `@${handle}`, robots: { index: false } };
  const { creator } = data;
  const description = creator.bio || `Work made by ${creator.name} on Unprompters, with how much AI was involved shown on every piece.`;
  return {
    title: `${creator.name} (@${creator.handle})`,
    description,
    alternates: { canonical: `/u/${creator.handle}` },
    // Demo creators and people with no real work yet stay out of search.
    robots: (await hasRealWork(creator.id)) ? undefined : { index: false },
    openGraph: { siteName: "Unprompters", title: creator.name, description, type: "profile" },
  };
}

export default function CreatorPage({ params, searchParams }: Props) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-10">
      <Suspense fallback={<GridSkeleton />}>
        <Creator params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Creator({ params, searchParams }: Props) {
  const [{ handle }, { tab, people, page: rawPage }] = await Promise.all([params, searchParams]);
  const data = await getCreator(handle.toLowerCase());
  if (!data) notFound();
  const { creator, listings, stats } = data;

  const user = await getCurrentUser();
  const isSelf = user?.id === creator.id;
  const direction = isSelf && (people === "followers" || people === "following") ? people : undefined;
  const page = followPage(rawPage);
  const [posts, counts, following, members] = await Promise.all([
    searchPosts({ authorId: creator.id }),
    followCounts(creator.id),
    user && !isSelf ? isFollowing(user.id, creator.id) : Promise.resolve(false),
    direction ? listFollowMembers(creator.id, direction, page) : [],
  ]);
  function profileHref(people?: FollowDirection, page = 1) {
    const query = new URLSearchParams();
    if (tab === "for-sale" || tab === "saved") query.set("tab", tab);
    if (people) query.set("people", people);
    if (page > 1) query.set("page", String(page));
    return `/u/${creator.handle}${query.size ? `?${query}` : ""}`;
  }
  // Plenty of people are here to look, not to make. Their profile shows the
  // person, without empty work stats or a "for sale" shelf.
  const sells = listings.length > 0;
  const shares = posts.length > 0;
  const makes = sells || shares;
  const profileUrl = `${siteUrl()}/u/${creator.handle}`;

  // Average AI use across everything they've put up. Videos aren't scanned, so they don't count.
  const scored = [...posts.filter((p) => !p.videoUrl).map((p) => p.aiPercent), ...listings.map((l) => l.aiPercent)];
  const avgAi = scored.length ? Math.round(scored.reduce((a, b) => a + b, 0) / scored.length) : null;
  const withEvidence = posts.filter((p) => p.processVerified).length + stats.verified;

  // A tab for each kind of work someone has, and on your own profile a private Saved tab.
  // With a single tab it's a plain heading.
  type TabKey = "journal" | "for-sale" | "saved";
  const tabs = ([
    { key: "journal", label: "Journal", n: posts.length, has: shares || isSelf },
    { key: "for-sale", label: "For sale", n: listings.length, has: sells },
    { key: "saved", label: "Saved", n: 0, has: isSelf },
  ] as const).filter((t) => t.has);
  const showing: TabKey | undefined = tabs.find((t) => t.key === tab)?.key ?? tabs[0]?.key;
  const saved = isSelf && showing === "saved" ? await listSaved(creator.id) : [];
  const tabHref = (key: TabKey) => (key === tabs[0]?.key ? `/u/${creator.handle}` : `/u/${creator.handle}?tab=${key}`);

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "ProfilePage",
          url: profileUrl,
          dateCreated: creator.createdAt.toISOString(),
          mainEntity: {
            "@type": "Person",
            name: creator.name,
            alternateName: `@${creator.handle}`,
            identifier: creator.handle,
            url: profileUrl,
            ...(creator.bio ? { description: creator.bio } : {}),
            ...(creator.avatarFile ? { image: fileUrl(creator.avatarFile) } : {}),
            ...(creator.links.length > 0 ? { sameAs: creator.links } : {}),
            interactionStatistic: { "@type": "InteractionCounter", interactionType: "https://schema.org/FollowAction", userInteractionCount: counts.followers },
          },
        }}
      />
      {/* Laid out like a phone profile: picture and counts side by side, then name, bio, links and actions. */}
      <div className="flex items-center gap-6 sm:gap-12">
        <Avatar name={creator.name} file={creator.avatarFile} className="h-20 w-20 shrink-0 text-3xl sm:h-36 sm:w-36 sm:text-5xl" />
        <div className="min-w-0 flex-1">
          <p className="hidden truncate text-xl sm:block">@{creator.handle}</p>
          <dl className="flex justify-between gap-2 sm:mt-4 sm:justify-start sm:gap-10">
            <Stat label={posts.length + listings.length === 1 ? "work" : "works"} value={posts.length + listings.length} />
            <Stat label={counts.followers === 1 ? "follower" : "followers"} value={counts.followers} href={isSelf ? profileHref("followers") : undefined} current={direction === "followers"} />
            <Stat label="following" value={counts.following} href={isSelf ? profileHref("following") : undefined} current={direction === "following"} />
          </dl>
        </div>
      </div>

      <div className="mt-4">
        <div className="flex items-start justify-between gap-3">
          <h1 className="flex min-w-0 flex-wrap items-center gap-2 break-words text-[15px] font-semibold">
            {creator.name}
            {creator.founding && <FoundingBadge variant="pill" />}
          </h1>
          {/* Your own profile opens Settings from here, as in phone apps: editing, chat, cart, logging out. */}
          {isSelf && (
            <Link href="/settings" aria-label="Settings" title="Settings" className="-mr-2 -mt-2 grid h-10 w-10 shrink-0 place-items-center rounded-full text-ink hover:bg-field">
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            </Link>
          )}
        </div>
        <p className="text-sm text-muted sm:hidden">@{creator.handle}</p>
        {creator.bio && <p className="mt-1 max-w-xl whitespace-pre-line text-[15px] leading-snug">{creator.bio}</p>}
        {creator.links.length > 0 && <ProfileLinks links={creator.links} name={creator.name} />}
        {makes && (
          <p className="mt-2 text-[13px] text-muted">
            {avgAi !== null && (
              <>
                <span className="font-semibold text-human">{avgAi}% AI</span> on average ·{" "}
              </>
            )}
            {withEvidence} with reviewed evidence
            {sells && <> · {stats.sales} {stats.sales === 1 ? "sale" : "sales"}</>} · Joined {formatDate(creator.createdAt)}
          </p>
        )}
      </div>

      <div className="mt-4 flex gap-2 [&_a]:normal-case [&_a]:tracking-normal [&_button]:normal-case [&_button]:tracking-normal">
        {isSelf ? (
          <>
            <Link href="/dashboard/profile" className="btn-ghost flex-1 justify-center px-3 py-2 text-sm font-semibold">
              Edit profile
            </Link>
            <span className="flex flex-1 [&>span]:w-full">
              <CopyLink url={profileUrl} label="Share profile" copiedLabel="Link copied" className="btn-ghost w-full justify-center px-3 py-2 text-sm font-semibold" />
            </span>
            <Link href="/journal/new" aria-label="Share new work" title="Share new work" className="btn-ghost w-10 shrink-0 justify-center p-0">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
                <path d="M12 5v14M5 12h14" />
              </svg>
            </Link>
          </>
        ) : (
          <>
            <div className="flex-1 [&>*]:w-full [&_button]:w-full [&_button]:justify-center">
              <FollowButton handle={creator.handle} following={following} returnTo={`/u/${creator.handle}`} />
            </div>
            <Link href={`/chat?with=${encodeURIComponent(creator.handle)}`} className="btn-ghost flex-1 justify-center px-3 py-2 text-sm font-semibold">
              Message
            </Link>
            <CopyLink url={profileUrl} label="Copy profile link" icon className="btn-ghost h-full w-10 justify-center p-0" />
          </>
        )}
      </div>

      {direction && (
        <section aria-labelledby="profile-people-heading" className="border-b border-line py-6">
          <div className="flex items-center justify-between gap-4">
            <h2 id="profile-people-heading" className="text-lg font-semibold">{direction === "followers" ? "Followers" : "Following"}</h2>
            <Link href={profileHref()} scroll={false} className="btn-ghost min-h-10 px-3">Close</Link>
          </div>
          {members.length ? (
            <ul className="mt-3 max-w-xl divide-y divide-line">
              {members.slice(0, followPageSize).map((person) => (
                <li key={person.id} className="flex items-center justify-between gap-3 py-2">
                  <Link href={`/u/${person.handle}`} className="flex min-w-0 items-center gap-3 rounded-sm hover:underline">
                    <Avatar name={person.name} file={person.avatarFile} className="h-10 w-10 shrink-0" />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{person.name}</span>
                      <span className="block truncate text-sm text-muted">@{person.handle}</span>
                    </span>
                  </Link>
                  <Link href={`/chat?with=${person.handle}`} aria-label={`Message ${person.name}`} className="btn-ghost min-h-10 shrink-0 px-3">Message</Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-ink-soft">{page > 1 ? "No people on this page." : direction === "followers" ? "You don’t have any followers yet." : "You aren’t following anyone yet."}</p>
          )}
          {(page > 1 || members.length > followPageSize) && (
            <nav aria-label="People pages" className="mt-4 flex gap-4 text-sm">
              {page > 1 && <Link href={profileHref(direction, page - 1)} scroll={false} className="underline underline-offset-4">Previous</Link>}
              {members.length > followPageSize && <Link href={profileHref(direction, page + 1)} scroll={false} className="underline underline-offset-4">Next</Link>}
            </nav>
          )}
        </section>
      )}

      {/* Icon tabs over a tight three-column grid of tall covers. */}
      <section className="mt-8 max-sm:-mx-4" aria-label="Work">
        {tabs.length > 0 && (
          <div className="flex border-t border-line">
            {tabs.map(({ key, label, n }) => {
              const active = showing === key;
              const icon = key === "journal" ? <GridIcon className="h-6 w-6" /> : key === "for-sale" ? <BagIcon className="h-6 w-6" /> : <BookmarkIcon className="h-6 w-6" />;
              const name = key === "saved" ? label : `${label} (${n})`;
              const cls = `-mt-px flex flex-1 items-center justify-center gap-2 border-t-2 py-3 text-xs font-semibold uppercase tracking-wider ${active ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink"}`;
              return tabs.length > 1 ? (
                <Link key={key} href={tabHref(key)} scroll={false} aria-current={active ? "page" : undefined} aria-label={name} className={cls}>
                  {icon}
                  <span className="max-sm:sr-only">{label}</span>
                </Link>
              ) : (
                <h2 key={key} className={cls} aria-label={name}>
                  {icon}
                  <span className="max-sm:sr-only">{label}</span>
                </h2>
              );
            })}
          </div>
        )}
        {showing === "saved" ? (
          <>
            <p className="px-4 py-3 text-[13px] text-muted">Only you can see what you&apos;ve saved.</p>
            {saved.length ? (
              <div className="grid grid-cols-3 gap-0.5">
                {saved.map((w, i) => (
                  <GridTile
                    key={`${w.kind}-${w.id}`}
                    href={w.kind === "post" ? `/journal/${w.slug}` : `/listing/${w.slug}`}
                    slug={w.slug}
                    title={w.title}
                    category={w.category}
                    coverFile={w.coverFile}
                    coverTheme={w.coverTheme}
                    coverPattern={w.coverPattern}
                    videoUrl={w.videoUrl}
                    forSale={w.kind === "listing"}
                    eager={i < 6}
                  />
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center px-4 py-12 text-center">
                <span className="grid h-16 w-16 place-items-center rounded-full border-2 border-ink">
                  <BookmarkIcon className="h-7 w-7" />
                </span>
                <p className="mt-4 text-xl font-semibold">Save what you love</p>
                <p className="mt-1 max-w-sm text-sm text-ink-soft">Tap Save on any post or listing to keep it here.</p>
                <Link href="/explore" className="link mt-3 text-sm font-semibold text-ink">
                  Explore work
                </Link>
              </div>
            )}
          </>
        ) : showing === "for-sale" ? (
          <div className="grid grid-cols-3 gap-0.5">
            {listings.map((l, i) => (
              <GridTile key={l.id} href={`/listing/${l.slug}`} slug={l.slug} title={l.title} category={l.category} coverFile={l.coverFile} coverTheme={l.coverTheme} coverPattern={l.coverPattern} forSale eager={i < 6} />
            ))}
          </div>
        ) : showing === "journal" ? (
          <div className="grid grid-cols-3 gap-0.5">
            {posts.map((p, i) => (
              // No menu on the tiles, as in phone apps: the post page has Edit and Delete for its author.
              <GridTile key={p.id} href={`/journal/${p.slug}`} slug={p.slug} title={p.title} category={p.category} coverFile={p.coverFile} coverTheme={p.coverTheme} coverPattern={p.coverPattern} videoUrl={p.videoUrl} views={p.views} eager={i < 6} />
            ))}
            {isSelf && <ShareSlot first={!shares} />}
          </div>
        ) : (
          <p className="border-t border-line px-4 py-12 text-center text-ink-soft">{creator.name.split(" ")[0]} hasn&apos;t shared any work yet.</p>
        )}
      </section>
    </>
  );
}

function Stat({ label, value, href, current }: { label: string; value: number; href?: string; current?: boolean }) {
  // The number reads first, but the label comes first for screen readers, as a list needs.
  const cls = "flex flex-col-reverse items-center sm:flex-row-reverse sm:gap-1.5";
  const body = (
    <>
      <dt className="text-sm text-ink-soft">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums leading-tight">{value}</dd>
    </>
  );
  return href ? (
    <Link href={href} scroll={false} aria-current={current ? "true" : undefined} className={`${cls} hover:opacity-70`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** The first link in full and the rest behind "and N more", as phone profiles show them. */
function ProfileLinks({ links, name }: { links: string[]; name: string }) {
  const link = (href: string) => (
    // Links people add themselves: no ranking credit, and the new tab can't reach back.
    <a href={href} target="_blank" rel="nofollow ugc noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink hover:underline">
      <SiteIcon site={siteName(href)} className="h-4 w-4" />
      {linkLabel(href)}
    </a>
  );
  if (links.length === 1) return <div className="mt-1">{link(links[0])}</div>;
  return (
    <details className="group mt-1" aria-label={`${name} elsewhere`}>
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-1 text-sm [&::-webkit-details-marker]:hidden">
        {link(links[0])}
        <span className="font-semibold text-ink group-open:hidden">and {links.length - 1} more</span>
      </summary>
      <ul className="mt-1 space-y-1">
        {links.slice(1).map((l) => (
          <li key={l}>{link(l)}</li>
        ))}
      </ul>
    </details>
  );
}

/** Only on your own profile: an open slot in the grid that leads to sharing something. */
function ShareSlot({ first = false }: { first?: boolean }) {
  return (
    <Link
      href="/journal/new"
      className="group flex aspect-[3/4] flex-col items-center justify-center gap-2 border border-dashed border-[#c9c9c9] p-3 text-center transition-colors hover:border-ink hover:bg-[#fafafa]"
    >
      <span className="grid h-12 w-12 place-items-center rounded-full border border-ink-soft text-ink-soft group-hover:border-ink group-hover:text-ink">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
          <path d="M12 5v14M5 12h14" />
        </svg>
      </span>
      <span className="text-sm font-medium sm:text-lg">{first ? "Share your first work" : "Share new work"}</span>
      <span className="max-w-[26ch] text-sm leading-relaxed text-muted max-sm:hidden">Writing, video, craft or code. Show how you made it.</span>
    </Link>
  );
}
