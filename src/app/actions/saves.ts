"use server";

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { PUBLIC_STATUSES } from "@/lib/data";
import { db, schema } from "@/lib/db";
import type { SaveKind } from "@/lib/saves";
import { track } from "@/lib/track";

const { posts, listings, postSaves, listingSaves } = schema;

/** Saves a post or listing to the member's Saved tab, or takes it off if it's there. Only public work can be saved. */
export async function toggleSave(kind: SaveKind, slug: string) {
  const path = kind === "post" ? `/journal/${slug}` : `/listing/${slug}`;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(path)}`);

  if (kind === "post") {
    const [post] = await db.select({ id: posts.id }).from(posts).where(and(eq(posts.slug, slug), eq(posts.status, "published"))).limit(1);
    if (!post) return;
    const where = and(eq(postSaves.userId, user.id), eq(postSaves.postId, post.id));
    const removed = await db.delete(postSaves).where(where).returning({ id: postSaves.postId });
    if (removed.length === 0) {
      await db.insert(postSaves).values({ userId: user.id, postId: post.id }).onConflictDoNothing();
      track(user, "work_saved", { post_id: post.id });
    }
  } else {
    const [listing] = await db.select({ id: listings.id }).from(listings).where(and(eq(listings.slug, slug), inArray(listings.status, PUBLIC_STATUSES))).limit(1);
    if (!listing) return;
    const where = and(eq(listingSaves.userId, user.id), eq(listingSaves.listingId, listing.id));
    const removed = await db.delete(listingSaves).where(where).returning({ id: listingSaves.listingId });
    if (removed.length === 0) {
      await db.insert(listingSaves).values({ userId: user.id, listingId: listing.id }).onConflictDoNothing();
      track(user, "work_saved", { listing_id: listing.id });
    }
  }
  revalidatePath(path);
  if (user.handle) revalidatePath(`/u/${user.handle}`);
}
