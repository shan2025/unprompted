import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { razorpayEnabled, razorpayMode, verifyRazorpayWebhook } = await import("@/lib/razorpay");

describe("Razorpay", () => {
  beforeEach(() => {
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_abc");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "key-secret");
    vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", "hook-secret");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("is off without keys", () => {
    vi.stubEnv("RAZORPAY_KEY_SECRET", "");
    expect(razorpayEnabled()).toBe(false);
  });

  it("takes test or live mode from the key", () => {
    expect(razorpayMode()).toBe("test");
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_live_abc");
    expect(razorpayMode()).toBe("live");
  });

  it("accepts only webhooks signed with the webhook secret over the raw body", () => {
    const body = JSON.stringify({ event: "order.paid", payload: { order: { entity: { id: "order_1" } } } });
    const sign = (secret: string, payload = body) => createHmac("sha256", secret).update(payload).digest("hex");
    expect(verifyRazorpayWebhook(body, sign("hook-secret"))).toBe(true);
    expect(verifyRazorpayWebhook(body.replace("order_1", "order_2"), sign("hook-secret"))).toBe(false);
    expect(verifyRazorpayWebhook(body, sign("key-secret"))).toBe(false);
    expect(verifyRazorpayWebhook(body, null)).toBe(false);
    expect(verifyRazorpayWebhook(body, "abc")).toBe(false);
    vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", "");
    expect(verifyRazorpayWebhook(body, sign("hook-secret"))).toBe(false);
  });
});
