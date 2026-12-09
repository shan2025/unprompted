import "server-only";
import { and, asc, avg, count, desc, eq, gt, ilike, inArray, isNotNull, isNull, lte, ne, or, sql, sum } from "drizzle-orm";
import { isCategory } from "./categories";
import { PRODUCTS } from "./product-types";
import type { Sort } from "./sorts";
import { hideDemo } from "./demo";
import { isCompanyOwner } from "./merch";
import { formatPhone, parsePhone } from "./phone";
import { db, schema } from "./db";
import { TIER_INFO, type Tier } from "./scoring";

const { listings, posts, users, orders, payments, flags, inquiries } = schema;

/** Members whose name or @handle contains the search, exact handle first. Deleted accounts and (when hidden) demo accounts are left out. */
export function searchMembers(query: string, limit = 6) {
  const term = query.replace(/^@/, "").trim();
  if (!term) return Promise.resolve([]);
  const pattern = `%${term.replace(/[\\%_]/g, "\\$&")}%`;
  return db
    .select({ id: users.id, handle: users.handle, name: users.name, bio: users.bio, avatarFile: users.avatarFile })
    .from(users)
    .where(and(
      isNull(users.deletedAt),
      hideDemo() ? sql`(${users.email} is null or ${users.email} not like '%@unprompted.test')` : undefined,
      or(ilike(users.name, pattern), ilike(users.handle, pattern)),
    ))
    .orderBy(sql`${users.handle} = ${term.toLowerCase()} desc`, sql`${users.handle} ilike ${`${term.replace(/[\\%_]/g, "\\$&")}%`} desc`, users.name, users.id)
    .limit(limit);
}

// Listings anyone can see. "in_review" and "removed" are owner/admin only.
export const PUBLIC_STATUSES = ["published", "sold"] as const;

// Orders that count as sales and unlock the work.
export const COMPLETED_ORDERS = ["demo", "paid"] as const;

/**
 * How long a buyer's payment claim holds an exclusive listing, or stock, for them. A seller
 * who never answers would otherwise keep it off the market for good; after this,
 * other buyers can claim it too, and whichever claim the seller confirms wins.
 */
export const CLAIM_HOLD_DAYS = 7;

export function claimHoldCutoff() {
  return new Date(Date.now() - CLAIM_HOLD_DAYS * 24 * 60 * 60 * 1000);
}

/**
 * How many of a listing are spoken for: paid orders, recent payment claims, and repeat
 * Cashfree purchases, which are payments without an order. WhatsApp requests hold nothing.
 * Explicit table names, since drizzle leaves single-table columns unqualified.
 */
const STOCK_TAKEN = sql`(
  coalesce((select sum(o.quantity) from orders o where o.listing_id = "listings"."id"
    and (o.status in ('paid', 'demo') or (o.status = 'pending' and o.created_at > now() - make_interval(days => ${CLAIM_HOLD_DAYS}::int)))), 0)
  + (select count(*) from payments p where p.listing_id = "listings"."id" and p.status = 'paid'
    and not exists (select 1 from orders o where o.listing_id = p.listing_id and o.payment_reference = p.provider_order_id))
)::int`;

/** How many are left to order, or null when the seller set no limit. */
export const STOCK_LEFT = sql<number | null>`case when "listings"."stock" is null then null else greatest("listings"."stock" - ${STOCK_TAKEN}, 0) end`;

const cardFields = {
  id: listings.id,
  slug: listings.slug,
  title: listings.title,
  category: listings.category,
  productType: listings.productType,
  summary: listings.summary,
  priceCents: listings.priceCents,
  currency: listings.currency,
  coverFile: listings.coverFile,
  coverTheme: listings.coverTheme,
  coverPattern: listings.coverPattern,
  aiPercent: listings.aiPercent,
  aiLow: listings.aiLow,
  aiHigh: listings.aiHigh,
  tier: listings.tier,
  processVerified: listings.processVerified,
  status: listings.status,
  soldOut: sql<boolean>`coalesce(${STOCK_LEFT} = 0, false)`,
  isDemo: listings.isDemo,
  featuredAt: listings.featuredAt,
  createdAt: listings.createdAt,
  creatorName: users.name,
  creatorHandle: users.handle,
  creatorFounding: users.founding,
};

