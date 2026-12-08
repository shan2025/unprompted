import { verifyRazorpayWebhook } from "@/lib/razorpay";
import { settleOrder } from "@/lib/checkout";
import { reportError } from "@/lib/report-error";

/**
 * Razorpay's server tells us about payments here (subscribe to payment.captured,
 * payment.failed and order.paid), so an order still completes when the buyer
 * closes the window before coming back. The body only tells us which order to
 * look at: settleOrder asks Razorpay's API for the real status.
 */
export async function POST(request: Request) {
  const raw = await request.text();
  if (!verifyRazorpayWebhook(raw, request.headers.get("x-razorpay-signature"))) {
    return new Response("Bad signature", { status: 401 });
  }

  let orderId: unknown;
  try {
    const body = JSON.parse(raw) as { payload?: { order?: { entity?: { id?: unknown } }; payment?: { entity?: { order_id?: unknown } } } };
    orderId = body.payload?.order?.entity?.id ?? body.payload?.payment?.entity?.order_id;
  } catch {
    return new Response("Bad body", { status: 400 });
  }
  // Events without an order need nothing from us.
  if (typeof orderId !== "string") return new Response("ok");

  try {
    await settleOrder(orderId);
  } catch (error) {
    await reportError({ where: "razorpay webhook", message: String(error), path: "/api/payments/razorpay/webhook" });
    // Razorpay retries failed deliveries.
    return new Response("Try again", { status: 500 });
  }
  return new Response("ok");
}
