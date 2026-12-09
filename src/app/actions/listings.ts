"use server";

import type { ProductPhoto, SavedPhoto } from "@/lib/product-photos";
import { parseCoverPattern, parseCoverTheme } from "@/lib/cover-themes";
import { publishDraft, PublicationConflict, type Transaction } from "@/lib/publishing";
import { hasDuplicateEvidence } from "@/lib/evidence";
import { isAutoEvidence } from "@/lib/post-form";
import { randomBytes } from "node:crypto";
import { and, asc, eq, gt, inArray, isNull, ne, notInArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { fulfillmentVariants } from "@/lib/qikink";
import { redirect } from "next/navigation";
import { assess, scoreColumns } from "@/lib/assess";
import { getCurrentUser } from "@/lib/auth";
import { savePaymentClaim } from "@/lib/cart";
import { sellsThroughCashfree } from "@/lib/checkout";
import { CLAIM_HOLD_DAYS, claimHoldCutoff, getNextOrder, getStock, applyFormWhatsapp } from "@/lib/data";
import { db, schema } from "@/lib/db";
import { MAX_QUANTITY, orderCode, parseDelivery, parseQuantity, parseStock, STOCK_HELP, titlesLabel, whatsappLink } from "@/lib/direct-orders";
import { UNVERIFIED_MESSAGE } from "@/lib/email-verification";
import { formatPrice, siteUrl } from "@/lib/format";
import { announce } from "@/lib/indexnow";
import { MAX_EVIDENCE, parseListingForm, UNREADABLE_EVIDENCE, UNREADABLE_IMAGE, type CreateState, type PreviewState } from "@/lib/listing-form";
import { emailOf, notify } from "@/lib/order-email";
import { COURIERS, parseTrackingNumber } from "@/lib/order-tracking";
import { PAYMENT_LINK_HELP, parsePaymentLink, takesAnyAmount, UPI_NEEDS_RUPEES, upiId } from "@/lib/payment-link";
import { withinLimit } from "@/lib/rate-limit";
import { track } from "@/lib/track";
import { deleteUploads, saveEvidenceFiles, saveUpload, saveWithUploads } from "@/lib/uploads";

function slugify(title: string) {
  const base = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${base || "work"}-${randomBytes(3).toString("hex")}`;
}

class UnreadableGalleryPhoto extends Error {}

async function saveProductPhotos(tx: Transaction, photos: ProductPhoto[]) {
  const saved: SavedPhoto[] = [];
  for (const photo of photos) {
    if ("file" in photo) {
      saved.push(photo);
    } else {
      const file = await saveUpload(photo.bytes, tx);
      if (!file) throw new UnreadableGalleryPhoto();
      saved.push({ file, media: photo.media });
    }
  }
  return { coverFile: saved[0]?.file ?? null, gallery: saved.slice(1) };
}

function photoAssessment(photos: ProductPhoto[]) {
  const [first, ...rest] = photos;
  return {
    image: first && "bytes" in first ? first.bytes : null,
    priorMedia: first && "file" in first ? first.media : null,
    galleryMedia: rest.map(photo => photo.media),
  };
}

async function loadListingEdit(fd: FormData, userId: number) {
  const slug = String(fd.get("editSlug") ?? "");
  if (!slug) return null;
  const [listing] = await db.select().from(schema.listings).where(and(eq(schema.listings.slug, slug), eq(schema.listings.creatorId, userId))).limit(1);
  if (!listing) return null;
  const indexes = new Set(fd.getAll("keep_evidence").map(Number));
  const kept = listing.evidence.filter((e, index) => !isAutoEvidence(e) && indexes.has(index));
  const photos = [...(listing.coverFile ? [{ file: listing.coverFile, media: listing.analysis.media }] : []), ...listing.gallery];
  return { listing, kept, photos };
}

export async function updateListing(_previous: CreateState, fd: FormData): Promise<CreateState> {
  const user = await getCurrentUser();
  if (!user) return { message: "Log in again to edit this listing." };
  if (!user.verified) return { message: UNVERIFIED_MESSAGE };
  const edit = await loadListingEdit(fd, user.id);
  if (!edit) return { message: "This listing isn't available to edit." };
  if (fd.has("draftId") && fd.get("workVersion") !== edit.listing.analysis.analyzedAt) return { message: "This listing has a newer version. Open a fresh edit from the listing before resubmitting." };
  const wa = await applyFormWhatsapp(user, fd, false);
  const parsed = await parseListingForm(fd, { requireAttestation: true, savedPhotos: edit.photos, gatewayCheckout: sellsThroughCashfree(user), paymentLinkOptional: wa.enquiry });
  if (wa.error || !parsed.values) return { errors: { ...parsed.errors, ...(wa.error && { whatsapp: wa.error }) }, message: "Some fields need attention." };
  await applyFormWhatsapp(user, fd, true);
  const v = parsed.values;
  const allEvidence = [...v.evidence, ...edit.kept];
  if (allEvidence.length > MAX_EVIDENCE || hasDuplicateEvidence(allEvidence)) return { errors: { evidence: "Attach at most six different evidence sources. Remove repeated links or files." } };
  if (!(await withinLimit(`listing-edit:user:${user.id}`, 40, 86400))) return { message: "You've made many edits today. Try again tomorrow." };
  const result = await assess({ ...v, ...photoAssessment(v.photos), evidence: allEvidence });
  if (result.score.blocked) return { errors: { disclosure: "Disclosed AI use must be 50% or less." } };
  const evidence = await saveEvidenceFiles(result.evidence, v.evidenceFiles);
  if (!evidence) return { errors: { evidence: UNREADABLE_EVIDENCE } };
  try {
    await saveWithUploads(v.evidenceFiles.map((f) => evidence[f.index].file), () => publishDraft(fd, user.id, "listing", edit.listing.slug, async (tx) => {
      const [current] = await tx.select().from(schema.listings).where(and(eq(schema.listings.id, edit.listing.id), eq(schema.listings.creatorId, user.id))).for("update");
      if (!current || current.analysis.analyzedAt !== edit.listing.analysis.analyzedAt) throw new PublicationConflict("This listing changed while you were editing. Reload before resubmitting.");
      const [order] = await tx.select({ id: schema.orders.id }).from(schema.orders).where(and(eq(schema.orders.listingId, current.id), notInArray(schema.orders.status, ["declined", "requested"]))).limit(1);
      if (order || current.status === "sold") throw new PublicationConflict("This listing has orders. Its work and terms are protected for those buyers. You can withdraw it, or create a new listing for a new version.");
      await tx.update(schema.listings).set({
        productType: v.productType, ...await saveProductPhotos(tx, v.photos),
        title: v.title, category: v.category, summary: v.summary, preview: v.preview, locked: v.locked, aiNotes: v.aiNotes,
        priceCents: v.priceCents, currency: v.currency, paymentUrl: v.paymentUrl, stock: v.stock, license: v.license,
        coverTheme: parseCoverTheme(fd.get("cover_theme")), coverPattern: parseCoverPattern(fd.get("cover_pattern")),
        disclosure: v.disclosure, ...scoreColumns(result), evidence, evidenceReview: null,
        status: current.status === "removed" || current.status === "in_review" || Boolean(current.moderationReason) || result.score.needsReview ? "in_review" : "published",
      }).where(eq(schema.listings.id, current.id));
    }));
  } catch (error) {
    if (error instanceof UnreadableGalleryPhoto) return { errors: { gallery: UNREADABLE_IMAGE } };
    if (error instanceof PublicationConflict) return { message: error.message };
    throw error;
  }
  const used = new Set([...v.photos.flatMap(photo => "file" in photo ? [photo.file] : []), ...evidence.map(e => e.file)]);
  await deleteUploads([...edit.photos.map(photo => photo.file), ...edit.listing.evidence.map(e => e.file)].filter((name): name is string => Boolean(name) && !used.has(name))).catch(() => {});
  revalidatePath("/", "layout");
  announce([`/listing/${edit.listing.slug}`]);
  redirect(`/listing/${edit.listing.slug}?updated=1`);
}

/** Withdrawal closes new sales; all existing orders and buyer access remain. */
export async function withdrawListing(fd: FormData) {
  const user = await getCurrentUser();
  if (!user) return;
  const slug = String(fd.get("slug") ?? "");
  await db.transaction(async (tx) => {
    const [listing] = await tx.select().from(schema.listings).where(and(eq(schema.listings.slug, slug), eq(schema.listings.creatorId, user.id))).for("update");
    if (!listing || !["published", "in_review"].includes(listing.status)) return;
    await tx.update(schema.listings).set({ status: "withdrawn", moderationReason: listing.moderationReason || (listing.status === "in_review" ? "Review pending before withdrawal." : "") }).where(eq(schema.listings.id, listing.id));
  });
  revalidatePath("/", "layout");
  announce([`/listing/${slug}`]);
}

/** Score a draft without saving it, so creators can see the result first. */
export async function previewAssessment(fd: FormData): Promise<PreviewState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, errors: {}, message: "Your session expired. Log in again." };
  const edit = await loadListingEdit(fd, user.id);
  const parsed = await parseListingForm(fd, { requireAttestation: false, savedPhotos: edit?.photos });
  if (!parsed.values) return { ok: false, errors: parsed.errors };
  if (!(await withinLimit(`preview:user:${user.id}`, 60, 60 * 60))) {
    return { ok: false, errors: {}, message: "That's a lot of score checks. Try again in an hour." };
  }

  const v = parsed.values;
  const result = await assess({ ...v, ...photoAssessment(v.photos), evidence: [...v.evidence, ...(edit?.kept ?? [])] });
  return {
    ok: true,
    result: {
      score: result.score,
      previewText: v.preview,
      previewKind: result.preview?.kind ?? null,
      segments: result.preview?.segments ?? [],
      signals: result.preview?.signals ?? [],
      media: result.media,
      sources: result.sources,
    },
  };
}

export async function createListing(_prev: CreateState, fd: FormData): Promise<CreateState> {
  const user = await getCurrentUser();
  if (!user) return { message: "Your session expired. Log in again." };
  if (!user.verified) return { message: UNVERIFIED_MESSAGE };

  const wa = await applyFormWhatsapp(user, fd, false);
  const parsed = await parseListingForm(fd, { requireAttestation: true, gatewayCheckout: sellsThroughCashfree(user), paymentLinkOptional: wa.enquiry });
  if (wa.error || !parsed.values) return { errors: { ...parsed.errors, ...(wa.error && { whatsapp: wa.error }) }, message: "Some fields need attention." };
  await applyFormWhatsapp(user, fd, true);
  const v = parsed.values;

  const result = await assess({ ...v, ...photoAssessment(v.photos) });
  const { score } = result;
  if (score.blocked) {
    return {
      errors: { disclosure: "Unprompters only lists work that is at least half human-made." },
      message: `Your disclosure works out to ${score.disclosedPercent}% AI, above the 50% limit.`,
    };
  }

  if (!(await withinLimit(`listing:user:${user.id}`, 20, 24 * 60 * 60))) {
    return { message: "You've reached the limit of 20 new listings a day. Try again tomorrow." };
  }

  const evidence = await saveEvidenceFiles(result.evidence, v.evidenceFiles);
  if (!evidence) return { errors: { evidence: UNREADABLE_EVIDENCE }, message: "Some fields need attention." };
  const slug = slugify(v.title);

  try { await saveWithUploads(v.evidenceFiles.map((f) => evidence[f.index].file), () =>
    publishDraft(fd, user.id, "listing", "", async (tx) => tx.insert(schema.listings).values({
      slug,
      creatorId: user.id,
      title: v.title,
      category: v.category,
      productType: v.productType,
      ...await saveProductPhotos(tx, v.photos),
      summary: v.summary,
      preview: v.preview,
      locked: v.locked,
      aiNotes: v.aiNotes,
      priceCents: v.priceCents,
      currency: v.currency,
      paymentUrl: v.paymentUrl,
      stock: v.stock,
      license: v.license,
      coverTheme: parseCoverTheme(fd.get("cover_theme")),
      coverPattern: parseCoverPattern(fd.get("cover_pattern")),
      status: score.needsReview ? "in_review" : "published",
      disclosure: v.disclosure,
      ...scoreColumns(result),
      evidence,
    })),
  ); } catch (error) {
    if (error instanceof UnreadableGalleryPhoto) return { errors: { gallery: UNREADABLE_IMAGE } };
    if (error instanceof PublicationConflict) return { message: error.message };
    throw error;
  }

  track(user, "listing_created", {
    category: v.category,
    product_type: v.productType,
    status: score.needsReview ? "in_review" : "published",
    price: v.priceCents / 100,
    currency: v.currency,
    license: v.license,
  });
  // Ask Bing and others to crawl it now, if it went live straight away.
  if (!score.needsReview) announce([`/listing/${slug}`, `/u/${user.handle}`]);
  revalidatePath("/admin/merch");
  redirect(`/listing/${slug}?created=1`);
}

/** Free and seeded demo listings unlock at once. Anything else goes through claimPayment. */
export async function buyListing(slug: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/listing/${slug}`)}`);

  // Lock the listing row for the purchase, so two buyers arriving at once
  // can't both take an exclusive license: the second waits, then sees "sold".
  const bought = await db.transaction(async (tx) => {
    const [listing] = await tx
      .select()
      .from(schema.listings)
      .where(eq(schema.listings.slug, slug))
      .limit(1)
      .for("update");
    if (!listing || listing.status !== "published" || listing.creatorId === user.id) return false;
    if (listing.priceCents > 0 && !listing.isDemo) return false;
    if ((await getStock(listing.id, tx)).left === 0) return false;

    const [order] = await tx
      .insert(schema.orders)
      .values({ listingId: listing.id, buyerId: user.id, amountCents: listing.priceCents, currency: listing.currency, status: listing.isDemo ? "demo" : "paid", paidAt: new Date() })
      // Already bought by this user (orders_listing_buyer_seq_idx).
      .onConflictDoNothing()
      .returning({ id: schema.orders.id });
    if (!order) return false;

    if (listing.license === "exclusive") {
      await tx.update(schema.listings).set({ status: "sold" }).where(eq(schema.listings.id, listing.id));
    }
    if (!listing.isDemo) track(user, "order_paid", { method: "free", listing_id: listing.id, category: listing.category, amount: 0, currency: listing.currency });
    return true;
  });
  redirect(bought ? `/listing/${slug}?purchased=1` : `/listing/${slug}`);
}

function stockMessage(left: number) {
  return left ? `Only ${left} left.` : "This is sold out.";
}

export type PaymentState = { message?: string; ok?: boolean } | null;

export type WhatsappState = { message?: string; url?: string } | null;

/**
 * A buyer enquires on WhatsApp. The request is saved first, so the seller sees it
 * on their dashboard and can mark it paid even though the chat happens elsewhere.
 * The seller's number only leaves the server here, to someone logged in.
 */
export async function enquireOnWhatsapp(_prev: WhatsappState, fd: FormData): Promise<WhatsappState> {
  const user = await getCurrentUser();
  if (!user) return { message: "Your session expired. Log in again." };
  if (!user.verified) return { message: UNVERIFIED_MESSAGE };

  const slug = String(fd.get("slug") ?? "");
  const [row] = await db
    .select({ listing: schema.listings, sellerName: schema.users.name, sellerEmail: schema.users.email, whatsapp: schema.users.whatsapp })
    .from(schema.listings)
    .innerJoin(schema.users, eq(schema.users.id, schema.listings.creatorId))
    .where(eq(schema.listings.slug, slug))
    .limit(1);
  if (!row?.whatsapp || row.listing.status !== "published" || row.listing.isDemo || row.listing.priceCents <= 0 || row.listing.creatorId === user.id) {
    return { message: "This listing isn't taking WhatsApp enquiries." };
  }
  if (!(await withinLimit(`whatsapp:user:${user.id}`, 20, 24 * 60 * 60))) {
    return { message: "That's a lot of enquiries. Try again tomorrow." };
  }

  const { listing } = row;
  const quantity = listing.license === "physical" ? parseQuantity(fd.get("quantity")) : 1;
  if (!quantity) return { message: `Choose from 1 to ${MAX_QUANTITY}.` };
  const { left } = await getStock(listing.id);
  if (left !== null && quantity > left) return { message: stockMessage(left) };
  const price = formatPrice(listing.priceCents * quantity, listing.currency);
  const item = `${quantity > 1 ? `${quantity} × ` : ""}"${listing.title}"`;
  const { seq } = await getNextOrder(listing, user.id);
  const terms = { amountCents: listing.priceCents * quantity, currency: listing.currency, quantity, cartId: null };
  const code = orderCode(listing.id, user.id, seq);
  const [added] = await db
    .insert(schema.orders)
    .values({ listingId: listing.id, buyerId: user.id, seq, ...terms, status: "requested" })
    .onConflictDoNothing()
    .returning({ id: schema.orders.id });
  if (added) {
    track(user, "checkout_started", { method: "whatsapp", listing_id: listing.id, category: listing.category, amount: listing.priceCents / 100, currency: listing.currency });
    await notify(
      row.sellerEmail,
      `Order request for "${listing.title}"`,
      [
        `${user.name} (@${user.handle}) wants to buy ${item} for ${price}, and is messaging you on WhatsApp.`,
        `Order number: ${code}`,
        "Once the money arrives, mark the order as paid on your dashboard.",
      ],
      "/dashboard",
    );
  } else {
    // Asking again reopens a declined order at today's price. A payment being checked, or already made, stands.
    await db
      .update(schema.orders)
      .set({ ...terms, status: "requested", paymentReference: "", createdAt: new Date() })
      .where(and(eq(schema.orders.listingId, listing.id), eq(schema.orders.buyerId, user.id), eq(schema.orders.seq, seq), inArray(schema.orders.status, ["requested", "declined"])));
  }
  revalidatePath("/dashboard");

  return {
    url: whatsappLink(
      row.whatsapp,
      [
        `Hi ${row.sellerName.split(" ")[0]}, I'd like to buy ${item} (${price}).`,
        `Order number: ${code}`,
        ...(listing.license === "physical" ? ["Size or option: ", "Deliver to: "] : []),
        `${siteUrl()}/listing/${listing.slug}`,
      ].join("\n"),
    ),
  };
}