export { SORTS, type Sort } from "./sorts";

export interface ListingFilters {
  q?: string;
  categories?: string[];
  maxAi?: number;
  verified?: boolean;
  /** Only listings that cost money, or only free ones. */
  price?: "paid" | "free";
  sort?: Sort;
  /** Only listings by people this user follows. */
  followedBy?: number;
  /** Only listings a moderator has featured, newest feature first. */
  featured?: boolean;
  limit?: number;
}

export async function searchListings(filters: ListingFilters) {
  const where = [inArray(listings.status, PUBLIC_STATUSES)];
  if (filters.q) {
    const term = `%${filters.q.replace(/[%_]/g, "")}%`;
    where.push(or(ilike(listings.title, term), ilike(listings.summary, term), ilike(users.name, term))!);
  }
  const categories = filters.categories?.filter(isCategory) ?? [];
  if (categories.length) where.push(inArray(listings.category, categories));
  if (filters.maxAi !== undefined) where.push(lte(listings.aiPercent, filters.maxAi));
  if (filters.verified) where.push(eq(listings.processVerified, true));
  if (filters.price === "paid") where.push(gt(listings.priceCents, 0));
  if (filters.price === "free") where.push(eq(listings.priceCents, 0));
  if (hideDemo()) where.push(eq(listings.isDemo, false));
  if (filters.followedBy !== undefined) {
    where.push(
      inArray(
        listings.creatorId,
        db.select({ id: schema.follows.followingId }).from(schema.follows).where(eq(schema.follows.followerId, filters.followedBy)),
      ),
    );
  }
  if (filters.featured) where.push(isNotNull(listings.featuredAt));

  const order = filters.featured ? [desc(listings.featuredAt)] : {
    new: [desc(listings.createdAt)],
    "least-ai": [asc(listings.aiPercent), desc(listings.createdAt)],
    "price-low": [asc(listings.priceCents), desc(listings.createdAt)],
    "price-high": [desc(listings.priceCents), desc(listings.createdAt)],
  }[filters.sort ?? "new"];

  return db
    .select(cardFields)
    .from(listings)
    .innerJoin(users, eq(listings.creatorId, users.id))
    .where(and(...where))
    .orderBy(...order)
    .limit(filters.limit ?? 60);
}

export type ListingCard = Awaited<ReturnType<typeof searchListings>>[number];

/**
 * Categories that have at least one public piece on a page, so the filter
 * chips skip empty ones. Explore holds free listings and posts; the
 * marketplace holds listings with a price; the journal holds posts.
 */
export async function usedCategories(page: "explore" | "marketplace" | "journal", { realOnly = false } = {}) {
  // realOnly: count only real work, never demo pieces, as search engines should.
  const noDemo = realOnly || hideDemo();
  const listingWhere = [
    inArray(listings.status, PUBLIC_STATUSES),
    page === "marketplace" ? gt(listings.priceCents, 0) : eq(listings.priceCents, 0),
  ];
  if (noDemo) listingWhere.push(eq(listings.isDemo, false));
  const postWhere = [eq(posts.status, "published")];
  if (noDemo) postWhere.push(eq(posts.isDemo, false));

  const [fromListings, fromPosts] = await Promise.all([
    page === "journal" ? [] : db.selectDistinct({ category: listings.category }).from(listings).where(and(...listingWhere)),
    page !== "marketplace" ? db.selectDistinct({ category: posts.category }).from(posts).where(and(...postWhere)) : [],
  ]);
  return [...new Set([...fromListings, ...fromPosts].map((r) => r.category).filter(isCategory))];
}

