import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import Link from "next/link";
import { Suspense } from "react";
import { NotificationSwitch } from "@/components/NotificationSwitch";
import { ProfileForm } from "@/components/ProfileForm";
import { requireUser } from "@/lib/auth";
import { db, schema } from "@/lib/db";
import { formatDate, siteUrl } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import { getCreator } from "@/lib/data";
import { followCounts, searchPosts } from "@/lib/journal";
import { phoneLoginEnabled } from "@/lib/sms";
import { ResendVerification } from "@/components/VerifyEmail";
import { AddEmailForm, LinkPhoneForm } from "@/components/PhoneForms";
import { DeleteAccount } from "@/components/DeleteAccount";
import { deletionBlocker, soldListingCount } from "@/lib/account-deletion";

export const metadata: Metadata = { title: "Edit profile" };

export default function EditProfilePage() {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-8 sm:px-6">
      <Suspense fallback={<div className="h-96" />}>
        <EditProfile />
      </Suspense>
    </div>
  );
}

// How you get into your account: an email and password, a phone number, or both.
function LoginMethods({
  email,
  emailVerified,
  phone,
  phoneEnabled,
}: {
  email: string | null;
  emailVerified: boolean;
  phone: string | null;
  phoneEnabled: boolean;
}) {
  return (
    <section id="login" className="mt-14 grid gap-8 border-t border-line pt-10 md:grid-cols-[1fr_2fr]">
      <div>
        <h2 className="text-2xl font-light">How you log in</h2>
        <p className="mt-2 text-sm text-ink-soft">Use either one. Neither is shown on your profile.</p>
      </div>
      <div className="grid gap-8 sm:grid-cols-2">
        <div>
          <h3 className="eyebrow">Email</h3>
          <div className="mt-3">
            {email ? (
              <div className="space-y-2 text-sm">
                <p className="break-all">{email}</p>
                {emailVerified ? (
                  <p className="text-muted">Confirmed</p>
                ) : (
                  <>
                    <p className="text-muted">Not confirmed yet. Check your inbox for our link.</p>
                    <ResendVerification />
                  </>
                )}
              </div>
            ) : (
              <AddEmailForm />
            )}
          </div>
        </div>
        {(phoneEnabled || phone) && (
          <div>
            <h3 className="eyebrow">Phone</h3>
            <div className="mt-3">
              <LinkPhoneForm phone={phone} hasEmail={Boolean(email)} />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

async function EditProfile() {
  const user = await requireUser("/dashboard/profile");
  const [[row], blocker, soldListings, creator, posts, counts] = await Promise.all([
    db
      .select({ bio: schema.users.bio, links: schema.users.links, whatsapp: schema.users.whatsapp, createdAt: schema.users.createdAt, emailNotifications: schema.users.emailNotifications })
      .from(schema.users)
      .where(eq(schema.users.id, user.id))
      .limit(1),
    deletionBlocker(user),
    soldListingCount(user.id),
    getCreator(user.handle),
    searchPosts({ authorId: user.id }),
    followCounts(user.id),
  ]);
  // The preview shows what visitors see: the same counts and the first covers of the grid.
  const listings = creator?.listings ?? [];
  const tiles = [
    ...posts.map((p) => ({ key: `post-${p.id}`, slug: p.slug, title: p.title, category: p.category, coverFile: p.coverFile, coverTheme: p.coverTheme, coverPattern: p.coverPattern, videoUrl: p.videoUrl, forSale: false })),
    ...(posts.length ? [] : listings.map((l) => ({ key: `listing-${l.id}`, slug: l.slug, title: l.title, category: l.category, coverFile: l.coverFile, coverTheme: l.coverTheme, coverPattern: l.coverPattern, videoUrl: null, forSale: true }))),
  ].slice(0, 6);
  const profilePath = `/u/${user.handle}`;
  return (
    <>
      <Link href={profilePath} className="intro-rise inline-flex items-center gap-1.5 text-sm text-ink-soft hover:text-ink">
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M15 5l-7 7 7 7" />
        </svg>
        Your profile
      </Link>
      <div className="intro-rise mt-4 flex flex-wrap items-end justify-between gap-4" style={{ "--d": "70ms" } as React.CSSProperties}>
        <h1 className="text-[28px] sm:text-4xl font-light">Edit profile</h1>
        <Link href={profilePath} className="link text-sm">
          View public profile
        </Link>
      </div>
      <ProfileForm
        name={user.name}
        handle={user.handle}
        joined={row ? formatDate(row.createdAt) : null}
        profileUrl={`${siteUrl()}${profilePath}`}
        bio={row?.bio ?? ""}
        links={row?.links ?? []}
        whatsapp={row?.whatsapp ? formatPhone(row.whatsapp) : ""}
        avatarFile={user.avatarFile}
        preview={{ works: posts.length + listings.length, followers: counts.followers, following: counts.following, founding: creator?.creator.founding ?? false, sells: listings.length > 0, tiles }}
      />
      <LoginMethods email={user.email} emailVerified={user.emailVerified} phone={user.phone} phoneEnabled={phoneLoginEnabled()} />
      {user.email && <NotificationSwitch initial={row?.emailNotifications ?? true} />}
      <DeleteAccount handle={user.handle} blocker={blocker} soldListings={soldListings} />
    </>
  );
}
