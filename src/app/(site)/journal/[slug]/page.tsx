import { EvidenceReview } from "@/components/EvidenceReview";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { Suspense } from "react";
import { AskCreator } from "@/components/AskCreator";
import { Avatar } from "@/components/Avatar";
import { CommentForm } from "@/components/CommentForm";
import { Cover } from "@/components/Cover";
import { Reveal } from "@/components/Reveal";
import { DeleteCommentButton } from "@/components/DeleteCommentButton";
import { DeletePostButton } from "@/components/DeletePostButton";
import { EvidenceSource } from "@/components/EvidenceSource";
import { FlagForm } from "@/components/FlagForm";
import { JsonLd } from "@/components/JsonLd";
import { ScoreCard } from "@/components/Score";
import { SegmentView } from "@/components/SegmentView";
import { AppreciateButton, FollowButton } from "@/components/Social";
import { VideoPlayer } from "@/components/VideoPlayer";
import { getCurrentUser } from "@/lib/auth";
import { isSaved } from "@/lib/saves";
import { SaveButton } from "@/components/SaveButton";
import { categoryLabel } from "@/lib/categories";
import { formatDate, plural, siteUrl, snippet } from "@/lib/format";
import { worthIndexing } from "@/lib/indexing";
import { getPost, getPostActivity, isFollowing } from "@/lib/journal";
import { clientIp } from "@/lib/rate-limit";
import { EVIDENCE_KINDS } from "@/lib/scoring";
import { recordView } from "@/lib/views";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const row = await getPost(slug);
  if (!row || row.post.status !== "published") return { title: "Journal", robots: { index: false } };
  const { post, author } = row;
  // Search results show about 155 characters: the work itself comes first, the AI share after.
  const score = ` · ${post.aiPercent}% AI`;
  const description = `${snippet(summaryText(post, author.name), 155 - score.length)}${score}`;
  return {
    title: post.title,
    description,
    alternates: { canonical: `/journal/${post.slug}` },
    // Demo posts and very short posts with nothing to look at stay out of search (indexing.ts).
    robots: post.isDemo || !worthIndexing(post) ? { index: false } : undefined,
    // The picture comes from opengraph-image.tsx, which wins over anything set here.
    openGraph: {
      siteName: "Unprompters",
      title: post.title,
      description,
      type: "article",
      publishedTime: post.createdAt.toISOString(),
      modifiedTime: (post.updatedAt ?? post.createdAt).toISOString(),
      authors: [`${siteUrl()}/u/${author.handle}`],
    },
  };
}

/** What the post is about, in words: the subtitle, else the writing, else what kind of work it is. */
function summaryText(post: { subtitle: string; body: string; category: string }, authorName: string) {
  return post.subtitle.trim() || post.body.trim() || `${categoryLabel(post.category)} by ${authorName}`;
}

export default function PostPage(props: Props) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Suspense fallback={<PostSkeleton />}>
        <PostView {...props} />
      </Suspense>
    </div>
  );
}