export async function getListing(slug: string) {
  const [row] = await db
    .select({ listing: listings, creator: { id: users.id, name: users.name, handle: users.handle, bio: users.bio, onWhatsapp: sql<boolean>`${users.whatsapp} is not null` } })
    .from(listings)
    .innerJoin(users, eq(listings.creatorId, users.id))
    .where(hideDemo() ? and(eq(listings.slug, slug), eq(listings.isDemo, false)) : eq(listings.slug, slug))
    .limit(1);
  return row ?? null;
}

/** Whether this seller can publish paid work without a payment link: the company, or anyone with a WhatsApp number for enquiries. */
/** The seller's saved WhatsApp number, formatted for the sell form, or "". */
export async function sellerWhatsapp(user: { id: number }) {
  const [row] = await db.select({ whatsapp: users.whatsapp }).from(users).where(eq(users.id, user.id)).limit(1);
  return row?.whatsapp ? formatPhone(row.whatsapp) : "";
}

export async function sellsByEnquiry(user: { id: number }) {
  if (isCompanyOwner(user)) return true;
  const [row] = await db.select({ whatsapp: users.whatsapp }).from(users).where(eq(users.id, user.id)).limit(1);
  return Boolean(row?.whatsapp);
}

/** Where someone stands with a listing: bought, if any of their orders was, or else their latest order's status. */
export async function getOrderStatus(listingId: number, userId: number) {
  const [row] = await db
    .select({ status: orders.status })
    .from(orders)
    .where(and(eq(orders.listingId, listingId), eq(orders.buyerId, userId)))
    .orderBy(sql`(${orders.status} in ('paid', 'demo')) desc`, desc(orders.seq))
    .limit(1);
  return row?.status ?? null;
}

/**
 * The order a buyer would place, or is already placing, on a listing: its number in
 * the run of their orders, and its status if it exists. A physical product can be
 * ordered again once the last order is settled. Anything else is bought once.
 */
export async function getNextOrder(listing: { id: number; license: string }, buyerId: number, store: Pick<typeof db, "select"> = db) {
  const [last] = await store
    .select({ seq: orders.seq, status: orders.status })
    .from(orders)
    .where(and(eq(orders.listingId, listing.id), eq(orders.buyerId, buyerId)))
    .orderBy(desc(orders.seq))
    .limit(1);
  if (!last) return { seq: 1, status: null };
  const settled = last.status === "paid" || last.status === "demo" || last.status === "refunded";
  return listing.license === "physical" && settled ? { seq: last.seq + 1, status: null } : last;
}

/**
 * Orders the seller delivers themselves. Merchandise paid for through Cashfree
 * has its own status (getMerchOrders), since Qikink prints and ships it.
 */
const SELLER_DELIVERS = sql<boolean>`not exists (select 1 from payments p where p.provider_order_id = "orders"."payment_reference")`;

/**
 * A buyer's latest orders for a physical listing, newest first, for their delivery timelines.
 * An order joins once they've said they've paid. Never the address: listing pages can be in session replays.
 */
export async function getTrackedOrders(listingId: number, buyerId: number) {
  return db
    .select({
      id: orders.id, cartId: orders.cartId, seq: orders.seq, quantity: orders.quantity, status: orders.status, amountCents: orders.amountCents, createdAt: orders.createdAt, paidAt: orders.paidAt,
      shippedAt: orders.shippedAt, deliveredAt: orders.deliveredAt, courier: orders.courier, trackingNumber: orders.trackingNumber,
    })
    .from(orders)
    .where(and(eq(orders.listingId, listingId), eq(orders.buyerId, buyerId), inArray(orders.status, ["pending", "paid"]), SELLER_DELIVERS))
    .orderBy(desc(orders.seq))
    .limit(5);
}

/** How many of a listing a buyer could order now, or null for no limit. Pass the transaction that locked the listing to act on it. */
export async function getStock(listingId: number, store: Pick<typeof db, "select"> = db) {
  const [row] = await store.select({ left: STOCK_LEFT, taken: sql<number>`${STOCK_TAKEN}` }).from(listings).where(eq(listings.id, listingId)).limit(1);
  return row ?? { left: null, taken: 0 };
}

