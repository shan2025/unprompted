"use client";

import { useActionState, useEffect, useState } from "react";
import { startCheckout, type CheckoutSession } from "@/app/actions/checkout";

type CashfreeSdk = (options: { mode: "sandbox" | "production" }) => {
  checkout: (options: { paymentSessionId: string; redirectTarget: "_self" }) => Promise<{ error?: { message?: string } }>;
};

type RazorpayInstance = { open: () => void; on: (event: "payment.failed", handler: () => void) => void };
type RazorpaySdk = new (options: {
  key: string;
  order_id: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  prefill: { name: string; email: string; contact: string };
  timeout: number;
  theme: { color: string };
  handler: (response: { razorpay_order_id: string }) => void;
  modal: { ondismiss: () => void };
}) => RazorpayInstance;

declare global {
  interface Window {
    Cashfree?: CashfreeSdk;
    Razorpay?: RazorpaySdk;
  }
}

const SDKS = {
  cashfree: { url: "https://sdk.cashfree.com/js/v3/cashfree.js", get: () => window.Cashfree },
  razorpay: { url: "https://checkout.razorpay.com/v1/checkout.js", get: () => window.Razorpay },
} as const;

/** Loads the gateway's checkout script once, the first time someone pays. */
function loadSdk<P extends keyof typeof SDKS>(provider: P): Promise<NonNullable<ReturnType<(typeof SDKS)[P]["get"]>>> {
  const { url, get } = SDKS[provider];
  type Sdk = NonNullable<ReturnType<(typeof SDKS)[P]["get"]>>;
  const loaded = get() as Sdk | undefined;
  if (loaded) return Promise.resolve(loaded);
  return new Promise((resolve, reject) => {
    const script = document.querySelector<HTMLScriptElement>(`script[src="${url}"]`) ?? Object.assign(document.createElement("script"), { src: url, async: true });
    script.addEventListener("load", () => {
      const sdk = get() as Sdk | undefined;
      if (sdk) resolve(sdk);
      else reject(new Error("Checkout didn't load"));
    });
    script.addEventListener("error", () => reject(new Error("Checkout didn't load")));
    if (!script.isConnected) document.head.append(script);
  });
}

type Outcome = "failed" | "closed" | "declined";

/** Opens the gateway's checkout. Cashfree leaves the page; Razorpay opens a window over it and reports back. */
async function openCheckout(session: CheckoutSession, report: (outcome: Outcome) => void) {
  if (session.provider === "cashfree") {
    const Cashfree = await loadSdk("cashfree");
    const result = await Cashfree({ mode: session.mode }).checkout({ paymentSessionId: session.id, redirectTarget: "_self" });
    if (result?.error) throw new Error(result.error.message);
    return;
  }
  const Razorpay = await loadSdk("razorpay");
  const checkout = new Razorpay({
    key: session.keyId,
    order_id: session.id,
    amount: session.amount,
    currency: session.currency,
    name: "Unprompters",
    description: session.title,
    prefill: session.prefill,
    timeout: session.timeoutSeconds,
    theme: { color: "#111111" },
    // The return route asks Razorpay itself, so nothing here is trusted.
    // A route handler, not a page, so a full navigation (not the router) is right.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    handler: (response) => window.location.assign(`/api/payments/razorpay/return?order_id=${encodeURIComponent(response.razorpay_order_id)}`),
    modal: { ondismiss: () => report("closed") },
  });
  // Razorpay keeps the window open so the buyer can try another way to pay.
  checkout.on("payment.failed", () => report("declined"));
  checkout.open();
}

export function GatewayCheckout({ slug, label, askPhone, variants = [], askEmail = false, gateway, testMode = false }: { slug: string; label: string; askPhone: boolean; variants?: string[]; askEmail?: boolean; gateway: string; testMode?: boolean }) {
  const [state, action, pending] = useActionState(startCheckout, null);
  // How the latest checkout session ended without a payment, if it did. Any other session is still opening.
  const [ended, setEnded] = useState<{ id: string; outcome: Outcome } | null>(null);
  const session = state?.session;
  const showPhone = askPhone || Boolean(state?.needsPhone);
  const over = session && ended?.id === session.id ? ended.outcome : null;
  const opening = Boolean(session) && over !== "failed" && over !== "closed";
  const sdkError = over === "failed" ? "The payment page didn't open. Check your connection and try again."
    : over === "declined" ? "That payment didn't go through. Try again, or pick another way to pay."
    : null;

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    const report = (outcome: Outcome) => { if (!cancelled) setEnded({ id: session.id, outcome }); };
    openCheckout(session, report).catch(() => report("failed"));
    return () => { cancelled = true; };
  }, [session]);

  const busy = pending || opening;
  const message = sdkError ?? state?.message;
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="slug" value={slug} />
      {variants.length > 0 && <fieldset className="space-y-2">
        <legend className="mb-2 font-medium">Delivery in India</legend>
        <label className="block text-sm">Product option
          <select name="variant" required className="field">
            {variants.map(label => <option key={label}>{label}</option>)}
          </select>
        </label>
        {([
          ["first_name", "First name", "given-name"], ["last_name", "Last name", "family-name"],
          ["address1", "Street address, building and flat", "street-address"], ["city", "City", "address-level2"],
          ["province", "State or union territory", "address-level1"], ["zip", "PIN code", "postal-code"],
        ] as const).map(([name, title, completion]) => (
          <label key={name} className="block text-sm">{title}
            <input className="field" required name={name} autoComplete={`shipping ${completion}`} maxLength={name === "zip" ? 6 : 200}
              inputMode={name === "zip" ? "numeric" : "text"} pattern={name === "zip" ? "[1-9][0-9]{5}" : undefined} />
          </label>
        ))}
        {askEmail && <label className="block text-sm">Delivery email<input type="email" name="delivery_email" className="field" required autoComplete="email" maxLength={254} /></label>}
        <p className="hint">Qikink uses your delivery details to print and ship this item.</p>
      </fieldset>}
      {showPhone && (
        <label className="block text-sm font-semibold">
          Mobile number
          <input name="phone" type="tel" inputMode="tel" autoComplete="tel" required className="field mt-1 font-normal" placeholder="98765 43210" />
          <span className="mt-1 block text-xs font-normal text-muted">The payment gateway needs one for your receipt. Add the country code if it&apos;s outside India.</span>
        </label>
      )}
      <button className="btn-accent w-full py-3 text-[15px]" disabled={busy}>
        {busy ? "Opening secure checkout…" : label}
      </button>
      {testMode && <p className="text-xs font-semibold text-heavy">Test mode: use a test card or UPI ID. No real money is charged.</p>}
      {message && <p role="alert" className="text-sm font-medium text-heavy">{message}</p>}
      <p className="text-xs leading-relaxed text-muted">Pay by UPI, card, net banking or wallet on {gateway}&apos;s secure checkout.{!variants.length && " The work unlocks here as soon as the payment goes through."}</p>
    </form>
  );
}
