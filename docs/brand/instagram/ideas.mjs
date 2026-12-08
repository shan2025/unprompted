// Two post formats for docs/brand/instagram/render.mjs:
//
// 1. Idea cards: a framed, numbered card in a deep version of one of the
//    site's score colours, drawn in cream, with a left-aligned serif title and a black pictogram standing
//    on a ground line. Each opens a 4-slide carousel.
// 2. Concept diagrams: a framed sheet of graph paper with a light title, a
//    question in serif italic, a stick-figure diagram in a white panel, and a
//    short explanation with its source.
//
// The pictograms are drawn here in SVG, so there are no image files to keep.
// Every fact and quote names its source; look each one up before it goes
// out. Captions are in docs/INSTAGRAM.md.

const INK = "#111111";
const GOLD = "#c49a2c";
const GREY = "#6b6b6b";
// Deep versions of the site's score colours (src/app/globals.css), with the
// drawings and text in cream. The diagrams stay black on graph paper.
const BG = {
  green: "#2f5e3a", // --human
  blue: "#22566b", // --led
  amber: "#7a5410", // --assist
  red: "#8f2a1f", // --heavy
  stone: "#2b2a27",
  paper: "#f6f5f0",
};
const CREAM = "#f6f1e7";

// ---------- pictogram parts (viewBox 0 0 240 200) ----------

const limb = (pts, w = 16, c = INK) =>
  `<polyline points="${pts.map((p) => p.join(",")).join(" ")}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const head = (x, y, r = 15) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${INK}"/>`;
const rect = (x, y, w, h, extra = "") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${INK}" ${extra}/>`;
const svg = (body, vb = "0 0 240 200") => `<svg viewBox="${vb}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:100%">${body}</svg>`;

