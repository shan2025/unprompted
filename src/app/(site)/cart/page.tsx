import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CartOrder } from "@/components/CartOrder";
import { CartSeller } from "@/components/CartSeller";
import { requireUser } from "@/lib/auth";
import { getCarts, getOrderedCarts } from "@/lib/cart";
import { cartCode } from "@/lib/direct-orders";

export const metadata: Metadata = { title: "Cart", robots: { index: false } };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default function CartPage(props: Props) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-12">
      <Suspense fallback={<div className="card h-96 animate-pulse" />}>
        <Cart {...props} />
      </Suspense>
    </div>
  );
}

async function Cart({ searchParams }: Props) {
  const user = await requireUser("/cart");
  const placedId = Number((await searchParams).placed);
  const [carts, ordered] = await Promise.all([getCarts(user.id), getOrderedCarts(user.id)]);
  // Only ever one of their own, so the number in the address can't show anyone else's.
  const placed = ordered.find((cart) => cart.id === placedId);

  return (
    <>
      <h1 className="intro-rise text-[28px] sm:text-4xl font-light">Your cart</h1>
      {placed && (
        <p role="status" className="intro-rise mt-6 rounded-xl border border-human/40 bg-card px-4 py-4 text-sm text-ink">
          <strong>{placed.sellerName.split(" ")[0]} has been told.</strong> They&apos;ll check your payment for order {cartCode(placed.id)}. You can follow it below.
        </p>
      )}
      {carts.length === 0 ? (
        <p className="intro-rise mt-6 text-ink-soft">
          {ordered.length ? "Nothing waiting to be paid for." : "Nothing here yet."}{" "}
          <Link href="/marketplace" className="link font-semibold text-ink">See what&apos;s for sale</Link>
        </p>
      ) : (
        <>
          <p className="intro-rise mt-3 max-w-2xl text-ink-soft" style={{ "--d": "80ms" } as React.CSSProperties}>
            {carts.length > 1
              ? `You'll make ${carts.length} separate payments, because each one goes straight to its seller. Finish one, then the next.`
              : carts[0].payTo
                ? "You pay the seller directly, once for everything here. Nothing is held for you until you've paid."
                : `You send ${carts[0].sellerName.split(" ")[0]} everything here in one WhatsApp message, and agree payment and delivery there. Nothing is held for you until you've paid.`}
          </p>
          <div className="mt-10 space-y-14">
            {carts.map((cart, i) => (
              <section key={cart.id} className="intro-rise" style={{ "--d": `${160 + i * 100}ms` } as React.CSSProperties}>
                <CartSeller
                  id={cart.id}
                  declined={cart.declined}
                  requested={cart.requested}
                  onWhatsapp={cart.onWhatsapp}
                  sellerName={cart.sellerName}
                  sellerHandle={cart.sellerHandle}
                  payTo={cart.payTo}
                  buyerName={user.name}
                  // Only what the page shows. The rest of a line is for the server.
                  lines={cart.lines.map((l) => ({
                    listingId: l.listingId, slug: l.slug, title: l.title, category: l.category, coverFile: l.coverFile, coverTheme: l.coverTheme, coverPattern: l.coverPattern,
                    priceCents: l.priceCents, currency: l.currency, physical: l.physical, quantity: l.quantity, wanted: l.wanted, max: l.max, problem: l.problem,
                  }))}
                />
              </section>
            ))}
          </div>
        </>
      )}
      {ordered.length > 0 && (
        <section aria-labelledby="ordered" className="mt-16">
          <h2 id="ordered" className="intro-rise text-2xl font-normal" style={{ "--d": "120ms" } as React.CSSProperties}>Ordered</h2>
          <p className="intro-rise mt-2 text-sm text-ink-soft" style={{ "--d": "160ms" } as React.CSSProperties}>
            Orders stay here until two weeks after they&apos;re done. Everything is in <Link href="/dashboard" className="link">your account</Link> too.
          </p>
          <div className="mt-6 space-y-6">
            {ordered.map((cart, i) => (
              <div key={cart.id} className="intro-rise" style={{ "--d": `${200 + i * 100}ms` } as React.CSSProperties}>
                <CartOrder cart={cart} />
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
