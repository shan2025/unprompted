import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { buildHC3Corpus, HC3_REVISION, HC3_SOURCES, sha256 } from "./lib/hc3-corpus";
import { readJsonLines } from "./lib/writing-evaluation";

try {
  const { values } = parseArgs({ options: {
    "source-dir": { type: "string", default: "data/evaluation/hc3/source" },
    "output-dir": { type: "string", default: "data/evaluation/hc3" },
    download: { type: "boolean", default: false },
  } });
  const sourceDir = resolve(values["source-dir"]!);
  const outputDir = resolve(values["output-dir"]!);
  await mkdir(sourceDir, { recursive: true });
  await mkdir(outputDir, { recursive: true });
  const inputs = [];
  for (const source of HC3_SOURCES) {
    const path = resolve(sourceDir, `${source.domain}.jsonl`);
    let bytes: Uint8Array;
    try { bytes = await readFile(path); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      if (!values.download) throw new Error(`Missing ${source.domain}.jsonl; use --download to fetch the pinned public source.`);
      process.stderr.write(`Downloading ${source.domain} from the pinned HC3 revision…\n`);
      const response = await fetch(`https://huggingface.co/datasets/Hello-SimpleAI/HC3/resolve/${HC3_REVISION}/${source.domain}.jsonl`, { signal: AbortSignal.timeout(180000) });
      if (!response.ok) throw new Error(`HC3 download failed: HTTP ${response.status}.`);
      bytes = new Uint8Array(await response.arrayBuffer());
      if (sha256(bytes) !== source.sha256) throw new Error(`Checksum mismatch for ${source.domain}.`);
      await writeFile(path, bytes, { flag: "wx" });
    }
    if (sha256(bytes) !== source.sha256) throw new Error(`Checksum mismatch for ${source.domain}; source files must match the pinned revision.`);
    inputs.push({ domain: source.domain, rows: readJsonLines(new TextDecoder().decode(bytes)) });
  }
  const { corpus, manifest } = buildHC3Corpus(inputs);
  await writeFile(resolve(outputDir, "corpus.jsonl"), corpus, { flag: "wx" });
  await writeFile(resolve(outputDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
  process.stdout.write(JSON.stringify({ outputDir, ...manifest }, null, 2) + "\n");
} catch (error) {
  process.stderr.write(`Corpus preparation failed: ${error instanceof Error ? error.message : "unknown error"}\n`);
  process.exitCode = 1;
}