/** The buyer says they've paid. The work stays locked until the seller confirms it. */
export async function claimPayment(_prev: PaymentState, fd: FormData): Promise<PaymentState> {
  const user = await getCurrentUser();
  if (!user) return { message: "Your session expired. Log in again." };

  const slug = String(fd.get("slug") ?? "");
  const reference = String(fd.get("reference") ?? "").trim();
  if (reference.length < 3 || reference.length > 120) {
    return { message: "Enter the transaction ID or name on the payment, so the seller can find it." };
  }
  if (!(await withinLimit(`claim:user:${user.id}`, 10, 60 * 60))) {
    return { message: "That's a lot of payment claims. Try again in an hour." };
  }

  // Locked so two buyers can't both be waiting on one exclusive listing.
  const result = await db.transaction(async (tx) => {
    const [listing] = await tx
      .select()
      .from(schema.listings)
      .where(eq(schema.listings.slug, slug))
      .limit(1)
      .for("update");
    if (!listing || listing.status !== "published" || listing.creatorId === user.id || !listing.paymentUrl) {
      return { message: "This listing isn't available to buy." };
    }
    if (fulfillmentVariants(listing).size) return { message: "Use this product’s shipping checkout." };
    const physical = listing.license === "physical";
    const quantity = physical ? parseQuantity(fd.get("quantity")) : 1;
    if (!quantity || (quantity > 1 && !takesAnyAmount(listing.paymentUrl, listing.currency))) return { message: "That quantity isn't available here." };
    const delivery = physical ? parseDelivery(fd) : { address: "" };
    if ("message" in delivery) return { message: delivery.message };
    const next = await getNextOrder(listing, user.id, tx);
    // The page was opened for an order that has since moved on, such as in another tab.
    // Without this, sending the same form twice could place a second order for one payment.
    if (physical && Number(fd.get("seq")) !== next.seq) return { message: "You've already told the seller about this order. Reload the page to see it." };
    // An order already being checked has its share, and is turned away below.
    const { left } = next.status === "pending" ? { left: null } : await getStock(listing.id, tx);
    if (left !== null && quantity > left) return { message: `${stockMessage(left)} If you've paid, ask the seller for a refund.` };
    if (listing.license === "exclusive") {
      // A claim the seller hasn't answered in CLAIM_HOLD_DAYS stops holding the listing.
      const [other] = await tx
        .select({ id: schema.orders.id })
        .from(schema.orders)
        .where(
          and(
            eq(schema.orders.listingId, listing.id),
            eq(schema.orders.status, "pending"),
            ne(schema.orders.buyerId, user.id),
            gt(schema.orders.createdAt, claimHoldCutoff()),
          ),
        )
        .limit(1);
      if (other) {
        return {
          message: `Someone else is already waiting on this exclusive listing. If the seller hasn't confirmed it within ${CLAIM_HOLD_DAYS} days, you can try again. If you've paid, ask the seller for a refund.`,
        };
      }
    }
    const order = await savePaymentClaim(tx, { listing, buyerId: user.id, seq: next.seq, quantity, deliveryAddress: delivery.address, reference, cartId: null });
    if (!order) return { message: "You've already told the seller about this order." };
    return { title: listing.title, creatorId: listing.creatorId, listingId: listing.id, category: listing.category, amountCents: order.amountCents, currency: listing.currency, seq: next.seq, quantity, physical };
  });
  if (result.message) return { message: result.message };
  track(user, "checkout_started", { method: "payment_link", listing_id: result.listingId, category: result.category, amount: result.amountCents! / 100, currency: result.currency });

  const [seller] = await db.select({ email: schema.users.email }).from(schema.users).where(eq(schema.users.id, result.creatorId!)).limit(1);
  if (seller) {
    await notify(
      seller.email,
      `Check a payment for "${result.title}"`,
      [
        `${user.name} (@${user.handle}) says they've paid ${formatPrice(result.amountCents!, result.currency!)} for ${result.quantity! > 1 ? `${result.quantity} × ` : ""}"${result.title}".`,
        `Order number: ${orderCode(result.listingId!, user.id, result.seq)}`,
        `Their payment reference: ${reference}`,
        result.physical
          ? "Check that the money arrived, then mark the order as paid on your dashboard. Their delivery details are there too."
          : "Check that the money arrived, then mark the order as paid on your dashboard to unlock the work for them.",
      ],
      "/dashboard",
    );
  }
  redirect(`/listing/${slug}?claimed=1`);
}

