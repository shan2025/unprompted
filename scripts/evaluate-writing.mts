import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { parseArgs } from "node:util";
import { checkWriting, MAX_CHECK_CHARS, MIN_CHECK_WORDS } from "../src/lib/writing-check";
import { evaluate, readJsonLines, validateSamples } from "./lib/writing-evaluation";

try {
  const { values } = parseArgs({ options: {
    corpus: { type: "string" }, predictions: { type: "string" },
    detector: { type: "string" }, "target-fpr": { type: "string", default: "0.01" },
    "summary-only": { type: "boolean", default: false },
  } });
  if (!values.corpus || (values.predictions && !values.detector)) {
    throw new Error("Usage: npx tsx scripts/evaluate-writing.mts --corpus samples.jsonl [--predictions scores.jsonl --detector name-and-version] [--target-fpr 0.01]");
  }
  const input = readFileSync(values.corpus, "utf8");
  const samples = validateSamples(readJsonLines(input));
  const predictionFile = values.predictions ? readFileSync(values.predictions, "utf8") : null;
  const predictions = predictionFile !== null ? readJsonLines(predictionFile) : samples.map((s) => {
    // This baseline has English prose rules only. Do not turn unsupported inputs into 0%.
    if (!/^en(?:-|$)/i.test(s.language) || s.text.length > MAX_CHECK_CHARS) return { id: s.id, score: null };
    const result = checkWriting(s.text, "prose");
    return { id: s.id, score: result.words < MIN_CHECK_WORDS ? null : result.aiShare };
  });
  const report = evaluate(samples, predictions, Number(values["target-fpr"]));
  const implementation = createHash("sha256");
  const files = ["./evaluate-writing.mts", "./lib/writing-evaluation.ts", "../src/lib/writing-check.ts", "../src/lib/analysis/text.ts", "../src/lib/analysis/essay.ts", "../src/lib/analysis/lexicon.ts"];
  for (const file of files) implementation.update(file).update("\0").update(readFileSync(new URL(file, import.meta.url))).update("\0");
  const { results, ...summary } = report;
  process.stdout.write(JSON.stringify({
    schemaVersion: 1,
    detector: values.detector ?? "unprompters-heuristic-baseline",
    createdAt: new Date().toISOString(),
    corpusSha256: createHash("sha256").update(input).digest("hex"),
    predictionsSha256: predictionFile === null ? null : createHash("sha256").update(predictionFile).digest("hex"),
    implementationSha256: implementation.digest("hex"),
    ...summary,
    ...(values["summary-only"] ? {} : { results }),
  }, null, 2) + "\n");
} catch (error) {
  process.stderr.write(`Evaluation failed: ${error instanceof Error ? error.message : "unknown error"}\n`);
  process.exitCode = 1;
}
