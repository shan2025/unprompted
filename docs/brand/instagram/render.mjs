// Renders the Instagram posts, story templates and highlight covers in
// docs/brand/instagram/ to PNGs at Instagram's sizes (1080x1440 posts, the 3:4 shape of the profile grid,
// 1080x1920 stories). Captions and the posting plan are in docs/INSTAGRAM.md.
// The "Ideas on making" cards and concept diagrams are in ideas.mjs.
//
//   node docs/brand/instagram/render.mjs
//
// Needs Playwright with Chromium. The fonts are in fonts/ (SIL Open Font
// License, see fonts/OFL.txt), so it doesn't need npm install.
//
// To add a creator spotlight, add an entry to SPOTLIGHTS below with paths to
// their finished piece and process images (ask the creator first), then run it.

import { readFileSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { dirname, join, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { ideaPosts } from "./ideas.mjs";

// require() rather than import, so a global Playwright (NODE_PATH) is found too.
const { chromium } = createRequire(import.meta.url)("playwright");

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..", "..");
const out = join(here, "posts");

// ---------- assets ----------

function dataUrl(file) {
  const type = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" }[extname(file).toLowerCase()];
  return `data:${type};base64,${readFileSync(file).toString("base64")}`;
}

const font = (file) => `data:font/woff2;base64,${readFileSync(join(here, "fonts", file)).toString("base64")}`;
const FONTS = `
@font-face { font-family: Figtree; src: url(${font("figtree-latin-wght-normal.woff2")}) format("woff2"); font-weight: 100 900; }
@font-face { font-family: Caslon; src: url(${font("libre-caslon-text-latin-400-normal.woff2")}) format("woff2"); }
@font-face { font-family: Caslon; font-style: italic; src: url(${font("libre-caslon-text-latin-400-italic.woff2")}) format("woff2"); }`;

// The thumbprint's lines, copied from src/components/Logo.tsx (MARK_PATHS).
const MARK_PATHS = [
  "M8.5 23.5c-1.6-2.2-2.5-4.8-2.5-7.5C6 10.5 10.5 6 16 6c3.3 0 6.2 1.6 8 4",
  "M11.5 25.5c-1.4-2.4-2.2-5.4-2-8.6.3-3.6 3-6.4 6.5-6.4 3.6 0 6.5 2.9 6.5 6.5 0 1.5-.2 3-.6 4.4",
  "M15 26.5c-1.5-3-2-6.2-1.6-9.4.2-1.3 1.3-2.3 2.6-2.3 1.5 0 2.6 1.2 2.6 2.7 0 3-.6 5.8-1.8 8.4",
  "M26 15.5c.2 2.3 0 4.6-.6 6.8",
  "M20.5 26c.4-.9.8-1.9 1.1-2.9",
];
const mark = (size, stroke = 1.8, cls = "") =>
  `<svg class="${cls}" width="${size}" height="${size}" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-linecap="round">${MARK_PATHS.map(
    (d) => `<path d="${d}" stroke-width="${stroke}"/>`,
  ).join("")}</svg>`;

// Brand colours, from src/app/globals.css.
const C = {
  ink: "#111111",
  inkSoft: "#3c3c3c",
  muted: "#767676",
  line: "#e4e4e4",
  field: "#f2f2f2",
  human: "#2f6b3c",
  led: "#24617a",
  assist: "#8a5a0b",
  heavy: "#a12a1e",
  mark: "rgb(226 120 60 / 0.25)",
};

// ---------- page shell ----------

const CSS = `
${FONTS}
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { width: var(--w); height: var(--h); overflow: hidden; }
body { font-family: Figtree, system-ui, sans-serif; -webkit-font-smoothing: antialiased; font-feature-settings: "ss01"; }
.slide { position: relative; width: 100%; height: 100%; padding: 104px 88px 180px; display: flex; flex-direction: column; }
.light { background: #fff; color: ${C.ink}; }
.dark { background: ${C.ink}; color: #fff; }
.main { flex: 1; display: flex; flex-direction: column; justify-content: center; }
.top { justify-content: flex-start; }
.eyebrow { font-size: 24px; font-weight: 600; letter-spacing: .16em; text-transform: uppercase; color: ${C.muted}; }
.dark .eyebrow { color: rgb(255 255 255 / .6); }
h1 { font-weight: 300; font-size: 108px; line-height: 1.03; letter-spacing: -.015em; }
h1.xl { font-size: 128px; }
h1.m { font-size: 88px; }
h2 { font-weight: 300; font-size: 72px; line-height: 1.08; letter-spacing: -.01em; }
.n { font-size: 30px; color: ${C.muted}; font-variant-numeric: tabular-nums; }
.body { font-size: 40px; line-height: 1.42; color: ${C.inkSoft}; max-width: 880px; }
.dark .body { color: rgb(255 255 255 / .78); }
.small { font-size: 30px; line-height: 1.45; color: ${C.muted}; }
.dark .small { color: rgb(255 255 255 / .6); }
.mt1 { margin-top: 24px; } .mt2 { margin-top: 40px; } .mt3 { margin-top: 64px; } .mt4 { margin-top: 96px; }
.foot { position: absolute; left: 88px; right: 88px; bottom: 76px; display: flex; justify-content: space-between; align-items: center;
  font-size: 22px; font-weight: 500; letter-spacing: .16em; text-transform: uppercase; }
.brand { display: inline-flex; align-items: center; gap: 16px; }
.foot .r { color: ${C.muted}; letter-spacing: .1em; }
.dark .foot .r { color: rgb(255 255 255 / .55); }
.rows { border-top: 2px solid ${C.line}; }
.row { display: flex; justify-content: space-between; align-items: center; gap: 24px; padding: 30px 0; border-bottom: 2px solid ${C.line}; font-size: 36px; }
.dark .rows, .dark .row { border-color: rgb(255 255 255 / .16); }
.chip { display: inline-block; border: 2px solid currentColor; padding: 8px 14px 7px; font-size: 20px; font-weight: 600; letter-spacing: .14em; text-transform: uppercase; }
.card { border: 2px solid ${C.line}; padding: 44px 48px; background: #fff; color: ${C.ink}; }
.list { list-style: none; }
.list li { display: flex; gap: 28px; font-size: 40px; line-height: 1.35; padding: 30px 0; border-bottom: 2px solid ${C.line}; }
.list li:first-child { border-top: 2px solid ${C.line}; }
.dark .list li { border-color: rgb(255 255 255 / .16); }
.list .k { flex: none; width: 56px; color: ${C.muted}; font-size: 30px; padding-top: 8px; font-variant-numeric: tabular-nums; }
.dark .list .k { color: rgb(255 255 255 / .5); }
.btn { display: inline-block; background: ${C.ink}; color: #fff; padding: 28px 44px; font-size: 26px; font-weight: 600; letter-spacing: .12em; text-transform: uppercase; }
.dark .btn { background: #fff; color: ${C.ink}; }
.swipe { position: absolute; right: 88px; bottom: 76px; }
`;

function page({ w = 1080, h = 1440, body }) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>:root{--w:${w}px;--h:${h}px}${CSS}</style></head><body>${body}</body></html>`;
}

/** A 3:4 slide with the brand in the corner and an optional "2 / 6" counter. */
function slide({ theme = "light", inner, n, total, right, mainClass = "" }) {
  const r = right ?? (n && total ? `${n} / ${total}` : "unprompters.com");
  return page({
    body: `<div class="slide ${theme}"><div class="main ${mainClass}">${inner}</div>
      <div class="foot"><span class="brand">${mark(40)}Unprompters</span><span class="r">${r}${
        n && total && n < total ? " &nbsp;→" : ""
      }</span></div></div>`,
  });
}

/** A carousel: each slide gets its counter. */
function carousel(name, slides) {
  return slides.map((s, i) => ({ name: `${name}-${i + 1}`, html: slide({ ...s, n: i + 1, total: slides.length }) }));
}

// ---------- the launch posts ----------

const stageRows = [
  ["Idea &amp; concept", "No AI", C.human],
  ["Making it", "No AI", C.human],
  ["Editing &amp; polish", "Light help", C.ink],
  ["Supporting assets", "No AI", C.human],
];

const tiers = [
  ["Human-made", "0–5%", C.human, "rgb(47 107 60 / .22)", 5],
  ["Human-led", "6–20%", C.led, "rgb(36 97 122 / .22)", 15],
  ["AI-assisted", "21–50%", C.assist, "rgb(138 90 11 / .22)", 30],
  ["AI-heavy", "Over 50%", C.heavy, "rgb(161 42 30 / .22)", 50],
];

const posts = [
  // 01: the introduction. The first thing anyone sees on the grid.
  {
    name: "01-intro",
    html: slide({
      theme: "dark",
      inner: `${mark(200, 1.6)}
        <p class="eyebrow mt4">A place for human work</p>
        <h1 class="xl mt2">Work made<br>by people.<br><span style="color:rgb(255 255 255 / .55)">See how it<br>was made.</span></h1>`,
    }),
  },

  // 02: how it works.
  ...carousel("02-how-it-works", [
    {
      inner: `<p class="eyebrow">How it works</p>
        <h1 class="xl mt2">How much AI is in this?</h1>
        <p class="body mt3">Every piece on Unprompters answers that question, and shows its reasoning. Here's how.</p>`,
    },
    {
      inner: `<p class="n">01</p><h2 class="mt1">The creator says where AI was used.</h2>
        <div class="card mt3"><p class="eyebrow" style="font-size:20px">Where AI was used</p>
        <div class="rows mt1">${stageRows
          .map(([l, v, c]) => `<div class="row"><span>${l}</span><span style="color:${c};font-weight:500">${v}</span></div>`)
          .join("")}</div></div>
        <p class="small mt2">Their answer is the floor. The score never shows less AI than the creator admits to.</p>`,
    },
    {
      inner: `<p class="n">02</p><h2 class="mt1">We scan the work.</h2>
        <p class="body mt2">Text is checked for machine patterns, images for generator tags in their metadata.</p>
        <div class="mt3" style="display:flex;gap:24px">
          <div class="card" style="flex:1"><p style="font-size:64px;font-weight:300;color:${C.heavy}">↑</p><p style="font-size:34px;margin-top:12px">A scan can <b style="font-weight:600">raise</b> the score.</p></div>
          <div class="card" style="flex:1"><p style="font-size:64px;font-weight:300;color:${C.muted}">✕</p><p style="font-size:34px;margin-top:12px">It can never <b style="font-weight:600">lower</b> it.</p></div>
        </div>`,
    },
    {
      inner: `<p class="n">03</p><h2 class="mt1">The process sits next to the piece.</h2>
        <p class="body mt2">Sketches, drafts, time-lapses, raw footage, version history. Anyone can open them and see how it was made.</p>
        <div class="mt3" style="display:grid;grid-template-columns:repeat(3,1fr);gap:20px">
          ${["Sketch", "Draft", "Finished"]
            .map(
              (l, i) =>
                `<div style="aspect-ratio:1;border:2px solid ${C.line};background:${i === 2 ? C.ink : C.field};display:flex;align-items:flex-end;padding:20px;font-size:22px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:${i === 2 ? "#fff" : C.muted}">${l}</div>`,
            )
            .join("")}
        </div>`,
    },
    {
      inner: `<p class="n">04</p><h2 class="mt1">A person settles disagreements.</h2>
        <p class="body mt2">If a scan disagrees with what the creator said, the work waits for a human reviewer before it goes live.</p>
        <p class="body mt2">Detectors get things wrong. So a scan alone is never a verdict.</p>`,
    },
    {
      theme: "dark",
      inner: `${mark(140, 1.6)}<h1 class="mt3">Explore the work.</h1>
        <p class="body mt2">Art, writing, film, photography, crafts, music and code, each with its making-of attached.</p>
        <p class="mt3"><span class="btn">Link in bio</span></p>`,
    },
  ]),

  // 03: the stance.
  {
    name: "03-honest-about-ai",
    html: slide({
      inner: `<h1 class="xl">Not anti-AI.<br><span style="color:${C.muted}">Honest<br>about AI.</span></h1>
        <p class="body mt3">AI use is a spectrum. Every piece here says where it sits on it, and why.</p>`,
    }),
  },

  // 04: reading the score.
  {
    name: "04-reading-the-score",
    html: slide({
      inner: `<p class="eyebrow">Reading the score</p>
        <h1 class="m mt2">One number, with its reasons.</h1>
        <div class="mt3" style="display:flex;height:28px">${tiers
          .map(([, , , soft, w]) => `<div style="flex:${w};background:${soft};border-right:4px solid #fff"></div>`)
          .join("")}</div>
        <div style="position:relative;height:30px;font-size:22px;color:${C.muted};margin-top:12px">${[
          ["0", 0, "0"],
          ["5", 5, "-50%"],
          ["20", 20, "-50%"],
          ["50", 50, "-50%"],
          ["100%", 100, "-100%"],
        ]
          .map(([t, x, shift]) => `<span style="position:absolute;left:${x}%;transform:translateX(${shift})">${t}</span>`)
          .join("")}</div>
        <div class="rows mt2">${tiers
          .map(
            ([label, range, c]) =>
              `<div class="row"><span class="chip" style="color:${c}">${label}</span><span style="font-weight:300;font-size:44px">${range}</span></div>`,
          )
          .join("")}</div>
        <p class="small mt2">An estimate, not a certificate. New work must disclose 50% AI or less.</p>`,
    }),
  },

  // 05: the merch artwork, as a post.
  {
    name: "05-ai-slop-no-thanks",
    html: slide({
      theme: "dark",
      inner: `<img src="${dataUrl(join(root, "merch-artwork/AI-Slop-No-Thanks.png"))}" style="width:100%;max-height:1000px;object-fit:contain">`,
    }),
  },

  // 06: the founding creators call.
  ...carousel("06-founding-creators", [
    {
      theme: "dark",
      inner: `<p class="eyebrow">Now inviting</p>
        <h1 class="xl mt2">Wanted: 100 founding Unprompters.</h1>
        <p class="body mt3">For people who make things themselves. Art, writing, film, photos, crafts, music, code.</p>`,
    },
    {
      inner: `<p class="eyebrow">What founding creators get</p>
        <ul class="list mt3">
          <li><span class="k">01</span><span>A page for every piece, with your sketches, drafts or footage next to it</span></li>
          <li><span class="k">02</span><span>Free to post. You never have to sell anything</span></li>
          <li><span class="k">03</span><span>A Founding Unprompter badge on your profile</span></li>
          <li><span class="k">04</span><span>Your work featured on the home page</span></li>
        </ul>`,
    },
    {
      inner: `<p class="eyebrow">If you do want to sell</p>
        <h2 class="mt2">Buyers pay you directly. We take nothing.</h2>
        <p class="body mt3">Add your own payment link: UPI, Razorpay, PayPal and others. You arrange delivery with the buyer.</p>
        <p class="body mt2">And anyone can ask whether you'd sell a piece, even one with no price on it.</p>`,
    },
    {
      inner: `<p class="eyebrow">Your work stays yours</p>
        <h2 class="mt2">We don't train AI on what you post.</h2>
        <p class="body mt3">We don't sell it to anyone who does, and we tell AI training crawlers to stay away.</p>
        <p class="small mt2">That last part is a request the big AI companies say they honour. It isn't a lock against every scraper, and we won't pretend it is.</p>`,
    },
    {
      theme: "dark",
      inner: `${mark(140, 1.6)}<h1 class="mt3">Want in?</h1>
        <p class="body mt2">Send us a DM that says <b style="color:#fff;font-weight:600">FOUNDING</b>. We'll help you set up your first post.</p>
        <p class="mt3"><span class="btn">unprompters.com/start</span></p>`,
    },
  ]),

  // 07: the free writing check.
  ...carousel("07-writing-check", [
    {
      inner: `<p class="eyebrow">Free tool</p>
        <h1 class="xl mt2">Wrote it yourself and it still got flagged as AI?</h1>`,
    },
    {
      inner: `<h2>Detectors react to style, not to who wrote it.</h2>
        <p class="body mt3">Careful, formal writing gets flagged a lot. A score can't tell anyone who wrote something.</p>`,
    },
    {
      inner: `<h2>See which passages stand out, and why.</h2>
        <div class="card mt3" style="font-size:34px;line-height:1.55">
          <p>I rewrote the opening four times. <span style="background:${C.mark}">In today's fast-paced world, it is important to note that</span> my grandmother never owned a phone.</p>
          <div class="rows mt2" style="font-size:28px">
            <div class="row" style="padding:22px 0"><span class="eyebrow" style="font-size:20px">Why it stands out</span><span></span></div>
            <div class="row" style="padding:22px 0"><span>Stock phrase</span><span style="color:${C.muted}">"fast-paced world"</span></div>
            <div class="row" style="padding:22px 0"><span>Stock phrase</span><span style="color:${C.muted}">"it is important to note"</span></div>
          </div>
        </div>`,
    },
    {
      theme: "dark",
      inner: `<h2>Free. No sign-up. Nothing you paste is uploaded.</h2>
        <p class="body mt3">It runs in your browser and gives no verdict. It isn't Turnitin, and a low score doesn't mean you'll "pass".</p>
        <p class="mt3"><span class="btn">unprompters.com/ai-writing-check</span></p>`,
    },
  ]),

  // 08: mend, don't replace.
  {
    name: "08-mend-dont-replace",
    html: slide({
      inner: `<p class="eyebrow">Mend, don't replace</p>
        <h1 class="xl mt2">Fix it before you throw it out.</h1>
        <p class="body mt3">Patched jeans, a sharpened knife, a bike kept running for years. A repair is human work too. Share the before, the after and how you did it.</p>`,
    }),
  },

  // 09: keep your process.
  ...carousel("09-keep-your-process", [
    {
      theme: "dark",
      inner: `<p class="eyebrow">Accused of using AI?</p>
        <h1 class="mt2">Made it yourself?<br>Keep the process.</h1>
        <p class="body mt3">What to save, for every kind of work.</p>`,
    },
    {
      inner: `<p class="eyebrow">Artists &amp; illustrators</p>
        <h2 class="mt2">The sketch, the layers, a few screenshots along the way.</h2>
        <p class="body mt3">If your app records a time-lapse, switch it on before you start.</p>`,
    },
    {
      inner: `<p class="eyebrow">Writers &amp; poets</p>
        <h2 class="mt2">Every draft. And your version history.</h2>
        <p class="body mt3">Google Docs and Word keep a record of the writing as it happened. Notes and outlines count too.</p>`,
    },
    {
      inner: `<p class="eyebrow">Photographers &amp; filmmakers</p>
        <h2 class="mt2">The raw frame, the contact sheet, the edit timeline.</h2>
        <p class="body mt3">A screenshot of the edit says more than any caption.</p>`,
    },
    {
      inner: `<p class="eyebrow">Makers &amp; coders</p>
        <h2 class="mt2">Three photos while you work: the start, the middle, the end.</h2>
        <p class="body mt3">For code, your commit history already tells the story.</p>`,
    },
    {
      theme: "dark",
      inner: `${mark(140, 1.6)}<h2 class="mt3">A detector can't settle who made something. Your process shows how you made it.</h2>
        <p class="body mt3">Post it next to the finished piece on Unprompters.</p>
        <p class="mt3"><span class="btn">Link in bio</span></p>`,
    },
  ]),
];