/**
 * The seller, who can see the money, marks a waiting order as paid or declines it, or dismisses a
 * WhatsApp request. Orders from one cart came with one payment, so they're decided together.
 */
export async function reviewOrder(fd: FormData) {
  const user = await getCurrentUser();
  if (!user) return;
  const id = Number(fd.get("id"));
  const decision = fd.get("decision");
  if (!Number.isInteger(id) || (decision !== "paid" && decision !== "declined" && decision !== "dismissed")) return;

  const result = await db.transaction(async (tx) => {
    const [found] = await tx.select({ listingId: schema.orders.listingId, cartId: schema.orders.cartId }).from(schema.orders).where(eq(schema.orders.id, id)).limit(1);
    if (!found) return null;
    // Cart first, then listings by ID, the same way round as placeCart.
    if (found.cartId) await tx.select({ id: schema.carts.id }).from(schema.carts).where(eq(schema.carts.id, found.cartId)).for("update");
    const group = found.cartId
      ? await tx.select({ id: schema.orders.id, listingId: schema.orders.listingId }).from(schema.orders).where(eq(schema.orders.cartId, found.cartId))
      : [{ id, listingId: found.listingId }];
    const listings = await tx
      .select()
      .from(schema.listings)
      .where(inArray(schema.listings.id, group.map((o) => o.listingId)))
      .orderBy(asc(schema.listings.id))
      .for("update");
    const [listing] = listings;
    if (!listing || listings.some((l) => l.creatorId !== user.id)) return null;

    // Dismissing a WhatsApp request removes it. Nobody said they'd paid, so there's nothing to tell the buyer.
    // If they've said so in the meantime, the order stays, to be checked as a payment.
    // A cart sent on WhatsApp is one request. The cart itself stays, for the buyer to change or pay for.
    if (decision === "dismissed") {
      await tx.delete(schema.orders).where(and(inArray(schema.orders.id, group.map((o) => o.id)), eq(schema.orders.status, "requested")));
      return "dismissed" as const;
    }

    const decided = await tx
      .update(schema.orders)
      // A declined order has nothing to deliver, so its address goes.
      .set(decision === "paid" ? { status: decision, paidAt: new Date() } : { status: decision, paidAt: null, deliveryAddress: "" })
      .where(and(inArray(schema.orders.id, group.map((o) => o.id)), inArray(schema.orders.status, ["pending", "requested"])))
      .returning({ buyerId: schema.orders.buyerId, listingId: schema.orders.listingId });
    if (!decided.length) return null;
    // The buyer finds a declined cart as they left it, with the order number that's on their payment.
    if (found.cartId && decision === "declined") {
      await tx.update(schema.carts).set({ placedAt: null, declinedAt: new Date() }).where(eq(schema.carts.id, found.cartId));
    }
    // Paid for on WhatsApp, so the cart is done. It moves to "Ordered" on the buyer's cart page.
    if (found.cartId && decision === "paid") {
      await tx.update(schema.carts).set({ placedAt: new Date() }).where(and(eq(schema.carts.id, found.cartId), isNull(schema.carts.placedAt)));
    }

    // An exclusive listing, which is never in a cart, goes to the buyer whose payment the seller confirms.
    // Anyone else still waiting on it is turned down, so nobody waits forever.
    let outbid: number[] = [];
    if (decision === "paid" && listing.license === "exclusive") {
      if (listing.status === "published") {
        await tx.update(schema.listings).set({ status: "sold" }).where(eq(schema.listings.id, listing.id));
      }
      const others = await tx
        .update(schema.orders)
        .set({ status: "declined" })
        .where(and(eq(schema.orders.listingId, listing.id), eq(schema.orders.status, "pending")))
        .returning({ buyerId: schema.orders.buyerId });
      outbid = others.map((o) => o.buyerId);
      await tx.delete(schema.orders).where(and(eq(schema.orders.listingId, listing.id), eq(schema.orders.status, "requested")));
    }
    const items = listings.filter((l) => decided.some((o) => o.listingId === l.id));
    return { buyerId: decided[0].buyerId, title: listing.title, slug: listing.slug, outbid, items, inCart: Boolean(found.cartId) };
  });
  if (!result) return;
  if (result === "dismissed") {
    revalidatePath("/dashboard");
    return;
  }

  if (result.outbid.length) {
    const others = await db.select({ email: schema.users.email }).from(schema.users).where(inArray(schema.users.id, result.outbid));
    for (const other of others) {
      await notify(
        other.email,
        `"${result.title}" was sold to someone else`,
        [
          `"${result.title}" was an exclusive listing, and the seller confirmed another buyer's payment first.`,
          "If you paid for it, contact the seller for a refund. If they don't respond, contact us.",
        ],
        `/listing/${result.slug}`,
      );
    }
  }

  const [buyer] = await db.select({ email: schema.users.email, role: schema.users.role }).from(schema.users).where(eq(schema.users.id, result.buyerId)).limit(1);
  if (buyer) {
    const { items, inCart } = result;
    const what = titlesLabel(items.map((l) => l.title));
    const physical = items.some((l) => l.license === "physical");
    if (decision === "paid") {
      for (const item of items) {
        track({ id: result.buyerId, email: buyer.email, role: buyer.role }, "order_paid", { method: inCart ? "cart" : "payment_link", listing_id: item.id, category: item.category });
      }
      const next = inCart
        ? physical ? "You can follow your order in your cart, and we'll email you when it ships." : "Everything is unlocked. Find it in your cart."
        : physical ? "You can follow your order on its page, and we'll email you when it ships." : "It's unlocked and ready for you.";
      await notify(
        buyer.email,
        physical || inCart ? `Payment confirmed for ${what}` : `${what} is unlocked`,
        [`The seller confirmed your payment for ${what}. ${next}`],
        inCart ? "/cart" : `/listing/${result.slug}`,
      );
    } else {
      await notify(
        buyer.email,
        `Your payment for ${what} wasn't confirmed`,
        [`The seller couldn't confirm your payment for ${what}.`, `If you did pay, check your payment reference and send it again from ${inCart ? "your cart" : "the listing"}, or contact us.`],
        inCart ? "/cart" : `/listing/${result.slug}`,
      );
    }
  }
  revalidatePath("/dashboard");
  revalidatePath("/admin/merch");
}

