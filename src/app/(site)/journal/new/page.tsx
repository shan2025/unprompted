import { DraftWorkspace } from "@/components/DraftWorkspace";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PostForm } from "@/components/PostForm";
import { ConfirmEmailCard } from "@/components/VerifyEmailNotice";
import { requireUser } from "@/lib/auth";
import { isCategory } from "@/lib/categories";
import { LEVELS, type Level } from "@/lib/scoring";

export const metadata: Metadata = { title: "Write a post" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default function NewPostPage({ searchParams }: Props) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-12">
      <p className="eyebrow intro-rise">Journal</p>
      <h1 className="intro-rise mt-1 text-[28px] font-light sm:text-5xl" style={{ "--d": "80ms" } as React.CSSProperties}>
        Share something you made
      </h1>
      <p className="intro-rise mt-3 max-w-2xl text-lg text-ink-soft" style={{ "--d": "160ms" } as React.CSSProperties}>
        Not everything has to be for sale. Post an article, a poem, a sketch, a repair or a half-finished idea. It gets the same AI
        score as a listing, and you&apos;ll see yours before anything is published.
      </p>
      <p className="mt-3 text-ink-soft">
        Offering this work for sale? <Link href="/sell" className="link font-semibold text-ink">Create a sale listing</Link>
      </p>
      <div className="mt-10">
        <Suspense fallback={<div className="card h-96 animate-pulse" />}>
          <Gate searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}

async function Gate({ searchParams }: Props) {
  const query = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const category = one(query.category);
  const ai = one(query.ai);
  // The "Share a repair" links on the home and About pages.
  const repair = one(query.for) === "repair";
  // Answers from Get started prefill the form.
  const prefill = {
    category: isCategory(category) ? category : undefined,
    ai: (LEVELS as readonly string[]).includes(ai ?? "") ? (ai as Level) : undefined,
  };
  const qs = new URLSearchParams();
  if (prefill.category) qs.set("category", prefill.category);
  if (prefill.ai) qs.set("ai", prefill.ai);
  if (repair) qs.set("for", "repair");
  const user = await requireUser(qs.size ? `/journal/new?${qs}` : "/journal/new", { newcomers: true });
  if (!user.verified) return <ConfirmEmailCard email={user.email ?? ""} doing="share your work" />;
  return (
    <>
      {repair && <RepairTips />}
      <DraftWorkspace userId={user.id} kind="post"><PostForm defaultCategory={prefill.category} defaultAi={prefill.ai} /></DraftWorkspace>
    </>
  );
}

function RepairTips() {
  return (
    <div className="intro-rise mb-6 border border-line p-6">
      <p className="eyebrow">Sharing a repair</p>
      <p className="mt-2 max-w-3xl leading-relaxed text-ink-soft">
        Use a photo of the finished repair as the cover image, and say in the post what was broken and how you fixed it.
        Attach photos from before and during the work as evidence. We&apos;ve picked Handicrafts for you; change it if
        the repair fits better somewhere else.
      </p>
    </div>
  );
}
