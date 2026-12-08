import "server-only";
import { and, desc, eq, gt, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { cashfreeEnabled, cashfreeMode, fetchCashfreeOrder, latestCashfreeAttempt } from "./cashfree";
import { fetchRazorpayOrder, razorpayAttempts, razorpayEnabled, razorpayMode } from "./razorpay";
import { db, schema } from "./db";
import { escapeHtml, sendEmail } from "./email";
import { formatPrice, siteUrl } from "./format";
import { isCompanyOwner } from "./merch";
import { reportError } from "./report-error";
import { dispatchShipment } from "./fulfillment";
import { track } from "./track";

export type Gateway = "razorpay" | "cashfree";

/** Razorpay when its keys are set, otherwise Cashfree when its keys are, otherwise none. */
export function activeGateway(): Gateway | null {
  if (razorpayEnabled()) return "razorpay";
  if (cashfreeEnabled()) return "cashfree";
  return null;
}

export const GATEWAY_NAMES: Record<Gateway, string> = { razorpay: "Razorpay", cashfree: "Cashfree" };

/** What the checkout button tells buyers: whose checkout it is, and whether it only takes test payments. */
export function checkoutLabel() {
  const gateway = activeGateway();
  return {
    gateway: gateway ? GATEWAY_NAMES[gateway] : "the payment gateway",
    testMode: gateway === "razorpay" ? razorpayMode() === "test" : gateway === "cashfree" && cashfreeMode() === "sandbox",
  };
}

/**
 * How long a gateway checkout stays open. It also holds an exclusive listing
 * for that buyer, so two people can't pay for the one copy at once.
 */
export const CHECKOUT_MINUTES = 30;

/**
 * The company's own paid listings sell through the payment gateway, so the money
 * comes to Unprompters. Everyone else's buyers keep paying the seller's own link.
 */
export function usesGateway(listing: { creatorId: number; priceCents: number; isDemo: boolean }) {
  return listing.priceCents > 0 && !listing.isDemo && sellsThroughGateway({ id: listing.creatorId });
}

/** Whether this seller's paid listings go through the gateway, so they don't need a payment link of their own. */
export function sellsThroughGateway(user: { id: number } | null) {
  return activeGateway() !== null && isCompanyOwner(user);
}

export type Settled = { slug: string; outcome: "paid" | "pending" | "failed" | "refund_due" };

async function email(to: string | null, subject: string, lines: string[], path: string) {
  if (!to) return;
  const link = `${siteUrl()}${path}`;
  await sendEmail({
    to,
    subject,
    text: `${lines.join("\n\n")}\n\n${link}\n\nUnprompters`,
    html: `${lines.map((l) => `<p>${escapeHtml(l)}</p>`).join("")}<p><a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p><p>Unprompters</p>`,
  }).catch((error: unknown) => reportError({ where: "checkout email", message: String(error) }));
}

/**
 * What the gateway says about an order. "pending" and "failed" leave it open
 * (a failed attempt can be retried); "closed" means it can never be paid.
 */
type GatewayStatus =
  | { state: "paid"; amountCents: number; currency: string }
  | { state: "pending" } | { state: "failed" } | { state: "closed" };

async function gatewayStatus(provider: Gateway, orderId: string): Promise<GatewayStatus> {
  if (provider === "razorpay") {
    const order = await fetchRazorpayOrder(orderId);
    if (order.status === "paid") return { state: "paid", amountCents: order.amount_paid, currency: order.currency };
    // Razorpay orders don't expire. Until one is paid, the payments on it say how it's going.
    const attempts = await razorpayAttempts(orderId).catch(() => null);
    if (!attempts || attempts.authorized || attempts.captured) return { state: "pending" };
    return { state: attempts.latest === "failed" ? "failed" : "pending" };
  }
  const order = await fetchCashfreeOrder(orderId);
  if (order.order_status === "ACTIVE") {
    // Not paid yet. The order stays open until it expires, so a webhook can still
    // settle it, but a buyer whose attempt failed or who backed out can try again now.
    const attempt = await latestCashfreeAttempt(orderId).catch(() => "PENDING");
    return { state: attempt === "PENDING" || attempt === "NOT_ATTEMPTED" ? "pending" : "failed" };
  }
  if (order.order_status !== "PAID") return { state: "closed" };
  return { state: "paid", amountCents: Math.round(order.order_amount * 100), currency: order.order_currency };
}

/**
 * Asks the gateway how an order went and, once it's paid, unlocks the listing for
 * the buyer. Safe to call any number of times, from the return page and the
 * webhook alike: only the first call that sees it paid does anything.
 */
export async function settleOrder(orderId: string, options: { revalidate?: boolean } = {}): Promise<Settled | null> {
  const [payment] = await db
    .select({ id: schema.payments.id, provider: schema.payments.provider, status: schema.payments.status, fulfillment: schema.payments.fulfillment, amountCents: schema.payments.amountCents, currency: schema.payments.currency, slug: schema.listings.slug })
    .from(schema.payments)
    .innerJoin(schema.listings, eq(schema.listings.id, schema.payments.listingId))
    .where(eq(schema.payments.providerOrderId, orderId))
    .limit(1);
  if (!payment) return null;
  if (payment.status !== "created") {
    if (payment.status === "paid" && payment.fulfillment === "waiting") await dispatchShipment(payment.id);
    return { slug: payment.slug, outcome: payment.status };
  }

  const status = await gatewayStatus(payment.provider, orderId);
  if (status.state === "pending" || status.state === "failed") return { slug: payment.slug, outcome: status.state };
  if (status.state === "closed") {
    await db.update(schema.payments).set({ status: "failed", fulfillment: null, shipment: null }).where(and(eq(schema.payments.id, payment.id), eq(schema.payments.status, "created")));
    return { slug: payment.slug, outcome: "failed" };
  }
  // Never trust an amount we didn't ask for.
  const amountMatches = status.amountCents === payment.amountCents && status.currency === payment.currency;

  const result = await db.transaction(async (tx) => {
    const [locked] = await tx.select().from(schema.payments).where(eq(schema.payments.id, payment.id)).for("update");
    if (!locked || locked.status !== "created") return null;
    const [listing] = await tx.select().from(schema.listings).where(eq(schema.listings.id, locked.listingId)).for("update");
    if (!listing) return null;

    const refund = async () => {
      await tx.update(schema.payments).set({ status: "refund_due", paidAt: new Date(), fulfillment: null, shipment: null }).where(eq(schema.payments.id, locked.id));
      return { outcome: "refund_due" as const, listing, buyerId: locked.buyerId, shipment: null };
    };
    if (!amountMatches) return refund();

    const [order] = await tx
      .insert(schema.orders)
      .values({ listingId: listing.id, buyerId: locked.buyerId, amountCents: locked.amountCents, currency: locked.currency, status: "paid", paymentReference: orderId })
      .onConflictDoUpdate({
        target: [schema.orders.listingId, schema.orders.buyerId, schema.orders.seq],
        // One item, whatever an earlier WhatsApp request or payment claim asked for.
        set: { status: "paid", amountCents: locked.amountCents, currency: locked.currency, paymentReference: orderId, quantity: 1, deliveryAddress: "", cartId: null, createdAt: new Date() },
        // A buyer who already owns it has paid twice.
        setWhere: ne(schema.orders.status, "paid"),
      })
      .returning({ id: schema.orders.id });
    // Merchandise can be bought again: each payment is another item to print.
    if (!order && !locked.fulfillment) return refund();

    if (order && listing.license === "exclusive") {
      // Someone else bought the only copy while this buyer was paying.
      if (listing.status === "sold") {
        const [other] = await tx.select({ id: schema.orders.id }).from(schema.orders)
          .where(and(eq(schema.orders.listingId, listing.id), eq(schema.orders.status, "paid"), ne(schema.orders.buyerId, locked.buyerId))).limit(1);
        if (other) {
          await tx.update(schema.orders).set({ status: "declined" }).where(eq(schema.orders.id, order.id));
          return refund();
        }
      }
      if (listing.status === "published") await tx.update(schema.listings).set({ status: "sold" }).where(eq(schema.listings.id, listing.id));
      await tx.update(schema.orders).set({ status: "declined" })
        .where(and(eq(schema.orders.listingId, listing.id), eq(schema.orders.status, "pending"), ne(schema.orders.buyerId, locked.buyerId)));
    }
    await tx.update(schema.payments).set({ status: "paid", paidAt: new Date() }).where(eq(schema.payments.id, locked.id));
    return { outcome: "paid" as const, listing, buyerId: locked.buyerId, shipment: locked.shipment };
  });
  // Another call settled it first.
  if (!result) return settledAgain(payment.id, payment.slug);

  const { listing, outcome, buyerId, shipment } = result;
  const path = `/listing/${listing.slug}`;
  // Emails go out after the response, so neither the buyer's page nor the gateway's webhook waits on them.
  const gateway = GATEWAY_NAMES[payment.provider];
  after(async () => {
    const [buyer] = await db.select({ email: schema.users.email, name: schema.users.name, handle: schema.users.handle, role: schema.users.role }).from(schema.users).where(eq(schema.users.id, buyerId)).limit(1);
    const [owner] = await db.select({ email: schema.users.email }).from(schema.users).where(eq(schema.users.id, listing.creatorId)).limit(1);
    const price = formatPrice(payment.amountCents, payment.currency);
    const who = `${buyer?.name ?? "A buyer"} (@${buyer?.handle ?? "unknown"})`;
    if (buyer) {
      track({ id: buyerId, email: buyer.email, role: buyer.role }, outcome === "paid" ? "order_paid" : "order_refund_due", {
        method: payment.provider,
        listing_id: listing.id,
        category: listing.category,
        amount: payment.amountCents / 100,
        currency: payment.currency,
        merch: Boolean(shipment),
      });
    }
    if (outcome === "paid") {
      if (shipment) {
        // The buyer's account email, or the delivery email they typed at checkout.
        const { address } = shipment;
        await email(buyer?.email ?? address.email, `Your order: "${listing.title}"`, [
          `Your payment of ${price} for "${listing.title}" (${shipment.label}) went through.`,
          `It will be printed and shipped to ${address.first_name} ${address.last_name}, ${address.city}, ${address.province} ${address.zip}. You can follow the order on the product page.`,
          `Order reference: UNP${payment.id}`,
        ], path);
      } else {
        await email(buyer?.email ?? null, `"${listing.title}" is yours`, [`Your payment of ${price} for "${listing.title}" went through. It's unlocked and ready for you.`, `${gateway} order: ${orderId}`], path);
      }
      await email(owner?.email ?? null, `New sale: "${listing.title}"`, [`${who} paid ${price} for "${listing.title}"${shipment ? ` (${shipment.label})` : ""} through ${gateway}.`, `${gateway} order: ${orderId}`], "/admin/merch");
    } else {
      await email(buyer?.email ?? null, `We'll refund your payment for "${listing.title}"`, [`Your payment of ${price} for "${listing.title}" arrived, but we couldn't complete the order. For example, someone else bought this exclusive listing a moment earlier, or you already own it.`, "We'll refund it to the way you paid. You don't need to do anything.", `${gateway} order: ${orderId}`], path);
      await email(owner?.email ?? null, `Refund needed: "${listing.title}"`, [`${who} paid ${price} for "${listing.title}", but the order couldn't be completed (already sold, already owned, or the amount didn't match).`, `Refund ${gateway} order ${orderId} from the ${gateway} dashboard.`], "/admin/merch");
      await reportError({ where: "checkout", message: `${gateway} order ${orderId} needs a refund`, path });
    }
  });
  // Next doesn't allow revalidating while a page renders. Those pages read the
  // database on every visit anyway, so a page doing the check can skip it.
  if (options.revalidate !== false) {
    revalidatePath(path);
    revalidatePath("/dashboard");
    revalidatePath("/admin/merch");
  }
  if (outcome === "paid" && payment.fulfillment === "waiting") await dispatchShipment(payment.id);
  return { slug: listing.slug, outcome };
}

/**
 * The safety net for a buyer who paid, closed the tab, and whose webhook never
 * came (not set up yet, or the site was down longer than the gateway retries).
 * When they open the listing again, ask the gateway about their open checkouts.
 * Cashfree checkouts expire after CHECKOUT_MINUTES and stop being checked;
 * anything older than two days is left alone.
 */
export async function recheckOpenPayments(listingId: number, buyerId: number): Promise<Settled["outcome"] | null> {
  const open = await db
    .select({ orderId: schema.payments.providerOrderId })
    .from(schema.payments)
    .where(and(
      eq(schema.payments.listingId, listingId),
      eq(schema.payments.buyerId, buyerId),
      eq(schema.payments.status, "created"),
      gt(schema.payments.createdAt, new Date(Date.now() - 2 * 24 * 60 * 60_000)),
    ))
    .orderBy(desc(schema.payments.createdAt))
    .limit(3);
  let found: Settled["outcome"] | null = null;
  for (const { orderId } of open) {
    try {
      const settled = await settleOrder(orderId, { revalidate: false });
      if (settled?.outcome === "paid") return "paid";
      if (settled?.outcome === "refund_due") found = "refund_due";
    } catch (error) {
      // The gateway being unreachable mustn't break the page. The webhook or a later visit settles it.
      await reportError({ where: "recheckOpenPayments", message: String(error), path: `/listing (order ${orderId})` });
    }
  }
  return found;
}

async function settledAgain(paymentId: number, slug: string): Promise<Settled> {
  const [row] = await db.select({ status: schema.payments.status }).from(schema.payments).where(eq(schema.payments.id, paymentId)).limit(1);
  const status = row?.status ?? "failed";
  return { slug, outcome: status === "created" ? "pending" : status };
}