/** A paid physical order that hasn't been delivered, with what the delivery actions need. */
async function openDelivery(fd: FormData) {
  const id = Number(fd.get("id"));
  if (!Number.isInteger(id)) return null;
  const [row] = await db
    .select({ order: schema.orders, title: schema.listings.title, slug: schema.listings.slug, sellerId: schema.listings.creatorId })
    .from(schema.orders)
    .innerJoin(schema.listings, eq(schema.listings.id, schema.orders.listingId))
    .where(and(eq(schema.orders.id, id), eq(schema.orders.status, "paid"), eq(schema.listings.license, "physical"), isNull(schema.orders.deliveredAt)))
    .limit(1);
  return row ?? null;
}

/** The orders a seller sends in one parcel: this one, and the rest of its cart that hasn't arrived. */
async function parcelOf(order: typeof schema.orders.$inferSelect) {
  if (!order.cartId) return [order.id];
  const rows = await db
    .select({ id: schema.orders.id })
    .from(schema.orders)
    .innerJoin(schema.listings, eq(schema.listings.id, schema.orders.listingId))
    .where(and(eq(schema.orders.cartId, order.cartId), eq(schema.orders.status, "paid"), eq(schema.listings.license, "physical"), isNull(schema.orders.deliveredAt)));
  return rows.map((o) => o.id);
}

