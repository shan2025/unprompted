import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Saved", robots: { index: false } };

// Saved work lives on a tab of the member's own profile. This address is the
// short way there, used by the bookmark on Explore; signed-out visitors log in first.
export default function SavedPage() {
  return (
    <Suspense fallback={null}>
      <ToSaved />
    </Suspense>
  );
}

async function ToSaved() {
  const user = await requireUser("/saved");
  return redirect(`/u/${user.handle}?tab=saved`);
}