const PICTOGRAMS = {
  // A mason carving a column.
  ruskin: (bg) =>
    svg(`
    ${head(78, 40)}
    ${limb([[78, 64], [78, 122]], 32)}
    ${limb([[71, 128], [66, 192]])}${limb([[85, 128], [94, 192]])}
    ${limb([[86, 74], [110, 58], [116, 34]], 14)}
    ${limb([[116, 34], [110, 16]], 6)}
    ${rect(94, 2, 30, 18, 'rx="3" transform="rotate(-20 109 11)"')}
    ${limb([[86, 86], [112, 100], [132, 98]], 14)}
    ${limb([[132, 98], [158, 94]], 6)}
    ${rect(150, 58, 84, 16, 'rx="2"')}
    ${rect(160, 74, 64, 114)}
    ${rect(146, 186, 92, 10, 'rx="2"')}
    ${[176, 192, 208].map((x) => `<line x1="${x}" y1="${x === 176 ? 112 : 86}" x2="${x}" y2="176" stroke="${bg}" stroke-width="5" stroke-linecap="round"/>`).join("")}
    ${rect(150, 104, 7, 7, 'transform="rotate(20 153 107)"')}${rect(140, 116, 6, 6, 'transform="rotate(-15 143 119)"')}${rect(152, 126, 5, 5)}`),

  // A bowl mended with gold.
  kintsugi: () =>
    svg(`
    <path d="M28 82 H212 C212 148 172 184 120 184 C68 184 28 148 28 82Z" fill="${INK}"/>
    ${rect(26, 74, 188, 12, 'rx="6"')}
    ${rect(88, 180, 64, 12, 'rx="3"')}
    ${limb([[92, 84], [102, 106], [94, 128], [110, 150], [104, 178]], 5, GOLD)}
    ${limb([[102, 106], [128, 116], [138, 104]], 5, GOLD)}
    ${limb([[162, 84], [150, 112], [166, 134], [156, 162]], 5, GOLD)}`),

  // A person in front of an original, with a pile of copies.
  benjamin: (bg) =>
    svg(`
    ${head(48, 52)}
    ${limb([[48, 76], [48, 132]], 30)}
    ${limb([[42, 138], [38, 194]])}${limb([[54, 138], [58, 194]])}
    ${limb([[40, 88], [32, 134]], 13)}
    ${limb([[58, 86], [80, 72], [96, 60]], 13)}
    <rect x="104" y="10" width="122" height="92" fill="${bg}" stroke="${INK}" stroke-width="10"/>
    <polygon points="112,96 142,58 162,80 178,64 218,96" fill="${INK}"/>
    <circle cx="198" cy="34" r="8" fill="${INK}"/>
    ${[
      [158, 128],
      [146, 140],
      [134, 152],
    ]
      .map(
        ([x, y]) =>
          `<rect x="${x}" y="${y}" width="74" height="42" fill="${bg}" stroke="${INK}" stroke-width="6"/><polygon points="${x + 6},${y + 38} ${x + 24},${y + 16} ${x + 36},${y + 28} ${x + 46},${y + 20} ${x + 68},${y + 38}" fill="${INK}"/>`,
      )
      .join("")}`),

  // A potter at the wheel.
  sennett: () =>
    svg(`
    ${rect(18, 128, 54, 10, 'rx="3"')}
    ${limb([[28, 138], [24, 194]], 8)}${limb([[62, 138], [66, 194]], 8)}
    ${head(66, 38)}
    ${limb([[50, 120], [60, 64]], 32)}
    ${limb([[52, 122], [100, 128]], 17)}${limb([[100, 128], [104, 192]], 16)}
    ${limb([[62, 76], [96, 94], [126, 96]], 14)}
    ${rect(112, 112, 94, 10, 'rx="5"')}
    ${rect(151, 122, 16, 64)}
    ${rect(124, 184, 70, 10, 'rx="3"')}
    <path d="M134 112 C126 94 138 84 146 76 L172 76 C180 84 192 94 184 112 Z" fill="${INK}"/>
    ${rect(142, 68, 34, 9, 'rx="3"')}`),

  // A well-made chair and a vase of flowers.
  morris: () =>
    svg(`
    ${limb([[32, 24], [32, 192]], 11)}${limb([[100, 24], [100, 192]], 11)}
    ${rect(32, 40, 68, 9)}${rect(32, 62, 68, 9)}${rect(32, 84, 68, 9)}
    ${rect(20, 116, 92, 15, 'rx="3"')}
    ${limb([[168, 122], [160, 58]], 5)}${limb([[168, 122], [186, 48]], 5)}${limb([[168, 122], [144, 78]], 5)}
    <circle cx="160" cy="52" r="13" fill="${INK}"/><circle cx="188" cy="42" r="13" fill="${INK}"/><circle cx="141" cy="72" r="11" fill="${INK}"/>
    <ellipse cx="180" cy="92" rx="13" ry="6" transform="rotate(-30 180 92)" fill="${INK}"/>
    <path d="M150 192 C134 166 138 136 158 124 L178 124 C198 136 202 166 186 192 Z" fill="${INK}"/>
    ${rect(152, 116, 32, 10, 'rx="3"')}`),
  // Slumped on a sofa with a phone: the easy path.
  kahneman: () =>
    svg(`
    ${rect(24, 136, 196, 30, 'rx="8"')}
    ${rect(24, 84, 30, 82, 'rx="10"')}
    ${rect(196, 112, 30, 54, 'rx="10"')}
    ${rect(36, 166, 10, 22, 'rx="2"')}${rect(200, 166, 10, 22, 'rx="2"')}
    ${head(80, 74)}
    ${limb([[76, 128], [86, 94]], 30)}
    ${limb([[88, 132], [140, 126]], 17)}${limb([[140, 126], [196, 110]], 16)}
    ${limb([[92, 104], [116, 116], [124, 98]], 13)}
    ${rect(116, 72, 16, 26, 'rx="3" transform="rotate(14 124 85)"')}
    ${limb([[146, 76], [162, 66]], 4)}${limb([[146, 90], [166, 88]], 4)}`),

  // Writing at a desk under a lamp: thinking first.
  thinkfirst: () =>
    svg(`
    ${rect(36, 124, 50, 10, 'rx="3"')}${limb([[44, 134], [42, 192]], 8)}${limb([[78, 134], [80, 192]], 8)}
    ${head(74, 40)}
    ${limb([[62, 120], [72, 62]], 30)}
    ${limb([[64, 124], [110, 128]], 17)}${limb([[110, 128], [112, 192]], 16)}
    ${limb([[76, 76], [110, 98], [138, 102]], 13)}
    ${limb([[138, 102], [150, 88]], 5)}
    ${rect(112, 108, 120, 10, 'rx="2"')}
    ${rect(122, 118, 9, 76)}${rect(214, 118, 9, 76)}
    ${rect(128, 102, 54, 6)}
    ${rect(190, 102, 28, 6, 'rx="2"')}
    ${limb([[204, 102], [192, 66], [212, 44]], 6)}
    <polygon points="204,40 232,30 236,58" fill="${INK}"/>
    ${limb([[226, 66], [232, 76]], 4)}${limb([[214, 70], [214, 82]], 4)}`),
};

// ---------- the cards and their carousels ----------