/** Titles and slugs of the listings behind some orders, for emails and for refreshing their pages. */
async function listingsOf(orderIds: number[]) {
  return db
    .select({ title: schema.listings.title, slug: schema.listings.slug })
    .from(schema.orders)
    .innerJoin(schema.listings, eq(schema.listings.id, schema.orders.listingId))
    .where(inArray(schema.orders.id, orderIds))
    .orderBy(asc(schema.orders.id));
}

/** The seller says a parcel is on its way, or corrects its courier or tracking number until it arrives. */
export async function shipOrder(_prev: PaymentState, fd: FormData): Promise<PaymentState> {
  const user = await getCurrentUser();
  if (!user) return { message: "Your session expired. Log in again." };
  const courier = String(fd.get("courier") ?? "");
  if (!Object.hasOwn(COURIERS, courier)) return { message: "Choose the courier." };
  const trackingNumber = parseTrackingNumber(String(fd.get("trackingNumber") ?? ""));
  if (trackingNumber === null) return { message: "Enter just the tracking number: letters, digits and hyphens." };

  const row = await openDelivery(fd);
  if (!row || row.sellerId !== user.id) return { message: "This order can't be updated any more." };
  const first = !row.order.shippedAt;
  if (!first && row.order.courier === courier && row.order.trackingNumber === trackingNumber) return { ok: true, message: "Nothing to change." };
  const updated = await db
    .update(schema.orders)
    .set({ courier, trackingNumber, shippedAt: row.order.shippedAt ?? new Date() })
    .where(and(inArray(schema.orders.id, await parcelOf(row.order)), isNull(schema.orders.deliveredAt)))
    .returning({ id: schema.orders.id });
  if (!updated.length) return { message: "This order can't be updated any more." };
  const sent = await listingsOf(updated.map((o) => o.id));
  const what = titlesLabel(sent.map((l) => l.title));

  await notify(
    await emailOf(row.order.buyerId),
    first ? `${what} ${sent.length > 1 ? "are" : "is"} on ${sent.length > 1 ? "their" : "its"} way` : `New tracking details for ${what}`,
    [
      first ? `The seller has shipped ${what}.` : `The seller updated the delivery details for ${what}.`,
      `Courier: ${COURIERS[courier].label}${trackingNumber ? `. Tracking number: ${trackingNumber}` : ""}`,
      "Follow your order here, and tell us when it arrives:",
    ],
    row.order.cartId ? "/cart" : `/listing/${row.slug}`,
  );
  revalidatePath("/dashboard");
  for (const l of sent) revalidatePath(`/listing/${l.slug}`);
  return { ok: true, message: "Saved. The buyer can see this now." };
}

