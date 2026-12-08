import "server-only";
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { usesGateway } from "./checkout";
import { STOCK_LEFT } from "./data";
import { db, schema } from "./db";
import { MAX_QUANTITY } from "./direct-orders";
import { takesAnyAmount } from "./payment-link";
import type { Transaction } from "./publishing";
import { shipsThroughQikink } from "./qikink";

const { carts, cartItems, listings, orders, users } = schema;

/** How many different things one cart holds. */
export const MAX_CART_ITEMS = 20;

type CartListing = {
  slug: string; creatorId: number; productType: string | null; isDemo: boolean;
  status: string; priceCents: number; currency: string; license: string; paymentUrl: string | null;
};

/**
 * Whether a listing can be paid for along with others from its seller. One payment has to
 * cover the lot, so the seller's UPI must take any amount. With no payment link, a seller on
 * WhatsApp agrees the payment there. Exclusive work is bought by itself, since someone else
 * may be ahead in the queue for it.
 */
export function fitsCart(listing: CartListing, sellerOnWhatsapp: boolean) {
  return (
    listing.status === "published" && !listing.isDemo && listing.priceCents > 0 && listing.license !== "exclusive" &&
    (listing.paymentUrl ? takesAnyAmount(listing.paymentUrl, listing.currency) : sellerOnWhatsapp) &&
    !usesGateway(listing) && !shipsThroughQikink(listing)
  );
}

async function loadLines(where: SQL | undefined, store: Pick<typeof db, "select"> = db) {
  const rows = await store
    .select({
      cartId: carts.id,
      declined: sql<boolean>`${carts.declinedAt} is not null`,
      sellerId: carts.sellerId,
      sellerName: users.name,
      sellerHandle: users.handle,
      sellerOnWhatsapp: sql<boolean>`${users.whatsapp} is not null`,
      // The buyer has sent the seller this cart on WhatsApp, and hasn't changed it since.
      requested: sql<boolean>`exists (select 1 from orders o where o.cart_id = "carts"."id" and o.status = 'requested')`,
      listingId: listings.id,
      wanted: cartItems.quantity,
      slug: listings.slug,
      title: listings.title,
      category: listings.category,
      productType: listings.productType,
      coverFile: listings.coverFile,
      coverTheme: listings.coverTheme,
      coverPattern: listings.coverPattern,
      priceCents: listings.priceCents,
      currency: listings.currency,
      license: listings.license,
      paymentUrl: listings.paymentUrl,
      creatorId: listings.creatorId,
      isDemo: listings.isDemo,
      status: listings.status,
      left: STOCK_LEFT,
      // Where the buyer's last order for it stands, as getNextOrder sees it.
      lastOrder: sql<string | null>`(select o.status from orders o where o.listing_id = "listings"."id" and o.buyer_id = "carts"."buyer_id" order by o.seq desc limit 1)`,
    })
    .from(cartItems)
    .innerJoin(carts, eq(carts.id, cartItems.cartId))
    .innerJoin(listings, eq(listings.id, cartItems.listingId))
    .innerJoin(users, eq(users.id, carts.sellerId))
    .where(where)
    .orderBy(desc(carts.id), asc(cartItems.createdAt), asc(listings.id));

  return rows.map((row) => {
    const physical = row.license === "physical";
    const max = physical ? Math.min(MAX_QUANTITY, row.left ?? MAX_QUANTITY) : 1;
    let problem: string | null = null;
    if (row.lastOrder === "pending") problem = "You've already paid for this. The seller is checking it.";
    else if (!physical && row.lastOrder && ["paid", "demo", "refunded"].includes(row.lastOrder)) problem = "You already have this.";
    else if (row.status !== "published") problem = "No longer for sale.";
    else if (row.left === 0) problem = "Sold out.";
    else if (!fitsCart(row, row.sellerOnWhatsapp)) problem = "This one is bought on its own page now.";
    return { ...row, physical, max, quantity: Math.max(1, Math.min(row.wanted, max)), problem };
  });
}

export type CartLine = Awaited<ReturnType<typeof loadLines>>[number];

/** The lines of one cart, as they can be bought right now. Pass the transaction that locked the listings to act on them. */
export function getCartLines(cartId: number, store: Pick<typeof db, "select"> = db) {
  return loadLines(eq(carts.id, cartId), store);
}

/** A buyer's carts waiting to be paid for, one per seller, newest first. One whose payment was declined stands by itself. */
export async function getCarts(buyerId: number) {
  const groups = new Map<number, CartLine[]>();
  for (const line of await loadLines(and(eq(carts.buyerId, buyerId), isNull(carts.placedAt)))) {
    groups.set(line.cartId, [...(groups.get(line.cartId) ?? []), line]);
  }
  return [...groups.values()].map((lines) => ({
    id: lines[0].cartId,
    declined: lines[0].declined,
    requested: lines[0].requested,
    sellerName: lines[0].sellerName,
    sellerHandle: lines[0].sellerHandle,
    onWhatsapp: lines[0].sellerOnWhatsapp,
    // Any of the seller's UPI IDs reaches them. Their newest listing has the one they used last.
    // Null when everything here is agreed on WhatsApp instead.
    payTo: lines.filter((l) => !l.problem && l.paymentUrl).sort((a, b) => b.listingId - a.listingId)[0]?.paymentUrl ?? null,
    lines,
  }));
}