const CARDS = [
  {
    slug: "ruskin",
    bg: BG.green,
    who: "John Ruskin · 1853",
    title: "Why Flaws<br>Are Human",
    slides: [
      {
        kicker: "Ruskin · 1853",
        text: "In <i>The Stones of Venice</i>, the critic John Ruskin looked at the carvings on Gothic cathedrals and loved them for their flaws.",
        more: "Every uneven leaf showed that a person had made it, and had been free to think while they worked.",
      },
      {
        quote: "Imperfection is in some sort essential to all that we know of life.",
        source: "John Ruskin, <i>The Nature of Gothic</i>",
      },
      {
        kicker: "Today",
        text: "A machine can carve a perfect leaf in seconds. The wobble is still the part that tells you someone was there.",
      },
    ],
  },
  {
    slug: "kintsugi",
    bg: BG.stone,
    who: "Kintsugi · Japan",
    title: "Mended,<br>Not Hidden",
    slides: [
      {
        kicker: "Japan",
        text: "Kintsugi means “golden joinery”. Broken pottery is mended with lacquer dusted with gold, so the cracks shine instead of hiding.",
      },
      {
        statement: "A thing isn’t ruined by breaking. Its history is worth showing.",
      },
      {
        kicker: "Today",
        text: "A repair is human work too. Share yours on Unprompters: the before, the after, and how you did it.",
      },
    ],
  },
  {
    slug: "benjamin",
    bg: BG.blue,
    who: "Walter Benjamin · 1935",
    title: "The Aura of<br>the Original",
    slides: [
      {
        kicker: "Benjamin · 1935",
        text: "The critic Walter Benjamin asked what happens to art once photography and film can copy it endlessly.",
        more: "His answer: the copy loses the original’s “aura”, its one-of-a-kind presence in a time and a place.",
      },
      {
        quote: "Even the most perfect reproduction of a work of art is lacking in one element: its presence in time and space.",
        source: "Walter Benjamin, <i>The Work of Art in the Age of Mechanical Reproduction</i>",
      },
      {
        kicker: "Today",
        text: "Now images aren’t just copied, they’re generated without end. Knowing who made something, and how, is part of what makes it feel real.",
      },
    ],
  },
  {
    slug: "sennett",
    bg: BG.red,
    who: "Richard Sennett · 2008",
    title: "Making Is<br>Thinking",
    slides: [
      {
        kicker: "Sennett · 2008",
        text: "In <i>The Craftsman</i>, the sociologist Richard Sennett argues that making is thinking: the hand and the head learn together.",
      },
      {
        statement: "Skill grows slowly, from doing the same thing many times and noticing what goes wrong.",
      },
      {
        kicker: "Today",
        text: "The sketches, drafts and failed attempts aren’t waste. They’re the thinking. That’s why we put them next to the finished piece.",
      },
    ],
  },
  {
    slug: "morris",
    bg: BG.amber,
    who: "William Morris · 1880",
    title: "Useful or<br>Beautiful",
    slides: [
      {
        kicker: "Morris · 1880",
        text: "The designer William Morris spent his life arguing against cheap, badly made things. Everyday objects, he said, deserve to be made well.",
      },
      {
        quote: "Have nothing in your houses that you do not know to be useful, or believe to be beautiful.",
        source: "William Morris, <i>The Beauty of Life</i>, 1880",
      },
      {
        kicker: "Today",
        text: "Buy fewer things, made by people. On Unprompters you can see how a piece was made, and ask the person who made it.",
      },
    ],
  },
];

const CARD_CSS = `
.icard { position: relative; width: 1080px; height: 1350px; color: ${CREAM}; text-align: left; }
.frame { position: absolute; inset: 44px; border: 2px solid currentColor; opacity: .85; }
.ctop { position: absolute; left: 92px; right: 92px; top: 92px; display: flex; justify-content: space-between;
  font-size: 22px; font-weight: 600; letter-spacing: .16em; text-transform: uppercase; }
.serif { font-family: Caslon, Georgia, serif; font-weight: 400; }
.ctitle { position: absolute; left: 92px; right: 92px; top: 176px; font-size: 116px; line-height: 1.02; letter-spacing: -.015em; }
.cwho { position: absolute; left: 92px; top: 440px; font-size: 32px; font-weight: 500; }
.pic { position: absolute; }
.ground { position: absolute; left: 92px; right: 92px; bottom: 150px; border-top: 3px solid currentColor; }
.cfoot { position: absolute; left: 92px; right: 92px; bottom: 82px; display: flex; justify-content: space-between; align-items: center;
  font-size: 20px; font-weight: 600; letter-spacing: .16em; text-transform: uppercase; }
.cfoot .b { display: inline-flex; align-items: center; gap: 14px; }
.inner { position: absolute; left: 92px; right: 92px; top: 170px; }
.kicker { font-weight: 600; font-size: 24px; letter-spacing: .16em; text-transform: uppercase; opacity: .7; }
.text { font-size: 58px; line-height: 1.26; margin-top: 36px; letter-spacing: -.005em; }
.text.more { font-size: 44px; line-height: 1.32; margin-top: 36px; opacity: .78; }
.q { font-size: 220px; line-height: .7; height: 110px; }
.quote { font-style: italic; font-size: 64px; line-height: 1.24; }
.src { margin-top: 44px; font-size: 24px; line-height: 1.5; font-weight: 600; letter-spacing: .1em; text-transform: uppercase; }
.src i { font-family: Caslon, Georgia, serif; font-weight: 400; letter-spacing: 0; text-transform: none; font-size: 30px; }
`;

// Numbered like a catalogue: cards first, then diagrams.
const number = (i) => `No. ${String(i).padStart(2, "0")}`;

function cardSlides(card, no, { page, mark }) {
  const total = 1 + card.slides.length;
  // Drawn in ink, shown in cream on the deep background.
  const pic = PICTOGRAMS[card.slug](card.bg).replaceAll(INK, CREAM);
  const frame = (n) => `<div class="frame"></div>
    <div class="ctop"><span>Ideas on making</span><span>${number(no)}</span></div>
    <div class="ground"></div>
    <div class="cfoot"><span class="b">${mark(30)}Unprompters</span><span>${n} / ${total}${n < total ? " →" : ""}</span></div>`;

  // The pictogram stands on the ground line, bottom right.
  const cover = `<div class="icard" style="background:${card.bg}">${frame(1)}
    <div class="ctitle serif">${card.title}</div>
    <div class="cwho">${card.who}</div>
    <div class="pic" style="right:110px;bottom:153px;width:620px;height:517px">${pic}</div></div>`;

  const inner = card.slides.map((s, i) => {
    let body;
    if (s.quote) body = `<div class="q serif">“</div><p class="quote serif">${s.quote}</p><p class="src">${s.source}</p>`;
    else if (s.statement) body = `<p class="kicker">The idea</p><p class="quote serif" style="margin-top:40px">${s.statement}</p>`;
    else
      body = `<p class="kicker">${s.kicker}</p><p class="text serif">${s.text}</p>${s.more ? `<p class="text more serif">${s.more}</p>` : ""}${
        s.kicker === "Today" ? `<p class="kicker" style="margin-top:56px">unprompters.com</p>` : ""
      }`;
    return `<div class="icard" style="background:${card.bg}">${frame(i + 2)}
      <div class="inner">${body}</div>
      <div class="pic" style="right:110px;bottom:153px;width:240px;height:200px">${pic}</div></div>`;
  });

  return [cover, ...inner].map((html, i) => ({
    name: `ideas-${card.slug}-${i + 1}`,
    html: page({ body: `<style>${CARD_CSS}</style>${html}` }),
  }));
}

