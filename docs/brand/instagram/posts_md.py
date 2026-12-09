"""Writes docs/INSTAGRAM-POSTS.md: every post in posting order, with its images,
its caption and its alt text, so it can be posted from a phone straight from
GitHub. The captions are read from docs/INSTAGRAM.md and the images from
posts/, so run render.mjs first, then:

    python3 docs/brand/instagram/posts_md.py
"""

import glob
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, "..", "..")
POSTS = os.path.join(HERE, "posts")
md = open(os.path.join(DOCS, "INSTAGRAM.md"), encoding="utf-8").read().splitlines()


def caption(find):
    """The blockquote caption and the alt text under the first line matching find."""
    i = next(k for k, line in enumerate(md) if find(line))
    cap, alt = [], ""
    for line in md[i + 1 :]:
        if line.startswith(("### ", "## ")) or (line.startswith("**") and line.endswith("**")):
            break
        if line.startswith(">"):
            cap.append(line[1:].lstrip(" ") if line != ">" else "")
        elif line.startswith("*Alt text:"):
            alt = line.strip("*").replace("Alt text: ", "", 1)
    return "\n".join(cap).strip(), alt


def heading(prefix):
    return lambda line: line.startswith(prefix)


def bold(title):
    return lambda line: line == f"**{title}**"


# (title, image prefix, where its caption is). A string on its own starts a group.
PLAN = [
    "Launch day: post 01, 02 and 03 on the same day, in that order",
    ("Not anti-AI. Honest about AI.", "03-honest-about-ai", heading("### 03:")),
    ("How it works", "02-how-it-works-", heading("### 02:")),
    ("Intro: work made by people", "01-intro", heading("### 01:")),
    "Launch weeks 1–4: about three a week",
    ("Reading the score", "04-reading-the-score", heading("### 04:")),
    ("Founding creators", "06-founding-creators-", heading("### 06:")),
    ("AI slop? No thanks.", "05-ai-slop-no-thanks", heading("### 05:")),
    ("The free writing check", "07-writing-check-", heading("### 07:")),
    ("Keep your process", "09-keep-your-process-", heading("### 09:")),
    ("Mend, don’t replace", "08-mend-dont-replace", heading("### 08:")),
    "Ideas on making: one or two a week",
    ("Morris: Useful or Beautiful", "ideas-morris-", bold("Morris: Useful or Beautiful")),
    ("The IKEA effect", "effect-ikea-effect", bold("The IKEA effect")),
    ("Sennett: Making Is Thinking", "ideas-sennett-", bold("Sennett: Making Is Thinking")),
    ("The labor illusion", "effect-labor-illusion", bold("The labor illusion")),
    ("Benjamin: The Aura of the Original", "ideas-benjamin-", bold("Benjamin: The Aura of the Original")),
    ("The taste gap", "effect-taste-gap", bold("The taste gap")),
    ("Kintsugi: Mended, Not Hidden", "ideas-kintsugi-", bold("Kintsugi: Mended, Not Hidden")),
    ("The effort heuristic", "effect-effort-heuristic", bold("The effort heuristic")),
    ("Ruskin: Why Flaws Are Human", "ideas-ruskin-", bold("Ruskin: Why Flaws Are Human")),
    "The thinking we give away: AI, effort and original ideas, in this order",
    ("The Law of Least Effort", "ideas-kahneman-", bold("The Law of Least Effort")),
    ("The cognitive miser", "effect-cognitive-miser", bold("The cognitive miser")),
    ("Cognitive offloading", "effect-cognitive-offloading", bold("Cognitive offloading")),
    ("The GPS effect", "effect-gps-effect", bold("The GPS effect")),
    ("The sameness problem", "effect-sameness", bold("The sameness problem")),
    ("Cognitive debt", "effect-cognitive-debt", bold("Cognitive debt")),
    ("Think Before You Prompt", "ideas-thinkfirst-", bold("Think Before You Prompt")),
    "Spare, for a quiet week",
    ("The generation effect", "effect-generation-effect", bold("The generation effect")),
]


