import { createHash } from "node:crypto";
import { validateSamples, type Sample } from "./writing-evaluation";

export const HC3_REVISION = "4d0ff18143b5a7e1b1e79beb540c04549d1e59d3";
export const HC3_SOURCES = [
  { domain: "reddit_eli5", sha256: "448cebaf7fdf27560daf6cc87cc1464be4988cf8110c0ec40c40b21c2c0193db" },
  { domain: "wiki_csai", sha256: "4f78105c72e7edd3b619b3b44abac1e6f8bdb42211f22e43191d4dae889e1968" },
] as const;
export const HC3_SEED = "unprompters-hc3-pilot-v1";
export const sha256 = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex");
const normalized = (text: string) => text.normalize("NFKC").toLowerCase().replace(/\s+/gu, " ").trim();
type Input = { domain: string; rows: unknown[] };
type Options = { calibrationPairs?: number; testPairs?: number; minWords?: number; maxWords?: number };

/** No score influences selection. Keep one human/AI answer pair per question. */
export function buildHC3Corpus(inputs: Input[], options: Options = {}) {
  const { calibrationPairs = 1000, testPairs = 2000, minWords = 100, maxWords = 1500 } = options;
  if (![calibrationPairs, testPairs, minWords, maxWords].every((n) => Number.isInteger(n) && n > 0) || minWords > maxWords) {
    throw new Error("Corpus counts and word limits must be positive integers with minWords <= maxWords.");
  }
  if (new Set(inputs.map((i) => i.domain)).size !== inputs.length) throw new Error("Duplicate domain input.");
  type Candidate = { domain: string; row: number; group: string; human: { text: string; index: number }; ai: { text: string; index: number }; rank: string };
  const candidates: Candidate[] = [];
  const counts: Record<string, { sourceRows: number; eligiblePairs: number; selectedPairs: number }> = {};
  function answer(value: unknown, location: string) {
    if (!Array.isArray(value) || value.some((v) => typeof v !== "string")) throw new Error(`Invalid answer list at ${location}.`);
    for (const [index, raw] of (value as string[]).entries()) {
      const text = raw.trim();
      const words = (text.match(/[A-Za-z0-9À-ɏ']+/g) ?? []).length;
      if (words >= minWords && words <= maxWords && text.length <= 30000 && !text.includes("```")) return { text, index };
    }
    return null;
  }
  for (const input of [...inputs].sort((a, b) => a.domain < b.domain ? -1 : a.domain > b.domain ? 1 : 0)) {
    if (!HC3_SOURCES.some((s) => s.domain === input.domain)) throw new Error(`Unsupported HC3 source: ${input.domain}.`);
    counts[input.domain] = { sourceRows: input.rows.length, eligiblePairs: 0, selectedPairs: 0 };
    for (const [row, value] of input.rows.entries()) {
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`Invalid HC3 row ${row}.`);
      const item = value as Record<string, unknown>;
      if (typeof item.question !== "string" || !item.question.trim()) throw new Error(`Missing question at ${input.domain}:${row}.`);
      const human = answer(item.human_answers, `${input.domain}:${row}:human`);
      const ai = answer(item.chatgpt_answers, `${input.domain}:${row}:ai`);
      if (!human || !ai) continue;
      const group = sha256(normalized(item.question));
      candidates.push({ domain: input.domain, row, group, human, ai, rank: sha256(`${HC3_SEED}\0${group}`) });
      counts[input.domain].eligiblePairs++;
    }
  }
  candidates.sort((a, b) => a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : 0);
  const seenQuestions = new Set<string>();
  const seenTexts = new Set<string>();
  const selected: Candidate[] = [];
  let duplicatePairsSkipped = 0;
  for (const candidate of candidates) {
    const h = sha256(normalized(candidate.human.text));
    const a = sha256(normalized(candidate.ai.text));
    if (seenQuestions.has(candidate.group) || seenTexts.has(h) || seenTexts.has(a) || h === a) {
      duplicatePairsSkipped++;
      continue;
    }
    seenQuestions.add(candidate.group);
    seenTexts.add(h); seenTexts.add(a);
    selected.push(candidate);
    if (selected.length === calibrationPairs + testPairs) break;
  }
  if (selected.length < calibrationPairs + testPairs) throw new Error(`Only ${selected.length} eligible unique pairs; need ${calibrationPairs + testPairs}.`);
  const samples: Sample[] = selected.flatMap((candidate, i) => {
    counts[candidate.domain].selectedPairs++;
    return (["human", "ai"] as const).map((label) => {
      const response = candidate[label];
      return {
        id: `hc3-${candidate.domain}-${candidate.row}-${label}-${response.index}`,
        text: response.text, label,
        split: i < calibrationPairs ? "calibration" as const : "test" as const,
        group: `hc3-question-${candidate.group}`,
        source: `Hello-SimpleAI/HC3@${HC3_REVISION}/${candidate.domain}.jsonl; row=${candidate.row}; ${label}_answer=${response.index}`,
        language: "en", domain: candidate.domain,
      };
    });
  });
  validateSamples(samples);
  const corpus = samples.map((s) => JSON.stringify(s)).join("\n") + "\n";
  return { corpus, manifest: {
    dataset: "Hello-SimpleAI/HC3", revision: HC3_REVISION, seed: HC3_SEED,
    calibrationPairs, testPairs, minWords, maxWords, maxCharacters: 30000,
    sources: HC3_SOURCES, counts, duplicatePairsSkipped,
    corpusSha256: sha256(corpus),
    license: "HC3: CC-BY-SA-4.0, with original-source terms; see upstream attribution and license notes.",
    limitations: [
      "Historical early-ChatGPT English Q&A pilot; not current-model, essay, multilingual or editing accuracy.",
      "Labels come from HC3 publishers; not independently audited per document.",
      "Question grouping prevents paired-answer leakage but author identities are unavailable.",
      "Exact normalized deduplication does not remove every near-duplicate or shared author.",
      "Both answers must meet length bounds; this selects a subset of the source population.",
      "This is a local split of public HC3 data, not the official paper's held-out split.",
      "HC3-trained detectors are contaminated on this pilot; do not treat their results as independent accuracy.",
    ],
  } };
}
