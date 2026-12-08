import Link from "next/link";
import { productLabel } from "@/lib/product-types";
import type { ListingCard as ListingCardData } from "@/lib/data";
import { formatPrice } from "@/lib/format";
import { Cover } from "./Cover";
import { FoundingBadge } from "./FoundingBadge";
import { Reveal } from "./Reveal";
import { AiPill, TierStamp } from "./Score";

/** `shop` draws the shop-grid version on phones: two to a row, square picture, just title, price and AI share. */
export function ListingCard({ listing, shop = false }: { listing: ListingCardData; shop?: boolean }) {
  const s = (phone: string, wide: string) => (shop ? `${phone} sm:${wide.split(" ").join(" sm:")}` : wide);
  return (
    <Link
      href={`/listing/${listing.slug}`}
      className={`group card flex flex-col overflow-hidden ${shop ? "max-sm:rounded-lg" : "max-sm:border-x-0"} transition-[transform,box-shadow] hover:-translate-y-0.5 hover:shadow-[0_10px_30px_-12px_rgb(60_40_20/0.25)]`}
    >
      <div className={`relative overflow-hidden border-b border-line ${shop ? "aspect-square sm:aspect-[4/3]" : "aspect-[4/3]"}`}>
        <Cover slug={listing.slug} category={listing.category} coverFile={listing.coverFile} theme={listing.coverTheme} pattern={listing.coverPattern} title={listing.title} />
        <div className={`absolute left-3 top-3 rounded-[6px] bg-card/90 px-1.5 py-1 backdrop-blur-sm ${shop ? "max-sm:left-2 max-sm:top-2 max-sm:hidden" : ""}`}>
          <TierStamp tier={listing.tier} size="sm" />
        </div>
        {(listing.status === "sold" || listing.soldOut) && (
          <span className="absolute right-3 top-3 rounded-full bg-ink px-2.5 py-1 text-[11px] font-semibold text-paper">{listing.status === "sold" ? "Sold" : "Sold out"}</span>
        )}
      </div>
      <div className={`flex flex-1 flex-col ${s("p-2.5", "p-4")}`}>
        <div className={`flex items-center gap-2 ${shop ? "max-sm:hidden" : ""}`}>
          <span className="eyebrow">{productLabel(listing.productType, listing.category)}</span>
          {listing.isDemo && <span className="rounded bg-line/70 px-1.5 text-[10px] font-semibold text-muted">DEMO</span>}
          {listing.priceCents > 0 && listing.status !== "sold" && !listing.soldOut && <span className="ml-auto text-xs font-medium text-muted">For sale</span>}
        </div>
        <h3 className={`font-medium leading-snug text-ink group-hover:text-accent ${shop ? "line-clamp-2 text-[15px] sm:mt-1.5 sm:text-lg" : "mt-1.5 text-lg"}`}>{listing.title}</h3>
        <p className={`mt-1 text-sm text-muted ${shop ? "max-sm:truncate max-sm:text-[13px]" : ""}`}>
          by {listing.creatorName}
          {listing.creatorFounding && (
            <>
              {" "}
              <FoundingBadge />
            </>
          )}
        </p>
        <div className={`mt-auto flex flex-wrap items-center justify-between gap-x-2 gap-y-1 ${s("pt-2", "pt-4")}`}>
          <span className={`font-display font-medium ${s("text-base", "text-lg")}`}>{formatPrice(listing.priceCents, listing.currency)}</span>
          <AiPill percent={listing.aiPercent} tier={listing.tier} verified={listing.processVerified} />
        </div>
      </div>
    </Link>
  );
}

/** `reveal` staggers each card in as it scrolls into view. */
export function ListingGrid({ listings, reveal = false }: { listings: ListingCardData[]; reveal?: boolean }) {
  return (
    <div className="grid gap-3 max-sm:-mx-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
      {listings.map((l, i) =>
        reveal ? (
          <Reveal key={l.id} delay={(i % 3) * 90} className="grid">
            <ListingCard listing={l} />
          </Reveal>
        ) : (
          <ListingCard key={l.id} listing={l} />
        ),
      )}
    </div>
  );
}

/** The marketplace: two to a row on phones, like a shop; three on wide screens. */
export function ShopGrid({ listings }: { listings: ListingCardData[] }) {
  return (
    <div className="grid grid-cols-2 gap-x-2 gap-y-4 sm:gap-5 lg:grid-cols-3">
      {listings.map((l) => (
        <ListingCard key={l.id} listing={l} shop />
      ))}
    </div>
  );
}

export function GridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid gap-3 max-sm:-mx-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3" aria-busy="true" aria-label="Loading listings">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="card overflow-hidden">
          <div className="aspect-[4/3] animate-pulse bg-line/50" />
          <div className="space-y-2 p-4">
            <div className="h-3 w-16 animate-pulse rounded bg-line/70" />
            <div className="h-5 w-3/4 animate-pulse rounded bg-line/70" />
            <div className="h-3 w-1/3 animate-pulse rounded bg-line/70" />
          </div>
        </div>
      ))}
    </div>
  );
}
