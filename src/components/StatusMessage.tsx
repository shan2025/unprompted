import type { CSSProperties, ReactNode } from "react";
import { StatusMark, type StatusMarkKind } from "@/components/StatusMark";

// The one layout every "this didn't work" page shares (404, 403, crashes): the
// thumbprint in some sorry state, a plain label for what happened, a joke, and
// what to do next. The label and the text carry the meaning; the joke is extra.
export function StatusMessage({
  mark,
  eyebrow,
  title,
  children,
  actions,
  footnote,
}: {
  mark: StatusMarkKind;
  eyebrow: string;
  title: string;
  children: ReactNode;
  actions: ReactNode;
  footnote?: ReactNode;
}) {
  const step = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;
  return (
    <div className="mx-auto grid max-w-4xl items-center gap-10 px-4 py-16 sm:grid-cols-[auto_1fr] sm:gap-16 sm:px-6 sm:py-28">
      <StatusMark kind={mark} />
      <div>
        <p className="eyebrow intro-rise">{eyebrow}</p>
        <h1 className="intro-rise mt-3 text-[32px] font-light sm:text-6xl" style={step(80)}>
          {title}
        </h1>
        <p className="intro-rise mt-5 max-w-md text-lg leading-relaxed text-ink-soft" style={step(160)}>
          {children}
        </p>
        <div className="intro-rise mt-9 flex flex-wrap gap-3" style={step(240)}>
          {actions}
        </div>
        {footnote && (
          <p className="intro-rise mt-8 text-xs text-muted" style={step(320)}>
            {footnote}
          </p>
        )}
      </div>
    </div>
  );
}