// ---------- creator spotlights ----------

// Add one entry per creator who has said yes. Paths are relative to this
// folder. With no image, the slide shows a grey placeholder (the template).
const SPOTLIGHTS = [
  {
    slug: "template",
    handle: "handle",
    craft: "Illustration",
    title: "Title of the piece",
    tier: "Human-made",
    aiUsed: "None",
    image: null,
    process: [
      { image: null, label: "The first sketch" },
      { image: null, label: "Halfway" },
    ],
  },
];

function tierColour(name) {
  return (tiers.find(([l]) => l === name) ?? tiers[0])[2];
}

function picture(image, label) {
  return image
    ? `<img src="${dataUrl(join(here, image))}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">`
    : `<div style="position:absolute;inset:0;background:${C.field};display:flex;align-items:center;justify-content:center;font-size:28px;letter-spacing:.14em;text-transform:uppercase;color:${C.muted}">${label}</div>`;
}

function spotlightSlides(s) {
  const total = 1 + s.process.length + 1;
  const cover = page({
    body: `<div class="light" style="position:relative;width:100%;height:100%">
      <div style="position:absolute;left:0;right:0;top:0;height:1090px;overflow:hidden">${picture(s.image, "Their finished piece")}</div>
      <div style="position:absolute;left:72px;right:72px;top:1126px">
        <p class="eyebrow" style="font-size:20px">Made by a person · ${s.craft}</p>
        <div style="display:flex;justify-content:space-between;align-items:baseline;margin-top:12px;gap:24px">
          <p style="font-size:56px;font-weight:300;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">@${s.handle}</p>
          <span class="chip" style="color:${tierColour(s.tier)};flex:none">${s.tier}</span>
        </div>
      </div>
      <div class="foot" style="left:72px;right:72px;bottom:56px"><span class="brand">${mark(36)}Unprompters</span><span class="r">1 / ${total} &nbsp;→</span></div>
    </div>`,
  });
  const steps = s.process.map((p, i) =>
    page({
      body: `<div class="dark" style="position:relative;width:100%;height:100%">${picture(p.image, "Process image")}
        <div style="position:absolute;left:0;right:0;bottom:0;height:420px;background:linear-gradient(transparent, rgb(0 0 0 / .78))"></div>
        <div style="position:absolute;left:72px;right:72px;bottom:150px"><p class="eyebrow">How it was made</p><p style="font-size:64px;font-weight:300;margin-top:16px">${p.label}</p></div>
        <div class="foot" style="left:72px;right:72px;bottom:56px"><span class="brand">${mark(36)}Unprompters</span><span class="r">${i + 2} / ${total} &nbsp;→</span></div>
      </div>`,
    }),
  );
  const end = slide({
    n: total,
    total,
    inner: `<p class="eyebrow">${s.craft}</p><h1 class="m mt2">${s.title}</h1>
      <div class="rows mt3">
        <div class="row"><span>Made by</span><span>@${s.handle}</span></div>
        <div class="row"><span>AI used</span><span>${s.aiUsed}</span></div>
        <div class="row"><span>Score</span><span class="chip" style="color:${tierColour(s.tier)}">${s.tier}</span></div>
      </div>
      <p class="body mt3">The full process is on Unprompters. Link in bio.</p>`,
  });
  return [cover, ...steps, end].map((html, i) => ({ name: `spotlight-${s.slug}-${i + 1}`, html }));
}

