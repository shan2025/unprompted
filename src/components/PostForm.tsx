"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { useDraftWorkspace } from "./DraftWorkspace";
import Link from "next/link";
import { createPost, previewPostAssessment, updatePost } from "@/app/actions/posts";
import { CATEGORIES } from "@/lib/categories";
import type { FieldErrors } from "@/lib/listing-form";
import type { EditablePost, PostPreviewState } from "@/lib/post-form";
import type { Level } from "@/lib/scoring";
import { CoverThemeField, DisclosureFields, EvidenceFields, FieldError, filesTooBigMessage, ImageField, ScorePreview, Section } from "./FormParts";

export function PostForm({ defaultCategory, defaultAi, post }: { defaultCategory?: string; defaultAi?: Level; post?: EditablePost }) {
  const draft = useDraftWorkspace();
  const formRef = useRef<HTMLFormElement>(null);
  const [createState, createAction, publishing] = useActionState(async (previous: Parameters<typeof createPost>[0], form: FormData) => {
    try { return await (post ? updatePost : createPost)(previous, form); } finally { draft?.resume(); }
  }, null);
  const [preview, setPreview] = useState<PostPreviewState | null>(null);
  const [checking, startChecking] = useTransition();
  const [, startPublishing] = useTransition();
  const [tooBig, setTooBig] = useState<string | null>(null);
  const [hasVideo, setHasVideo] = useState(Boolean(draft?.value("videoUrl") ?? post?.videoUrl));

  const errors: FieldErrors = { ...(preview && !preview.ok ? preview.errors : {}), ...(createState?.errors ?? {}) };
  const message = tooBig ?? createState?.message ?? (preview && !preview.ok ? preview.message : undefined);

  function fitsLimit(data: FormData) {
    const problem = filesTooBigMessage(data);
    setTooBig(problem);
    return !problem;
  }

  function check() {
    if (!formRef.current) return;
    const data = new FormData(formRef.current);
    if (!fitsLimit(data)) return;
    startChecking(async () => setPreview(await previewPostAssessment(data)));
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    // Submitting manually keeps the fields filled in if validation fails.
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    if (!fitsLimit(data)) return;
    startPublishing(async () => {
      if (draft && !(await draft.prepare(data))) return;
      createAction(data);
    });
  }

  return (
    <form ref={formRef} onSubmit={submit} className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px]" noValidate>
      <div className="space-y-6">
        {post && <>
          <input type="hidden" name="editSlug" value={post.slug} />
          <input type="hidden" name="workVersion" defaultValue={draft?.value("workVersion") ?? post.workVersion} />
        </>}
        <Section step="01" title="Your post">
          <div>
            <label htmlFor="title" className="label">
              Title
            </label>
            <input id="title" name="title" className="field" maxLength={100} required defaultValue={post?.title} />
            <FieldError errors={errors} name="title" />
          </div>

          <ImageField
            errors={errors}
            currentFile={post?.coverFile}
            hint="Upload a photo, sketch or cover (up to 4 MB). For art and photography, use your exported file. We check its metadata for generator tags and Content Credentials, then remove the metadata. Readers see a preview up to 1600px."
          />

          <div>
            <label htmlFor="subtitle" className="label">
              Subtitle <span className="font-normal text-muted">(optional)</span>
            </label>
            <input id="subtitle" name="subtitle" className="field" maxLength={160} defaultValue={post?.subtitle} />
            <p className="hint">One line that tells readers what this is about.</p>
            <FieldError errors={errors} name="subtitle" />
          </div>

          <div>
            <label htmlFor="category" className="label">
              Category
            </label>
            <select id="category" name="category" className="field sm:max-w-xs" defaultValue={post?.category ?? defaultCategory ?? ""}>
              <option value="" disabled>
                Choose one
              </option>
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
            <FieldError errors={errors} name="category" />
          </div>

          <div>
            <label htmlFor="body" className="label">
              Write
            </label>
            <textarea id="body" name="body" rows={8} className="field min-h-52 text-[16px] leading-relaxed sm:min-h-96" defaultValue={post?.body} />
            <p className="hint">An article, a poem, a process note, an idea, or a few lines about your video. Blank lines start new paragraphs.</p>
            <FieldError errors={errors} name="body" />
          </div>

          <div>
            <label htmlFor="videoUrl" className="label">
              Video link <span className="font-normal text-muted">(optional)</span>
            </label>
            <input
              id="videoUrl"
              name="videoUrl"
              type="url"
              inputMode="url"
              className="field"
              maxLength={300}
              placeholder="https://www.youtube.com/watch?v=…"
              defaultValue={post?.videoUrl ?? undefined}
              onChange={(e) => setHasVideo(e.target.value.trim() !== "")}
            />
            <p className="hint">
              A YouTube or Vimeo link of a video you made plays right on your post. We can&apos;t scan video for AI, so your
              post is marked &ldquo;video not scanned&rdquo; and your disclosure and process evidence carry the score.
            </p>
            <FieldError errors={errors} name="videoUrl" />
            {(hasVideo || errors.ownVideo) && (
              <>
                <label className="mt-3 flex items-start gap-3 text-sm">
                  <input type="checkbox" name="ownVideo" className="mt-1 h-4 w-4 accent-[var(--accent)]" />
                  <span>
                    This video is my own work. I&apos;m not sharing someone else&apos;s film, clip or channel.
                  </span>
                </label>
                <FieldError errors={errors} name="ownVideo" />
              </>
            )}
          </div>

          <CoverThemeField
            saved={post?.coverTheme}
            savedPattern={post?.coverPattern}
            hint="Posts without an image or video show as text. Pick a pattern or colours to give yours a drawn cover instead."
          />
        </Section>

        <Section
          step="02"
          title="AI disclosure"
          intro="Same standard as the market. Your answers set the floor of your score: we never show less AI than you disclose."
        >
          <DisclosureFields errors={errors} defaultAi={defaultAi} saved={post?.disclosure} savedNotes={post?.aiNotes} />
        </Section>

        <Section
          step="03"
          title="Process evidence"
          intro="Optional, but it helps a moderator review your work and is the best answer to a false flag."
        >
          <EvidenceFields errors={errors} saved={post?.evidence} />
        </Section>

        <section className="card space-y-4 p-5 sm:p-7">
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" name="attest" className="mt-1 h-4 w-4 accent-[var(--accent)]" />
            <span>
              I made this and my AI disclosure is accurate. I understand that misrepresenting AI use is grounds for removal.
            </span>
          </label>
          <FieldError errors={errors} name="attest" />
          {message && (
            <p role="alert" className="rounded-lg bg-accent-soft px-4 py-3 text-sm font-medium text-ink">
              {message}
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn-ghost" onClick={check} disabled={checking}>
              {checking ? "Checking…" : "Check my score"}
            </button>
            <button type="submit" className="btn-accent" disabled={publishing}>
              {publishing ? "Analyzing & publishing…" : post ? "Save & post again" : "Publish post"}
            </button>
            {post && (
              <Link href={`/journal/${post.slug}`} className="self-center text-sm font-medium text-muted hover:text-ink">
                Cancel
              </Link>
            )}
          </div>
          {post && (
            <p className="text-xs text-muted">Your post is scored again from scratch. Comments and appreciations stay.</p>
          )}
        </section>
      </div>

      <aside
        className="intro-rise lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:self-start lg:overflow-y-auto no-scrollbar"
        style={{ "--d": "300ms" } as React.CSSProperties}
      >
        <ScorePreview
          result={preview?.ok ? preview.result : null}
          reviewNote="This would go to a human reviewer before it appears in the Journal. Adding process evidence helps the review go quickly."
          segmentsLabel="Your post, passage by passage"
        />
      </aside>
    </form>
  );
}