/** How many different things are in someone's carts, for the number in the header. */
export async function cartCount(buyerId: number) {
  const [row] = await db
    .select({ n: count() })
    .from(cartItems)
    .innerJoin(carts, eq(carts.id, cartItems.cartId))
    .where(and(eq(carts.buyerId, buyerId), isNull(carts.placedAt)));
  return row?.n ?? 0;
}

/** How many of a listing are in the buyer's cart, or 0. */
export async function inCart(listingId: number, buyerId: number) {
  const [row] = await db
    .select({ quantity: cartItems.quantity })
    .from(cartItems)
    .innerJoin(carts, eq(carts.id, cartItems.cartId))
    .where(and(eq(cartItems.listingId, listingId), eq(carts.buyerId, buyerId), isNull(carts.placedAt)))
    .orderBy(desc(carts.id))
    .limit(1);
  return row?.quantity ?? 0;
}

/**
 * Carts a buyer has paid for and is still following: the seller hasn't checked the payment,
 * something hasn't arrived, or it all finished in the last two weeks. Newest first.
 */
export async function getOrderedCarts(buyerId: number) {
  const following = db
    .select({ id: orders.cartId })
    .from(orders)
    .innerJoin(listings, eq(listings.id, orders.listingId))
    .where(and(
      eq(orders.buyerId, buyerId),
      isNotNull(orders.cartId),
      or(
        eq(orders.status, "pending"),
        and(eq(orders.status, "paid"), eq(listings.license, "physical"), isNull(orders.deliveredAt)),
        and(eq(orders.status, "paid"), sql`coalesce(${orders.deliveredAt}, ${orders.paidAt}) > now() - interval '14 days'`),
      ),
    ));
  const rows = await db
    .select({
      id: orders.id, cartId: sql<number>`${orders.cartId}`, quantity: orders.quantity, status: orders.status, amountCents: orders.amountCents, currency: orders.currency,
      createdAt: orders.createdAt, paidAt: orders.paidAt, shippedAt: orders.shippedAt, deliveredAt: orders.deliveredAt, courier: orders.courier, trackingNumber: orders.trackingNumber,
      slug: listings.slug, title: listings.title, category: listings.category, coverFile: listings.coverFile, coverTheme: listings.coverTheme, coverPattern: listings.coverPattern,
      physical: sql<boolean>`${listings.license} = 'physical'`, sellerName: users.name, sellerHandle: users.handle,
    })
    .from(orders)
    .innerJoin(listings, eq(listings.id, orders.listingId))
    .innerJoin(users, eq(users.id, listings.creatorId))
    .where(and(eq(orders.buyerId, buyerId), inArray(orders.status, ["pending", "paid"]), inArray(orders.cartId, following)))
    .orderBy(desc(orders.cartId), asc(orders.id));

  const groups = new Map<number, typeof rows>();
  for (const row of rows) groups.set(row.cartId, [...(groups.get(row.cartId) ?? []), row]);
  return [...groups.values()].map((items) => ({ id: items[0].cartId, sellerName: items[0].sellerName, sellerHandle: items[0].sellerHandle, items }));
}

export type OrderedCart = Awaited<ReturnType<typeof getOrderedCarts>>[number];

/**
 * Records that a buyer says they've paid. Null if that order already stands: a declined buyer can
 * try again, and a WhatsApp request becomes a payment to check, but nothing else changes.
 * The claim's date restarts, since it's what the hold on an exclusive listing and on stock counts from.
 */
export async function savePaymentClaim(
  tx: Transaction,
  claim: { listing: { id: number; priceCents: number; currency: string }; buyerId: number; seq: number; quantity: number; deliveryAddress: string; reference: string; cartId: number | null },
) {
  const { listing, buyerId, seq, quantity, deliveryAddress, cartId } = claim;
  const terms = { amountCents: listing.priceCents * quantity, currency: listing.currency, quantity, deliveryAddress, cartId, status: "pending" as const, paymentReference: claim.reference };
  const [order] = await tx
    .insert(orders)
    .values({ listingId: listing.id, buyerId, seq, ...terms })
    .onConflictDoUpdate({
      target: [orders.listingId, orders.buyerId, orders.seq],
      set: { ...terms, createdAt: new Date() },
      setWhere: inArray(orders.status, ["declined", "requested"]),
    })
    .returning({ id: orders.id, amountCents: orders.amountCents });
  if (!order) return null;
  // Paid for, so it leaves any other cart it was waiting in, or they could pay for it twice.
  await tx.delete(cartItems).where(and(
    eq(cartItems.listingId, listing.id),
    inArray(cartItems.cartId, tx.select({ id: carts.id }).from(carts).where(and(eq(carts.buyerId, buyerId), isNull(carts.placedAt), cartId === null ? undefined : ne(carts.id, cartId)))),
  ));
  return order;
}
