import "server-only";
import { and, desc, eq, inArray } from "drizzle-orm";
import { PUBLIC_STATUSES } from "./data";
import { db, schema } from "./db";
import { hideDemo } from "./demo";

const { posts, listings, postSaves, listingSaves } = schema;

export type SaveKind = "post" | "listing";

/** What a saved work needs to draw a grid tile. */
export type SavedWork = {
  kind: SaveKind;
  id: number;
  slug: string;
  title: string;
  category: string;
  coverFile: string | null;
  coverTheme: string | null;
  coverPattern: string | null;
  videoUrl: string | null;
  savedAt: Date;
};

export async function isSaved(userId: number, kind: SaveKind, workId: number) {
  const rows =
    kind === "post"
      ? await db.select({ id: postSaves.postId }).from(postSaves).where(and(eq(postSaves.userId, userId), eq(postSaves.postId, workId))).limit(1)
      : await db.select({ id: listingSaves.listingId }).from(listingSaves).where(and(eq(listingSaves.userId, userId), eq(listingSaves.listingId, workId))).limit(1);
  return rows.length > 0;
}

/**
 * Everything a member saved that is still public, most recently saved first.
 * Work taken down or sent back to review drops out until it's public again.
 */
export async function listSaved(userId: number, limit = 300): Promise<SavedWork[]> {
  const demo = hideDemo();
  const [savedPosts, savedListings] = await Promise.all([
    db
      .select({
        id: posts.id,
        slug: posts.slug,
        title: posts.title,
        category: posts.category,
        coverFile: posts.coverFile,
        coverTheme: posts.coverTheme,
        coverPattern: posts.coverPattern,
        videoUrl: posts.videoUrl,
        savedAt: postSaves.createdAt,
      })
      .from(postSaves)
      .innerJoin(posts, eq(postSaves.postId, posts.id))
      .where(and(eq(postSaves.userId, userId), eq(posts.status, "published"), ...(demo ? [eq(posts.isDemo, false)] : [])))
      .orderBy(desc(postSaves.createdAt))
      .limit(limit),
    db
      .select({
        id: listings.id,
        slug: listings.slug,
        title: listings.title,
        category: listings.category,
        coverFile: listings.coverFile,
        coverTheme: listings.coverTheme,
        coverPattern: listings.coverPattern,
        savedAt: listingSaves.createdAt,
      })
      .from(listingSaves)
      .innerJoin(listings, eq(listingSaves.listingId, listings.id))
      .where(and(eq(listingSaves.userId, userId), inArray(listings.status, PUBLIC_STATUSES), ...(demo ? [eq(listings.isDemo, false)] : [])))
      .orderBy(desc(listingSaves.createdAt))
      .limit(limit),
  ]);
  return [
    ...savedPosts.map((p) => ({ ...p, kind: "post" as const })),
    ...savedListings.map((l) => ({ ...l, kind: "listing" as const, videoUrl: null })),
  ]
    .sort((a, b) => b.savedAt.getTime() - a.savedAt.getTime())
    .slice(0, limit);
}