/** True when an exclusive listing is spoken for while its seller checks a recent payment. */
export async function hasPendingOrder(listingId: number) {
  const [row] = await db
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.listingId, listingId), eq(orders.status, "pending"), gt(orders.createdAt, claimHoldCutoff())))
    .limit(1);
  return Boolean(row);
}

export async function salesCount(listingId: number) {
  const [[row], [repeat]] = await Promise.all([
    db.select({ n: count() }).from(orders).where(and(eq(orders.listingId, listingId), inArray(orders.status, COMPLETED_ORDERS))),
    db.select({ n: count() }).from(payments).where(and(eq(payments.listingId, listingId), REPEAT_PURCHASE)),
  ]);
  return (row?.n ?? 0) + (repeat?.n ?? 0);
}

/**
 * Paid Cashfree payments that no order stands for. Cashfree buyers have one order
 * per listing, so a second T-shirt from the same buyer is only a payment.
 * Explicit table names, since drizzle leaves single-table columns unqualified.
 */
const REPEAT_PURCHASE = and(
  eq(payments.status, "paid"),
  sql`not exists (select 1 from orders o where o.listing_id = "payments"."listing_id" and o.payment_reference = "payments"."provider_order_id")`,
);

export type MerchOrder = { id: number; status: "paid" | "refund_due"; fulfillment: string | null; amountCents: number; currency: string; paidAt: Date | null };

/** A buyer's merchandise orders for one listing, newest first. */
export async function getMerchOrders(listingId: number, buyerId: number): Promise<MerchOrder[]> {
  const rows = await db
    .select({ id: payments.id, status: payments.status, fulfillment: payments.fulfillment, amountCents: payments.amountCents, currency: payments.currency, paidAt: payments.paidAt })
    .from(payments)
    .where(and(eq(payments.listingId, listingId), eq(payments.buyerId, buyerId), inArray(payments.status, ["paid", "refund_due"])))
    .orderBy(desc(payments.id))
    .limit(10);
  return rows as MerchOrder[];
}

/**
 * Whether someone has real (non-demo) public work. Profiles without any stay out of
 * search, as the sitemap already leaves them out: demo creators and people who only look.
 */
export async function hasRealWork(userId: number) {
  const [listing, post] = await Promise.all([
    db
      .select({ id: listings.id })
      .from(listings)
      .where(and(eq(listings.creatorId, userId), inArray(listings.status, PUBLIC_STATUSES), eq(listings.isDemo, false)))
      .limit(1),
    db
      .select({ id: posts.id })
      .from(posts)
      .where(and(eq(posts.authorId, userId), eq(posts.status, "published"), eq(posts.isDemo, false)))
      .limit(1),
  ]);
  return listing.length > 0 || post.length > 0;
}

export async function getCreator(handle: string) {
  const [creator] = await db
    .select({ id: users.id, name: users.name, handle: users.handle, bio: users.bio, avatarFile: users.avatarFile, links: users.links, founding: users.founding, createdAt: users.createdAt })
    .from(users)
    .where(and(eq(users.handle, handle), isNull(users.deletedAt)))
    .limit(1);
  if (!creator) return null;

  const items = await db
    .select(cardFields)
    .from(listings)
    .innerJoin(users, eq(listings.creatorId, users.id))
    .where(
      and(
        eq(listings.creatorId, creator.id),
        inArray(listings.status, PUBLIC_STATUSES),
        hideDemo() ? eq(listings.isDemo, false) : undefined,
      ),
    )
    .orderBy(desc(listings.createdAt));

  const [stats] = await db
    .select({ sales: count(orders.id) })
    .from(orders)
    .innerJoin(listings, eq(orders.listingId, listings.id))
    .where(and(eq(listings.creatorId, creator.id), inArray(orders.status, COMPLETED_ORDERS)));

  const avgAi = items.length ? Math.round(items.reduce((n, l) => n + l.aiPercent, 0) / items.length) : null;
  return {
    creator,
    listings: items,
    stats: { avgAi, verified: items.filter((l) => l.processVerified).length, sales: stats?.sales ?? 0 },
  };
}