// ---------- stories and highlight covers (1080x1920) ----------

const story = (inner, theme = "dark") =>
  page({
    w: 1080,
    h: 1920,
    body: `<div class="slide ${theme}" style="padding:260px 88px 340px"><div class="main">${inner}</div>
      <div class="foot" style="bottom:260px"><span class="brand">${mark(40)}Unprompters</span><span class="r">unprompters.com</span></div></div>`,
  });

const stories = [
  {
    name: "story-weekly-theme",
    html: story(`<p class="eyebrow">This week's theme</p>
      <h1 class="xl mt2">First drafts.</h1>
      <p class="body mt3">Share one piece with its first draft, sketch or first attempt. Tag us, and we'll feature three on Friday.</p>
      <p class="small mt4">Swap the theme each Monday: the mistake that became the piece · before and after · tools on my desk · one hour of work · something unfinished</p>`),
  },
  {
    name: "story-new-post",
    html: story(
      `<p class="eyebrow">New on Unprompters</p>
      <div class="mt3" style="height:820px;border:2px dashed ${C.line};display:flex;align-items:center;justify-content:center;font-size:28px;letter-spacing:.14em;text-transform:uppercase;color:${C.muted};text-align:center;line-height:1.6">Share the creator's post<br>or a screenshot here</div>
      <p class="body mt3">Tap the link to see how it was made.</p>`,
      "light",
    ),
  },
];

