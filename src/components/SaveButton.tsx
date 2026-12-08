"use client";

import Link from "next/link";
import { useOptimistic, useTransition } from "react";
import { toggleSave } from "@/app/actions/saves";
import type { SaveKind } from "@/lib/saves";

/**
 * The bookmark on a post or listing. It fills at once on tap and saves in the
 * background; saved work collects on the Saved tab of the member's profile.
 * Signed-out visitors get a link to log in and come back.
 */
export function SaveButton({ kind, slug, saved, signedIn, className = "" }: { kind: SaveKind; slug: string; saved: boolean; signedIn: boolean; className?: string }) {
  const [shown, setShown] = useOptimistic(saved);
  const [, startTransition] = useTransition();
  const base = `inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold transition-[color,background-color,border-color,scale] duration-150 ease-out active:scale-[0.97] ${className}`;
  const path = kind === "post" ? `/journal/${slug}` : `/listing/${slug}`;

  if (!signedIn) {
    return (
      <Link href={`/login?next=${encodeURIComponent(path)}`} className={`${base} border-line text-ink-soft hover:border-ink hover:text-ink`}>
        <BookmarkIcon className="h-4 w-4" />
        Save
      </Link>
    );
  }

  return (
    <button
      type="button"
      aria-pressed={shown}
      onClick={() =>
        startTransition(async () => {
          setShown(!shown);
          await toggleSave(kind, slug);
        })
      }
      className={`${base} ${shown ? "border-ink bg-ink text-paper" : "border-line text-ink-soft hover:border-ink hover:text-ink"}`}
    >
      <BookmarkIcon className="h-4 w-4" filled={shown} />
      {shown ? "Saved" : "Save"}
    </button>
  );
}

export function BookmarkIcon({ className = "h-6 w-6", filled = false }: { className?: string; filled?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={2} strokeLinejoin="round" aria-hidden>
      <path d="M6 3h12v18l-6-5-6 5z" />
    </svg>
  );
}
