# Making the Unprompters writing checker competitive

Status: evaluation foundation and a reproducible historical HC3 pilot added on
8 December 2026. No trained detector has been added. The pilot found 28.05% AI
recall at about 1% observed human false positives; it does not establish accuracy
on current models. See [the results and limitations](evaluations/HC3-PILOT.md).

## Current position

The public checker runs English style rules in the browser. Its percentage is
weighted pattern coverage, not a calibrated probability of AI authorship.
The regression examples are useful for preventing bugs, but were used while
developing the rules. Passing them does not establish accuracy on unseen work.
The external provider registry is empty. No production text is sent to a detector.

Start with English essays and articles. Evaluate poetry, code, short messages,
other languages and mixed authorship separately before claiming support.

## The next development steps

1. **Build a provenance-backed evaluation corpus.** Start with a small pipeline
   pilot, then collect at least 1,000 independent human calibration documents,
   1,000 independent human test documents, and a similarly varied AI test set.
   Those counts are starting points, not proof of reliability. Include formal
   human writing, second-language English, casual prose, recent model output,
   paraphrases, AI editing of human drafts, and mixtures with known edit history.
   Use licensed/public-domain material or explicit contributor permission.
   A competing detector's verdict must never supply the true label.
2. **Separate development, calibration and final testing.** Keep the final test
   set out of rule changes, model training and threshold selection. Keep authors,
   source documents, prompts and their rewrites in one split. Hold out generator
   families and newer model versions to test generalization. Deduplicate before
   splitting and check licenses and benchmark training contamination.
3. **Compare trained candidates.** Compare the present heuristic baseline with
   an open model and, if budget permits, commercial APIs on the same licensed
   texts. Compare AI recall at matched false-positive targets, scored-input
   coverage, per-group error rates, latency and cost. Don't average unrelated
   vendor scores or interpret them as interchangeable probabilities.
4. **Choose an engine from the evidence.** An API can accelerate the first
   release, but inheriting a competitor's model does not create our own accuracy
   advantage. A proprietary detector requires a maintained training corpus,
   difficult human negatives, versioned training and fresh evaluations. Keep the
   free local style check available. Any hosted check needs clear disclosure
   before text leaves the device and an appropriate retention policy.
5. **Make uncertainty useful.** A future model should be able to abstain on
   unsupported, short or ambiguous writing. Measure how often it abstains.
   Evaluate passage highlights separately; document-level accuracy does not
   validate individual sentence accusations. Distinguish fully generated text,
   AI assistance and mixed authorship when the evidence supports those classes.
6. **Compete through the creator workflow.** Combine analysis with voluntary
   drafts, revision history and transparent AI-use disclosure. Process evidence
   can strengthen an assessment but does not prove authorship. Never quietly
   collect pasted text for training. Publish a model card and known limitations.

Suggested release gate: on the untouched, representative test corpus, compare
candidate recall at a calibration target of 1% human false positives. Require
the test error estimate and its 95% upper confidence bound to meet our agreed
risk target, inspect subgroup failures, and report abstention. The 1% figure is
a proposed operating target, not an achieved result or an acceptable risk for
every use case. Do not launch on a headline accuracy number alone.

## Running the evaluation tool

Run from the repository root (dependencies installed):

```sh
npx tsx scripts/evaluate-writing.mts --corpus /path/to/corpus.jsonl > baseline-report.json
npx tsx scripts/evaluate-writing.mts --corpus /path/to/corpus.jsonl --predictions /path/to/predictions.jsonl --detector vendor-model-version > candidate-report.json
```

These commands are offline. They make no API calls. Supply a **prose-only** corpus
as one JSON object per line:

```json
{"id":"unique-document-id","text":"Full licensed document goes here.","label":"human","split":"calibration","group":"author-or-related-source-group","source":"Source, collection date and provenance reference","language":"en","domain":"student-essay"}
```

Required fields:

- `label`: `human`, `ai`, or `mixed`. Keep the supporting authorship evidence in
  the dataset manifest; record generator/version, prompt and editing history.
- `split`: `calibration` or `test`. Both human and AI examples must exist in test.
- `group`: a common ID for related documents, including rewrites. The tool
  rejects groups spanning calibration and test.
- `source`, `language`, `domain`: nonempty metadata. Use distinct domains for
  relevant writer populations and editing conditions so aggregate results
  cannot hide their errors. Store licenses and author consent in the manifest.

External predictions have one row per corpus ID:

```json
{"id":"unique-document-id","score":0.7}
```

The score must be a documented ranking signal in [0, 1], with higher scores
meaning stronger AI evidence. Use `null` for failures, abstentions or unsupported
inputs; omitting failed rows is an error. Record score semantics, model version,
API settings and evaluation date with the predictions. No texts are copied into
the resulting report. Corpus and external-prediction hashes identify the inputs.

The local baseline abstains on non-English language tags, under 40 analyzed
words or over 30,000 characters. This evaluation policy does not change the
existing public checker. The `language` tag is supplied by the corpus creator;
the tool does not infer language or genre.

The threshold is selected using human calibration scores only. The default
target FPR is 0.01; change it with `--target-fpr`. This is an empirical calibration
target, not a guarantee on new writing. Ties are treated conservatively. A
threshold above 1 means the engine cannot flag anything at that operating point.

Reports include held-out false-positive rates with Wilson 95% intervals, AI
recall (including unavailable inputs as misses), coverage by true class,
language/domain slices and per-document decisions. Mixed documents are reported
separately without being credited as correct binary predictions. Intervals assume
independent observations; related documents require more careful uncertainty
estimates. Exact normalized duplicate checks do not catch all near-duplicates.

## Evidence informing this plan

- [RAID, ACL 2024](https://aclanthology.org/2024.acl-long.674/): evaluates changes in
  model, domain, sampling and adversarial modification. Familiar benchmark
  accuracy is insufficient evidence of robustness.
- [A Practical Examination, NAACL 2025](https://aclanthology.org/2025.findings-naacl.271/):
  emphasizes true-positive rates at fixed false-positive rates and tests unseen
  domains and models.
- [GPTZero API reference](https://docs.gptzero.me/api-reference/): documents
  trained detection endpoints and their document/passage outputs. Vendor claims
  must still be checked on our own untouched test set.
- [Pangram 4 model card](https://www.pangram.com/research/model-card/pangram-4):
  describes trained segment-level and mixed-authorship outputs. Its confidence
  scores are explicitly not calibrated probabilities.
- [Turnitin report guidance](https://guides.turnitin.com/hc/en-us/articles/22774058814093-Using-the-AI-Writing-Report):
  documents false-positive concerns and limits on interpreting scores.

## Handoff for the next device

Finished: offline evaluation runner, input and split validation, error/coverage
metrics, a checksummed 6,000-answer HC3 corpus builder, baseline pilot results,
regression tests and this implementation plan. The raw corpus is reproducible
from pinned sources; only the manifest and aggregate report are stored in Git.

Next: compare a trained candidate under the same conditions, check source
overlap, and collect an independent current-model test set. No API provider, paid plan, training job or
production deployment has been selected. The user has requested that work be
saved on GitHub; use the pull request/branch containing this document to resume.
