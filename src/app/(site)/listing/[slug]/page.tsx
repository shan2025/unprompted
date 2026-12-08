import { EvidenceReview } from "@/components/EvidenceReview";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { buyListing } from "@/app/actions/listings";
import { AskCreator } from "@/components/AskCreator";
import { EnquireToBuy } from "@/components/EnquireToBuy";
import { Cover } from "@/components/Cover";
import { ProductGallery } from "@/components/ProductGallery";
import { productLabel } from "@/lib/product-types";
import { CountedText, CountUp } from "@/components/CountUp";
import { Reveal } from "@/components/Reveal";
import { EvidenceSource } from "@/components/EvidenceSource";
import { FlagForm } from "@/components/FlagForm";
import { JsonLd } from "@/components/JsonLd";
import { PaymentLinkForm, StockForm } from "@/components/PaymentForms";
import { GatewayCheckout } from "@/components/GatewayCheckout";
import { fulfillmentVariants, shipsThroughQikink } from "@/lib/qikink";
import { reportError } from "@/lib/report-error";
import { fitsCart, inCart } from "@/lib/cart";
import { checkoutLabel, recheckOpenPayments, usesGateway } from "@/lib/checkout";
import { ScoreCard } from "@/components/Score";
import { SegmentView } from "@/components/SegmentView";
import { SubmitButton } from "@/components/SubmitButton";
import { getCurrentUser } from "@/lib/auth";
import { isSaved } from "@/lib/saves";
import { SaveButton } from "@/components/SaveButton";
import { browseHref } from "@/lib/browse";
import { categoryLabel, isCategory, LICENSES, licenseLabel } from "@/lib/categories";
import { ListingCard } from "@/components/ListingCard";
import { getListing, getMerchOrders, getNextOrder, getOrderStatus, getStock, getTrackedOrders, hasPendingOrder, salesCount, searchListings, type MerchOrder } from "@/lib/data";
import { formatDate, formatPrice, plural, siteUrl } from "@/lib/format";
import { codeOf, MAX_QUANTITY, orderCode } from "@/lib/direct-orders";
import { OrderTimeline } from "@/components/OrderTimeline";
import { DirectPayment } from "@/components/DirectPayment";
import { EnquireOrAddToCart, WhatsappEnquiry } from "@/components/WhatsappEnquiry";
import { EVIDENCE_KINDS, TIER_INFO, type Tier } from "@/lib/scoring";
import { aiInvolvement, breadcrumbs, fileUrl } from "@/lib/structured-data";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const row = await getListing(slug);
  if (!row || !["published", "sold"].includes(row.listing.status)) return { title: "Listing", robots: { index: false } };
  const description = `${row.listing.aiPercent}% AI · ${TIER_INFO[row.listing.tier as Tier]?.label}. ${row.listing.summary}`;
  return {
    title: row.listing.title,
    description,
    alternates: { canonical: `/listing/${row.listing.slug}` },
    robots: row.listing.isDemo ? { index: false } : undefined,
    openGraph: { siteName: "Unprompters", title: row.listing.title, description, type: "website" },
  };
}

export default function ListingPage(props: Props) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Suspense fallback={<ListingSkeleton />}>
        <ListingView {...props} />
      </Suspense>
    </div>
  );
}

