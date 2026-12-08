// Two post formats for docs/brand/instagram/render.mjs:
//
// 1. "Ideas on making": pastel cards with a black pictogram, a rule, a short
//    label and a serif title. Each opens a 4-slide carousel.
// 2. Concept diagrams: a cream page with a bold lowercase title, an "aka"
//    line, a stick-figure diagram and a short explanation with its source.
//
// The pictograms are drawn here in SVG, so there are no image files to keep.
// Every fact and quote names its source; look each one up before it goes
// out. Captions are in docs/INSTAGRAM.md.

const INK = "#111111";
const GOLD = "#c49a2c";
const GREY = "#6b6b6b";
const BG = {
  green: "#d6ebc8",
  blue: "#cfe1f6",
  yellow: "#f9e7ab",
  peach: "#f7d9c6",
  lilac: "#e3d9f0",
  cream: "#fcf4ea",
};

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
};

// ---------- the cards and their carousels ----------

const CARDS = [
  {
    slug: "ruskin",
    bg: BG.green,
    label: "Ruskin",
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
    bg: BG.yellow,
    label: "Kintsugi",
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
    label: "Benjamin",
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
    bg: BG.peach,
    label: "Sennett",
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
    bg: BG.lilac,
    label: "Morris",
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
.icard { position: relative; width: 1080px; height: 1350px; color: ${INK}; text-align: center; }
.pic { position: absolute; left: 50%; transform: translateX(-50%); }
.rule { position: absolute; left: 130px; right: 130px; border-top: 2px solid rgb(17 17 17 / .55); }
.label { position: absolute; left: 0; right: 0; font-weight: 700; font-size: 46px; letter-spacing: .03em; text-transform: uppercase; }
.serif { font-family: Caslon, Georgia, serif; font-weight: 400; }
.ctitle { position: absolute; left: 60px; right: 60px; font-size: 88px; line-height: 1.14; }
.cfoot { position: absolute; left: 0; right: 0; bottom: 64px; display: flex; justify-content: center; align-items: center; gap: 14px;
  font-size: 20px; font-weight: 600; letter-spacing: .16em; text-transform: uppercase; opacity: .75; }
.inner { position: absolute; left: 110px; right: 110px; top: 400px; bottom: 200px; display: flex; flex-direction: column; justify-content: center; align-items: center; }
.kicker { font-weight: 700; font-size: 30px; letter-spacing: .08em; text-transform: uppercase; }
.text { font-size: 54px; line-height: 1.32; margin-top: 40px; }
.text.more { font-size: 44px; margin-top: 36px; color: rgb(17 17 17 / .75); }
.q { font-size: 200px; line-height: .6; height: 90px; }
.quote { font-style: italic; font-size: 60px; line-height: 1.3; }
.src { margin-top: 48px; font-size: 26px; line-height: 1.5; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; }
.src i { font-family: Caslon, Georgia, serif; font-weight: 400; letter-spacing: 0; text-transform: none; font-size: 32px; }
`;

function cardSlides(card, { page, mark }) {
  const total = 1 + card.slides.length;
  const foot = (n) =>
    `<div class="cfoot">${mark(30)}Unprompters${n ? `<span style="margin-left:24px;opacity:.7">${n} / ${total}${n < total ? " →" : ""}</span>` : ""}</div>`;
  const pic = PICTOGRAMS[card.slug](card.bg);

  const cover = `<div class="icard" style="background:${card.bg}">
    <div class="pic" style="top:130px;width:560px;height:467px">${pic}</div>
    <div class="rule" style="top:690px"></div>
    <div class="label" style="top:750px">${card.label}</div>
    <div class="ctitle serif" style="top:836px">${card.title}</div>
    ${foot(1)}</div>`;

  const inner = card.slides.map((s, i) => {
    let body;
    if (s.quote) body = `<div class="q serif">“</div><p class="quote serif">${s.quote}</p><p class="src">${s.source}</p>`;
    else if (s.statement) body = `<p class="quote serif">${s.statement}</p>`;
    else
      body = `<p class="kicker">${s.kicker}</p><p class="text serif">${s.text}</p>${s.more ? `<p class="text more serif">${s.more}</p>` : ""}${
        s.kicker === "Today" ? `<p class="kicker" style="margin-top:72px;font-size:24px;opacity:.7">unprompters.com</p>` : ""
      }`;
    return `<div class="icard" style="background:${card.bg}">
      <div class="pic" style="top:110px;width:260px;height:217px">${pic}</div>
      <div class="rule" style="top:370px;left:420px;right:420px"></div>
      <div class="inner">${body}</div>
      ${foot(i + 2)}</div>`;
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
    title: "the effort heuristic",
    aka: "aka. why a poem seems better if it took longer",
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
    title: "the labor illusion",
    aka: "aka. why we like to watch the work being done",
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
    title: "the taste gap",
    aka: "aka. why your early work disappoints you",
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
    title: "the ikea effect",
    aka: "aka. why you love the wonky shelf you built",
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
    title: "the generation effect",
    aka: "aka. why you remember what you make yourself",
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
.dg { position: relative; width: 1080px; height: 1350px; background: ${BG.cream}; color: ${INK}; text-align: center; }
.dtitle { position: absolute; left: 40px; right: 40px; top: 120px; font-weight: 800; font-size: 82px; letter-spacing: -.035em; line-height: 1; }
.daka { position: absolute; left: 120px; right: 120px; top: 222px; font-weight: 600; font-size: 34px; line-height: 1.35; color: ${GREY}; letter-spacing: -.01em; }
.dsvg { position: absolute; left: 90px; top: 360px; width: 900px; height: 480px; }
.dtext { position: absolute; left: 110px; right: 110px; top: 900px; font-weight: 700; font-size: 25px; line-height: 1.6; text-transform: uppercase; letter-spacing: .01em; }
.dsrc { position: absolute; left: 0; right: 0; bottom: 140px; font-weight: 600; font-size: 20px; letter-spacing: .1em; text-transform: uppercase; color: ${GREY}; }
`;

function diagramPost(d, { page, mark }) {
  return {
    name: `effect-${d.slug}`,
    html: page({
      body: `<style>${CARD_CSS}${DIAGRAM_CSS}</style><div class="dg">
        <div class="dtitle">${d.title}</div>
        <div class="daka">${d.aka}</div>
        <div class="dsvg">${svg(ARROW_DEFS + d.diagram, "0 0 900 480")}</div>
        <p class="dtext">${d.text}</p>
        <p class="dsrc">Source: ${d.source}</p>
        <div class="cfoot">${mark(30)}Unprompters</div>
      </div>`,
    }),
  };
}

export function ideaPosts(helpers) {
  return [...CARDS.flatMap((c) => cardSlides(c, helpers)), ...DIAGRAMS.map((d) => diagramPost(d, helpers))];
}