def images(prefix):
    if not prefix.endswith("-"):
        return [f"{prefix}.png"]
    found = glob.glob(os.path.join(POSTS, f"{prefix}*.png"))
    return sorted((os.path.basename(f) for f in found), key=lambda f: int(re.search(r"-(\d+)\.png$", f).group(1)))


PHONE = """## How to post from your phone

No laptop needed. For each post:

1. **Save the images.** Tap an image below to open it, then press and hold it: **Save to Photos** on iPhone, **Download image** on Android. For a carousel, save every slide, in number order. If the option doesn't appear inside an app, open this page in Safari or Chrome instead.
2. **Start the post.** In Instagram, tap **+**, then **Post**. For a carousel, tap **Select multiple** (the stacked squares) and pick the slides in order: 1, 2, 3…
3. **Keep the whole image. This is the step that matters most.** Instagram crops to a square unless you change it. Before you tap **Select multiple**, tap the crop icon (two arrows, bottom left of the preview) so the preview turns **taller than it is wide**. All the slides of a carousel then use that shape. Don't pinch or drag the preview. Then **Next**, and **Next** again to skip filters.
4. **Paste the caption.** Come back here and tap the copy icon in the top right of the caption box. In Instagram, press and hold the caption field, then **Paste**.
5. **Add the alt text.** Tap **Advanced settings → Accessibility → Write alt text**, and paste the alt text the same way.
6. **Share, or schedule it.** Switch to a free professional account once (**Settings and activity → Account type and tools → Switch to professional account**). Then the last screen before sharing offers **Schedule**, so you can load a week of posts in one sitting.

Prefer the zip? On iPhone, tap it in the **Files** app and it unzips; on Android, open it in **Files by Google** and tap **Extract**. Each folder has the images, `caption.txt` and `alt-text.txt`.
"""


def main():
    out = [
        "# Instagram posts, ready to post",
        "",
        "Every Unprompters post in the order to publish it, with its images, caption and alt text. "
        "The plan behind them is in [INSTAGRAM.md](INSTAGRAM.md). "
        "This file is generated by `docs/brand/instagram/posts_md.py`, so change captions in INSTAGRAM.md and run it again.",
        "",
        "**Bio** (paste into Instagram):",
        "",
        "```text",
        "Work made by people. See how it was made.",
        "Art · writing · film · crafts · code",
        "Each piece shows how much AI was used",
        "Want in? DM FOUNDING",
        "```",
        "",
        "**Profile photo:** [unprompters-instagram-profile.png](brand/unprompters-instagram-profile.png)",
        "",
        PHONE,
    ]
    n = 0
    for item in PLAN:
        if isinstance(item, str):
            out += [f"## {item}", ""]
            continue
        title, prefix, find = item
        n += 1
        files = images(prefix)
        for f in files:
            assert os.path.exists(os.path.join(POSTS, f)), f
        cap, alt = caption(find)
        assert cap and alt, title
        kind = f"carousel, {len(files)} slides" if len(files) > 1 else "single image"
        out += [f"### {n:02d}. {title}", "", f"*{kind.capitalize()}*", ""]
        out.append(
            "<p>"
            + " ".join(
                f'<a href="brand/instagram/posts/{f}"><img src="brand/instagram/posts/{f}" width="{150 if len(files) > 1 else 260}" alt="Slide {i}"></a>'
                for i, f in enumerate(files, 1)
            )
            + "</p>"
        )
        out += ["", "Caption:", "", "```text", cap, "```", "", "Alt text:", "", "```text", alt, "```", ""]
    path = os.path.join(DOCS, "INSTAGRAM-POSTS.md")
    open(path, "w", encoding="utf-8").write("\n".join(out))
    print(f"Wrote {n} posts to {os.path.normpath(path)}")


if __name__ == "__main__":
    main()
