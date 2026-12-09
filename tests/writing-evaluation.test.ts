import { describe, expect, it } from "vitest";
import { evaluate, readJsonLines, validatePredictions, validateSamples, type Sample } from "../scripts/lib/writing-evaluation";

function sample(id: string, label: Sample["label"], split: Sample["split"] = "test"): Sample {
  return { id, text: `Distinct evaluation text for ${id}.`, label, split, group: id, source: "synthetic metric test only", language: "en", domain: "essay" };
}
const corpus = [sample("cal-human", "human", "calibration"), sample("test-human", "human"), sample("test-ai", "ai")];

describe("writing detector evaluation", () => {
  it("selects a threshold from calibration humans, never test outcomes", () => {
    const scores = [{ id: "cal-human", score: 0.2 }, { id: "test-human", score: 0.9 }, { id: "test-ai", score: 0.1 }];
    const report = evaluate(corpus, scores, 0);
    expect(report.threshold).toBeGreaterThan(0.2);
    expect(report.threshold).toBeLessThan(0.21);
    expect(report.test.humanFalsePositiveRate.rate).toBe(1);
    expect(report.test.aiRecallIncludingUnavailable.rate).toBe(0);
    const changed = evaluate(corpus, scores.map((p) => p.id.startsWith("test") ? { ...p, score: 0.5 } : p), 0);
    expect(changed.threshold).toBe(report.threshold);
  });

  it("handles tied human scores and refuses to invent a usable threshold at score 1", () => {
    const rows = [...corpus, sample("cal-human-2", "human", "calibration")];
    const report = evaluate(rows, rows.map((s) => ({ id: s.id, score: 1 })), 0.5);
    expect(report.threshold).toBeGreaterThan(1);
    expect(report.test.aiRecallIncludingUnavailable.rate).toBe(0);
  });

  it("counts unavailable AI results as misses and reports coverage separately", () => {
    const report = evaluate(corpus, [{ id: "cal-human", score: 0 }, { id: "test-human", score: null }, { id: "test-ai", score: null }]);
    expect(report.test.coverage.rate).toBe(0);
    expect(report.test.humanFalsePositiveRate.rate).toBeNull();
    expect(report.test.aiRecallIncludingUnavailable.rate).toBe(0);
    expect(report.test.aiRecallOnScoredInputs.rate).toBeNull();
  });

  it("keeps mixed authorship separate and gives a nonzero upper error bound after zero false positives", () => {
    const rows = [...corpus, sample("mixed", "mixed")];
    const report = evaluate(rows, rows.map((s) => ({ id: s.id, score: s.label === "human" ? 0 : 0.9 })));
    expect(report.test.mixed).toEqual({ samples: 1, scored: 1, flagged: 1 });
    expect(report.test.aiRecallIncludingUnavailable.total).toBe(1);
    expect(report.test.humanFalsePositiveRate.interval95![1]).toBeGreaterThan(0);
    expect(JSON.stringify(report)).not.toContain("Distinct evaluation text");
  });

  it("rejects duplicate IDs, normalized duplicate texts and related groups across splits", () => {
    expect(() => validateSamples([...corpus, corpus[0]])).toThrow("Duplicate sample ID");
    expect(() => validateSamples([...corpus, { ...sample("copy", "human"), text: `  ${corpus[0].text.toUpperCase()}\n` }])).toThrow("Duplicate normalized text");
    expect(() => validateSamples([corpus[0], { ...corpus[1], group: corpus[0].group }])).toThrow("Group crosses");
  });

  it("rejects missing, duplicate, unknown, out-of-range or nonnumeric predictions", () => {
    for (const scores of [[], [{ id: "unknown", score: 0 }], corpus.map((s) => ({ id: s.id, score: NaN })), corpus.map((s) => ({ id: s.id, score: 1.1 }))]) {
      expect(() => validatePredictions(scores, corpus)).toThrow();
    }
    const scores = corpus.map((s) => ({ id: s.id, score: 0 }));
    expect(() => validatePredictions([...scores, scores[0]], corpus)).toThrow();
    expect(() => evaluate(corpus, scores, -0.1)).toThrow("Target FPR");
    expect(() => evaluate(corpus, scores, 1)).toThrow("Target FPR");
  });

  it("requires calibration humans and both test classes", () => {
    const aiOnly = [sample("cal", "ai", "calibration"), sample("ai", "ai")];
    expect(() => evaluate(aiOnly, aiOnly.map((s) => ({ id: s.id, score: 0 })))).toThrow("human calibration");
    const noAi = corpus.filter((s) => s.label !== "ai");
    expect(() => evaluate(noAi, noAi.map((s) => ({ id: s.id, score: 0 })))).toThrow("both human and AI");
  });

  it("parses JSONL with blanks and reports malformed line numbers", () => {
    expect(readJsonLines('\n{"id":"one"}\r\n\n')).toEqual([{ id: "one" }]);
    expect(() => readJsonLines('{}\nbroken')).toThrow("line 2");
  });
});
