import { describe, expect, it } from "vitest";
import { buildHC3Corpus } from "../scripts/lib/hc3-corpus";
import { readJsonLines, validateSamples } from "../scripts/lib/writing-evaluation";

const row = (n: number) => ({ question: `Question number ${n}?`, human_answers: [`Original human example ${n}.`], chatgpt_answers: [`Synthetic model example ${n}.`] });
const options = { calibrationPairs: 2, testPairs: 2, minWords: 3, maxWords: 10 };
const input = [{ domain: "reddit_eli5", rows: Array.from({ length: 8 }, (_, i) => row(i)) }];

describe("HC3 pilot corpus preparation", () => {
  it("reproduces the same sample, keeps pairs in one split and records provenance", () => {
    const first = buildHC3Corpus(input, options);
    expect(buildHC3Corpus(input, options)).toEqual(first);
    const samples = validateSamples(readJsonLines(first.corpus));
    expect(samples).toHaveLength(8);
    expect(samples.filter((s) => s.split === "calibration")).toHaveLength(4);
    for (const group of new Set(samples.map((s) => s.group))) {
      const pair = samples.filter((s) => s.group === group);
      expect(pair.map((s) => s.label).sort()).toEqual(["ai", "human"]);
      expect(new Set(pair.map((s) => s.split)).size).toBe(1);
      expect(pair.every((s) => s.source.includes("row="))).toBe(true);
    }
    expect(first.manifest.corpusSha256).toHaveLength(64);
  });

  it("deduplicates repeated questions and answers before choosing splits", () => {
    const duplicateQuestion = { ...row(20), question: row(0).question.toUpperCase() };
    const duplicateAnswer = { ...row(21), human_answers: [`  ${row(0).human_answers[0].toUpperCase()}\n`] };
    const built = buildHC3Corpus([{ domain: "reddit_eli5", rows: [...input[0].rows, duplicateQuestion, duplicateAnswer] }], { ...options, calibrationPairs: 4, testPairs: 4 });
    expect(validateSamples(readJsonLines(built.corpus))).toHaveLength(16);
  });

  it("excludes short, long and fenced-code answers and picks the first eligible answer", () => {
    const rows = input[0].rows.map((r) => ({ ...r, human_answers: ["short", "``` fenced code example ```", ...r.human_answers] }));
    const built = buildHC3Corpus([{ domain: "reddit_eli5", rows }], options);
    expect(validateSamples(readJsonLines(built.corpus)).filter((s) => s.label === "human").every((s) => s.id.endsWith("-2"))).toBe(true);
    expect(() => buildHC3Corpus(input, { ...options, minWords: 100, maxWords: 200 })).toThrow("Only 0 eligible");
  });

  it("fails closed on malformed input, unsupported sources and insufficient pairs", () => {
    expect(() => buildHC3Corpus([{ domain: "medicine", rows: [] }], options)).toThrow("Unsupported");
    expect(() => buildHC3Corpus([{ domain: "reddit_eli5", rows: [{ question: "test", human_answers: [42] }] }], options)).toThrow("Invalid answer");
    expect(() => buildHC3Corpus(input, { ...options, testPairs: 20 })).toThrow("need 22");
    expect(() => buildHC3Corpus(input, { ...options, calibrationPairs: 0 })).toThrow("positive integers");
    expect(() => buildHC3Corpus([...input, ...input], options)).toThrow("Duplicate domain");
  });
});
