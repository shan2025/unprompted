"use client";

import { startTransition, useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { checkHandle, updateProfile } from "@/app/actions/profile";
import { cleanHandle, HANDLE_MAX, HANDLE_MIN } from "@/lib/handle-rules";
import { linkLabel, MAX_LINKS, normalizeLink, siteName } from "@/lib/links";
import { FoundingBadge } from "./FoundingBadge";
import { BagIcon, GridIcon, GridTile } from "./GridTile";
import { parsePhone } from "@/lib/phone";
import { Avatar } from "./Avatar";
import { CopyLink } from "./CopyLink";
import { keepFields } from "./keepFields";
import { PhotoCropper } from "./PhotoCropper";
import { Reveal } from "./Reveal";
import { SiteIcon } from "./SiteIcon";

const NAME_MAX = 60;
const BIO_MAX = 500;

type Values = { name: string; bio: string; links: string[]; whatsapp: string };

/** Two sets of values are the same profile once trimmed and with links cleaned up the way the server saves them. */
function sameProfile(a: Values, b: Values) {
  const clean = (v: Values) =>
    JSON.stringify([v.name.trim(), v.bio.trim(), v.links.map((l) => normalizeLink(l) ?? l.trim()).filter(Boolean), parsePhone(v.whatsapp) ?? v.whatsapp.trim()]);
  return clean(a) === clean(b);
}

/** One row of the links list. The id keeps each input steady while rows are added and removed. */
type LinkRow = { id: number; value: string };

export function ProfileForm({
  name: savedName,
  handle: savedHandle,
  joined,
  profileUrl,
  bio: savedBio,
  links: savedLinks,
  whatsapp: savedWhatsapp,
  avatarFile,
  preview: shown,
}: {
  name: string;
  handle: string;
  joined: string | null;
  profileUrl: string;
  bio: string;
  links: string[];
  whatsapp: string;
  avatarFile: string | null;
  /** What the public profile shows besides the fields here: counts, the founding badge and the first covers of the grid. */
  preview: ProfilePreviewData;
}) {
  const [state, action, pending] = useActionState(updateProfile, null);
  const formRef = useRef<HTMLFormElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // Which photo change the save in flight is for: a new photo, a removal, or neither.
  const [photoSave, setPhotoSave] = useState<"new" | "remove" | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const viewerRef = useRef<HTMLDialogElement>(null);
  // The photo being framed in the cropper: a newly chosen file, or the saved one.
  const [crop, setCrop] = useState<{ src: string; local: boolean } | null>(null);

  // The fields, and the values last saved, so the form can say when something has changed.
  const nextId = useRef(0);
  const rows = (links: string[]) => (links.length ? links : [""]).map((value) => ({ id: nextId.current++, value }));
  const [name, setName] = useState(savedName);
  const [bio, setBio] = useState(savedBio);
  const [links, setLinks] = useState<LinkRow[]>(() => rows(savedLinks));
  const [whatsapp, setWhatsapp] = useState(savedWhatsapp);
  const [base, setBase] = useState<Values>({ name: savedName, bio: savedBio, links: savedLinks, whatsapp: savedWhatsapp });
  const submitted = useRef<Values | null>(null);
  const [handle, setHandle] = useState(savedHandle);
  const [baseHandle, setBaseHandle] = useState(savedHandle);
  const submittedHandle = useRef(savedHandle);
  const handleChanged = handle !== baseHandle;
  const linkBase = profileUrl.replace(/^https?:\/\//, "").replace(/[^/]+$/, "");
  const current: Values = { name, bio, links: links.map((l) => l.value), whatsapp };
  const dirty = !sameProfile(current, base) || handleChanged;

  // Says whether a new handle is free, a moment after typing stops.
  const [checked, setChecked] = useState<{ handle: string; problem: string | null } | null>(null);
  const checkable = handleChanged && handle.length >= HANDLE_MIN;
  useEffect(() => {
    if (!checkable) return;
    let live = true;
    const t = setTimeout(async () => {
      const problem = await checkHandle(handle).catch(() => null);
      if (live) setChecked({ handle, problem });
    }, 400);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [handle, checkable]);
  const handleNote = !handleChanged
    ? null
    : !checkable
      ? { text: `At least ${HANDLE_MIN} characters.`, bad: true }
      : checked?.handle !== handle
        ? { text: "Checking…", bad: false }
        : checked.problem
          ? { text: checked.problem, bad: true }
          : { text: `${linkBase}${handle} is free.`, bad: false };

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);
  // The form keeps its fields between saves, so once a photo is saved, empty the
  // file picker: a later Save changes shouldn't upload the same photo again.
  // Whatever was sent with a successful save becomes the new "saved" version.
  // Right after a save the bar says so plainly for a few seconds, so it can't be missed.
  const [justSaved, setJustSaved] = useState(false);
  useEffect(() => {
    if (!state?.saved) return;
    if (submitted.current) setBase(submitted.current);
    setBaseHandle(submittedHandle.current);
    const photo = formRef.current?.elements.namedItem("avatar");
    if (photo instanceof HTMLInputElement) photo.value = "";
    setJustSaved(true);
    const t = setTimeout(() => setJustSaved(false), 4000);
    return () => clearTimeout(t);
  }, [state]);
  // Leaving with unsaved changes asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // A chosen photo opens the cropper first, so people can frame it in the circle.
  function choose(input: HTMLInputElement) {
    const file = input.files?.[0];
    setProblem(null);
    setPreview(null);
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      input.value = "";
      setProblem("Choose a photo: a JPG, PNG, WebP or GIF.");
      return;
    }
    setCrop({ src: URL.createObjectURL(file), local: true });
  }

  function closeCrop() {
    if (crop?.local) URL.revokeObjectURL(crop.src);
    setCrop(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  // The framed photo saves straight away, so nobody has to scroll to a button to
  // keep it. It's an 800px square at most: the host refuses requests over 4.5 MB.
  function cropped(photo: Blob) {
    if (crop?.local) URL.revokeObjectURL(crop.src);
    setCrop(null);
    const input = fileRef.current;
    if (!input) return;
    const files = new DataTransfer();
    files.items.add(new File([photo], "profile-photo.jpg", { type: "image/jpeg" }));
    input.files = files.files;
    setPreview(URL.createObjectURL(photo));
    setPhotoSave("new");
    formRef.current?.requestSubmit();
  }

  const busy = pending;
  // The local preview covers the moment between choosing and the save finishing.
  const showPreview = preview && busy;
  const photoStatus =
    pending && photoSave === "remove"
      ? "Removing your photo…"
      : pending && photoSave
        ? "Saving your photo…"
        : photoSave === "remove" && state?.saved
          ? "Photo removed."
          : photoSave && state?.saved && state.photoSaved
            ? "Photo saved."
            : photoSave && state?.saved
              ? "That photo didn't come through. Try choosing it again."
              : null;

  // Saves the form as it stands, without the photo.
  function removePhoto() {
    const form = formRef.current;
    if (!form) return;
    const data = new FormData(form);
    data.set("removeAvatar", "on");
    data.delete("avatar");
    setPhotoSave("remove");
    submitted.current = snapshot();
    startTransition(() => action(data));
  }

  function snapshot(): Values {
    submittedHandle.current = handle;
    return { name: name.trim(), bio: bio.trim(), links: links.map((l) => l.value.trim()).filter(Boolean), whatsapp: whatsapp.trim() };
  }

  function discard() {
    setName(base.name);
    setBio(base.bio);
    setHandle(baseHandle);
    setLinks(rows(base.links));
    setWhatsapp(base.whatsapp);
  }

  const filled = links.filter((l) => l.value.trim());
  const left = MAX_LINKS - links.length;
  const photo = showPreview ? (
    // eslint-disable-next-line @next/next/no-img-element -- a local preview of the photo being saved
    <img src={preview} alt="" className="h-full w-full rounded-full object-cover" />
  ) : (
    <Avatar name={name || savedName} file={avatarFile} className="h-full w-full text-3xl" />
  );

  return (
    <form
      ref={formRef}
      action={action}
      onSubmit={(e) => {
        // A press of Save changes is a full save; a framed photo submits with no button.
        if ((e.nativeEvent as SubmitEvent).submitter) setPhotoSave(null);
        submitted.current = snapshot();
        keepFields(action)(e);
      }}
      className="mt-7 grid items-start gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,1fr)_340px]"
    >
      <div className="min-w-0">
        <Section title="Photo" hint="A square photo works best. You can frame it after choosing.">
          <div className="flex flex-wrap items-center gap-5">
            {avatarFile ? (
              <button
                type="button"
                onClick={() => viewerRef.current?.showModal()}
                aria-label="View your photo"
                className="block h-[88px] w-[88px] shrink-0 rounded-full"
              >
                {photo}
              </button>
            ) : (
              <span className="block h-[88px] w-[88px] shrink-0">{photo}</span>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="btn-ghost px-4 py-2 text-xs">
                  {avatarFile ? "Change photo" : "Add a photo"}
                </button>
                {avatarFile && (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setCrop({ src: `/api/files/${avatarFile}`, local: false })}
                      className="link text-sm font-medium text-ink-soft hover:text-ink"
                    >
                      Adjust crop
                    </button>
                    {/* Not a submit button: Enter in a field must never remove the photo. */}
                    <button type="button" onClick={removePhoto} disabled={busy} className="link text-sm font-medium text-heavy">
                      Remove
                    </button>
                  </>
                )}
              </div>
              <p className="hint mt-2" role="status">
                {photoStatus ?? "It saves as soon as you choose it."}
              </p>
              {problem && (
                <p role="alert" className="mt-1 text-sm font-medium text-heavy">
                  {problem}
                </p>
              )}
            </div>
          </div>
          <input
            ref={fileRef}
            id="avatar"
            name="avatar"
            type="file"
            accept="image/*"
            className="sr-only"
            tabIndex={-1}
            // Never disabled: a disabled field is left out of the form, photo and all.
            onChange={(e) => choose(e.target)}
          />
          {crop && <PhotoCropper src={crop.src} onCancel={closeCrop} onDone={cropped} />}
          {avatarFile && (
            // The photo at full size. A native dialog handles Escape and keeps focus inside;
            // a click on the dark backdrop closes it too.
            <dialog
              ref={viewerRef}
              aria-label="Your profile photo"
              onClick={(e) => e.target === e.currentTarget && viewerRef.current?.close()}
              className="m-auto max-h-[90dvh] max-w-[min(90vw,640px)] bg-transparent p-0 backdrop:bg-black/80"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- served from our own file route */}
              <img src={`/api/files/${avatarFile}`} alt={`${savedName}'s profile photo`} className="block max-h-[85dvh] w-auto rounded-lg object-contain" />
              <button
                type="button"
                onClick={() => viewerRef.current?.close()}
                className="mx-auto mt-3 block rounded-full bg-white px-5 py-2 text-sm font-semibold text-ink hover:bg-white/85"
              >
                Close
              </button>
            </dialog>
          )}
        </Section>

        <Section index={1} title="About you" hint="Shown on your profile, your posts and your listings.">
          <div className="space-y-6">
            <div>
              <FieldTop htmlFor="name" label="Name" count={name.length} max={NAME_MAX} />
              <input
                id="name"
                name="name"
                className="field text-base"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={NAME_MAX}
                autoComplete="name"
                required
              />
            </div>
            <div>
              <FieldTop htmlFor="handle" label="Your profile link" count={handle.length} max={HANDLE_MAX} />
              <div className="flex items-center gap-3 border-b border-transparent bg-field py-1.5 pl-4 pr-2 focus-within:border-ink">
                <label htmlFor="handle" className="shrink-0 text-[15px] text-ink-soft">
                  {linkBase}
                </label>
                <input
                  id="handle"
                  name="handle"
                  className="min-w-0 flex-1 bg-transparent py-1.5 text-base font-semibold sm:text-[15px] text-ink focus:outline-none"
                  value={handle}
                  onChange={(e) => setHandle(cleanHandle(e.target.value))}
                  minLength={HANDLE_MIN}
                  maxLength={HANDLE_MAX}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  aria-describedby="handle-status"
                  required
                />
                {!handleChanged && <CopyLink url={profileUrl} className="btn-ghost shrink-0 px-4 py-2 text-xs" />}
              </div>
              <p id="handle-status" role="status" className={`mt-2 text-[13px] ${handleNote?.bad ? "font-medium text-heavy" : "text-muted"}`}>
                {handleNote?.text ?? "Letters, numbers and underscores. Changing it means your old link stops working."}
              </p>
            </div>
            <div>
              <FieldTop htmlFor="bio" label="Bio" count={bio.length} max={BIO_MAX} />
              <textarea
                id="bio"
                name="bio"
                rows={4}
                className="field min-h-28 resize-y text-base leading-relaxed"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                maxLength={BIO_MAX}
                placeholder="A line or two about what you make"
              />
            </div>
          </div>
        </Section>

        <Section index={2} title="Links" hint={`Up to ${MAX_LINKS}. We show the site's name and icon, like Instagram or GitHub.`}>
          <ul className="space-y-2.5">
            {links.map((row, i) => {
              const url = normalizeLink(row.value);
              const site = url ? siteName(url) : null;
              return (
                <li key={row.id} className="flex items-stretch border-b border-transparent bg-field focus-within:border-ink">
                  <label
                    htmlFor={`link-${row.id}`}
                    className="flex w-12 shrink-0 items-center justify-center gap-2 border-r border-line text-[13px] font-semibold text-ink-soft sm:w-36 sm:justify-start sm:px-3.5"
                  >
                    <SiteIcon site={site} />
                    <span className="hidden truncate sm:inline">{site ?? (url ? "Website" : "Link")}</span>
                  </label>
                  <input
                    id={`link-${row.id}`}
                    name="link"
                    type="text"
                    inputMode="url"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    className="min-w-0 flex-1 bg-transparent px-3.5 py-3 text-base text-ink placeholder:text-muted focus:outline-none"
                    value={row.value}
                    onChange={(e) => setLinks((all) => all.map((l) => (l.id === row.id ? { ...l, value: e.target.value } : l)))}
                    placeholder={i === 0 ? "instagram.com/yourname" : "yoursite.com"}
                    aria-label={`Link ${i + 1}`}
                    maxLength={300}
                  />
                  <button
                    type="button"
                    onClick={() => setLinks((all) => (all.length > 1 ? all.filter((l) => l.id !== row.id) : [{ id: nextId.current++, value: "" }]))}
                    aria-label={row.value ? `Remove ${url ? linkLabel(url) : "this link"}` : "Clear this link"}
                    className="grid w-12 shrink-0 place-items-center text-muted hover:text-heavy"
                  >
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
                      <path d="M6 6l12 12M18 6L6 18" />
                    </svg>
                  </button>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            disabled={left <= 0}
            onClick={() => {
              setLinks((all) => [...all, { id: nextId.current++, value: "" }]);
              // Focus the new row once it's on the page.
              requestAnimationFrame(() => {
                const inputs = formRef.current?.querySelectorAll<HTMLInputElement>('input[name="link"]');
                inputs?.[inputs.length - 1]?.focus();
              });
            }}
            className="mt-3 inline-flex items-center gap-2 py-2 text-sm font-semibold disabled:text-muted"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
              <path d="M12 5v14M5 12h14" />
            </svg>
            Add a link
            <span className="font-normal text-muted">· {left > 0 ? `${left} left` : "that's the limit"}</span>
          </button>
        </Section>

        <Section index={3} title="WhatsApp for orders" hint="Optional, if you sell. Leave it empty to turn it off.">
          <label htmlFor="whatsapp" className="mb-2 block text-sm font-medium text-ink">
            WhatsApp number
          </label>
          <input
            id="whatsapp"
            name="whatsapp"
            type="tel"
            autoComplete="tel"
            className="field text-base"
            value={whatsapp}
            onChange={(e) => setWhatsapp(e.target.value)}
            placeholder="10-digit mobile number"
            maxLength={30}
            aria-describedby="whatsapp-hint"
          />
          <p id="whatsapp-hint" className="hint mt-2">
            Your paid listings get an &ldquo;Enquire on WhatsApp&rdquo; button. The number isn&apos;t on your profile, but any logged-in
            member who taps the button will see it, so a business number works best.
          </p>
        </Section>

        {/* Stays at the bottom of the screen while the form is longer than it. */}
        <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-ink bg-paper py-4">
          <p role="status" className="mr-auto flex items-center gap-2 text-sm">
            {state?.error && !pending ? (
              <span role="alert" className="font-medium text-heavy">
                {state.error}
              </span>
            ) : dirty ? (
              <span className="flex items-center gap-2 font-semibold text-assist">
                <span className="h-2 w-2 rounded-full bg-assist" aria-hidden />
                Unsaved changes
              </span>
            ) : justSaved && !photoSave && !pending ? (
              <span className="fade inline-flex items-center gap-2 rounded-full bg-human/10 px-3 py-1.5 font-semibold text-human">
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M5 12.5l4.5 4.5L19 7.5" />
                </svg>
                Your profile is saved
              </span>
            ) : (
              <span className="text-muted">All changes saved</span>
            )}
          </p>
          {dirty && !pending && (
            <button type="button" onClick={discard} className="link text-sm font-medium text-ink-soft hover:text-ink">
              Discard
            </button>
          )}
          <button
            className={`btn-primary grow transition-colors sm:grow-0 ${justSaved && !photoSave && !dirty && !pending ? "!border-human !bg-human !text-paper !opacity-100" : ""}`}
            disabled={busy || !dirty}
          >
            {pending && !photoSave ? "Saving…" : justSaved && !photoSave && !dirty ? "✓ Saved" : "Save changes"}
          </button>
        </div>
      </div>

      <aside aria-label="Preview of your profile" className="intro-rise lg:sticky lg:top-6" style={{ "--d": "250ms" } as React.CSSProperties}>
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <span className="eyebrow">Preview</span>
          <span className="text-[13px] text-muted">How visitors see you</span>
        </div>
        {/* Drawn like the real profile page (u/[handle]), at phone width. Nothing in it is clickable. */}
        <div className="card overflow-hidden max-sm:rounded-lg" inert>
          <div className="px-4 pt-5">
            <div className="flex items-center gap-5">
              <div className="h-20 w-20 shrink-0">{photo}</div>
              <dl className="flex flex-1 justify-between gap-2">
                <PreviewCount label={shown.works === 1 ? "work" : "works"} value={shown.works} />
                <PreviewCount label={shown.followers === 1 ? "follower" : "followers"} value={shown.followers} />
                <PreviewCount label="following" value={shown.following} />
              </dl>
            </div>
            <p className="mt-4 flex flex-wrap items-center gap-2 break-words text-[15px] font-semibold">
              {name.trim() || "Your name"}
              {shown.founding && <FoundingBadge variant="pill" />}
            </p>
            <p className="text-sm text-muted">@{handle}</p>
            {bio.trim() ? (
              <p className="mt-1 whitespace-pre-line break-words text-[15px] leading-snug">{bio.trim()}</p>
            ) : (
              <p className="mt-1 text-[15px] italic text-muted">No bio yet</p>
            )}
            {(() => {
              const urls = filled.map((l) => normalizeLink(l.value)).filter((u): u is string => Boolean(u));
              if (!urls.length) return null;
              return (
                <p className="mt-1 flex flex-wrap items-center gap-1 text-sm font-semibold">
                  <SiteIcon site={siteName(urls[0])} className="h-4 w-4" />
                  {linkLabel(urls[0])}
                  {urls.length > 1 && <span>and {urls.length - 1} more</span>}
                </p>
              );
            })()}
            {joined && <p className="mt-2 text-[13px] text-muted">Joined {joined}</p>}
            <div className="mt-4 flex gap-2" aria-hidden>
              <span className="btn-primary flex-1 px-3 py-2 text-sm normal-case tracking-normal">Follow</span>
              <span className="btn-ghost flex-1 px-3 py-2 text-sm normal-case tracking-normal">Message</span>
              <span className="btn-ghost w-10 shrink-0 p-0">
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
                  <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
                </svg>
              </span>
            </div>
          </div>
          <div className="mt-5 flex border-t border-line" aria-hidden>
            <span className="-mt-px flex flex-1 justify-center border-t-2 border-ink py-2.5 text-ink">
              <GridIcon className="h-5 w-5" />
            </span>
            {/* Saved is private, so visitors only ever see Journal and, for sellers, For sale. */}
            {shown.sells && (
              <span className="flex flex-1 justify-center py-2.5 text-muted">
                <BagIcon className="h-5 w-5" />
              </span>
            )}
          </div>
          {shown.tiles.length ? (
            <div className="grid grid-cols-3 gap-0.5">
              {shown.tiles.map(({ key, ...tile }) => (
                <GridTile key={key} href={`/journal/${tile.slug}`} {...tile} />
              ))}
            </div>
          ) : (
            <p className="px-4 pb-6 pt-3 text-center text-sm text-muted">Your work will show here.</p>
          )}
        </div>
        <p className="mt-3 text-[13px] leading-relaxed text-muted">Changes show here as you type. Nobody else sees them until you save.</p>
      </aside>
    </form>
  );
}

export type ProfilePreviewData = {
  works: number;
  followers: number;
  following: number;
  founding: boolean;
  /** Whether they have work for sale, which gives the profile its For sale tab. */
  sells: boolean;
  tiles: { key: string; slug: string; title: string; category: string; coverFile: string | null; coverTheme: string | null; coverPattern: string | null; videoUrl: string | null; forSale: boolean }[];
};

function PreviewCount({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col-reverse items-center">
      <dt className="text-[13px] text-ink-soft">{label}</dt>
      <dd className="text-base font-semibold tabular-nums leading-tight">{value}</dd>
    </div>
  );
}

// Each section rises in as it scrolls into view, the first few one after another.
function Section({ title, hint, index = 0, children }: { title: string; hint: string; index?: number; children: ReactNode }) {
  return (
    <Reveal delay={120 + index * 90}>
    <section className="grid gap-x-8 gap-y-4 border-t border-line py-7 md:grid-cols-[180px_minmax(0,1fr)]">
      <div>
        <h2 className="text-[17px] font-semibold tracking-normal">{title}</h2>
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{hint}</p>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
    </Reveal>
  );
}

/** A field's label, with how much of its limit is used. It turns amber near the end. */
function FieldTop({ htmlFor, label, count, max }: { htmlFor: string; label: string; count: number; max: number }) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-3">
      <label htmlFor={htmlFor} className="text-sm font-medium text-ink">
        {label}
      </label>
      <span className={`text-xs tabular-nums ${count > max * 0.9 ? "font-semibold text-assist" : "text-muted"}`}>
        {count} / {max}
      </span>
    </div>
  );
}