// Instagram crops highlight covers to a circle in the middle; keep everything inside 600px.
const highlight = (name, glyph) => ({
  name: `highlight-${name}`,
  html: page({
    w: 1080,
    h: 1920,
    body: `<div class="dark" style="width:100%;height:100%;display:flex;align-items:center;justify-content:center">${glyph}</div>`,
  }),
});
const word = (t) => `<span style="font-size:140px;font-weight:300;letter-spacing:-.01em">${t}</span>`;
const highlights = [
  highlight("start", mark(360, 1.6)),
  highlight("how", word("How")),
  highlight("founding", word("100")),
  highlight("check", word("Check")),
  highlight("mend", word("Mend")),
  highlight("faq", word("FAQ")),
];

// ---------- render ----------

const all = [...posts, ...ideaPosts({ page, mark }), ...SPOTLIGHTS.flatMap(spotlightSlides), ...stories, ...highlights];

mkdirSync(out, { recursive: true });
for (const f of readdirSync(out)) if (f.endsWith(".png")) rmSync(join(out, f));

const browser = await chromium.launch();
const pg = await browser.newPage({ deviceScaleFactor: 1 });
for (const { name, html } of all) {
  const h = name.startsWith("story") || name.startsWith("highlight") ? 1920 : 1440;
  await pg.setViewportSize({ width: 1080, height: h });
  await pg.setContent(html, { waitUntil: "load" });
  await pg.evaluate(() => document.fonts.ready);
  await pg.screenshot({ path: join(out, `${name}.png`) });
}
await browser.close();
console.log(`Rendered ${all.length} images to ${out}`);
