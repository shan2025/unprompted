import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, count, desc, eq, isNotNull } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import sharp from "sharp";
import { draftFormData } from "@/lib/drafts";

// Run only against an explicitly supplied disposable localhost database.
const configured = process.env.TEST_DATABASE_URL;
if (configured) {
  const url = new URL(configured);
  if (!["localhost", "127.0.0.1"].includes(url.hostname) || !/^\/unprompted_publishing_test_\d+$/.test(url.pathname)) throw new Error("Use a disposable local unprompted_publishing_test_<timestamp> database.");
}
const session = vi.hoisted(() => ({ id: 0, role: "member" as "member" | "admin" }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({
  getCurrentUser: async () => ({ ...session, verified: true, email: "test@example.test", handle: `tester${session.id}`, name: "Test creator" }),
  requireAdmin: async () => { if (session.role !== "admin") throw new Error("Not an admin"); return session; },
  destroySession: async () => {},
}));
vi.mock("@/lib/db", async () => {
  const { drizzle } = await import("drizzle-orm/postgres-js");
  const { default: postgres } = await import("postgres");
  const schema = await import("@/lib/db/schema");
  const client = process.env.TEST_DATABASE_URL ? postgres(process.env.TEST_DATABASE_URL, { max: 4, onnotice: () => {} }) : null;
  return { db: client ? drizzle(client, { schema }) : null, schema, closeDb: async () => { await client?.end(); } };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(`REDIRECT:${path}`); } }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/indexnow", () => ({ announce: vi.fn() }));
vi.mock("@/lib/email", () => ({ sendEmail: async () => true, escapeHtml: (s: string) => s }));

import { db, schema, closeDb } from "@/lib/db";
import { openWorkDraft, saveWorkDraft } from "@/app/actions/drafts";
import { createPost, updatePost } from "@/app/actions/posts";
import { buyListing, claimPayment, createListing, enquireOnWhatsapp, markDelivered, reviewOrder, shipOrder, updateListing, updateStock, withdrawListing } from "@/app/actions/listings";
import { addToCart, enquireCart, placeCart, setCartQuantity } from "@/app/actions/cart";
import { reviewProcessEvidence } from "@/app/actions/admin";
import { cartCount, getCarts, getOrderedCarts, inCart } from "@/lib/cart";
import { cartCode, cartSignature } from "@/lib/direct-orders";
import { cartTimeline } from "@/lib/order-tracking";
import { getCreator, getDashboard, getMerchOrders, getMerchSales, getOrderStatus, getStock, getTrackedOrders, salesCount, searchListings } from "@/lib/data";
import { deleteAccount, soldListingCount } from "@/lib/account-deletion";
import { deleteMyAccount } from "@/app/actions/account";
import { clearLimits } from "@/lib/rate-limit";
import { STAGES } from "@/lib/scoring";
import { dispatchShipment } from "@/lib/fulfillment";
import { settleOrder } from "@/lib/checkout";
import { prepareShipment, fulfillmentVariants } from "@/lib/qikink";

let creator = 0, other = 0;
function form(kind: "post" | "listing" = "post") {
  const fd = new FormData();
  fd.set("title", "My ink drawing"); fd.set("category", "art");
  fd.set(kind === "post" ? "body" : "preview", "I drew this in my notebook.");
  fd.set("summary", "An ink drawing from my notebook."); fd.set("locked", "Original buyer delivery");
  fd.set("price", "0"); fd.set("currency", "INR"); fd.set("license", "personal");
  for (const stage of STAGES) fd.set(`disclosure_${stage}`, "none");
  fd.set("attest", "on"); return fd;
}

describe.skipIf(!configured)("publishing against isolated PostgreSQL", () => {
  beforeAll(async () => {
    await migrate(db, { migrationsFolder: "./drizzle" });
    const members = await db.insert(schema.users).values([
      { email: "creator@publishing.test", passwordHash: "test-only", name: "Creator", handle: "publishing_creator" },
      { email: "other@publishing.test", passwordHash: "test-only", name: "Other", handle: "publishing_other" },
    ]).onConflictDoNothing().returning();
    if (members.length) { creator = members[0].id; other = members[1].id; }
    else { const rows = await db.select().from(schema.users); creator = rows.find((u) => u.handle === "publishing_creator")!.id; other = rows.find((u) => u.handle === "publishing_other")!.id; }
  }, 30_000);
  beforeEach(() => { session.id = creator; session.role = "member"; });
  afterAll(async () => { await closeDb(); });

  it("submits a paid merch order once and holds ambiguous submissions for review", async () => {
    await expect(createListing(null, form("listing"))).rejects.toThrow("REDIRECT:");
    const [listing] = await db.select().from(schema.listings).orderBy(desc(schema.listings.id)).limit(1);
    try {
      vi.stubEnv("COMPANY_OWNER_USER_ID", String(creator));
      vi.stubEnv("QIKINK_CATALOG", JSON.stringify({ [listing.slug]: { "Blue / M": "TEE-BLU-M" } }));
      vi.stubEnv("QIKINK_ENV", "sandbox");
      vi.stubEnv("CASHFREE_ENV", "sandbox");
      vi.stubEnv("CASHFREE_APP_ID", "test");
      vi.stubEnv("CASHFREE_SECRET_KEY", "test");
      vi.stubEnv("QIKINK_CLIENT_ID", "test");
      vi.stubEnv("QIKINK_CLIENT_SECRET", "test");
      const merch = { ...listing, productType: "tshirt" };
      expect(fulfillmentVariants({ ...merch, creatorId: other }).size).toBe(0);
      expect(fulfillmentVariants({ ...merch, productType: "writing" }).size).toBe(0);
      const variants = fulfillmentVariants(merch);
      const fd = new FormData();
      for (const [key, value] of Object.entries({ variant: "Blue / M", first_name: "Test", last_name: "Buyer", address1: "Test street", city: "Mumbai", province: "Maharashtra", zip: "400001" })) fd.set(key, value);
      const shipment = prepareShipment(variants, fd, "+919876543210", "buyer@example.test", "INR");
      if (typeof shipment === "string") throw Error(shipment);
      fd.set("variant", "unlisted");
      expect(typeof prepareShipment(variants, fd, "+919876543210", "buyer@example.test", "INR")).toBe("string");
      const [p, ambiguous] = await db.insert(schema.payments).values(["test-qikink-1", "test-qikink-2"].map(providerOrderId => ({
        provider: "cashfree" as const, providerOrderId, listingId: listing.id, buyerId: other, currency: "INR", amountCents: 79900, shipment, fulfillment: "waiting" as const,
      }))).returning();
      const requests: Record<string, unknown>[] = [];
      vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
        if (url === `https://sandbox.cashfree.com/pg/orders/${p.providerOrderId}`) {
          return Response.json({ order_status: "PAID", order_amount: 799, order_currency: "INR" });
        }
        if (url === "https://sandbox.qikink.com/api/token") return Response.json({ Accesstoken: "test-token" });
        expect(url).toBe("https://sandbox.qikink.com/api/order/create");
        const payload = JSON.parse(String(init.body));
        requests.push(payload);
        if (payload.order_number === `UNP${ambiguous.id}`) throw Error("Connection lost");
        return Response.json({ order_id: 123 });
      }));
      await dispatchShipment(p.id);
      expect(requests).toHaveLength(0);
      await Promise.all([settleOrder(p.providerOrderId), settleOrder(p.providerOrderId)]);
      await settleOrder(p.providerOrderId);
      expect(requests).toHaveLength(1);
      expect(requests[0]).toMatchObject({ order_number: `UNP${p.id}`, gateway: "Prepaid", total_order_value: "799.00", line_items: [{ sku: "TEE-BLU-M", quantity: "1" }] });
      expect((await db.select().from(schema.payments).where(eq(schema.payments.id, p.id)))[0]).toMatchObject({ fulfillment: "sent", shipment: null });
      await db.update(schema.payments).set({ status: "paid" }).where(eq(schema.payments.id, ambiguous.id));
      await dispatchShipment(ambiguous.id);
      await dispatchShipment(ambiguous.id);
      expect(requests).toHaveLength(2);
      expect((await db.select().from(schema.payments).where(eq(schema.payments.id, ambiguous.id)))[0].fulfillment).toBe("review");
    } finally { vi.unstubAllEnvs(); vi.unstubAllGlobals(); }
  });

  it("unlocks a work once Razorpay reports its order paid, and only for the amount asked", async () => {
    const fd = form("listing");
    fd.set("title", "Razorpay drawing");
    await expect(createListing(null, fd)).rejects.toThrow("REDIRECT:");
    const [listing] = await db.select().from(schema.listings).where(eq(schema.listings.title, "Razorpay drawing"));
    try {
      vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_key");
      vi.stubEnv("RAZORPAY_KEY_SECRET", "test");
      const [p, short] = await db.insert(schema.payments).values([
        { provider: "razorpay" as const, providerOrderId: "order_rzpTestPaid", listingId: listing.id, buyerId: other, currency: "INR", amountCents: 50000 },
        { provider: "razorpay" as const, providerOrderId: "order_rzpTestShort", listingId: listing.id, buyerId: creator, currency: "INR", amountCents: 50000 },
      ]).returning();
      let paid = false;
      vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
        expect(new Headers(init.headers).get("authorization")).toBe(`Basic ${Buffer.from("rzp_test_key:test").toString("base64")}`);
        if (url === "https://api.razorpay.com/v1/orders/order_rzpTestPaid") {
          return Response.json({ id: "order_rzpTestPaid", amount: 50000, amount_paid: paid ? 50000 : 0, currency: "INR", status: paid ? "paid" : "attempted" });
        }
        if (url === "https://api.razorpay.com/v1/orders/order_rzpTestPaid/payments") return Response.json({ items: [{ status: "failed", created_at: 1 }] });
        expect(url).toBe("https://api.razorpay.com/v1/orders/order_rzpTestShort");
        return Response.json({ id: "order_rzpTestShort", amount: 100, amount_paid: 100, currency: "INR", status: "paid" });
      }));
      // A declined attempt leaves the order open for another try.
      expect(await settleOrder(p.providerOrderId)).toMatchObject({ outcome: "failed" });
      expect((await db.select().from(schema.payments).where(eq(schema.payments.id, p.id)))[0].status).toBe("created");
      paid = true;
      expect(await settleOrder(p.providerOrderId)).toMatchObject({ slug: listing.slug, outcome: "paid" });
      expect(await settleOrder(p.providerOrderId)).toMatchObject({ outcome: "paid" });
      const orders = await db.select().from(schema.orders).where(and(eq(schema.orders.listingId, listing.id), eq(schema.orders.buyerId, other)));
      expect(orders).toMatchObject([{ status: "paid", paymentReference: "order_rzpTestPaid", amountCents: 50000 }]);
      expect(await settleOrder(short.providerOrderId)).toMatchObject({ outcome: "refund_due" });
    } finally { vi.unstubAllEnvs(); vi.unstubAllGlobals(); }
  });

  it("lets a buyer order the same merch again and counts every paid order", async () => {
    const fd = form("listing");
    fd.set("category", "tshirt"); fd.set("title", "Repeat T-shirt");
    await expect(createListing(null, fd)).rejects.toThrow("REDIRECT:");
    const [listing] = await db.select().from(schema.listings).where(eq(schema.listings.title, "Repeat T-shirt"));
    try {
      vi.stubEnv("QIKINK_ENV", "sandbox");
      vi.stubEnv("CASHFREE_ENV", "sandbox");
      vi.stubEnv("CASHFREE_APP_ID", "test");
      vi.stubEnv("CASHFREE_SECRET_KEY", "test");
      vi.stubEnv("QIKINK_CLIENT_ID", "test");
      vi.stubEnv("QIKINK_CLIENT_SECRET", "test");
      const shipment = {
        mode: "sandbox" as const, sku: "TEE-BLK-L", label: "Black / L",
        address: { first_name: "Test", last_name: "Buyer", address1: "Test street", city: "Pune", province: "Maharashtra", zip: "411001", phone: "9876543210", email: "buyer@example.test", country_code: "IN" as const },
      };
      // The buyer's first T-shirt, already paid and recorded as their order.
      await db.insert(schema.orders).values({ listingId: listing.id, buyerId: other, status: "paid", amountCents: 79900, currency: "INR", paymentReference: "test-repeat-first" });
      const [again, double] = await db.insert(schema.payments).values([
        { provider: "cashfree" as const, providerOrderId: "test-repeat-again", listingId: listing.id, buyerId: other, currency: "INR", amountCents: 79900, shipment, fulfillment: "waiting" as const },
        // Without a shipment, a second payment from an owner is a double payment.
        { provider: "cashfree" as const, providerOrderId: "test-repeat-double", listingId: listing.id, buyerId: other, currency: "INR", amountCents: 79900 },
      ]).returning();
      const created: Record<string, unknown>[] = [];
      vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
        if (url.startsWith("https://sandbox.cashfree.com/pg/orders/")) return Response.json({ order_status: "PAID", order_amount: 799, order_currency: "INR" });
        if (url === "https://sandbox.qikink.com/api/token") return Response.json({ Accesstoken: "test-token" });
        created.push(JSON.parse(String(init.body)));
        return Response.json({ order_id: 456 });
      }));
      expect(await settleOrder(again.providerOrderId)).toMatchObject({ outcome: "paid" });
      expect(await settleOrder(double.providerOrderId)).toMatchObject({ outcome: "refund_due" });
      expect(created).toEqual([expect.objectContaining({ order_number: `UNP${again.id}`, line_items: [expect.objectContaining({ sku: "TEE-BLK-L" })] })]);
      const [order] = await db.select().from(schema.orders).where(eq(schema.orders.listingId, listing.id));
      expect(order).toMatchObject({ status: "paid", paymentReference: "test-repeat-first" });
      expect((await getMerchOrders(listing.id, other)).map(o => [o.id, o.status, o.fulfillment])).toEqual([
        [double.id, "refund_due", null],
        [again.id, "paid", "sent"],
      ]);
      expect(await salesCount(listing.id)).toBe(2);
      const report = await getMerchSales(creator);
      expect(report.products.find(p => p.title === "Repeat T-shirt")).toMatchObject({ confirmed: 2, revenue: new Map([["INR", 159800]]) });
    } finally { vi.unstubAllEnvs(); vi.unstubAllGlobals(); }
  });

  it("counts only confirmed sales of the owner's merchandise in each order's currency", async () => {
    const [owner, buyerA, buyerB, buyerC, buyerD] = await db.insert(schema.users).values(
      ["owner", "buyer_a", "buyer_b", "buyer_c", "buyer_d"].map(name => ({
        handle: `merch_${name}`, name, email: `merch_${name}@publishing.test`, passwordHash: "test-only",
      })),
    ).returning();
    async function publish(seller: number, category: string, title: string) {
      session.id = seller;
      const fd = form("listing");
      fd.set("category", category);
      fd.set("title", title);
      await expect(createListing(null, fd)).rejects.toThrow("REDIRECT:");
      const [listing] = await db.select().from(schema.listings).where(eq(schema.listings.title, title));
      return listing.id;
    }
    const tee = await publish(owner.id, "tshirt", "Company T-shirt");
    const cap = await publish(owner.id, "cap", "Company cap");
    await publish(owner.id, "homeware", "Unsold mug");
    const book = await publish(owner.id, "writing", "Company book");
    const outside = await publish(other, "tshirt", "Another seller's T-shirt");
    const demo = await publish(owner.id, "merch", "Company sample");
    await db.update(schema.listings).set({ isDemo: true }).where(eq(schema.listings.id, demo));
    await db.insert(schema.orders).values([
      { listingId: tee, buyerId: buyerA.id, status: "paid", amountCents: 60000, currency: "INR" },
      { listingId: tee, buyerId: buyerB.id, status: "paid", amountCents: 900, currency: "USD" },
      { listingId: tee, buyerId: buyerC.id, status: "pending", amountCents: 70000, currency: "INR" },
      { listingId: tee, buyerId: buyerD.id, status: "refunded", amountCents: 50000 },
      { listingId: cap, buyerId: buyerA.id, status: "paid", amountCents: 30000, currency: "INR" },
      { listingId: cap, buyerId: buyerB.id, status: "declined", amountCents: 3000 },
      { listingId: cap, buyerId: buyerC.id, status: "demo", amountCents: 3000 },
      { listingId: cap, buyerId: buyerD.id, status: "paid", amountCents: 0 },
      { listingId: book, buyerId: buyerA.id, status: "paid", amountCents: 5000 },
      { listingId: outside, buyerId: buyerA.id, status: "paid", amountCents: 5000 },
      { listingId: demo, buyerId: buyerA.id, status: "paid", amountCents: 5000 },
    ]);

    const report = await getMerchSales(owner.id);
    expect(report.confirmed).toBe(3);
    expect(report.pending).toBe(1);
    expect(Object.fromEntries(report.revenue)).toEqual({ INR: 90000, USD: 900 });
    expect(report.products.map(p => [p.title, p.confirmed, Object.fromEntries(p.revenue)])).toEqual([
      ["Company T-shirt", 2, { INR: 60000, USD: 900 }],
      ["Company cap", 1, { INR: 30000 }],
      ["Unsold mug", 0, {}],
    ]);
  });

  it("keeps draft content and files private to its owner and rejects stale saves", async () => {
    const draft = await openWorkDraft("post", "");
    if ("error" in draft) throw new Error(draft.error);
    const [before] = await db.select({ count: count() }).from(schema.uploads);
    const fd = form(); fd.set("evidence_file_0", new File(["%PDF-1.7 private draft"], "draft.pdf"));
    session.id = other;
    expect(await openWorkDraft("post", "", draft.id)).toHaveProperty("error");
    expect(await saveWorkDraft(draft.id, 0, fd)).toHaveProperty("error");
    session.id = creator;
    const results = await Promise.all([saveWorkDraft(draft.id, 0, fd), saveWorkDraft(draft.id, 0, fd)]);
    expect(results.filter((r) => "version" in r)).toHaveLength(1);
    expect(results.filter((r) => "error" in r)).toHaveLength(1);
    const loaded = await openWorkDraft("post", "", draft.id);
    expect(loaded).toMatchObject({ version: 1 });
    if ("error" in loaded) throw new Error(loaded.error);
    expect(loaded.payload.files[0][1].name).toBe("draft.pdf");
    expect(await db.select({ count: count() }).from(schema.uploads)).toEqual([before]);
  });

  it("publishes a saved version once and closes its private draft atomically", async () => {
    const draft = await openWorkDraft("post", "");
    if ("error" in draft) throw new Error(draft.error);
    const fd = form();
    const saved = await saveWorkDraft(draft.id, 0, fd);
    if ("error" in saved) throw new Error(saved.error);
    fd.set("draftId", draft.id); fd.set("draftVersion", String(saved.version));
    await expect(createPost(null, fd)).rejects.toThrow("REDIRECT:");
    expect(await createPost(null, fd)).toMatchObject({ message: expect.stringMatching(/already published/) });
    expect(await saveWorkDraft(draft.id, saved.version, fd)).toHaveProperty("error");
    expect(await openWorkDraft("post", "", draft.id)).toHaveProperty("error");
  });

  it("sends revisions of removed work back to moderation and clears prior evidence review", async () => {
    await expect(createPost(null, form())).rejects.toThrow("REDIRECT:");
    const [post] = await db.select().from(schema.posts).orderBy(desc(schema.posts.id)).limit(1);
    await db.update(schema.posts).set({ status: "removed", processVerified: true, evidenceReview: { reviewerId: creator, reviewedAt: new Date().toISOString(), note: "Reviewed old version" } }).where(eq(schema.posts.id, post.id));
    const fd = form(); fd.set("editSlug", post.slug); fd.set("body", "A revised drawing and its explanation.");
    await expect(updatePost(null, fd)).rejects.toThrow("REDIRECT:");
    const [updated] = await db.select().from(schema.posts).where(eq(schema.posts.id, post.id));
    expect(updated).toMatchObject({ status: "in_review", processVerified: false, evidenceReview: null });
  });

  it("protects orders during edits and preserves buyer access after withdrawal", async () => {
    await expect(createListing(null, form("listing"))).rejects.toThrow("REDIRECT:");
    const [listing] = await db.select().from(schema.listings).orderBy(desc(schema.listings.id)).limit(1);
    await db.insert(schema.orders).values({ listingId: listing.id, buyerId: other, amountCents: 0, currency: "INR", status: "paid" });
    const edit = form("listing"); edit.set("editSlug", listing.slug); edit.set("locked", "Changed deliverable");
    expect(await updateListing(null, edit)).toMatchObject({ message: expect.stringMatching(/has orders/) });
    const withdrawal = new FormData(); withdrawal.set("slug", listing.slug);
    session.id = other; await withdrawListing(withdrawal);
    expect((await db.select().from(schema.listings).where(eq(schema.listings.id, listing.id)))[0].status).toBe("published");
    session.id = creator; await withdrawListing(withdrawal);
    expect((await db.select().from(schema.listings).where(eq(schema.listings.id, listing.id)))[0]).toMatchObject({ status: "withdrawn", locked: "Original buyer delivery" });
    expect(await getOrderStatus(listing.id, other)).toBe("paid");
    expect((await searchListings({})).some((l) => l.id === listing.id)).toBe(false);
  });

  it("turns a WhatsApp enquiry into a request the seller can mark paid or dismiss", async () => {
    const enquiry = (slug: string) => { const fd = new FormData(); fd.set("slug", slug); return fd; };
    const review = (id: number, decision: string) => { const fd = new FormData(); fd.set("id", String(id)); fd.set("decision", decision); return reviewOrder(fd); };
    const fd = form("listing"); fd.set("title", "Enquiry drawing"); fd.set("price", "500"); fd.set("license", "exclusive");
    expect(await createListing(null, fd)).toMatchObject({ errors: { paymentUrl: expect.stringMatching(/UPI ID/) } });
    try {
      // A WhatsApp number is enough to sell without a payment link.
      await db.update(schema.users).set({ whatsapp: "+919876543210" }).where(eq(schema.users.id, creator));
      await expect(createListing(null, fd)).rejects.toThrow("REDIRECT:");
      const [listing] = await db.select().from(schema.listings).where(eq(schema.listings.title, "Enquiry drawing"));
      const orderRow = async () => (await db.select().from(schema.orders).where(eq(schema.orders.listingId, listing.id)))[0];

      expect(await enquireOnWhatsapp(null, enquiry(listing.slug))).toHaveProperty("message");
      session.id = other;
      const opened = await enquireOnWhatsapp(null, enquiry(listing.slug));
      expect(opened?.url).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/);
      expect(opened?.url).toContain(`UNP-${listing.id}-${other}`);
      expect(await orderRow()).toMatchObject({ status: "requested", amountCents: 50000, currency: "INR" });
      expect(await salesCount(listing.id)).toBe(0);
      const request = await orderRow();
      // Only the seller decides.
      await review(request.id, "paid");
      expect((await orderRow()).status).toBe("requested");

      session.id = creator;
      const edit = form("listing"); edit.set("editSlug", listing.slug); edit.set("title", "Enquiry drawing"); edit.set("price", "500"); edit.set("license", "exclusive");
      await expect(updateListing(null, edit)).rejects.toThrow("REDIRECT:");
      expect((await getDashboard(creator)).requests.map((o) => o.id)).toEqual([request.id]);
      await review(request.id, "dismissed");
      expect(await orderRow()).toBeUndefined();

      session.id = other;
      await enquireOnWhatsapp(null, enquiry(listing.slug));
      session.id = creator;
      await review((await orderRow()).id, "paid");
      expect((await orderRow()).status).toBe("paid");
      expect((await db.select().from(schema.listings).where(eq(schema.listings.id, listing.id)))[0].status).toBe("sold");
      expect(await salesCount(listing.id)).toBe(1);
    } finally { await db.update(schema.users).set({ whatsapp: null }).where(eq(schema.users.id, creator)); }
  });

  it("follows a physical order from payment to delivery", async () => {
    const send = (fields: Record<string, string>) => { const fd = new FormData(); for (const [k, v] of Object.entries(fields)) fd.set(k, v); return fd; };
    const fd = form("listing"); fd.set("title", "Tracked mug"); fd.set("category", "homeware"); fd.set("price", "500"); fd.set("paymentUrl", "maker@okhdfc");
    await expect(createListing(null, fd)).rejects.toThrow("REDIRECT:");
    const [listing] = await db.select().from(schema.listings).where(eq(schema.listings.title, "Tracked mug"));
    const [{ id }] = await db.insert(schema.orders).values({ listingId: listing.id, buyerId: other, status: "pending", amountCents: 50000, currency: "INR", paymentReference: "UTR999" }).returning();
    const order = async () => (await getTrackedOrders(listing.id, other))[0];
    const ship = { id: String(id), courier: "delhivery", trackingNumber: "12 3456 7890" };

    // Nothing ships before it's paid for.
    expect(await shipOrder(null, send(ship))).not.toHaveProperty("ok");
    await reviewOrder(send({ id: String(id), decision: "paid" }));
    expect(await order()).toMatchObject({ status: "paid", paidAt: expect.any(Date), shippedAt: null });
    expect((await getDashboard(creator)).deliveries.map((o) => o.id)).toContain(id);

    // The buyer can't ship, and a stranger can't do anything.
    session.id = other;
    expect(await shipOrder(null, send(ship))).not.toHaveProperty("ok");
    const [stranger] = await db.insert(schema.users).values({ handle: "tracking_stranger", name: "Stranger", email: "stranger@publishing.test", passwordHash: "test-only" }).returning();
    session.id = stranger.id;
    await markDelivered(send({ id: String(id) }));
    expect((await order())?.deliveredAt).toBeNull();

    session.id = creator;
    expect(await shipOrder(null, send({ ...ship, courier: "constructor" }))).not.toHaveProperty("ok");
    expect(await shipOrder(null, send({ ...ship, trackingNumber: "https://evil.com" }))).not.toHaveProperty("ok");
    expect(await shipOrder(null, send(ship))).toHaveProperty("ok", true);
    const shipped = await order();
    expect(shipped).toMatchObject({ courier: "delhivery", trackingNumber: "1234567890", shippedAt: expect.any(Date) });
    expect(await shipOrder(null, send({ ...ship, trackingNumber: "9999999999" }))).toHaveProperty("ok", true);
    expect(await order()).toMatchObject({ trackingNumber: "9999999999", shippedAt: shipped!.shippedAt });

    session.id = other;
    expect((await getDashboard(other)).purchases.find((p) => p.slug === listing.slug)).toMatchObject({ tracked: true, deliveredAt: null });
    await markDelivered(send({ id: String(id) }));
    expect((await order())?.deliveredAt).toEqual(expect.any(Date));
    session.id = creator;
    expect(await shipOrder(null, send(ship))).not.toHaveProperty("ok");
    expect((await getDashboard(creator)).deliveries.map((o) => o.id)).not.toContain(id);
  });

  it("takes a quantity and address for physical orders, and lets the buyer order again", async () => {
    const send = (fields: Record<string, string>) => { const fd = new FormData(); for (const [k, v] of Object.entries(fields)) fd.set(k, v); return fd; };
    const publish = async (fields: Record<string, string>) => {
      const fd = form("listing"); for (const [k, v] of Object.entries(fields)) fd.set(k, v);
      session.id = creator;
      await expect(createListing(null, fd)).rejects.toThrow("REDIRECT:");
      return (await db.select().from(schema.listings).where(eq(schema.listings.title, fields.title)))[0];
    };
    const mug = await publish({ title: "Repeat mug", category: "homeware", price: "500", paymentUrl: "maker@okhdfc" });
    const rows = () => db.select().from(schema.orders).where(eq(schema.orders.listingId, mug.id)).orderBy(schema.orders.seq);
    const claim = { slug: mug.slug, seq: "1", quantity: "3", reference: "UTR1", deliveryName: "Asha", deliveryPhone: "+91 00000 00000", deliveryAddress: "1 Test Street\nPune 411001" };

    session.id = other;
    for (const bad of [{ quantity: "0" }, { quantity: "11" }, { quantity: "1.5" }, { deliveryAddress: "" }, { deliveryPhone: "call me" }, { seq: "2" }]) {
      expect(await claimPayment(null, send({ ...claim, ...bad }))).toHaveProperty("message");
    }
    expect(await rows()).toHaveLength(0);
    await expect(claimPayment(null, send(claim))).rejects.toThrow("REDIRECT:");
    expect(await rows()).toMatchObject([{ seq: 1, quantity: 3, amountCents: 150000, status: "pending", deliveryAddress: "Asha\n1 Test Street\nPune 411001\nPhone: +91 00000 00000" }]);
    // The product page never gets the address, and the buyer waits for this order before placing another.
    expect((await getTrackedOrders(mug.id, other))[0]).not.toHaveProperty("deliveryAddress");
    expect(await claimPayment(null, send(claim))).toHaveProperty("message");

    session.id = creator;
    const [first] = await rows();
    expect((await getDashboard(creator)).waiting.find((o) => o.id === first.id)).toMatchObject({ quantity: 3, deliveryAddress: expect.stringContaining("Pune") });
    expect(JSON.stringify(await getDashboard(other))).not.toContain("Pune 411001");
    await reviewOrder(send({ id: String(first.id), decision: "paid" }));

    // The same form sent again is the old order. A fresh one is order 2, this time collected in person.
    session.id = other;
    expect(await claimPayment(null, send(claim))).toHaveProperty("message");
    await expect(claimPayment(null, send({ slug: mug.slug, seq: "2", pickup: "on", reference: "UTR2" }))).rejects.toThrow("REDIRECT:");
    expect(await rows()).toMatchObject([{ seq: 1, status: "paid" }, { seq: 2, quantity: 1, amountCents: 50000, status: "pending", deliveryAddress: "" }]);
    expect(await getOrderStatus(mug.id, other)).toBe("paid");
    await markDelivered(send({ id: String(first.id) }));
    expect((await rows())[0].deliveryAddress).toBe("");

    // A link with its own amount can't take more than one, and a download is bought once.
    const fixed = await publish({ title: "Fixed link mug", category: "homeware", price: "500", paymentUrl: "https://rzp.io/l/mug" });
    const drawing = await publish({ title: "Free drawing", price: "0" });
    session.id = other;
    expect(await claimPayment(null, send({ ...claim, slug: fixed.slug, quantity: "2" }))).toHaveProperty("message");
    await expect(buyListing(drawing.slug)).rejects.toThrow("purchased=1");
    await expect(buyListing(drawing.slug)).rejects.toThrow(/REDIRECT:\/listing\/[^?]+$/);

    // Declining clears the address, and the same order can be sent again.
    await clearLimits(`claim:user:${other}`);
    const [second] = (await rows()).slice(1);
    session.id = creator;
    await reviewOrder(send({ id: String(second.id), decision: "declined" }));
    session.id = other;
    await expect(claimPayment(null, send({ ...claim, seq: "2", reference: "UTR3" }))).rejects.toThrow("REDIRECT:");
    session.id = creator;
    await reviewOrder(send({ id: String(second.id), decision: "declined" }));
    expect((await rows())[1]).toMatchObject({ seq: 2, status: "declined", deliveryAddress: "" });
  });

  it("never lets buyers order more than the seller has", async () => {
    const send = (fields: Record<string, string>) => { const fd = new FormData(); for (const [k, v] of Object.entries(fields)) fd.set(k, v); return fd; };
    const publish = async (fields: Record<string, string>) => {
      const fd = form("listing"); for (const [k, v] of Object.entries(fields)) fd.set(k, v);
      session.id = creator;
      await expect(createListing(null, fd)).rejects.toThrow("REDIRECT:");
      return (await db.select().from(schema.listings).where(eq(schema.listings.title, fields.title)))[0];
    };
    const bad = form("listing"); bad.set("title", "Bad stock"); bad.set("category", "homeware"); bad.set("stock", "some");
    expect(await createListing(null, bad)).toMatchObject({ errors: { stock: expect.any(String) } });
    // A download has no stock, whatever was sent.
    expect((await publish({ title: "Stockless drawing", stock: "3" })).stock).toBeNull();

    const pot = await publish({ title: "Three pots", category: "homeware", price: "500", paymentUrl: "maker@okhdfc", stock: "3" });
    expect(pot.stock).toBe(3);
    const stock = () => getStock(pot.id);
    const card = async () => (await searchListings({})).find((l) => l.id === pot.id);
    const orders = () => db.select().from(schema.orders).where(eq(schema.orders.listingId, pot.id)).orderBy(schema.orders.seq);
    const claim = { slug: pot.slug, seq: "1", quantity: "2", reference: "UTR1", pickup: "on" };
    await clearLimits(`claim:user:${other}`);

    session.id = other;
    expect(await claimPayment(null, send({ ...claim, quantity: "4" }))).toMatchObject({ message: expect.stringContaining("Only 3 left") });
    // Asking on WhatsApp holds nothing, but can't ask for more than there are.
    try {
      await db.update(schema.users).set({ whatsapp: "+10000000000" }).where(eq(schema.users.id, creator));
      expect(await enquireOnWhatsapp(null, send({ slug: pot.slug, quantity: "4" }))).toMatchObject({ message: "Only 3 left." });
      expect(await enquireOnWhatsapp(null, send({ slug: pot.slug, quantity: "3" }))).toHaveProperty("url");
    } finally { await db.update(schema.users).set({ whatsapp: null }).where(eq(schema.users.id, creator)); }
    expect(await stock()).toMatchObject({ left: 3, taken: 0 });

    // A payment being checked holds them, and declining it puts them back.
    await expect(claimPayment(null, send(claim))).rejects.toThrow("REDIRECT:");
    expect(await stock()).toMatchObject({ left: 1, taken: 2 });
    const [first] = await orders();
    session.id = creator;
    await reviewOrder(send({ id: String(first.id), decision: "declined" }));
    expect(await stock()).toMatchObject({ left: 3, taken: 0 });

    session.id = other;
    await expect(claimPayment(null, send(claim))).rejects.toThrow("REDIRECT:");
    session.id = creator;
    await reviewOrder(send({ id: String(first.id), decision: "paid" }));
    expect((await card())?.soldOut).toBe(false);
    session.id = other;
    await expect(claimPayment(null, send({ ...claim, seq: "2", quantity: "1" }))).rejects.toThrow("REDIRECT:");
    expect(await stock()).toMatchObject({ left: 0, taken: 3 });
    expect((await card())?.soldOut).toBe(true);
    const [, second] = await orders();
    session.id = creator;
    await reviewOrder(send({ id: String(second.id), decision: "paid" }));
    session.id = other;
    expect(await claimPayment(null, send({ ...claim, seq: "3", quantity: "1" }))).toMatchObject({ message: expect.stringContaining("sold out") });

    // Only the seller restocks, and what they type is on top of what is already ordered.
    expect(await updateStock(null, send({ slug: pot.slug, stock: "5" }))).not.toHaveProperty("ok");
    session.id = creator;
    expect(await updateStock(null, send({ slug: pot.slug, stock: "-1" }))).not.toHaveProperty("ok");
    expect(await updateStock(null, send({ slug: pot.slug, stock: "5" }))).toHaveProperty("ok", true);
    expect(await stock()).toMatchObject({ left: 5, taken: 3 });
    expect((await getDashboard(creator)).listings.find((l) => l.id === pot.id)?.left).toBe(5);
    expect(await updateStock(null, send({ slug: pot.slug, stock: "" }))).toHaveProperty("ok", true);
    expect((await stock()).left).toBeNull();

    // A free one runs out too.
    const postcard = await publish({ title: "Free postcard", category: "homeware", stock: "0" });
    session.id = other;
    await expect(buyListing(postcard.slug)).rejects.toThrow(/REDIRECT:\/listing\/[^?]+$/);
    expect(await getOrderStatus(postcard.id, other)).toBeNull();
  });

  it("pays for a cart once per seller, and keeps its orders together", async () => {
    const send = (fields: Record<string, string>) => { const fd = new FormData(); for (const [k, v] of Object.entries(fields)) fd.set(k, v); return fd; };
    const publish = async (fields: Record<string, string>, seller = creator) => {
      const fd = form("listing"); for (const [k, v] of Object.entries({ price: "500", paymentUrl: "maker@okhdfc", ...fields })) fd.set(k, v);
      session.id = seller;
      await expect(createListing(null, fd)).rejects.toThrow("REDIRECT:");
      return (await db.select().from(schema.listings).where(eq(schema.listings.title, fields.title)))[0];
    };
    const [buyer, stranger] = await db.insert(schema.users).values(["cart_buyer", "cart_stranger"].map((handle) => ({ handle, name: handle, email: `${handle}@publishing.test`, passwordHash: "test-only" }))).returning();
    const cup = await publish({ title: "Cart cup", category: "homeware", stock: "3" });
    const bowl = await publish({ title: "Cart bowl", category: "homeware", price: "900", paymentUrl: "maker2@okhdfc" });
    const essay = await publish({ title: "Cart essay", price: "100" });
    const elsewhere = await publish({ title: "Another seller's jug", category: "homeware" }, other);
    const single = await publish({ title: "Exclusive print", license: "exclusive" });
    const linked = await publish({ title: "Fixed link bowl", category: "homeware", paymentUrl: "https://rzp.io/l/bowl" });
    const add = (slug: string, n: number) => addToCart(null, send({ slug, quantity: String(n) }));
    const orders = (cartId: number) => db.select().from(schema.orders).where(eq(schema.orders.cartId, cartId)).orderBy(schema.orders.listingId);
    const place = async (cart: Awaited<ReturnType<typeof getCarts>>[number], fields: Record<string, string> = {}) =>
      placeCart(null, send({ cartId: String(cart.id), seen: cartSignature(cart.lines.filter((l) => !l.problem)), reference: "UTR500", deliveryName: "Asha", deliveryPhone: "+91 00000 00000", deliveryAddress: "1 Test Street\nPune 411001", ...fields }));

    // Sellers can't buy their own, and some things are only bought by themselves.
    session.id = creator;
    expect(await add(cup.slug, 1)).not.toHaveProperty("ok");
    session.id = buyer.id;
    for (const [slug, n] of [[single.slug, 1], [linked.slug, 1], [cup.slug, 4], [cup.slug, 0], ["missing", 1]] as const) expect(await add(slug, n)).not.toHaveProperty("ok");
    for (const [slug, n] of [[cup.slug, 1], [cup.slug, 2], [bowl.slug, 1], [essay.slug, 5], [elsewhere.slug, 1]] as const) expect(await add(slug, n)).toHaveProperty("ok", true);
    expect(await cartCount(buyer.id)).toBe(4);
    expect(await inCart(cup.id, buyer.id)).toBe(2);
    // A cart holds nothing for anyone.
    expect((await getStock(cup.id)).left).toBe(3);

    const mine = async () => (await getCarts(buyer.id)).find((c) => c.sellerHandle === "publishing_creator")!;
    let cart = await mine();
    expect(cart.lines.map((l) => [l.listingId, l.quantity])).toEqual([[cup.id, 2], [bowl.id, 1], [essay.id, 1]]);
    expect(cart.payTo).toBe(essay.paymentUrl);
    expect(await getCarts(buyer.id)).toHaveLength(2);

    // Nobody else can touch it.
    session.id = stranger.id;
    await setCartQuantity(cart.id, cup.id, 0);
    expect(await place(cart)).toHaveProperty("message");
    expect(await getOrderedCarts(stranger.id)).toEqual([]);
    session.id = buyer.id;
    expect((await mine()).lines).toHaveLength(3);

    // What's paid for has to be what was shown: a price change or a sell-out stops it, and nothing is half saved.
    await db.update(schema.listings).set({ priceCents: 95000 }).where(eq(schema.listings.id, bowl.id));
    expect(await place(cart)).toMatchObject({ message: expect.stringContaining("changed") });
    await db.update(schema.listings).set({ priceCents: 90000 }).where(eq(schema.listings.id, bowl.id));
    expect(await place(cart, { deliveryAddress: "" })).toMatchObject({ message: expect.stringContaining("address") });
    expect(await orders(cart.id)).toHaveLength(0);

    // Sent twice at once, it's placed once.
    const both = await Promise.allSettled([place(cart), place(cart)]);
    expect(both.filter((r) => r.status === "rejected" && String(r.reason).includes(`REDIRECT:/cart?placed=${cart.id}`))).toHaveLength(1);
    expect(await orders(cart.id)).toMatchObject([
      { listingId: cup.id, quantity: 2, amountCents: 100000, status: "pending", paymentReference: "UTR500", deliveryAddress: expect.stringContaining("Pune") },
      { listingId: bowl.id, quantity: 1, amountCents: 90000, status: "pending" },
      { listingId: essay.id, quantity: 1, amountCents: 10000, status: "pending", deliveryAddress: "" },
    ]);
    expect(await cartCount(buyer.id)).toBe(1);
    expect((await getStock(cup.id)).left).toBe(1);
    expect((await getOrderedCarts(buyer.id)).map((c) => [c.id, c.items.length])).toEqual([[cart.id, 3]]);
    expect(await add(cup.slug, 1)).not.toHaveProperty("ok");

    // Only its seller decides, for everything at once. Declined, it comes back with the same number and no address.
    const [first] = await orders(cart.id);
    session.id = other;
    await reviewOrder(send({ id: String(first.id), decision: "paid" }));
    expect((await orders(cart.id)).every((o) => o.status === "pending")).toBe(true);
    session.id = creator;
    expect((await getDashboard(creator)).waiting.filter((o) => o.cartId === cart.id)).toHaveLength(3);
    await reviewOrder(send({ id: String(first.id), decision: "declined" }));
    expect((await orders(cart.id)).every((o) => o.status === "declined" && !o.deliveryAddress)).toBe(true);
    expect((await getStock(cup.id)).left).toBe(3);
    session.id = buyer.id;
    const back = await mine();
    expect(back).toMatchObject({ id: cart.id, declined: true });
    expect(await getOrderedCarts(buyer.id)).toEqual([]);
    cart = back;

    // Changing it from the product page changes it there, and something new starts a cart of its own.
    const plate = await publish({ title: "Cart plate", category: "homeware" });
    session.id = buyer.id;
    expect(await add(cup.slug, 3)).toHaveProperty("ok", true);
    expect(await add(plate.slug, 1)).toHaveProperty("ok", true);
    const open = (await getCarts(buyer.id)).filter((c) => c.sellerHandle === "publishing_creator");
    expect(open.map((c) => [c.declined, c.lines.length])).toEqual([[false, 1], [true, 3]]);
    cart = open[1];
    expect(cart.lines[0].quantity).toBe(3);

    // Someone else buys two, so the cart shows what is left and the old total isn't accepted.
    await db.insert(schema.orders).values({ listingId: cup.id, buyerId: stranger.id, quantity: 2, amountCents: 100000, currency: "INR", status: "paid" });
    expect(await place(cart)).toMatchObject({ message: expect.stringContaining("changed") });
    cart = (await getCarts(buyer.id)).find((c) => c.id === cart.id)!;
    expect(cart.lines[0]).toMatchObject({ wanted: 3, quantity: 1, max: 1, problem: null });
    await expect(place(cart, { reference: "UTR501" })).rejects.toThrow("REDIRECT:");

    session.id = creator;
    await reviewOrder(send({ id: String(first.id), decision: "paid" }));
    expect((await orders(cart.id)).every((o) => o.status === "paid" && o.paymentReference === "UTR501")).toBe(true);

    // One parcel for what needs delivering. The buyer says what arrived, one thing at a time.
    expect(await shipOrder(null, send({ id: String(first.id), courier: "dtdc", trackingNumber: "AB12345" }))).toHaveProperty("ok", true);
    expect((await orders(cart.id)).map((o) => o.trackingNumber)).toEqual(["AB12345", "AB12345", ""]);
    session.id = buyer.id;
    await markDelivered(send({ id: String(first.id) }));
    expect((await orders(cart.id)).map((o) => Boolean(o.deliveredAt))).toEqual([true, false, false]);
    session.id = creator;
    const left = (await getDashboard(creator)).deliveries.filter((o) => o.cartId === cart.id);
    expect(left).toMatchObject([{ listingId: bowl.id, deliveryAddress: expect.stringContaining("Pune") }]);
    await markDelivered(send({ id: String(left[0].id) }));
    expect((await orders(cart.id)).map((o) => [Boolean(o.deliveredAt), o.deliveryAddress])).toEqual([[true, ""], [true, ""], [false, ""]]);
    // The buyer still sees it, all arrived, for two weeks.
    const done = (await getOrderedCarts(buyer.id)).find((c) => c.id === cart.id)!;
    expect(cartTimeline(done.items).at(-1)).toMatchObject({ label: "Delivered", done: true });
    const longAgo = new Date(Date.now() - 20 * 86_400_000);
    await db.update(schema.orders).set({ paidAt: longAgo }).where(eq(schema.orders.cartId, cart.id));
    await db.update(schema.orders).set({ deliveredAt: longAgo }).where(and(eq(schema.orders.cartId, cart.id), isNotNull(schema.orders.deliveredAt)));
    expect((await getOrderedCarts(buyer.id)).some((c) => c.id === cart.id)).toBe(false);

    // A download is bought once. Paying for something by itself takes it out of the cart.
    session.id = buyer.id;
    expect(await add(essay.slug, 1)).toMatchObject({ message: "You already have this." });
    await expect(claimPayment(null, send({ slug: plate.slug, seq: "1", pickup: "on", reference: "UTR502" }))).rejects.toThrow("REDIRECT:");
    expect(await inCart(plate.id, buyer.id)).toBe(0);

    // Leaving takes unpaid carts along, and keeps the sales.
    expect(await cartCount(buyer.id)).toBe(1);
    expect(await deleteAccount(buyer.id)).toMatchObject({ outcome: "emptied" });
    expect(await cartCount(buyer.id)).toBe(0);
    expect(await orders(cart.id)).toHaveLength(3);
  });

  it("sends a whole cart on WhatsApp as one request, which follows the cart", async () => {
    const send = (fields: Record<string, string>) => { const fd = new FormData(); for (const [k, v] of Object.entries(fields)) fd.set(k, v); return fd; };
    const publish = async (fields: Record<string, string>) => {
      const fd = form("listing"); for (const [k, v] of Object.entries({ price: "400", category: "homeware", ...fields })) fd.set(k, v);
      // The other seller, since the first has used up its listings for the day in these tests.
      session.id = other;
      await expect(createListing(null, fd)).rejects.toThrow("REDIRECT:");
      return (await db.select().from(schema.listings).where(eq(schema.listings.title, fields.title)))[0];
    };
    await db.update(schema.users).set({ whatsapp: "+919876543210" }).where(eq(schema.users.id, other));
    try {
      const mug = await publish({ title: "WhatsApp mug", paymentUrl: "" });
      const plate = await publish({ title: "WhatsApp plate", paymentUrl: "" });
      const [buyer] = await db.insert(schema.users).values({ handle: "wa_cart_buyer", name: "wa_cart_buyer", email: "wa_cart_buyer@publishing.test", passwordHash: "test-only" }).returning();
      const orders = (cartId: number) => db.select().from(schema.orders).where(eq(schema.orders.cartId, cartId)).orderBy(schema.orders.listingId);
      const cartOf = async () => (await getCarts(buyer.id))[0];
      const enquire = (cartId: number) => enquireCart(null, send({ cartId: String(cartId) }));

      // No payment link, but the seller is on WhatsApp, so it goes in a cart.
      session.id = buyer.id;
      expect(await addToCart(null, send({ slug: mug.slug, quantity: "2" }))).toHaveProperty("ok", true);
      expect(await addToCart(null, send({ slug: plate.slug, quantity: "1" }))).toHaveProperty("ok", true);
      let cart = (await cartOf())!;
      expect(cart).toMatchObject({ payTo: null, onWhatsapp: true, requested: false });

      // One message for everything, with the cart's order number. The cart stays open.
      const sent = await enquire(cart.id);
      const text = decodeURIComponent(sent?.url?.split("text=")[1] ?? "");
      expect(sent?.url).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/);
      expect(text).toContain(`2 × "WhatsApp mug"`);
      expect(text).toContain(`"WhatsApp plate"`);
      expect(text).toContain(`Order number: ${cartCode(cart.id)}`);
      expect((await orders(cart.id)).map((o) => [o.listingId, o.quantity, o.status])).toEqual([[mug.id, 2, "requested"], [plate.id, 1, "requested"]]);
      expect(await cartOf()).toMatchObject({ id: cart.id, requested: true });
      // Asking again doesn't add a second request.
      await enquire(cart.id);
      expect(await orders(cart.id)).toHaveLength(2);
      expect((await getDashboard(other)).requests.filter((o) => o.cartId === cart.id)).toHaveLength(2);

      // Nobody else can send it.
      session.id = creator;
      expect(await enquire(cart.id)).toMatchObject({ message: "This cart isn't available." });

      // Changing the cart takes the request back, so the seller can't mark the old list as paid.
      session.id = buyer.id;
      await setCartQuantity(cart.id, mug.id, 1);
      expect(await orders(cart.id)).toHaveLength(0);
      expect(await cartOf()).toMatchObject({ requested: false });

      // The seller dismisses it as one request, and the cart is still there.
      await enquire(cart.id);
      const [first] = await orders(cart.id);
      session.id = other;
      await reviewOrder(send({ id: String(first.id), decision: "dismissed" }));
      expect(await orders(cart.id)).toHaveLength(0);
      session.id = buyer.id;
      expect((await cartOf())?.lines).toHaveLength(2);

      // Paid for in the chat: the seller marks it all paid, and the cart moves to "Ordered".
      await enquire(cart.id);
      session.id = other;
      await reviewOrder(send({ id: String((await orders(cart.id))[0].id), decision: "paid" }));
      expect((await orders(cart.id)).map((o) => o.status)).toEqual(["paid", "paid"]);
      expect(await cartOf()).toBeUndefined();
      expect((await getOrderedCarts(buyer.id)).map((c) => [c.id, c.items.length])).toEqual([[cart.id, 2]]);

      // With a UPI link too, a request becomes the payment when the buyer pays from the cart.
      const bowl = await publish({ title: "WhatsApp or UPI bowl", paymentUrl: "maker@okhdfc" });
      session.id = buyer.id;
      expect(await addToCart(null, send({ slug: bowl.slug, quantity: "1" }))).toHaveProperty("ok", true);
      cart = (await cartOf())!;
      expect(cart.payTo).toBe(bowl.paymentUrl);
      await enquire(cart.id);
      await expect(placeCart(null, send({ cartId: String(cart.id), seen: cartSignature(cart.lines), reference: "UTR900", pickup: "on" }))).rejects.toThrow("REDIRECT:");
      expect((await orders(cart.id)).map((o) => [o.status, o.paymentReference])).toEqual([["pending", "UTR900"]]);
    } finally {
      await db.update(schema.users).set({ whatsapp: null }).where(eq(schema.users.id, other));
    }
  });

  it("restores product photos from a draft and applies a new cover and mixed photo order on edit", async () => {
    async function photo(colour: string) {
      const png = await sharp({ create: { width: 12, height: 12, channels: 3, background: colour } }).png().toBuffer();
      return new File([Uint8Array.from(png)], colour + ".png", { type: "image/png" });
    }
    const fd = form("listing");
    fd.set("category", "tshirt");
    fd.delete("license");
    fd.append("photo_slot", "");
    for (const colour of ["red", "blue", "green"]) {
      fd.append("photo_slot", "upload");
      fd.append("gallery", await photo(colour));
    }
    const draft = await openWorkDraft("listing", "");
    if ("error" in draft) throw Error(draft.error);
    expect(await saveWorkDraft(draft.id, 0, fd)).toHaveProperty("version", 1);
    const restored = await openWorkDraft("listing", "", draft.id);
    if ("error" in restored) throw Error(restored.error);
    const publish = draftFormData(restored.payload);
    expect(publish.getAll("gallery").map(f => (f as File).name)).toEqual(["red.png", "blue.png", "green.png"]);
    publish.set("draftId", draft.id); publish.set("draftVersion", "1"); publish.set("attest", "on");
    await expect(createListing(null, publish)).rejects.toThrow("REDIRECT:");
    const [listing] = await db.select().from(schema.listings).orderBy(desc(schema.listings.id)).limit(1);
    expect(listing).toMatchObject({ productType: "tshirt", category: "design", license: "physical" });
    expect(listing.gallery).toHaveLength(2);
    const edit = form("listing");
    edit.set("editSlug", listing.slug);
    edit.set("category", "cap");
    edit.append("photo_slot", listing.gallery[1].file);
    edit.append("photo_slot", "upload");
    edit.append("photo_slot", listing.coverFile!);
    edit.append("gallery", await photo("yellow"));
    await expect(updateListing(null, edit)).rejects.toThrow("REDIRECT:");
    const [updated] = await db.select().from(schema.listings).where(eq(schema.listings.id, listing.id));
    expect(updated.productType).toBe("cap");
    expect(updated.coverFile).toBe(listing.gallery[1].file);
    expect(updated.gallery).toHaveLength(2);
    expect(updated.gallery[1].file).toBe(listing.coverFile);
    expect(await db.select({ name: schema.uploads.name }).from(schema.uploads).where(eq(schema.uploads.name, listing.gallery[0].file))).toEqual([]);
  });

  it("allows an unsold listing to be revised but keeps removed listings under review", async () => {
    await expect(createListing(null, form("listing"))).rejects.toThrow("REDIRECT:");
    const [listing] = await db.select().from(schema.listings).orderBy(desc(schema.listings.id)).limit(1);
    await db.update(schema.listings).set({ status: "removed" }).where(eq(schema.listings.id, listing.id));
    const edit = form("listing"); edit.set("editSlug", listing.slug); edit.set("title", "Revised ink drawing");
    await expect(updateListing(null, edit)).rejects.toThrow("REDIRECT:");
    expect((await db.select().from(schema.listings).where(eq(schema.listings.id, listing.id)))[0]).toMatchObject({ title: "Revised ink drawing", status: "in_review" });
  });

  it("requires an admin and a current version for evidence review without changing the score", async () => {
    await expect(createPost(null, form())).rejects.toThrow("REDIRECT:");
    const [post] = await db.select().from(schema.posts).orderBy(desc(schema.posts.id)).limit(1);
    await db.update(schema.posts).set({ evidence: [{ kind: "drafts", url: "https://example.com/draft" }] }).where(eq(schema.posts.id, post.id));
    const fd = new FormData(); fd.set("kind", "post"); fd.set("id", String(post.id)); fd.set("decision", "review"); fd.set("checked", "on"); fd.set("note", "Checked the draft against the published text; earlier revisions show this passage."); fd.set("analyzedAt", "old-version");
    await expect(reviewProcessEvidence(null, fd)).rejects.toThrow("Not an admin");
    session.role = "admin";
    expect(await reviewProcessEvidence(null, fd)).toMatchObject({ message: expect.stringMatching(/changed/) });
    fd.set("analyzedAt", post.analysis.analyzedAt);
    expect(await reviewProcessEvidence(null, fd)).toMatchObject({ message: expect.stringMatching(/recorded/) });
    const [reviewed] = await db.select().from(schema.posts).where(eq(schema.posts.id, post.id));
    expect(reviewed.processVerified).toBe(true);
    expect(reviewed.evidenceReview?.reviewerId).toBe(creator);
    expect(reviewed.aiPercent).toBe(post.aiPercent);
  });

  describe("account deletion", () => {
    async function member(name: string) {
      const [row] = await db.insert(schema.users).values({
        handle: `gone_${name}`, name: `Gone ${name}`, email: `gone_${name}@publishing.test`, phone: null, passwordHash: "test-only", emailVerifiedAt: new Date(),
      }).returning();
      return row;
    }
    async function share(as: number, kind: "post" | "listing", title: string) {
      session.id = as;
      const fd = form(kind); fd.set("title", title);
      await expect(kind === "post" ? createPost(null, fd) : createListing(null, fd)).rejects.toThrow("REDIRECT:");
      const table = kind === "post" ? schema.posts : schema.listings;
      const [row] = await db.select({ id: table.id }).from(table).where(eq(table.title, title));
      return row.id;
    }
    const userRow = async (id: number) => (await db.select().from(schema.users).where(eq(schema.users.id, id)))[0];

    it("deletes an account with no sales outright, with its work, activity and files", async () => {
      const gone = await member("plain");
      await db.insert(schema.uploads).values({ name: "goneavatar00000000000000.webp", contentType: "image/webp", bytes: Buffer.from("x") });
      await db.update(schema.users).set({ avatarFile: "goneavatar00000000000000.webp" }).where(eq(schema.users.id, gone.id));
      const post = await share(gone.id, "post", "A post that goes");
      const othersPost = await share(other, "post", "A post that stays");
      await db.insert(schema.postComments).values([{ postId: othersPost, authorId: gone.id, body: "Lovely" }, { postId: post, authorId: other, body: "Goes with the post" }]);
      await db.insert(schema.follows).values([{ followerId: gone.id, followingId: other }, { followerId: other, followingId: gone.id }]);
      await db.insert(schema.directMessages).values({ senderId: other, recipientId: gone.id, body: "Hello" });

      session.id = gone.id;
      const typo = new FormData(); typo.set("confirm", "someone_else");
      expect(await deleteMyAccount(null, typo)).toMatchObject({ message: expect.stringMatching(/exactly/) });
      // The mocked session's handle is tester<id>; typing it with an @ and capitals still counts.
      const confirm = new FormData(); confirm.set("confirm", `@TESTER${gone.id}`);
      await expect(deleteMyAccount(null, confirm)).rejects.toThrow("REDIRECT:/account-deleted");

      expect(await userRow(gone.id)).toBeUndefined();
      expect(await db.select().from(schema.posts).where(eq(schema.posts.id, post))).toHaveLength(0);
      expect(await db.select().from(schema.posts).where(eq(schema.posts.id, othersPost))).toHaveLength(1);
      expect(await db.select().from(schema.postComments).where(eq(schema.postComments.postId, othersPost))).toHaveLength(0);
      expect(await db.select().from(schema.uploads).where(eq(schema.uploads.name, "goneavatar00000000000000.webp"))).toHaveLength(0);
      expect(await db.select().from(schema.follows).where(eq(schema.follows.followingId, other))).toHaveLength(0);
      expect(await db.select().from(schema.directMessages).where(eq(schema.directMessages.senderId, other))).toHaveLength(0);
    });

    it("keeps sold listings for their buyers and empties the seller's row", async () => {
      const seller = await member("seller");
      const sold = await share(seller.id, "listing", "Sold before deletion");
      const unsold = await share(seller.id, "listing", "Never sold");
      await db.insert(schema.orders).values({ listingId: sold, buyerId: other, amountCents: 50000, currency: "INR", status: "paid" });

      expect(await soldListingCount(seller.id)).toBe(1);
      expect(await deleteAccount(seller.id)).toMatchObject({ outcome: "emptied", email: seller.email });
      expect(await userRow(seller.id)).toMatchObject({
        email: null, phone: null, name: "Deleted account", handle: `deleted-${seller.id}`, bio: "", avatarFile: null, deletedAt: expect.any(Date),
      });
      expect((await db.select().from(schema.listings).where(eq(schema.listings.id, sold)))[0]).toMatchObject({ status: "withdrawn", locked: "Original buyer delivery" });
      expect(await db.select().from(schema.listings).where(eq(schema.listings.id, unsold))).toHaveLength(0);
      expect(await getOrderStatus(sold, other)).toBe("paid");
      expect(await getCreator(`deleted-${seller.id}`)).toBeNull();
      expect(await deleteAccount(seller.id)).toEqual({ blocked: expect.stringMatching(/already/) });
    });

    it("keeps a buyer's purchases as anonymous sales records for the seller", async () => {
      const buyer = await member("buyer");
      const listing = await share(other, "listing", "Bought by a leaver");
      await db.insert(schema.orders).values({ listingId: listing, buyerId: buyer.id, amountCents: 20000, currency: "INR", status: "paid", paymentReference: "UTR123" });
      expect(await deleteAccount(buyer.id)).toMatchObject({ outcome: "emptied" });
      expect(await salesCount(listing)).toBe(1);
      expect((await userRow(buyer.id)).email).toBeNull();
    });

    it("waits for pending payments and refuses moderators and the company owner", async () => {
      const seller = await member("waiting");
      const listing = await share(seller.id, "listing", "Payment being checked");
      await db.insert(schema.orders).values({ listingId: listing, buyerId: other, amountCents: 10000, currency: "INR", status: "pending" });
      expect(await deleteAccount(seller.id)).toEqual({ blocked: expect.stringMatching(/waiting for you to confirm/) });
      expect((await userRow(seller.id)).email).toBe(seller.email);

      const moderator = await member("moderator");
      await db.update(schema.users).set({ role: "admin" }).where(eq(schema.users.id, moderator.id));
      expect(await deleteAccount(moderator.id)).toEqual({ blocked: expect.stringMatching(/Moderator/) });
      const owner = await member("owner");
      try {
        vi.stubEnv("COMPANY_OWNER_USER_ID", String(owner.id));
        expect(await deleteAccount(owner.id)).toEqual({ blocked: expect.stringMatching(/company/) });
      } finally { vi.unstubAllEnvs(); }
    });
  });
});
