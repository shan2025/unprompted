import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

// Razorpay Standard Checkout (https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/).
// We create an order on our server, the buyer pays in Razorpay's checkout window,
// and we only trust what Razorpay's API reports back. The return route and the
// webhook just ask it again (src/lib/checkout.ts).
//
// Test keys (rzp_test_...) take test payments only, so nothing real is charged.

export type RazorpayMode = "test" | "live";

function config() {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) return null;
  return {
    keyId,
    keySecret,
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || null,
    mode: (keyId.startsWith("rzp_live_") ? "live" : "test") as RazorpayMode,
  };
}

/** Whether keys are set. Razorpay then takes the place of Cashfree. */
export function razorpayEnabled() {
  return config() !== null;
}

export function razorpayMode(): RazorpayMode {
  return config()?.mode ?? "test";
}

/** The public key the checkout window needs. Safe to send to the browser. */
export function razorpayKeyId() {
  return config()?.keyId ?? "";
}

export class RazorpayError extends Error {}

async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const c = config();
  if (!c) throw new RazorpayError("Razorpay isn't configured.");
  const response = await fetch(`https://api.razorpay.com/v1${path}`, {
    method,
    headers: {
      authorization: `Basic ${Buffer.from(`${c.keyId}:${c.keySecret}`).toString("base64")}`,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const data = await response.json().catch(() => null) as { error?: { description?: string } } | null;
  if (!response.ok) {
    throw new RazorpayError(`Razorpay ${method} ${path} failed (${response.status}): ${data?.error?.description ?? response.statusText}`);
  }
  return data as T;
}

export type RazorpayOrder = {
  id: string;
  /** In the currency's smallest unit (paise for INR, cents for USD). */
  amount: number;
  amount_paid: number;
  currency: string;
  receipt: string | null;
  status: "created" | "attempted" | "paid";
};

export async function createRazorpayOrder(input: { receipt: string; amountCents: number; currency: string; note: string }) {
  return call<RazorpayOrder>("POST", "/orders", {
    amount: input.amountCents,
    currency: input.currency,
    receipt: input.receipt.slice(0, 40),
    notes: { listing: input.note.slice(0, 250), receipt: input.receipt },
  });
}

export async function fetchRazorpayOrder(orderId: string) {
  return call<RazorpayOrder>("GET", `/orders/${encodeURIComponent(orderId)}`);
}

type RazorpayPayment = { status: "created" | "authorized" | "captured" | "refunded" | "failed"; created_at: number };

/**
 * An order stays open after a failed attempt, so the buyer can try again.
 * Its payments say whether they're still paying or gave up: "authorized" means
 * the bank approved it and Razorpay is about to capture it.
 */
export async function razorpayAttempts(orderId: string) {
  const list = await call<{ items?: RazorpayPayment[] }>("GET", `/orders/${encodeURIComponent(orderId)}/payments`);
  const items = Array.isArray(list.items) ? [...list.items].sort((a, b) => b.created_at - a.created_at) : [];
  return {
    captured: items.some((p) => p.status === "captured"),
    authorized: items.some((p) => p.status === "authorized"),
    latest: items[0]?.status ?? null,
  };
}

function hmacMatches(secret: string, payload: string, signature: string | null) {
  if (!signature) return false;
  const expected = createHmac("sha256", secret).update(payload).digest();
  const given = Buffer.from(signature, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Checks a webhook really came from Razorpay: hex HMAC-SHA256 of the raw body, keyed with the webhook secret. */
export function verifyRazorpayWebhook(rawBody: string, signature: string | null) {
  const secret = config()?.webhookSecret;
  return Boolean(secret) && hmacMatches(secret!, rawBody, signature);
}