// ---------- concept diagrams (viewBox 0 0 900 480) ----------

// A small standing figure, feet on the ground line at y = g.
const fig = (x, g, s = 1) => `
  <circle cx="${x}" cy="${g - 82 * s}" r="${12 * s}" fill="${INK}"/>
  <rect x="${x - 12 * s}" y="${g - 66 * s}" width="${24 * s}" height="${40 * s}" rx="${9 * s}" fill="${INK}"/>
  <rect x="${x - 10 * s}" y="${g - 34 * s}" width="${8 * s}" height="${34 * s}" rx="${3 * s}" fill="${INK}"/>
  <rect x="${x + 2 * s}" y="${g - 34 * s}" width="${8 * s}" height="${34 * s}" rx="${3 * s}" fill="${INK}"/>`;
const label = (x, y, lines, anchor = "middle", size = 15) =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="Figtree" font-weight="700" font-size="${size}" letter-spacing=".6" fill="${INK}">${lines
    .map((l, i) => `<tspan x="${x}" dy="${i ? size * 1.35 : 0}">${l}</tspan>`)
    .join("")}</text>`;
const ARROW_DEFS = `<defs><marker id="ah" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10" fill="none" stroke="${INK}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></marker></defs>`;
const arrow = (d, both = false) =>
  `<path d="${d}" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round" marker-end="url(#ah)" ${both ? 'marker-start="url(#ah)"' : ""}/>`;
const bubbles = (x, y, s = 1, fill = "none") =>
  [
    [0, 0, 5],
    [12, -14, 8],
    [32, -32, 15 * s],
  ]
    .map(([dx, dy, r]) => `<circle cx="${x + dx}" cy="${y + dy}" r="${r}" fill="${fill}" stroke="${INK}" stroke-width="2.4"/>`)
    .join("");
const heart = (x, y, s = 1) =>
  `<path transform="translate(${x} ${y}) scale(${s})" d="M0 6 C-4 -2 -16 -2 -16 8 C-16 16 -6 22 0 28 C6 22 16 16 16 8 C16 -2 4 -2 0 6Z" fill="${INK}"/>`;
const poem = (x, y, w, h) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff" stroke="${INK}" stroke-width="3"/>` +
  [0.72, 0.55, 0.66, 0.4, 0.6]
    .map((f, i) => `<line x1="${x + 24}" x2="${x + 24 + (w - 48) * f}" y1="${y + 34 + i * 24}" y2="${y + 34 + i * 24}" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`)
    .join("");

const DIAGRAMS = [
  {
    slug: "effort-heuristic",
    title: "The effort heuristic",
    question: "Why does a poem seem better if it took longer?",
    diagram: `
      ${poem(130, 70, 200, 160)}${poem(570, 70, 200, 160)}
      ${label(230, 50, ["TOLD: IT TOOK A FEW HOURS"])}
      ${label(670, 50, ["TOLD: IT TOOK MANY HOURS"])}
      ${arrow("M350 150 L550 150", true)}
      ${label(450, 135, ["THE SAME POEM"])}
      ${fig(230, 440)}${fig(670, 440)}
      ${bubbles(252, 340)}
      ${bubbles(692, 340, 1.5)}${heart(724, 296, 0.9)}
      ${label(310, 300, ["“IT’S FINE.”"], "start")}
      ${arrow("M760 390 C 790 370, 790 330, 762 312")}
      ${label(722, 415, ["RATED BETTER,", "AND WORTH MORE"], "start")}`,
    text: "The effort heuristic is our habit of judging quality by the work that went into something. In one study, people rated the same poem and the same paintings as better, and worth more, when they were told the work had taken longer to make. Effort is part of how we see value.",
    source: "Kruger, Wirtz, Van Boven & Altermatt, 2004",
  },
  {
    slug: "labor-illusion",
    title: "The labor illusion",
    question: "Why do we like watching the work being done?",
    diagram: `
      <rect x="120" y="60" width="220" height="170" fill="#fff" stroke="${INK}" stroke-width="3"/>
      ${limb([[195, 148], [222, 174], [268, 116]], 10)}
      ${label(230, 40, ["THE RESULT, AT ONCE"])}
      <rect x="560" y="60" width="220" height="170" fill="#fff" stroke="${INK}" stroke-width="3"/>
      ${[0, 1, 2]
        .map(
          (i) =>
            `<rect x="586" y="${86 + i * 40}" width="20" height="20" fill="${i < 2 ? INK : "#fff"}" stroke="${INK}" stroke-width="3"/><line x1="622" x2="${740 - i * 30}" y1="${96 + i * 40}" y2="${96 + i * 40}" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`,
        )
        .join("")}
      <rect x="586" y="204" width="168" height="8" fill="none" stroke="${INK}" stroke-width="2"/><rect x="586" y="204" width="110" height="8" fill="${INK}"/>
      ${label(670, 40, ["THE WORK, SHOWN AS IT HAPPENS"])}
      ${fig(230, 440)}${fig(670, 440)}
      ${bubbles(252, 340)}
      ${bubbles(692, 340, 1.5)}${heart(724, 296, 0.9)}
      ${arrow("M760 390 C 790 370, 790 330, 762 312")}
      ${label(722, 415, ["VALUED MORE, EVEN", "WITH A LONGER WAIT"], "start")}`,
    text: "We value things more when we can see the work behind them. In 2011, Ryan Buell and Michael Norton found that people preferred a website that showed it working through their search, even when that meant waiting longer for the same result. Seeing the effort makes the result feel earned.",
    source: "Buell & Norton, Management Science, 2011",
  },
  {
    slug: "taste-gap",
    title: "The taste gap",
    question: "Why does your early work disappoint you?",
    diagram: `
      ${arrow("M120 440 L120 30")}${arrow("M120 440 L840 440")}
      ${label(132, 34, ["QUALITY"], "start")}
      ${label(836, 466, ["TIME AND PRACTICE"], "end")}
      <path d="M120 110 L760 110 L760 110 C 560 240, 400 360, 120 400 Z" fill="rgb(17 17 17 / .07)"/>
      <line x1="120" y1="110" x2="840" y2="110" stroke="${INK}" stroke-width="3" stroke-dasharray="12 10"/>
      ${label(150, 96, ["YOUR TASTE"], "start")}
      <path d="M120 400 C 400 360, 560 240, 760 110" fill="none" stroke="${INK}" stroke-width="4"/>
      ${label(330, 410, ["YOUR SKILL"], "start")}
      ${label(320, 250, ["THE GAP.", "MOST PEOPLE QUIT HERE."], "middle", 17)}
      ${fig(760, 110, 0.7)}
      ${arrow("M716 238 C 744 226, 760 190, 760 142")}
      ${label(680, 262, ["KEEP MAKING"], "middle")}`,
    text: "Radio host Ira Glass describes a gap every beginner hits. You got into this because you have good taste, but for the first years your work falls short of it, and many people quit there. His advice is to make a lot of work. That’s how skill closes the gap.",
    source: "Ira Glass, on storytelling, 2009",
  },
  {
    slug: "ikea-effect",
    title: "The IKEA effect",
    question: "Why do you love the wonky shelf you built?",
    diagram: `
      <rect x="70" y="300" width="170" height="110" fill="#fff" stroke="${INK}" stroke-width="3"/>
      <line x1="70" y1="330" x2="240" y2="330" stroke="${INK}" stroke-width="3"/>
      ${label(155, 285, ["FLAT PACK"])}
      ${arrow("M262 360 C 300 340, 330 340, 362 356")}
      ${fig(430, 440)}
      ${limb([[442, 384], [478, 398]], 8)}${limb([[478, 398], [500, 390]], 4)}
      <rect x="500" y="330" width="14" height="110" fill="${INK}" transform="rotate(8 507 440)"/>
      ${label(450, 470, ["AN EVENING OF WORK"])}
      ${arrow("M540 330 C 580 300, 620 300, 652 320")}
      <g transform="rotate(-3 760 290)">
        <rect x="680" y="160" width="160" height="280" fill="none" stroke="${INK}" stroke-width="10"/>
        <line x1="680" y1="253" x2="840" y2="253" stroke="${INK}" stroke-width="8"/>
        <line x1="680" y1="346" x2="840" y2="346" stroke="${INK}" stroke-width="8"/>
        ${[700, 718, 736, 760].map((x, i) => `<rect x="${x}" y="${200 + (i % 2) * 8}" width="14" height="${48 - (i % 2) * 8}" fill="${INK}"/>`).join("")}
        <rect x="780" y="210" width="40" height="38" fill="${INK}" transform="rotate(12 800 248)"/>
      </g>
      ${heart(760, 90, 1.6)}
      ${label(760, 40, ["WORTH MORE TO YOU THAN", "A READY-MADE ONE"])}`,
    text: "We value things more when we’ve put our own work into them. In a series of studies, people who built flat-pack furniture or folded origami themselves valued it more than identical ready-made versions, and almost as much as an expert’s work. The researchers called it “when labor leads to love”.",
    source: "Norton, Mochon & Ariely, 2012",
  },
  {
    slug: "generation-effect",
    title: "The generation effect",
    question: "Why do you remember what you make yourself?",
    diagram: `
      ${fig(230, 440)}
      <path d="M200 384 L230 376 L260 384 L260 404 L230 396 L200 404Z" fill="#fff" stroke="${INK}" stroke-width="3"/>
      ${label(230, 470, ["READ IT"])}
      ${bubbles(256, 330)}
      ${label(310, 280, ["A LITTLE STAYS"], "start")}
      ${fig(670, 440)}
      <rect x="610" y="404" width="140" height="10" fill="${INK}"/>
      ${limb([[682, 382], [720, 396]], 8)}${limb([[720, 396], [736, 380]], 4)}
      ${label(670, 470, ["MADE IT YOURSELF"])}
      ${bubbles(696, 330, 2.6, "rgb(17 17 17 / .08)")}
      ${arrow("M820 290 C 812 250, 790 236, 770 236")}
      ${label(790, 320, ["REMEMBERED", "BETTER"], "start")}
      ${arrow("M370 150 C 450 110, 520 110, 600 150")}
      ${label(485, 96, ["SAME INFORMATION"])}`,
    text: "We remember things better when we produce them ourselves than when we only read them. Psychologists Norman Slamecka and Peter Graf named this the generation effect in 1978, and it has held up in many studies since. Making something is also how you learn it.",
    source: "Slamecka & Graf, 1978",
  },
];

const DIAGRAM_CSS = `
.dg { position: relative; width: 1080px; height: 1350px; color: ${INK}; text-align: left;
  background-color: ${BG.paper};
  background-image: linear-gradient(rgb(17 17 17 / .055) 1.5px, transparent 1.5px), linear-gradient(90deg, rgb(17 17 17 / .055) 1.5px, transparent 1.5px);
  background-size: 40px 40px; background-position: 44px 44px; }
.dtitle { position: absolute; left: 92px; right: 92px; top: 164px; font-weight: 300; font-size: 92px; letter-spacing: -.025em; line-height: 1; }
.dq { position: absolute; left: 92px; right: 92px; top: 282px; font-style: italic; font-size: 40px; line-height: 1.3; }
.dpanel { position: absolute; left: 92px; right: 92px; top: 370px; height: 500px; background: #fff; border: 2px solid ${INK}; padding: 18px; }
.dtext { position: absolute; left: 92px; right: 92px; top: 906px; font-weight: 400; font-size: 29px; line-height: 1.45; }
.dsrc { position: absolute; left: 92px; right: 92px; bottom: 178px; font-weight: 600; font-size: 20px; letter-spacing: .12em; text-transform: uppercase; opacity: .6; }
`;

function diagramPost(d, no, { page, mark }) {
  return {
    name: `effect-${d.slug}`,
    html: page({
      body: `<style>${CARD_CSS}${DIAGRAM_CSS}</style><div class="dg">
        <div class="frame"></div>
        <div class="ctop"><span>Ideas on making</span><span>${number(no)}</span></div>
        <div class="dtitle">${d.title}</div>
        <div class="dq serif">${d.question}</div>
        <div class="dpanel">${svg(ARROW_DEFS + d.diagram, "0 0 900 480")}</div>
        <p class="dtext">${d.text}</p>
        <p class="dsrc">Source: ${d.source}</p>
        <div class="ground"></div>
        <div class="cfoot"><span class="b">${mark(30)}Unprompters</span><span>unprompters.com</span></div>
      </div>`,
    }),
  };
}

// ---------- "The thinking we give away": No. 11 onwards ----------
// About leaning on AI to think for us, and why original ideas will be rarer.

const THINKING_CARDS = [
  {
    slug: "kahneman",
    bg: BG.blue,
    who: "Daniel Kahneman · 2011",
    title: "The Law of<br>Least Effort",
    slides: [
      {
        kicker: "Kahneman · 2011",
        text: "In <i>Thinking, Fast and Slow</i>, the psychologist Daniel Kahneman describes two ways of thinking: one fast and automatic, one slow and effortful.",
        more: "We use the fast one whenever we can. He called it the law of least effort.",
      },
      {
        statement: "Given two ways to reach the same goal, we drift towards the one that takes less thinking.",
      },
      {
        kicker: "Today",
        text: "AI is the easiest path ever offered to a mind that likes easy paths. But the slow thinking is where your own ideas come from.",
      },
    ],
  },
  {
    slug: "thinkfirst",
    bg: BG.amber,
    who: "Habits worth keeping",
    title: "Think Before<br>You Prompt",
    slides: [
      {
        kicker: "Before you ask",
        text: "Write down your own first idea, however rough. Sketch it, say it out loud, scribble it on a receipt. Then ask the machine.",
        more: "Your first idea is the one nobody else has.",
      },
      {
        kicker: "While you work",
        text: "Ask AI to question your draft, not to write it. Keep every version. Go a day a week without it, and notice what you make.",
      },
      {
        kicker: "Today",
        text: "When everyone can generate the same thing in seconds, an idea of your own is rare. Rare things are worth more. Keep making yours.",
      },
    ],
  },
];

// Fixed points inside a head, for the brain-connectivity diagram.
const NODES = [
  [-44, -30], [-10, -52], [30, -40], [50, -6], [34, 30], [-4, 46], [-40, 26], [-56, -4], [0, -8], [-20, 14], [20, 6],
];
function network(cx, cy, reach) {
  const pts = NODES.map(([x, y]) => [cx + x, cy + y]);
  let lines = "";
  for (let i = 0; i < pts.length; i++)
    for (let j = i + 1; j < pts.length; j++) {
      const d = Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]);
      if (d < reach) lines += `<line x1="${pts[i][0]}" y1="${pts[i][1]}" x2="${pts[j][0]}" y2="${pts[j][1]}" stroke="${INK}" stroke-width="2.2"/>`;
    }
  return `<circle cx="${cx}" cy="${cy}" r="84" fill="none" stroke="${INK}" stroke-width="4"/>
    <rect x="${cx - 18}" y="${cy + 80}" width="36" height="34" fill="${INK}"/>${lines}${pts
    .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6" fill="${INK}"/>`)
    .join("")}`;
}

const THINKING_DIAGRAMS = [
  {
    slug: "cognitive-miser",
    title: "The cognitive miser",
    question: "Why does thinking feel like hard work?",
    diagram: `
      ${label(60, 50, ["YOUR BRAIN’S SHARE OF YOUR…"], "start")}
      ${label(60, 100, ["BODY WEIGHT"], "start")}
      <rect x="260" y="84" width="500" height="22" fill="none" stroke="${INK}" stroke-width="2.5"/><rect x="260" y="84" width="10" height="22" fill="${INK}"/>
      ${label(780, 101, ["ABOUT 2%"], "start")}
      ${label(60, 150, ["ENERGY AT REST"], "start")}
      <rect x="260" y="134" width="500" height="22" fill="none" stroke="${INK}" stroke-width="2.5"/><rect x="260" y="134" width="100" height="22" fill="${INK}"/>
      ${label(780, 151, ["ABOUT 20%"], "start")}
      ${fig(110, 440)}
      <path d="M150 420 C 250 250, 380 470, 480 300 S 700 240, 770 410" fill="none" stroke="${INK}" stroke-width="3" stroke-dasharray="10 9"/>
      ${label(160, 290, ["THINKING IT THROUGH"], "start")}
      ${arrow("M150 440 L760 440")}
      ${label(450, 470, ["THE SHORTCUT, WHICH WE USUALLY TAKE"])}
      ${limb([[800, 440], [800, 356]], 5)}<polygon points="800,356 846,370 800,386" fill="${INK}"/>`,
    text: "Your brain is about 2% of your body weight but uses around 20% of its energy at rest. Psychologists Susan Fiske and Shelley Taylor called us “cognitive misers”: we save mental effort by reaching for shortcuts whenever we can. A machine that thinks for you is the biggest shortcut yet.",
    source: "Fiske & Taylor, 1984 · Raichle & Gusnard, 2002",
  },
  {
    slug: "cognitive-offloading",
    title: "Cognitive offloading",
    question: "Why can’t you remember phone numbers?",
    diagram: `
      ${fig(190, 440, 1.3)}
      ${bubbles(220, 300, 1.2)}
      ${label(270, 240, ["WHAT’S LEFT:", "WHERE TO FIND IT"], "start")}
      ${arrow("M300 330 C 400 300, 480 300, 570 320")}
      ${label(445, 290, ["HANDED OVER"])}
      <rect x="580" y="60" width="214" height="370" rx="22" fill="#fff" stroke="${INK}" stroke-width="5"/>
      <rect x="662" y="76" width="50" height="8" rx="4" fill="${INK}"/>
      ${["PHONE NUMBERS", "BIRTHDAYS", "DIRECTIONS", "FACTS"]
        .map((t, i) => `<rect x="602" y="${112 + i * 58}" width="20" height="20" fill="${INK}"/>${label(634, 128 + i * 58, [t], "start", 14)}`)
        .join("")}
      <rect x="602" y="${112 + 4 * 58}" width="20" height="20" fill="none" stroke="${INK}" stroke-width="2.5" stroke-dasharray="4 3"/>
      ${label(634, 128 + 4 * 58, ["OUR IDEAS?"], "start", 14)}
      ${arrow("M856 400 C 862 376, 846 362, 800 362")}
      ${label(880, 432, ["NEXT?"], "end")}`,
    text: "We hand memory to tools: notes, calendars, search engines, and now AI. In 2011, Betsy Sparrow and colleagues found that people who expected to look something up later remembered it less well, but remembered where to find it. That works fine for phone numbers. It works less well when the thinking itself is handed over.",
    source: "Sparrow, Liu & Wegner, Science, 2011",
  },
  {
    slug: "sameness",
    title: "The sameness problem",
    question: "What if everyone gets ideas from one machine?",
    diagram: `
      <line x1="450" y1="30" x2="450" y2="440" stroke="${INK}" stroke-width="2" stroke-dasharray="8 8"/>
      ${label(230, 50, ["WRITING ON THEIR OWN"])}
      ${label(670, 50, ["WITH STORY IDEAS FROM AI"])}
      <circle cx="110" cy="140" r="26" fill="${INK}"/>
      <polygon points="250,100 284,160 216,160" fill="${INK}"/>
      <rect x="320" y="180" width="54" height="54" fill="${INK}" transform="rotate(12 347 207)"/>
      <polygon points="160,230 186,250 176,282 144,282 134,250" fill="${INK}"/>
      <polygon points="290,280 318,308 290,336 262,308" fill="${INK}"/>
      <path d="M70 300 q20 -30 40 0 t40 0" fill="none" stroke="${INK}" stroke-width="10" stroke-linecap="round"/>
      <rect x="350" y="80" width="20" height="70" fill="${INK}" rx="10"/>
      ${[
        [630, 170],
        [672, 156],
        [712, 180],
        [646, 214],
        [690, 222],
        [728, 222],
        [668, 262],
      ]
        .map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${20 + (i % 3) * 2}" fill="${INK}"/>`)
        .join("")}
      ${label(230, 392, ["EACH STORY: RATED A BIT", "LESS CREATIVE"])}
      ${label(230, 450, ["ALL TOGETHER: MORE VARIED"], "middle", 17)}
      ${label(670, 392, ["EACH STORY: RATED MORE", "CREATIVE"])}
      ${label(670, 450, ["ALL TOGETHER: MORE ALIKE"], "middle", 17)}`,
    text: "In a 2024 study, people wrote short stories, some with story ideas from AI. Readers rated the AI-helped stories as more creative, especially from weaker writers, but those stories were more alike. Each writer gained a little, and the stories as a whole lost variety.",
    source: "Doshi & Hauser, Science Advances, 2024",
  },
  {
    slug: "gps-effect",
    title: "The GPS effect",
    question: "Why can’t you find your way without the map?",
    diagram: `
      ${fig(170, 420, 1.2)}
      ${limb([[182, 340], [212, 352]], 8)}${rect(208, 328, 16, 28, 'rx="3"')}
      <path d="M240 400 L360 400 L360 300 L440 300" fill="none" stroke="${INK}" stroke-width="3" stroke-dasharray="9 8"/>
      ${arrow("M420 300 L440 300")}
      ${bubbles(196, 290)}
      <circle cx="250" cy="226" r="28" fill="none" stroke="${INK}" stroke-width="2.4" stroke-dasharray="5 5"/>
      ${label(290, 180, ["MENTAL MAP: FAINT"], "start")}
      ${label(220, 466, ["TURN-BY-TURN DIRECTIONS"])}
      ${fig(620, 420, 1.2)}
      ${rect(706, 330, 10, 90)}<circle cx="711" cy="318" r="30" fill="${INK}"/>
      ${rect(770, 300, 70, 120)}${[0, 1, 2].map((r) => [0, 1].map((c) => `<rect x="${782 + c * 28}" y="${316 + r * 32}" width="16" height="18" fill="${BG.paper}"/>`).join("")).join("")}
      ${bubbles(646, 290, 1)}
      <circle cx="712" cy="200" r="64" fill="#fff" stroke="${INK}" stroke-width="2.4"/>
      ${[
        [672, 166],
        [716, 166],
        [672, 208],
        [716, 208],
      ]
        .map(([x, y]) => `<rect x="${x}" y="${y}" width="34" height="32" fill="${INK}"/>`)
        .join("")}
      <path d="M744 150 c-12 0 -20 9 -20 19 c0 14 20 33 20 33 s20 -19 20 -33 c0 -10 -8 -19 -20 -19z" fill="#fff" stroke="${INK}" stroke-width="3"/>
      <circle cx="744" cy="169" r="6" fill="${INK}"/>
      ${label(712, 116, ["MENTAL MAP: CLEAR"])}
      ${label(690, 466, ["FINDING THE WAY YOURSELF"])}`,
    text: "In 2020, Louisa Dahmani and Véronique Bohbot found that people who used GPS more had worse spatial memory when they had to find their way without it. In a three-year follow-up, more GPS use went with a steeper decline. Skills we stop using fade, and thinking is a skill too.",
    source: "Dahmani & Bohbot, Scientific Reports, 2020",
  },
  {
    slug: "cognitive-debt",
    title: "Cognitive debt",
    question: "What does letting AI write do to your brain?",
    diagram: `
      ${label(450, 34, ["BRAIN CONNECTIVITY WHILE WRITING AN ESSAY (EEG)"])}
      ${network(160, 170, 70)}${network(450, 170, 50)}${network(740, 170, 36)}
      ${label(160, 330, ["BRAIN ONLY"], "middle", 17)}
      ${label(450, 330, ["SEARCH ENGINE"], "middle", 17)}
      ${label(740, 330, ["CHATGPT"], "middle", 17)}
      ${arrow("M740 392 L740 348")}
      ${label(740, 420, ["MOST COULDN’T QUOTE THE ESSAY", "THEY HAD JUST WRITTEN"])}`,
    text: "An MIT Media Lab study had 54 people write essays with ChatGPT, with a search engine, or on their own. EEG showed the weakest brain connectivity in the ChatGPT group, and most of them couldn’t quote a line they had just written. It’s a small, early study, but its name for the cost stuck: cognitive debt.",
    source: "Kosmyna et al., MIT Media Lab, 2025 (preprint)",
  },
];

export function ideaPosts(helpers) {
  return [
    ...CARDS.flatMap((c, i) => cardSlides(c, i + 1, helpers)),
    ...DIAGRAMS.map((d, i) => diagramPost(d, CARDS.length + i + 1, helpers)),
    // No. 11 onwards: the thinking we give away.
    ...THINKING_CARDS.flatMap((c, i) => cardSlides(c, 11 + i, helpers)),
    ...THINKING_DIAGRAMS.map((d, i) => diagramPost(d, 11 + THINKING_CARDS.length + i, helpers)),
  ];
}
