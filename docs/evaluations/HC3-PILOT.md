# HC3 historical pilot: current writing-check baseline

Run date: 8 December 2026. This measures the existing heuristic, with a threshold
selected for this experiment. It is not the live site's classification policy,
an estimate of AI authorship, or evidence of current-model detection accuracy.
No detector weights or style rules were changed after looking at these results.

## Results

The selected corpus contains 3,000 human/AI answer pairs: 1,000 pairs for
calibration and 2,000 pairs for testing. The threshold was selected using only
the 1,000 calibration human answers, targeting a 1% false-positive rate.

| Held-out measure | Result |
| --- | --- |
| AI answers detected | 561 / 2,000: **28.05%** |
| AI answers missed | 1,439 / 2,000: **71.95%** |
| Human answers falsely flagged | 20 / 1,999 scored: **1.00%** |
| Human inputs without a score | 1 / 2,000 |
| Overall scored-input coverage | 3,999 / 4,000: **99.975%** |
| 95% interval for human false-positive rate | **0.65–1.54%** |
| 95% interval for AI recall | **26.12–30.06%** |

The score threshold is strictly above 0.021 on the baseline's 0–1 ranking
signal. This does not mean that 2.1% of any document was written by AI.

| Domain | Human false positives | AI detection |
| --- | --- | --- |
| Reddit ELI5 | 12 / 1,898 scored: **0.63%** | 524 / 1,899: **27.59%** |
| Wikipedia CS/AI | 8 / 101: **7.92%** | 37 / 101: **36.63%** |

The aggregate hides a substantial domain difference. The Wikipedia human
subset is small (101 examples), but its 95% false-positive interval is
4.07–14.86%, well above the proposed target. The aggregate interval also extends
above 1%, so this pilot does not meet the proposed release criterion.

The unscored human answer met the raw input length criterion but contained too
little analyzed prose after layout handling. It remains in coverage counts.
Intervals assume independent documents; unknown shared authors may make them
optimistic. No sentence-level accuracy was measured.

## Dataset and provenance

Dataset: [Human ChatGPT Comparison Corpus (HC3)](https://huggingface.co/datasets/Hello-SimpleAI/HC3).
Authors: Biyang Guo, Xin Zhang, Ziyuan Wang, Minqi Jiang, Jinran Nie, Yuxuan Ding,
Jianwei Yue and Yupeng Wu. See their
[paper](https://arxiv.org/abs/2301.07597) and
[source and license notes](https://github.com/Hello-SimpleAI/chatgpt-comparison-detection#dataset-copyright).

Only `reddit_eli5` and `wiki_csai` were included. The HC3 card specifies
CC-BY-SA-4.0 subject to original-source terms. Its source table lists BSD for
ELI5 and CC-BY-SA for Wikipedia. Finance and medicine have unresolved upstream
licensing in the publisher's table; open-QA has separate custom terms. They
were not included in this pilot. Raw answers are downloaded into ignored local
data files and are not redistributed in this repository.

Pinned revision: `4d0ff18143b5a7e1b1e79beb540c04549d1e59d3`.
The source checksums, selected counts and corpus hash are recorded in
[hc3-v1-manifest.json](hc3-v1-manifest.json).
The machine-readable result, including per-domain intervals and an
implementation fingerprint, is in [hc3-v1-baseline.json](hc3-v1-baseline.json).

Selection is independent of detector scores:

1. From each source question, take the first human answer and first ChatGPT
   answer satisfying the fixed bounds: 100–1,500 words, at most 30,000
   characters, and no fenced code block. Questions without both are excluded.
2. Rank question groups by a SHA-256 hash with fixed seed
   `unprompters-hc3-pilot-v1`. Group keys normalize the original question, even
   across source domains. Answer text is otherwise unchanged apart from trim.
3. Skip repeated normalized questions and exact normalized answer duplicates,
   including human/AI pairs with the same answer. Take 3,000 pairs.
4. The first 1,000 selected pairs are calibration; the other 2,000 are test.
   Each pair stays together. Both classes are retained in each split.

Of 17,112 Reddit questions, 11,089 pairs met the initial criteria; 2,845 pairs
were selected. Of 842 Wikipedia questions, 611 qualified and 155 were selected.
129 duplicate pairs were skipped before reaching the selected count. These
counts describe the sampling process, not detection outcomes.

Important limits: this is early-ChatGPT Q&A, with labels supplied by the
publishers. It does not cover recent generators, mixed authorship, edits,
second-language subgroups or all essays. Author IDs are unavailable, so the
split controls question overlap, not author overlap. Near-duplicates may remain.
It is our split of the public data, not the paper's original train/test split.
Any model trained on HC3 is contaminated on this pilot. The pilot is now a
development benchmark; future release claims need a fresh, untouched set.

## Reproduce on another device

Check out the PR branch, install dependencies with `npm ci`, then run:

```sh
# Explicitly download about 58 MB from the pinned public dataset revision.
npx tsx scripts/prepare-hc3.mts --download

# Offline evaluation; no text is sent to any detector service.
npx tsx scripts/evaluate-writing.mts \
  --corpus data/evaluation/hc3/corpus.jsonl \
  --summary-only > data/evaluation/hc3/baseline-report.json
```

The preparation command validates both file checksums and refuses to overwrite
an existing corpus or manifest. For another run use a new `--output-dir` while
reusing `--source-dir`. `--summary-only` omits per-document IDs and decisions;
all rates and counts remain. The generated corpus hash must match the checked-in
manifest. The report's creation time varies; hashes and metrics should match
when the implementation and source files are unchanged.

## Decision and next experiment

Keep this heuristic as an explained style-pattern baseline. Its low recall and
domain error difference do not support presenting it as a competitive trained
AI detector. Do not tune additional rules against these test answers and then
call the resulting score independent accuracy.

Candidate screening:

- [Desklib AI text detector v1.01](https://huggingface.co/desklib/ai-text-detector-v1.01)
  is a possible free trained candidate: MIT license, DeBERTa-based, roughly
  400 million parameters, with RAID listed as training data. Benchmark scores
  on RAID would therefore not establish unseen-domain performance. Check for
  shared source texts with HC3 before interpreting a comparison. No inference
  from this model has been run in this PR.
- [RoBERTa OpenAI detector](https://huggingface.co/openai-community/roberta-base-openai-detector)
  is an older GPT-2 detector. Its card explicitly limits that intended use. It
  could be a historical research baseline, but is not a credible default
  replacement for a current-model product.
- HC3's own trained detectors cannot provide an independent comparison on this
  newly selected HC3 split, because their training data may overlap it.

Next: run a version-pinned trained candidate locally with explicit model and
tokenizer configuration, documented long-document handling, null scores for
unsupported/failed inputs, and latency measurements. Use the same corpus and
calibration policy, then add an independent current-model dataset before any
production release or comparative accuracy claim.