export async function getMerchSales(ownerId: number) {
  const rows = await db.select({
    id: listings.id, slug: listings.slug, title: listings.title, currency: orders.currency,
    confirmed: sql<number>`count(*) filter (where ${orders.status} = 'paid')`.mapWith(Number),
    pending: sql<number>`count(*) filter (where ${orders.status} = 'pending')`.mapWith(Number),
    revenue: sql<number>`coalesce(sum(${orders.amountCents}) filter (where ${orders.status} = 'paid'), 0)`.mapWith(Number),
  }).from(listings).leftJoin(orders, and(
    eq(orders.listingId, listings.id), gt(orders.amountCents, 0), inArray(orders.status, ["paid", "pending"]),
  )).where(and(
    eq(listings.creatorId, ownerId), eq(listings.isDemo, false),
    inArray(listings.productType, PRODUCTS.filter(product => product.physical).map(product => product.id)),
  )).groupBy(listings.id, orders.currency).orderBy(asc(listings.title), asc(listings.id), asc(orders.currency));
  // Repeat purchases by a buyer who already has an order for the product.
  const repeats = await db.select({
    id: listings.id, slug: listings.slug, title: listings.title, currency: payments.currency,
    confirmed: sql<number>`count(*)`.mapWith(Number), pending: sql<number>`0`.mapWith(Number),
    revenue: sql<number>`sum(${payments.amountCents})`.mapWith(Number),
  }).from(payments).innerJoin(listings, eq(listings.id, payments.listingId)).where(and(
    REPEAT_PURCHASE, gt(payments.amountCents, 0), eq(listings.creatorId, ownerId), eq(listings.isDemo, false),
    inArray(listings.productType, PRODUCTS.filter(product => product.physical).map(product => product.id)),
  )).groupBy(listings.id, payments.currency);
  rows.push(...repeats);

  type ProductSales = { slug: string; title: string; confirmed: number; revenue: Map<string, number> };
  const products = new Map<number, ProductSales>();
  const revenue = new Map<string, number>();
  let confirmed = 0;
  let pending = 0;
  for (const row of rows) {
    const product = products.get(row.id) ?? { slug: row.slug, title: row.title, confirmed: 0, revenue: new Map<string, number>() };
    product.confirmed += row.confirmed;
    confirmed += row.confirmed;
    pending += row.pending;
    if (row.currency && row.confirmed) {
      product.revenue.set(row.currency, (product.revenue.get(row.currency) ?? 0) + row.revenue);
      revenue.set(row.currency, (revenue.get(row.currency) ?? 0) + row.revenue);
    }
    products.set(row.id, product);
  }
  return { confirmed, pending, revenue, products: [...products.values()].sort((a, b) => b.confirmed - a.confirmed) };
}