/**
 * The order arrived, or was handed over. Either side can say so, and the other is told.
 * The seller hands over a whole cart; the buyer says so for one thing at a time, in case something is missing.
 */
export async function markDelivered(fd: FormData) {
  const user = await getCurrentUser();
  if (!user) return;
  const row = await openDelivery(fd);
  if (!row) return;
  const bySeller = row.sellerId === user.id;
  if (!bySeller && row.order.buyerId !== user.id) return;
  const updated = await db
    .update(schema.orders)
    // The seller doesn't need the address any more.
    .set({ deliveredAt: new Date(), deliveryAddress: "" })
    .where(and(inArray(schema.orders.id, bySeller ? await parcelOf(row.order) : [row.order.id]), isNull(schema.orders.deliveredAt)))
    .returning({ id: schema.orders.id });
  if (!updated.length) return;
  const arrived = await listingsOf(updated.map((o) => o.id));
  const what = titlesLabel(arrived.map((l) => l.title));

  await notify(
    await emailOf(bySeller ? row.order.buyerId : row.sellerId),
    `${what} ${arrived.length > 1 ? "were" : "was"} delivered`,
    bySeller
      ? [`The seller marked ${what} as delivered.`, "If anything hasn't reached you, contact the seller first. If they don't respond, contact us."]
      : [`${user.name} (@${user.handle}) says ${what} has arrived.`],
    bySeller ? (row.order.cartId ? "/cart" : `/listing/${row.slug}`) : "/dashboard",
  );
  revalidatePath("/dashboard");
  for (const l of arrived) revalidatePath(`/listing/${l.slug}`);
}