async function ListingView({ params, searchParams }: Props) {
  const { slug } = await params;
  const query = await searchParams;
  const row = await getListing(slug);
  if (!row) notFound();

  const { listing, creator } = row;
  const user = await getCurrentUser();
  const isOwner = user?.id === listing.creatorId;
  const isAdmin = user?.role === "admin";
  let orderStatus = user ? await getOrderStatus(listing.id, user.id) : null;
  // Company merchandise ships through Qikink and can be ordered again and again.
  const shipping = listing.priceCents > 0 && shipsThroughQikink(listing);
  const variants = shipping ? await shippingOptions(listing) : [];
  // A buyer who paid through the payment gateway but whose confirmation never arrived gets it checked now.
  let rechecked: Awaited<ReturnType<typeof recheckOpenPayments>> = null;
  if (user && (shipping || (orderStatus !== "paid" && orderStatus !== "demo")) && usesGateway(listing)) {
    rechecked = await recheckOpenPayments(listing.id, user.id);
    if (rechecked) orderStatus = await getOrderStatus(listing.id, user.id);
  }
  const merchOrders = shipping && user ? await getMerchOrders(listing.id, user.id) : [];
  const purchased = orderStatus === "paid" || orderStatus === "demo";
  // Buyers keep what they bought, even after a listing leaves the market. Anyone
  // waiting on a seller keeps sight of the listing they've paid for too.
  if ((!["published", "sold"].includes(listing.status)) && !isOwner && !isAdmin && !purchased && orderStatus !== "pending") notFound();

  const [sales, reserved, saved] = await Promise.all([
    salesCount(listing.id),
    listing.license === "exclusive" && orderStatus !== "pending" ? hasPendingOrder(listing.id) : Promise.resolve(false),
    user ? isSaved(user.id, "listing", listing.id) : Promise.resolve(false),
  ]);
  const instantBuy = listing.priceCents === 0 || listing.isDemo;
  const gateway = usesGateway(listing);
  const physical = listing.license === "physical";
  // Null when the seller set no limit.
  const left = physical ? (await getStock(listing.id)).left : null;
  const soldOut = left === 0;
  const max = Math.min(MAX_QUANTITY, left ?? MAX_QUANTITY);
  // The order this buyer is placing. A physical product can be ordered again.
  const next = user && !isOwner ? await getNextOrder(listing, user.id) : null;
  // Follows physical orders the seller delivers, from payment to arrival.
  const tracked = user && !isOwner && physical ? await getTrackedOrders(listing.id, user.id) : [];
  const timelines = tracked.length > 0 && (
    <div className="space-y-4">
      {tracked.map((order) => <OrderTimeline key={order.id} order={order} code={codeOf({ ...order, listingId: listing.id, buyerId: user!.id })} sellerName={creator.name.split(" ")[0]} />)}
    </div>
  );
  const cartQuantity = user && !isOwner && fitsCart(listing, creator.onWhatsapp) ? await inCart(listing.id, user.id) : null;
  const loginHref = user ? undefined : `/login?next=${encodeURIComponent(`/listing/${listing.slug}`)}`;
  const enquire = (merch: boolean) =>
    creator.onWhatsapp ? (
      cartQuantity !== null ? (
        <EnquireOrAddToCart slug={listing.slug} creatorName={creator.name} requested={next?.status === "requested"} physical={physical} max={max} inCart={cartQuantity} />
      ) : (
        <WhatsappEnquiry slug={listing.slug} creatorName={creator.name} main requested={next?.status === "requested"} loginHref={loginHref} quantity={physical ? "ask" : 1} max={max} />
      )
    ) : (
      <EnquireToBuy title={listing.title} creatorName={creator.name} merch={merch} />
    );
  const directPayment = user && next && listing.paymentUrl && (
    <div className="space-y-4">
      {next.status === "declined" && (
        <p className="rounded-lg bg-accent-soft px-4 py-3 text-sm text-ink">
          The seller couldn&apos;t confirm your last payment. If you did pay, check your reference and send it again{cartQuantity ? <> from <Link href="/cart" className="link">your cart</Link></> : null}.
        </p>
      )}
      <DirectPayment
        slug={listing.slug} paymentUrl={listing.paymentUrl} priceCents={listing.priceCents} currency={listing.currency}
        sellerName={creator.name} buyerName={user.name} code={orderCode(listing.id, user.id, next.seq)} seq={next.seq}
        physical={physical} max={max} onWhatsapp={creator.onWhatsapp} requested={next.status === "requested"} inCart={cartQuantity}
      />
    </div>
  );
  // Company merchandise has its own "order another". A payment still being checked comes first.
  const canReorder = listing.status === "published" && !soldOut && !instantBuy && !gateway && next?.status !== "pending";
  const canSeeDeliverable = isOwner || purchased || isAdmin;
  const showBuyBar = listing.status === "published" && !soldOut && !isOwner && (shipping ? gateway && variants.length > 0 : !purchased && orderStatus !== "pending");
  const { analysis } = listing;
  const evidence = listing.evidence;
  const photos = [...(listing.coverFile ? [listing.coverFile] : []), ...listing.gallery.map(photo => photo.file)];

  // The craft's own page, on whichever side the listing lives.
  const browsePage = listing.priceCents > 0 ? "marketplace" : "explore";
  const craftHref = browseHref(browsePage, isCategory(listing.category) ? listing.category : null);

  const badgeAlt =`${listing.aiPercent}% AI, ${TIER_INFO[listing.tier as Tier]?.label ?? listing.tier}, on Unprompters`;
  const badgeSnippet = `<a href="${siteUrl()}/listing/${listing.slug}"><img src="${siteUrl()}/api/badge/${listing.slug}" alt="${badgeAlt}"></a>`;

  const purchase = (
    <div className="card p-5">
      <div className="flex items-baseline justify-between">
        <span className="font-display text-4xl font-light tabular-nums">
          {listing.priceCents > 0 ? <CountUp to={listing.priceCents} delay={350} format="money" currency={listing.currency} /> : formatPrice(listing.priceCents)}
        </span>
        <span className="text-sm text-muted">{plural(sales, "sale")}</span>
      </div>
      <p className="mt-1 text-sm text-ink-soft">{physical ? productLabel(listing.productType, listing.category) : licenseLabel(listing.license)}</p>
      {left !== null && left <= 5 && listing.status === "published" && (
        <p className={`mt-1 text-sm font-semibold ${soldOut ? "text-heavy" : "text-assist"}`}>{soldOut ? "Sold out" : `Only ${left} left`}</p>
      )}
      <div className="mt-4">
        {isOwner ? (
          <>
            <p className="rounded-lg bg-paper px-4 py-3 text-sm text-ink-soft">This is your listing. <Link href={`/listing/${listing.slug}/edit`} className="link">Edit or revise</Link></p>
            {gateway ? (
              <p className="mt-3 text-sm text-muted">Buyers pay through the site&apos;s checkout, and sales appear in <Link href="/admin/merch" className="link">your merch analytics</Link>.</p>
            ) : listing.priceCents > 0 && !listing.isDemo && <PaymentLinkForm slug={listing.slug} current={listing.paymentUrl} />}
            {physical && !listing.isDemo && <StockForm slug={listing.slug} left={left} />}
          </>
        ) : shipping ? (
          <div className="space-y-4">
            {timelines}
            {merchOrders.length > 0 && <MerchOrders orders={merchOrders} />}
            {listing.status !== "published" ? (
              <p className="rounded-lg bg-paper px-4 py-3 text-sm text-ink-soft">This product is not currently for sale.</p>
            ) : soldOut ? (
              <SoldOut creatorName={creator.name} />
            ) : !gateway || !variants.length ? (
              enquire(true)
            ) : !user ? (
              <Link href={`/login?next=${encodeURIComponent(`/listing/${listing.slug}`)}`} className="btn-accent block w-full py-3 text-center text-[15px]">
                Log in to buy
              </Link>
            ) : (
              <GatewayCheckout slug={listing.slug} label={`${merchOrders.length ? "Order another" : "Pay"} · ${formatPrice(listing.priceCents, listing.currency)}`} askPhone={!user.phone?.startsWith("+91")} variants={variants} askEmail={!user.email} {...checkoutLabel()} />
            )}
          </div>
        ) : timelines ? (
          <>
            {timelines}
            {canReorder && (
              <details className="mt-4 border-t border-line pt-4" open={next?.status === "declined" || next?.status === "requested"}>
                <summary className="cursor-pointer font-semibold">Order again</summary>
                <div className="mt-4">{directPayment || enquire(true)}</div>
              </details>
            )}
          </>
        ) : purchased ? (
          <p className="rounded-lg bg-paper px-4 py-3 text-sm font-semibold text-human">You own this. It&apos;s unlocked below.</p>
        ) : orderStatus === "pending" ? (
          <p className="rounded-lg bg-paper px-4 py-3 text-sm text-ink-soft">
            <strong className="text-ink">Waiting for {creator.name}.</strong> They&apos;re checking your payment, and the work unlocks here as soon as they confirm it.
          </p>
        ) : listing.status === "sold" ? (
          <p className="rounded-lg bg-paper px-4 py-3 text-sm text-ink-soft">Sold. This was an exclusive listing.</p>
        ) : listing.status !== "published" ? (
          <p className="rounded-lg bg-paper px-4 py-3 text-sm text-ink-soft">This listing is not currently for sale.</p>
        ) : soldOut ? (
          <SoldOut creatorName={creator.name} />
        ) : instantBuy ? (
          <form action={buyListing.bind(null, listing.slug)}>
            <SubmitButton className="btn-accent w-full py-3 text-[15px]" pendingText="Processing…">
              {listing.priceCents === 0 ? "Get it free" : `Buy for ${formatPrice(listing.priceCents, listing.currency)}`}
            </SubmitButton>
            {listing.priceCents > 0 && <p className="mt-2 text-center text-xs text-muted">Demo listing: no money changes hands.</p>}
          </form>
        ) : gateway ? (
          !user ? (
            <Link href={`/login?next=${encodeURIComponent(`/listing/${listing.slug}`)}`} className="btn-accent block w-full py-3 text-center text-[15px]">
              Log in to buy
            </Link>
          ) : (
            <GatewayCheckout slug={listing.slug} label={`Pay ${formatPrice(listing.priceCents, listing.currency)}`} askPhone={!user.phone} {...checkoutLabel()} />
          )
        ) : !listing.paymentUrl ? (
          enquire(physical)
        ) : reserved ? (
          <p className="rounded-lg bg-paper px-4 py-3 text-sm text-ink-soft">Reserved. The seller is checking another buyer&apos;s payment for this exclusive listing, so please don&apos;t pay yet.</p>
        ) : !user ? (
          <Link href={`/login?next=${encodeURIComponent(`/listing/${listing.slug}`)}`} className="btn-accent block w-full py-3 text-center text-[15px]">
            Log in to buy
          </Link>
        ) : (
          directPayment
        )}
      </div>
    </div>
  );
  const scoreCard = <ScoreCard score={analysis.score} evidenceCount={evidence.length} />;
  // Beside the listing on wide screens, the score card forms as the page opens.
  const scoreCardIntro = <ScoreCard score={analysis.score} evidenceCount={evidence.length} intro />;

  return (
    <>
      {(listing.status === "published" || listing.status === "sold") && !listing.isDemo && (
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@graph": [
              {
                "@type": "Product",
                name: listing.title,
                description: listing.summary,
                url: `${siteUrl()}/listing/${listing.slug}`,
                // Only an uploaded cover has a stable address. The drawn share card's URL
                // carries a generated suffix, and crawlers still find it through og:image.
                ...(photos.length ? { image: photos.map(fileUrl) } : {}),
                category: productLabel(listing.productType, listing.category),
                brand: { "@type": "Brand", name: creator.name },
                additionalProperty: aiInvolvement(listing.aiPercent, listing.tier),
                offers: {
                  "@type": "Offer",
                  price: (listing.priceCents / 100).toFixed(2),
                  priceCurrency: listing.currency,
                  availability: listing.status === "sold" || soldOut ? "https://schema.org/SoldOut" : "https://schema.org/InStock",
                  url: `${siteUrl()}/listing/${listing.slug}`,
                  seller: { "@type": "Person", name: creator.name, url: `${siteUrl()}/u/${creator.handle}` },
                },
              },
              breadcrumbs([
                { name: listing.priceCents > 0 ? "Marketplace" : "Explore", path: listing.priceCents > 0 ? "/marketplace" : "/explore" },
                { name: categoryLabel(listing.category), path: craftHref },
                { name: listing.title, path: `/listing/${listing.slug}` },
              ]),
            ],
          }}
        />
      )}
      <Banners status={listing.status} created={query.created === "1"} purchased={query.purchased === "1" || rechecked === "paid"} claimed={query.claimed === "1" && next?.status === "pending"} payment={rechecked === "refund_due" ? "refund_due" : typeof query.payment === "string" ? query.payment : undefined} isDemo={listing.isDemo} isOwner={isOwner} owned={purchased && !shipping} merch={shipping} physical={physical} />

      <nav className="mb-4 text-sm text-muted" aria-label="Breadcrumb">
        <Link href={listing.priceCents > 0 ? "/marketplace" : "/explore"} className="hover:text-ink">
          {listing.priceCents > 0 ? "Marketplace" : "Explore"}
        </Link>
        <span className="mx-2">/</span>
        <Link href={craftHref} className="hover:text-ink">
          {categoryLabel(listing.category)}
        </Link>
      </nav>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_360px]">
        {/* Phones and tablets open on the picture, like a shop: picture, title, price, buy. */}
        <div className="flex min-w-0 flex-col">
          <div className="flex items-start justify-between gap-4">
            <h1 className="intro-rise min-w-0 text-[28px] font-light leading-tight sm:text-5xl">{listing.title}</h1>
            {["published", "sold"].includes(listing.status) && <SaveButton kind="listing" slug={listing.slug} saved={saved} signedIn={Boolean(user)} className="mt-1 shrink-0" />}
          </div>
          <p className="intro-rise mt-3 text-ink-soft" style={{ "--d": "80ms" } as React.CSSProperties}>
            by{" "}
            <Link href={`/u/${creator.handle}`} className="link font-semibold text-ink">
              {creator.name}
            </Link>{" "}
            · listed {formatDate(listing.createdAt)}
            {listing.isDemo && <span className="ml-2 rounded bg-line/70 px-1.5 py-0.5 text-[11px] font-semibold text-muted">DEMO LISTING</span>}
          </p>

          <Reveal className="card mt-6 overflow-hidden max-lg:order-first max-lg:mb-6 max-lg:mt-0 max-sm:-mx-4 max-sm:border-x-0">
            {photos.length ? <ProductGallery key={photos.join(",")} files={photos} title={listing.title} /> : <div className="aspect-[16/9] max-sm:aspect-square"><Cover
              slug={listing.slug}
              category={listing.category}
              coverFile={listing.coverFile}
              theme={listing.coverTheme}
              pattern={listing.coverPattern}
              title={listing.title}
            /></div>}
          </Reveal>

          <p className="intro-rise mt-6 text-lg leading-relaxed text-ink-soft" style={{ "--d": "200ms" } as React.CSSProperties}>
            {listing.summary}
          </p>

          {/* On small screens, price and score come before the long content. */}
          <div id="buy" className="scroll-mt-20 lg:hidden">
            <Reveal className="mt-6 space-y-5">
              {purchase}
              {scoreCard}
            </Reveal>
          </div>

          {listing.preview && (
            <Reveal className="mt-10">
              <h2 className="text-2xl font-normal">{physical ? "Product details" : "Preview"}</h2>
              <div className="card mt-4 p-5 sm:p-6">
                <SegmentView text={listing.preview} segments={analysis.previewSegments} kind={analysis.previewKind} />
              </div>
            </Reveal>
          )}

          <Reveal className="mt-10">
            <h2 className="text-2xl font-normal">{physical ? "Delivery" : "What you get"}</h2>
            {canSeeDeliverable ? (
              <div className="card mt-4 p-5 sm:p-6">
                {listing.locked ? (
                  <div className={`whitespace-pre-wrap break-words leading-relaxed ${analysis.previewKind === "code" ? "font-mono text-[13px]" : ""}`}>
                    {listing.locked}
                  </div>
                ) : (
                  <p className="text-ink-soft">{shipping ? "Qikink ships to the address entered at checkout." : physical ? "Contact the seller about anything to do with delivery." : "The preview above is the full work."}</p>
                )}
              </div>
            ) : (
              <div className="card mt-4 flex flex-col items-start gap-3 border-dashed p-6 sm:flex-row sm:items-center">
                <LockIcon />
                <p className="flex-1 text-ink-soft">
                  {shipping ? "Enter your delivery address at checkout. Qikink prints and ships this item." : physical ? (listing.locked ? "The seller’s delivery instructions will appear here after purchase." : listing.paymentUrl ? "Enter your delivery address when you order, or choose to collect it." : "Contact the seller for shipping or pickup details.") : listing.locked
                    ? "The full work unlocks after purchase. It was scanned along with the preview, so the score covers it too."
                    : "The preview above is the full work. Buying supports the creator and grants the license below."}
                </p>
              </div>
            )}
            {!physical && <p className="mt-3 text-sm text-muted">
              License: <strong className="text-ink">{licenseLabel(listing.license)}</strong>.{" "}
              {LICENSES.find((l) => l.id === listing.license)?.blurb}
            </p>}
          </Reveal>

          {listing.aiNotes && (
            <Reveal className="mt-10">
              <h2 className="text-2xl font-normal">AI use, in the creator&apos;s words</h2>
              <blockquote className="mt-4 border-l-2 border-accent pl-4 italic leading-relaxed text-ink-soft">{listing.aiNotes}</blockquote>
            </Reveal>
          )}

          <Reveal className="mt-10">
            <h2 className="text-2xl font-normal">Process evidence</h2>
            {evidence.length > 0 && <EvidenceReview kind="listing" id={listing.id} analyzedAt={analysis.analyzedAt} review={listing.evidenceReview} isAdmin={isAdmin} />}
            {evidence.length === 0 ? (
              <p className="mt-3 text-ink-soft">The creator hasn&apos;t attached any process evidence yet.</p>
            ) : (
              <ul className="mt-4 space-y-3">
                {evidence.map((e, i) => (
                  <li key={i}>
                    <Reveal delay={Math.min(i, 4) * 80} className="card flex flex-col gap-1 p-4">
                      <span className="text-sm font-semibold">{EVIDENCE_KINDS[e.kind]?.label ?? e.kind}</span>
                      <EvidenceSource evidence={e} />
                      {e.note && <span className="text-sm text-muted">{e.note}</span>}
                    </Reveal>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-muted">Evidence is supplied by the creator. Check it yourself, and report anything that doesn&apos;t add up.</p>
          </Reveal>

          <Reveal className="mt-10">
            <h2 className="text-2xl font-normal">How this was scored</h2>
            <div className="card mt-4 space-y-4 p-5 text-sm leading-relaxed text-ink-soft">
              <p>
                Disclosed by the creator:{" "}
                <strong className="text-ink">
                  <CountedText text={`${analysis.score.disclosedPercent}%`} delay={150} />
                </strong>
                . Disclosure and scan score:{" "}
                <strong className="text-ink">
                  <CountedText text={`${analysis.score.percent}%`} delay={250} />
                </strong>{" "}
                (uncalibrated score, not a measured AI percentage).
              </p>
              {analysis.sources.length > 0 && (
                <div>
                  <span className="eyebrow">Checks run</span>
                  <ul className="mt-1 list-inside list-disc">
                    {analysis.sources.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                </div>
              )}
              {analysis.signals.length > 0 && (
                <div>
                  <span className="eyebrow">What the text scan noticed</span>
                  <ul className="mt-1 list-inside list-disc">
                    {analysis.signals.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                </div>
              )}
              {analysis.media && (
                <div>
                  <span className="eyebrow">Image metadata</span>
                  <ul className="mt-1 list-inside list-disc">
                    {analysis.media.findings.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                </div>
              )}
              <p className="text-xs text-muted">
                Automated checks are signals, not proof. <Link href="/standard" className="link">Read the full method</Link>.
              </p>
            </div>
          </Reveal>
        </div>

        <aside className="space-y-5">
          <div className="hidden space-y-5 lg:block">
            <div className="intro-rise" style={{ "--d": "150ms" } as React.CSSProperties}>{purchase}</div>
            <div className="intro-open" style={{ "--d": "250ms" } as React.CSSProperties}>
              {scoreCardIntro}
            </div>
          </div>

          <Reveal className="card p-5">
            <span className="eyebrow">Creator</span>
            <Link href={`/u/${creator.handle}`} className="mt-2 block font-display text-xl font-medium hover:text-accent">
              {creator.name}
            </Link>
            <p className="text-sm text-muted">@{creator.handle}</p>
            {creator.bio && <p className="mt-2 text-sm leading-relaxed text-ink-soft">{creator.bio}</p>}
          </Reveal>

          {(listing.status === "published" || listing.status === "sold") && !isOwner && !listing.isDemo && (
            <AskCreator target="listing" slug={listing.slug} creatorName={creator.name} loginHref={user ? undefined : `/login?next=${encodeURIComponent(`/listing/${listing.slug}`)}`} />
          )}

          {listing.status === "published" || listing.status === "sold" ? (
            <div className="card p-5">
              <span className="eyebrow">Embed this badge</span>
              {/* eslint-disable-next-line @next/next/no-img-element -- SVG badge from our own route */}
              <img src={`/api/badge/${listing.slug}`} alt={badgeAlt} className="mt-3 h-6" />
              <pre className="mt-3 overflow-x-auto no-scrollbar whitespace-pre-wrap break-all rounded-lg bg-paper p-3 font-mono text-[11px] text-ink-soft">
                {badgeSnippet}
              </pre>
            </div>
          ) : null}

          {!isOwner && (
            <div className="px-1">
              <FlagForm target="listing" id={listing.id} />
            </div>
          )}
        </aside>
      </div>

      <Suspense fallback={null}>
        <MoreLikeThis id={listing.id} category={listing.category} />
      </Suspense>

      {/* Phones and tablets keep the price and a Buy button in reach while scrolling. */}
      {showBuyBar && (
        <>
          <div aria-hidden="true" className="h-20 lg:hidden" />
          <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 border-t border-line bg-paper/95 backdrop-blur md:bottom-0 md:pb-[env(safe-area-inset-bottom)] lg:hidden">
            <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5 sm:px-6">
              <div className="min-w-0">
                <p className="font-display text-xl font-medium leading-tight tabular-nums">{formatPrice(listing.priceCents, listing.currency)}</p>
                <p className="truncate text-xs text-muted">{licenseLabel(listing.license)}</p>
              </div>
              <a href="#buy" className="btn-primary ml-auto shrink-0 px-6 py-3">
                {listing.priceCents === 0 ? "Get it" : "Buy now"}
              </a>
            </div>
          </div>
        </>
      )}
    </>
  );
}

function SoldOut({ creatorName }: { creatorName: string }) {
  return <p className="rounded-lg bg-paper px-4 py-3 text-sm text-ink-soft">None left right now. Ask {creatorName.split(" ")[0]} if there will be more.</p>;
}

// Other work for sale in the same craft, a row that swipes sideways on phones.
async function MoreLikeThis({ id, category }: { id: number; category: string }) {
  const items = (await searchListings({ categories: [category], price: "paid", sort: "new", limit: 9 })).filter((l) => l.id !== id).slice(0, 8);
  if (items.length === 0) return null;
  return (
    <section className="mt-16 border-t border-line pt-10">
      <div className="mb-5 flex items-end justify-between gap-4">
        <h2 className="text-2xl font-normal">More {categoryLabel(category).toLowerCase()} for sale</h2>
        <Link href={browseHref("marketplace", isCategory(category) ? category : null)} className="shrink-0 text-[13px] font-semibold uppercase tracking-[0.08em] hover:opacity-60">
          See all
        </Link>
      </div>
      {/* relative keeps the cards' hidden labels inside the row, or they widen the page on phones. */}
      <div className="relative -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 no-scrollbar sm:-mx-6 sm:px-6 lg:mx-0 lg:grid lg:grid-cols-4 lg:gap-5 lg:overflow-visible lg:px-0">
        {items.map((l) => (
          <div key={l.id} className="flex w-[70%] shrink-0 snap-start sm:w-[42%] lg:w-auto [&>a]:border-x">
            <ListingCard listing={l} />
          </div>
        ))}
      </div>
    </section>
  );
}

function Banners({
  status,
  created,
  purchased,
  claimed,
  payment,
  isDemo,
  isOwner,
  owned,
  merch,
  physical,
}: {
  status: string;
  created: boolean;
  purchased: boolean;
  claimed: boolean;
  payment?: string;
  isDemo: boolean;
  isOwner: boolean;
  owned: boolean;
  merch: boolean;
  physical: boolean;
}) {
  const banner = (tone: string, text: React.ReactNode) => (
    <div className={`mb-6 rounded-xl border px-4 py-3 text-sm ${tone}`} role="status">
      {text}
    </div>
  );
  if (status === "in_review") {
    return banner(
      "border-assist/40 bg-card text-ink",
      isOwner ? (
        <>
          <strong>In review.</strong> A moderator will check the current version before it goes live. You can edit the listing to add evidence or clarify your disclosure.
        </>
      ) : (
        <>
          <strong>In review.</strong> Hidden from the market until a moderator decides.
        </>
      ),
    );
  }
  if (status === "withdrawn") return <p className="mb-6 rounded-xl border border-line bg-paper p-4 text-sm">Withdrawn from the market. Existing buyers keep access; pending orders can still be confirmed.</p>;
  if (status === "removed") {
    return banner(
      "border-heavy/40 bg-card text-ink",
      <>
        <strong>Removed.</strong> This listing is no longer in the market.{owned && " You bought it, so you keep access."}
      </>,
    );
  }
  if (created) return banner("border-human/40 bg-card text-ink", <><strong>Your listing is live.</strong> Share the badge below to show your score anywhere.</>);
  if (claimed) return banner("border-human/40 bg-card text-ink", <><strong>The seller&apos;s been told.</strong> {physical ? "They'll check your payment, and you can follow your order here." : "The work unlocks here once they've checked your payment."}</>);
  if (purchased && merch) return banner("border-human/40 bg-card text-ink", <><strong>Order placed.</strong> We&apos;ve emailed you a confirmation. It will be printed and shipped to the address you entered, and you can follow it here.</>);
  if (purchased) return banner("border-human/40 bg-card text-ink", <><strong>It&apos;s yours.</strong> {physical ? "You can follow your order here." : "The full work is unlocked below."}{isDemo && " (Demo purchase, no payment taken.)"}</>);
  if (payment === "failed" && !owned) return banner("border-heavy/40 bg-card text-ink", <><strong>The payment didn&apos;t go through.</strong> No money was taken. You can try again below.</>);
  if (payment === "pending" && !owned) return banner("border-assist/40 bg-card text-ink", <><strong>Your payment is still processing.</strong> If it goes through, {merch ? "your order is placed" : "the work unlocks here"} and we&apos;ll email you. Refresh in a minute.</>);
  if (payment === "refund_due") return banner("border-heavy/40 bg-card text-ink", <><strong>We couldn&apos;t complete this order.</strong> Your payment arrived, but {merch ? "we couldn't accept the order" : "the listing was no longer available to you"}. We&apos;ll refund it to the way you paid.</>);
  return null;
}

/** The product options a buyer can choose. A broken catalog setting closes checkout instead of breaking the page. */
async function shippingOptions(listing: Parameters<typeof fulfillmentVariants>[0]) {
  try {
    return [...fulfillmentVariants(listing).keys()];
  } catch (error) {
    await reportError({ where: "listing page", message: `QIKINK_CATALOG: ${String(error)}`, path: `/listing/${listing.slug}` });
    return [];
  }
}

const MERCH_STATUS: Record<string, string> = {
  waiting: "Order received",
  submitting: "Order received",
  review: "Order received",
  sent: "Sent for printing and shipping",
};

function MerchOrders({ orders }: { orders: MerchOrder[] }) {
  return (
    <div className="rounded-lg bg-paper px-4 py-3 text-sm">
      <p className="font-semibold text-ink">Your orders</p>
      <ul className="mt-2 space-y-2">
        {orders.map((order) => (
          <li key={order.id} className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className={order.status === "refund_due" ? "text-heavy" : "text-human"}>
              {order.status === "refund_due" ? "Couldn't be completed. We'll refund it." : MERCH_STATUS[order.fulfillment ?? ""] ?? "Paid"}
            </span>
            <span className="text-xs text-muted tabular-nums">
              UNP{order.id}
              {order.paidAt && ` · ${formatDate(order.paidAt)}`}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted">
        Questions about an order? <Link href="/contact" className="link">Contact us</Link> with its reference.
      </p>
    </div>
  );
}

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-8 w-8 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

function ListingSkeleton() {
  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_360px]" aria-busy="true">
      <div className="space-y-4">
        <div className="h-12 w-3/4 animate-pulse rounded bg-line/70" />
        <div className="h-4 w-1/3 animate-pulse rounded bg-line/70" />
        <div className="card aspect-[16/9] animate-pulse" />
      </div>
      <div className="space-y-5">
        <div className="card h-40 animate-pulse" />
        <div className="card h-96 animate-pulse" />
      </div>
    </div>
  );
}