export async function getDashboard(userId: number) {
  const mine = await db
    .select({
      id: listings.id,
      slug: listings.slug,
      title: listings.title,
      status: listings.status,
      aiPercent: listings.aiPercent,
      tier: listings.tier,
      priceCents: listings.priceCents,
      currency: listings.currency,
      createdAt: listings.createdAt,
      left: STOCK_LEFT,
      // Explicit table names: without a join drizzle leaves columns unqualified,
      // so "listing_id" = "id" would compare two columns of orders.
      sales: sql<number>`(select count(*)::int from orders o where o.listing_id = "listings"."id" and o.status in ('demo', 'paid'))`,
    })
    .from(listings)
    .where(eq(listings.creatorId, userId))
    .orderBy(desc(listings.createdAt));

  // One total per currency: rupees and dollars are never added together.
  const revenue = await db
    .select({ currency: orders.currency, total: sum(orders.amountCents), n: count(orders.id) })
    .from(orders)
    .innerJoin(listings, eq(orders.listingId, listings.id))
    .where(and(eq(listings.creatorId, userId), inArray(orders.status, COMPLETED_ORDERS)))
    .groupBy(orders.currency);

  // Payments to check, and WhatsApp requests not paid for yet.
  const open = await db
    .select({
      id: orders.id,
      cartId: orders.cartId,
      status: orders.status,
      listingId: orders.listingId,
      buyerId: orders.buyerId,
      amountCents: orders.amountCents,
      currency: orders.currency,
      reference: orders.paymentReference,
      seq: orders.seq,
      quantity: orders.quantity,
      deliveryAddress: orders.deliveryAddress,
      physical: sql<boolean>`${listings.license} = 'physical'`,
      createdAt: orders.createdAt,
      slug: listings.slug,
      title: listings.title,
      buyerName: users.name,
      buyerHandle: users.handle,
    })
    .from(orders)
    .innerJoin(listings, eq(orders.listingId, listings.id))
    .innerJoin(users, eq(orders.buyerId, users.id))
    .where(and(eq(listings.creatorId, userId), inArray(orders.status, ["pending", "requested"])))
    .orderBy(asc(orders.createdAt));

  // Paid physical orders that haven't arrived, oldest first.
  const deliveries = await db
    .select({
      id: orders.id,
      cartId: orders.cartId,
      listingId: orders.listingId,
      buyerId: orders.buyerId,
      amountCents: orders.amountCents,
      currency: orders.currency,
      createdAt: orders.createdAt,
      shippedAt: orders.shippedAt,
      courier: orders.courier,
      trackingNumber: orders.trackingNumber,
      seq: orders.seq,
      quantity: orders.quantity,
      deliveryAddress: orders.deliveryAddress,
      slug: listings.slug,
      title: listings.title,
      buyerName: users.name,
      buyerHandle: users.handle,
    })
    .from(orders)
    .innerJoin(listings, eq(orders.listingId, listings.id))
    .innerJoin(users, eq(orders.buyerId, users.id))
    .where(and(eq(listings.creatorId, userId), eq(listings.license, "physical"), eq(orders.status, "paid"), isNull(orders.deliveredAt), SELLER_DELIVERS))
    .orderBy(asc(orders.createdAt));

  const purchases = await db
    .select({
      id: orders.id,
      quantity: orders.quantity,
      tracked: sql<boolean>`(${listings.license} = 'physical' and ${SELLER_DELIVERS})`,
      shippedAt: orders.shippedAt,
      deliveredAt: orders.deliveredAt,
      slug: listings.slug,
      title: listings.title,
      amountCents: orders.amountCents,
      currency: orders.currency,
      status: orders.status,
      createdAt: orders.createdAt,
      creatorName: users.name,
    })
    .from(orders)
    .innerJoin(listings, eq(orders.listingId, listings.id))
    .innerJoin(users, eq(listings.creatorId, users.id))
    // A request that was never paid for goes once its listing is off the market.
    .where(and(eq(orders.buyerId, userId), or(ne(orders.status, "requested"), eq(listings.status, "published"))))
    .orderBy(desc(orders.createdAt));

  return {
    listings: mine,
    sales: {
      count: revenue.reduce((n, r) => n + r.n, 0),
      totals: revenue.map((r) => ({ currency: r.currency, cents: Number(r.total ?? 0) })).sort((a, b) => b.cents - a.cents),
    },
    waiting: open.filter((o) => o.status === "pending"),
    requests: open.filter((o) => o.status === "requested"),
    deliveries,
    purchases,
  };
}

/** True once someone has shared or listed anything. Everyone else is here to explore, so they don't see posting tools. */
export async function isCreator(userId: number) {
  const [[listing], [post]] = await Promise.all([
    db.select({ id: listings.id }).from(listings).where(eq(listings.creatorId, userId)).limit(1),
    db.select({ id: posts.id }).from(posts).where(eq(posts.authorId, userId)).limit(1),
  ]);
  return Boolean(listing || post);
}