async function PostView({ params, searchParams }: Props) {
  const { slug } = await params;
  const query = await searchParams;
  const row = await getPost(slug);
  if (!row) notFound();

  const { post, author } = row;
  const user = await getCurrentUser();
  const isAuthor = user?.id === post.authorId;
  const isAdmin = user?.role === "admin";
  if (post.status !== "published" && !isAuthor && !isAdmin) notFound();

  const path = `/journal/${post.slug}`;
  const [activity, following, saved] = await Promise.all([
    getPostActivity(post.id, user?.id ?? null),
    user && !isAuthor ? isFollowing(user.id, author.id) : Promise.resolve(false),
    user ? isSaved(user.id, "post", post.id) : Promise.resolve(false),
  ]);
  const { analysis, evidence } = post;
  const isPublished = post.status === "published";

  // Count the view once the page is sent. Authors reading their own post and
  // link prefetches don't count. Request data has to be read here, not inside after().
  const h = await headers();
  if (isPublished && !isAuthor && !h.get("next-router-prefetch")) {
    const who = { userId: user?.id ?? null, ip: await clientIp(), userAgent: h.get("user-agent") ?? "" };
    after(() => recordView(post.id, who).catch(() => {}));
  }

  return (
    <>
      {isPublished && !post.isDemo && (
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@type": "Article",
            headline: post.title,
            description: snippet(summaryText(post, author.name), 300),
            // The photo itself, as the page shows it. Without one, crawlers take the share card from og:image
            // (its address carries a suffix Next.js generates, so it isn't repeated here).
            ...(post.coverFile && !post.videoUrl && { image: `${siteUrl()}/api/files/${post.coverFile}` }),
            datePublished: post.createdAt.toISOString(),
            dateModified: (post.updatedAt ?? post.createdAt).toISOString(),
            author: { "@type": "Person", name: author.name, url: `${siteUrl()}/u/${author.handle}` },
            publisher: { "@type": "Organization", name: "Unprompters", url: siteUrl() },
            mainEntityOfPage: `${siteUrl()}${path}`,
            url: `${siteUrl()}${path}`,
          }}
        />
      )}
      {isPublished && !post.isDemo && (
        // The same trail as the breadcrumb above the title.
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Journal", item: `${siteUrl()}/journal` },
              { "@type": "ListItem", position: 2, name: categoryLabel(post.category), item: `${siteUrl()}/journal?category=${post.category}` },
              { "@type": "ListItem", position: 3, name: post.title },
            ],
          }}
        />
      )}
      <Banner status={post.status} created={query.created === "1"} updated={query.updated === "1"} isAuthor={isAuthor} />

      <nav className="mb-4 text-sm text-muted" aria-label="Breadcrumb">
        <Link href="/journal" className="hover:text-ink">
          Journal
        </Link>
        <span className="mx-2">/</span>
        <Link href={`/journal?category=${post.category}`} className="hover:text-ink">
          {categoryLabel(post.category)}
        </Link>
      </nav>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_340px]">
        <article className="min-w-0">
          <h1 className="intro-rise text-[28px] font-light leading-tight sm:text-5xl">{post.title}</h1>
          {post.subtitle && (
            <p className="intro-rise mt-3 text-xl leading-relaxed text-ink-soft" style={{ "--d": "80ms" } as React.CSSProperties}>
              {post.subtitle}
            </p>
          )}
          <p className="intro-rise mt-3 text-ink-soft" style={{ "--d": "160ms" } as React.CSSProperties}>
            by{" "}
            <Link href={`/u/${author.handle}`} className="link font-semibold text-ink">
              {author.name}
            </Link>{" "}
            · {formatDate(post.createdAt)}
            {isAuthor && (
              <>
                {" "}
                ·{" "}
                <Link href={`${path}/edit`} className="link text-sm font-semibold text-ink">
                  Edit
                </Link>
              </>
            )}
            {post.isDemo && <span className="ml-2 rounded bg-line/70 px-1.5 py-0.5 text-[11px] font-semibold text-muted">DEMO POST</span>}
          </p>

          {post.videoUrl && <VideoPlayer link={post.videoUrl} title={post.title} />}

          {/* A chosen theme or pattern gives a post without an image a drawn cover. */}
          {(post.coverFile || post.coverTheme || post.coverPattern) && !post.videoUrl && (
            <Reveal className={`card mt-6 overflow-hidden ${post.coverFile ? "" : "aspect-[16/9]"}`}>
              <Cover
                slug={post.slug}
                category={post.category}
                coverFile={post.coverFile}
                theme={post.coverTheme}
                pattern={post.coverPattern}
                title={post.title}
                className="max-h-[560px]"
              />
            </Reveal>
          )}

          {post.body && (
            <Reveal className="mt-8 max-w-[68ch]">
              <SegmentView
                text={post.body}
                segments={analysis.previewSegments}
                kind={analysis.previewKind}
                textClass="text-[17px] leading-[1.75]"
              />
            </Reveal>
          )}

          {/* On small screens the score follows the writing, so reading comes first. */}
          <Reveal className="mt-10 lg:hidden">
            <ScoreCard score={analysis.score} evidenceCount={evidence.length} unscanned={Boolean(post.videoUrl)} />
          </Reveal>

          <div className="mt-10 flex flex-wrap items-center gap-3 border-y border-line py-4">
            <AppreciateButton slug={post.slug} count={activity.appreciations} appreciated={activity.appreciated} disabled={isAuthor || !isPublished} />
            <span className="text-sm text-muted">{plural(activity.comments.length, "comment")}</span>
            {isPublished && <SaveButton kind="post" slug={post.slug} saved={saved} signedIn={Boolean(user)} className="ml-auto" />}
          </div>

          {post.aiNotes && (
            <Reveal className="mt-10">
              <h2 className="text-2xl font-normal">AI use, in the author&apos;s words</h2>
              <blockquote className="mt-4 border-l-2 border-accent pl-4 italic leading-relaxed text-ink-soft">{post.aiNotes}</blockquote>
            </Reveal>
          )}

          {evidence.length > 0 && (
            <section className="mt-10">
              <h2 className="text-2xl font-normal">Process evidence</h2>
              <EvidenceReview kind="post" id={post.id} analyzedAt={post.analysis.analyzedAt} review={post.evidenceReview} isAdmin={isAdmin} />
              <ul className="mt-4 space-y-3">
                {evidence.map((e, i) => (
                  <li key={i}>
                    <Reveal delay={Math.min(i, 4) * 80} className="card flex flex-col gap-1 p-4">
                      <span className="text-sm font-semibold">{EVIDENCE_KINDS[e.kind]?.label ?? e.kind}</span>
                      <EvidenceSource evidence={e} />
                      {e.note && <span className="text-sm text-muted">{e.note}</span>}
                    </Reveal>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="mt-12" id="comments">
            <h2 className="text-2xl font-normal">Comments</h2>
            {activity.comments.length === 0 && <p className="mt-3 text-ink-soft">No comments yet.</p>}
            <ul className="mt-4 space-y-4">
              {activity.comments.map((c, i) => (
                <li key={c.id}>
                  <Reveal delay={Math.min(i, 4) * 80} className="card flex gap-3 p-4">
                  {/* The name beside it is the same link, so this one stays out of the tab order. */}
                  <Link href={`/u/${c.authorHandle}`} tabIndex={-1} aria-hidden="true" className="shrink-0">
                    <Avatar name={c.authorName} file={c.authorAvatarFile} className="h-10 w-10 text-sm" />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
                      <Link href={`/u/${c.authorHandle}`} className="font-semibold hover:text-accent">
                        {c.authorName}
                      </Link>
                      {c.authorId === post.authorId && <span className="text-xs font-semibold text-accent">Author</span>}
                      <span className="text-muted">· {formatDate(c.createdAt)}</span>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap break-words leading-relaxed text-ink">{c.body}</p>
                    <div className="mt-2 flex items-center gap-4">
                      {user && (user.id === c.authorId || isAdmin) && (
                        <DeleteCommentButton id={c.id} />
                      )}
                      {user && user.id !== c.authorId && <FlagForm target="comment" id={c.id} compact />}
                    </div>
                  </div>
                  </Reveal>
                </li>
              ))}
            </ul>
            <div className="mt-6">
              {!isPublished ? (
                <p className="text-sm text-muted">Comments open once the post is live.</p>
              ) : user ? (
                <CommentForm slug={post.slug} />
              ) : (
                <p className="text-ink-soft">
                  <Link href={`/login?next=${encodeURIComponent(`${path}#comments`)}`} className="link font-semibold text-ink">
                    Log in
                  </Link>{" "}
                  to join the conversation.
                </p>
              )}
            </div>
          </section>
        </article>

        <aside className="space-y-5">
          {/* Beside the post on wide screens, the score card forms as the page opens. */}
          <div className="intro-open hidden lg:block" style={{ "--d": "200ms" } as React.CSSProperties}>
            <ScoreCard score={analysis.score} evidenceCount={evidence.length} unscanned={Boolean(post.videoUrl)} intro />
          </div>

          <div className="card p-5">
            <span className="eyebrow">Author</span>
            <Link href={`/u/${author.handle}`} className="mt-2 block font-display text-xl font-medium hover:text-accent">
              {author.name}
            </Link>
            <p className="text-sm text-muted">@{author.handle}</p>
            {author.bio && <p className="mt-2 text-sm leading-relaxed text-ink-soft">{author.bio}</p>}
            {!isAuthor && (
              <div className="mt-4">
                <FollowButton handle={author.handle} following={following} returnTo={path} />
              </div>
            )}
          </div>

          {isPublished && !isAuthor && !post.isDemo && (
            <AskCreator target="post" slug={post.slug} creatorName={author.name} loginHref={user ? undefined : `/login?next=${encodeURIComponent(path)}`} />
          )}

          <p className="px-1 text-xs leading-relaxed text-muted">
            Disclosed by the author: {analysis.score.disclosedPercent}%. Disclosure and scan score:{" "}
            {analysis.score.percent}%. Automated checks are signals, not proof.{" "}
            <Link href="/standard" className="link">
              How scoring works
            </Link>
          </p>

          {!isAuthor && user && (
            <div className="px-1">
              <FlagForm target="post" id={post.id} />
            </div>
          )}

          {(isAuthor || isAdmin) && (
            <div className="space-y-3 px-1">
              {isAuthor && (
                <Link href={`${path}/edit`} className="block text-sm font-medium text-ink hover:text-accent">
                  Edit this post
                </Link>
              )}
              <DeletePostButton slug={post.slug} />
            </div>
          )}
        </aside>
      </div>
    </>
  );
}

function Banner({ status, created, updated, isAuthor }: { status: string; created: boolean; updated: boolean; isAuthor: boolean }) {
  const banner = (tone: string, text: React.ReactNode) => (
    <div className={`mb-6 rounded-xl border px-4 py-3 text-sm ${tone}`} role="status">
      {text}
    </div>
  );
  if (status === "in_review") {
    return banner(
      "border-assist/40 bg-card text-ink",
      isAuthor ? (
        <>
          <strong>In review.</strong> A moderator will check the current version before it goes live. You can edit the post to add evidence or clarify your disclosure.
        </>
      ) : (
        <>
          <strong>In review.</strong> Hidden from the Journal until a moderator decides.
        </>
      ),
    );
  }
  if (status === "removed") return banner("border-heavy/40 bg-card text-ink", <><strong>Removed.</strong> This post is no longer in the Journal.</>);
  if (updated) return banner("border-human/40 bg-card text-ink", <><strong>Your changes are live.</strong> The post was scored again with your edits.</>);
  if (created) return banner("border-human/40 bg-card text-ink", <><strong>Your post is live.</strong> Share the link, or keep writing.</>);
  return null;
}

function PostSkeleton() {
  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_340px]" aria-busy="true">
      <div className="space-y-4">
        <div className="h-12 w-3/4 animate-pulse rounded bg-line/70" />
        <div className="h-4 w-1/3 animate-pulse rounded bg-line/70" />
        <div className="h-64 animate-pulse rounded bg-line/50" />
      </div>
      <div className="card h-96 animate-pulse" />
    </div>
  );
}