/** The seller says how many they have left. Orders already placed are counted on top. */
export async function updateStock(_prev: PaymentState, fd: FormData): Promise<PaymentState> {
  const user = await getCurrentUser();
  if (!user) return { message: "Your session expired. Log in again." };
  const slug = String(fd.get("slug") ?? "");
  const left = parseStock(fd.get("stock"));
  if (left === undefined) return { message: STOCK_HELP };

  // Locked so an order placed at the same moment is counted once.
  const saved = await db.transaction(async (tx) => {
    const [listing] = await tx
      .select({ id: schema.listings.id })
      .from(schema.listings)
      .where(and(eq(schema.listings.slug, slug), eq(schema.listings.creatorId, user.id), eq(schema.listings.license, "physical")))
      .for("update");
    if (!listing) return false;
    const { taken } = await getStock(listing.id, tx);
    await tx.update(schema.listings).set({ stock: left === null ? null : left + taken }).where(eq(schema.listings.id, listing.id));
    return true;
  });
  if (!saved) return { message: "This isn't your listing." };
  revalidatePath(`/listing/${slug}`);
  revalidatePath("/dashboard");
  return { ok: true, message: left === null ? "Saved. There's no limit now." : left ? `Saved. Buyers can order ${left}.` : "Saved. It shows as sold out." };
}

export async function updatePaymentLink(_prev: PaymentState, fd: FormData): Promise<PaymentState> {
  const user = await getCurrentUser();
  if (!user) return { message: "Your session expired. Log in again." };

  const slug = String(fd.get("slug") ?? "");
  const paymentUrl = parsePaymentLink(String(fd.get("paymentUrl") ?? ""));
  if (!paymentUrl) return { message: PAYMENT_LINK_HELP };
  if (upiId(paymentUrl)) {
    const [listing] = await db.select({ currency: schema.listings.currency }).from(schema.listings).where(eq(schema.listings.slug, slug)).limit(1);
    if (listing && listing.currency !== "INR") return { message: UPI_NEEDS_RUPEES };
  }

  const [updated] = await db
    .update(schema.listings)
    .set({ paymentUrl })
    .where(and(eq(schema.listings.slug, slug), eq(schema.listings.creatorId, user.id)))
    .returning({ id: schema.listings.id });
  if (!updated) return { message: "This isn't your listing." };

  revalidatePath(`/listing/${slug}`);
  return { ok: true, message: "Saved. Buyers now pay you this way." };
}
