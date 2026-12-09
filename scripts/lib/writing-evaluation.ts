import { createHash } from "node:crypto";

export type Sample = {
  id: string;
  text: string;
  label: "human" | "ai" | "mixed";
  split: "calibration" | "test";
  group: string;
  source: string;
  language: string;
  domain: string;
};
export type Prediction = { id: string; score: number | null };

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Expected an object.");
  return value as Record<string, unknown>;
}

export function readJsonLines(input: string): unknown[] {
  return input.split(/\r?\n/).flatMap((line, index) => {
    if (!line.trim()) return [];
    try { return [JSON.parse(line) as unknown]; }
    catch { throw new Error(`Invalid JSON on line ${index + 1}.`); }
  });
}

/** The caller supplies provenance; a detector's answer is never a ground-truth label. */
export function validateSamples(rows: unknown[]): Sample[] {
  if (!rows.length) throw new Error("The corpus is empty.");
  const ids = new Set<string>();
  const texts = new Set<string>();
  const groups = new Map<string, string>();
  return rows.map((value, index) => {
    const row = object(value);
    for (const field of ["id", "text", "group", "source", "language", "domain"]) {
      if (typeof row[field] !== "string" || !(row[field] as string).trim()) {
        throw new Error(`Sample ${index + 1} needs a nonempty ${field}.`);
      }
    }
    if (!["human", "ai", "mixed"].includes(String(row.label))) throw new Error(`Invalid label in sample ${index + 1}.`);
    if (!["calibration", "test"].includes(String(row.split))) throw new Error(`Invalid split in sample ${index + 1}.`);
    const sample = row as Sample;
    if (ids.has(sample.id)) throw new Error(`Duplicate sample ID: ${sample.id}.`);
    ids.add(sample.id);
    const digest = createHash("sha256").update(sample.text.normalize("NFKC").toLowerCase().replace(/\s+/gu, " ").trim()).digest("hex");
    if (texts.has(digest)) throw new Error(`Duplicate normalized text: ${sample.id}.`);
    texts.add(digest);
    const split = groups.get(sample.group);
    if (split && split !== sample.split) throw new Error(`Group crosses calibration and test: ${sample.group}.`);
    groups.set(sample.group, sample.split);
    return sample;
  });
}

export function validatePredictions(rows: unknown[], samples: Sample[]): Prediction[] {
  const wanted = new Set(samples.map((s) => s.id));
  const found = new Set<string>();
  const predictions = rows.map((value) => {
    const row = object(value);
    if (typeof row.id !== "string" || !wanted.has(row.id) || found.has(row.id)) {
      throw new Error("Predictions must have unique IDs matching the corpus.");
    }
    if (row.score !== null && (typeof row.score !== "number" || !Number.isFinite(row.score) || row.score < 0 || row.score > 1)) {
      throw new Error(`Invalid score for ${row.id}; use 0–1 or null for unavailable results.`);
    }
    found.add(row.id);
    return row as Prediction;
  });
  if (found.size !== wanted.size) throw new Error("Missing predictions; include null scores for failures or unsupported inputs.");
  return predictions;
}

/** Wilson 95% interval: zero observed errors is not evidence of zero population risk. */
function rate(count: number, total: number) {
  if (!total) return { count, total, rate: null, interval95: null };
  const p = count / total;
  const z = 1.959963984540054;
  const denominator = 1 + z * z / total;
  const center = (p + z * z / (2 * total)) / denominator;
  const margin = z * Math.sqrt(p * (1 - p) / total + z * z / (4 * total * total)) / denominator;
  return { count, total, rate: p, interval95: [Math.max(0, center - margin), Math.min(1, center + margin)] };
}

type Scored = Sample & { score: number | null };

function summarize(rows: Scored[], threshold: number) {
  const humans = rows.filter((r) => r.label === "human");
  const ai = rows.filter((r) => r.label === "ai");
  const mixed = rows.filter((r) => r.label === "mixed");
  const available = (r: Scored) => r.score !== null;
  const flagged = (r: Scored) => r.score !== null && r.score >= threshold;
  return {
    samples: rows.length,
    coverage: rate(rows.filter(available).length, rows.length),
    humanCoverage: rate(humans.filter(available).length, humans.length),
    aiCoverage: rate(ai.filter(available).length, ai.length),
    // FPR is conditional on a result; coverage alongside it exposes abstention.
    humanFalsePositiveRate: rate(humans.filter(flagged).length, humans.filter(available).length),
    // An unavailable AI result does not earn credit for detecting it.
    aiRecallIncludingUnavailable: rate(ai.filter(flagged).length, ai.length),
    aiRecallOnScoredInputs: rate(ai.filter(flagged).length, ai.filter(available).length),
    mixed: { samples: mixed.length, scored: mixed.filter(available).length, flagged: mixed.filter(flagged).length },
  };
}

export function evaluate(samplesInput: unknown[], predictionInput: unknown[], targetFpr = 0.01) {
  if (!Number.isFinite(targetFpr) || targetFpr < 0 || targetFpr >= 1) throw new Error("Target FPR must be at least 0 and below 1.");
  const samples = validateSamples(samplesInput);
  const predictions = validatePredictions(predictionInput, samples);
  const scores = new Map(predictions.map((p) => [p.id, p.score]));
  const rows = samples.map((s) => ({ ...s, score: scores.get(s.id)! }));
  const calibration = rows.filter((s) => s.split === "calibration");
  const humanScores = calibration.filter((s) => s.label === "human" && s.score !== null).map((s) => s.score!).sort((a, b) => b - a);
  if (!humanScores.length) throw new Error("Need scored human calibration samples to select a threshold.");
  // Put the threshold strictly above the first human score we cannot afford to flag.
  // A threshold above 1 means no positives are possible at the chosen operating point.
  const threshold = humanScores[Math.floor(targetFpr * humanScores.length)] + Number.EPSILON;
  const test = rows.filter((s) => s.split === "test");
  if (!test.some((s) => s.label === "human") || !test.some((s) => s.label === "ai")) {
    throw new Error("The untouched test split needs both human and AI examples.");
  }
  const warnings = [
    "Scores are ranking signals, not calibrated authorship probabilities.",
    "The target FPR applies to calibration data; held-out test errors determine observed performance.",
    "Intervals assume independent documents. Related authors, sources or prompts can reduce effective sample size.",
    "Duplicate checks cannot detect all near-duplicates or overlap with a model's training data.",
  ];
  if (humanScores.length < 1000) warnings.push("Fewer than 1,000 scored human calibration examples: too small for a strong low-FPR claim.");
  if (test.filter((s) => s.label === "human").length < 1000) warnings.push("Fewer than 1,000 human test examples: treat low false-positive rates as provisional.");
  if (rows.some((s) => s.score === null)) warnings.push("Unavailable results are present; compare coverage as well as detection rates.");
  if (threshold > 1) warnings.push("No score can reach this threshold; this operating point detects no AI text.");
  const slices = (key: "language" | "domain") => Object.fromEntries(
    [...new Set(test.map((s) => s[key]))].sort().map((value) => [value, summarize(test.filter((s) => s[key] === value), threshold)]),
  );
  return {
    targetFpr, threshold,
    calibration: summarize(calibration, threshold),
    test: summarize(test, threshold),
    byLanguage: slices("language"), byDomain: slices("domain"),
    warnings,
    // Never copy the submitted texts into the report.
    results: test.map((s) => ({ id: s.id, label: s.label, score: s.score, decision: s.score === null ? "unavailable" : s.score >= threshold ? "flagged" : "not-flagged" })),
  };
}