/**
 * Where someone lands after logging in, unless they were on their way
 * somewhere: Explore, for creators too, since enjoying the work comes first.
 * The dashboard stays a tap away on the Settings page.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- kept so the landing can depend on the person again
export async function homePath(_userId: number) {
  return "/explore";
}

/** Questions people have asked about this creator's work, newest first. */
export async function getInquiries(creatorId: number) {
  return db
    .select({
      id: inquiries.id,
      message: inquiries.message,
      createdAt: inquiries.createdAt,
      senderName: users.name,
      senderHandle: users.handle,
      senderEmail: users.email,
      listingSlug: listings.slug,
      listingTitle: listings.title,
      postSlug: posts.slug,
      postTitle: posts.title,
    })
    .from(inquiries)
    .innerJoin(users, eq(inquiries.senderId, users.id))
    .leftJoin(listings, eq(inquiries.listingId, listings.id))
    .leftJoin(posts, eq(inquiries.postId, posts.id))
    .where(eq(inquiries.creatorId, creatorId))
    .orderBy(desc(inquiries.createdAt))
    .limit(50);
}

export async function getReviewQueue() {
  const pending = await db
    .select({ listing: listings, creatorName: users.name, creatorHandle: users.handle })
    .from(listings)
    .innerJoin(users, eq(listings.creatorId, users.id))
    .where(eq(listings.status, "in_review"))
    .orderBy(asc(listings.createdAt));

  const openFlags = await db
    .select({
      id: flags.id,
      reason: flags.reason,
      details: flags.details,
      createdAt: flags.createdAt,
      listingSlug: listings.slug,
      listingTitle: listings.title,
      listingStatus: listings.status,
      aiPercent: listings.aiPercent,
      reporter: users.handle,
    })
    .from(flags)
    .innerJoin(listings, eq(flags.listingId, listings.id))
    .innerJoin(users, eq(flags.reporterId, users.id))
    .where(eq(flags.status, "open"))
    .orderBy(asc(flags.createdAt));

  return { pending, openFlags };
}

/** Everyone with the Founding Unprompter badge, for the moderator's list. */
export async function getFoundingMembers() {
  return db
    .select({ id: users.id, name: users.name, handle: users.handle })
    .from(users)
    .where(eq(users.founding, true))
    .orderBy(asc(users.name));
}

export async function marketStats() {
  const [row] = await db
    .select({ n: count(), avgAi: avg(listings.aiPercent) })
    .from(listings)
    .where(and(inArray(listings.status, PUBLIC_STATUSES), hideDemo() ? eq(listings.isDemo, false) : undefined));
  const [creators] = await db.select({ n: sql<number>`count(distinct ${listings.creatorId})::int` }).from(listings);
  return { listings: row?.n ?? 0, avgAi: Math.round(Number(row?.avgAi ?? 0)), creators: creators?.n ?? 0 };
}

export function tierLabel(tier: string) {
  return TIER_INFO[tier as Tier]?.label ?? tier;
}

export const WHATSAPP_HELP = "That WhatsApp number doesn't look right. Outside India, start with + and the country code.";

/**
 * Reads the sell form's WhatsApp field and saves a new number to the seller's profile,
 * so buyers can enquire. An empty field leaves the saved number alone.
 * Returns whether the seller can sell by enquiry, or an error for the field.
 */
export async function applyFormWhatsapp(user: { id: number }, fd: FormData, save: boolean): Promise<{ enquiry: boolean; error?: string }> {
  const typed = String(fd.get("whatsapp") ?? "").trim();
  if (!typed) return { enquiry: await sellsByEnquiry(user) };
  const whatsapp = parsePhone(typed);
  if (!whatsapp) return { enquiry: await sellsByEnquiry(user), error: WHATSAPP_HELP };
  if (save) await db.update(users).set({ whatsapp }).where(eq(users.id, user.id));
  return { enquiry: true };
}
