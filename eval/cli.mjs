// Node CLI for running the 12-window baseline benchmark on two Gemini models.
// Usage:
//   GEMINI_API_KEY=... npm run eval
// Optional env vars:
//   MODELS="gemini-3.5-flash,gemini-3.1-flash-lite"  models to compare
//   GAP_MS=800                                       delay between tasks (ms)
//   AI_BASE=...                                      custom Gemini API base URL
//   THINKING=low                                     thinking level (off|low|medium|high)
//   OUT_DIR=docs                                     directory for results.json and RESULTS.md
//   NO_README=1                                      skip updating README.md

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runBaseline, markdownTable, perTaskTable } from "./run-baseline.js";
import { DEFAULT_MODELS, fmtUsd } from "../lib/ai/pricing.js";
import { DEFAULT_BASE } from "../lib/ai/gemini.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");
const apiKey = (process.env.GEMINI_API_KEY || "").trim();
if (!apiKey) {
  console.error("Missing GEMINI_API_KEY. Run: GEMINI_API_KEY=... npm run eval");
  process.exit(1);
}

const models = (process.env.MODELS || "")
  .split(",")
  .map(s => s.trim())
  .filter(Boolean);
const activeModels = models.length ? models : DEFAULT_MODELS;
const base = (process.env.AI_BASE || DEFAULT_BASE).trim();
const gapMs = Number(process.env.GAP_MS ?? 800);
const thinking = (process.env.THINKING || "low").trim();
const outDir = resolve(ROOT, process.env.OUT_DIR || "docs");
const updateReadme = process.env.NO_README !== "1";

console.log(`Running baseline benchmark on ${activeModels.join(" vs ")} (gap ${gapMs} ms, thinking=${thinking})…\n`);

const result = await runBaseline({
  apiKey,
  models: activeModels,
  base,
  gapMs,
  thinking,
  onProgress: ({ i, total, row }) => {
    const tag = row.success ? "PASS" : row.validAfterRetry ? "WARN" : "FAIL";
    const extra = [
      `${row.latencyS.toFixed(2)}s`,
      row.attempts > 1 ? `retried(${row.attempts})` : "1st try",
      row.fails.length ? row.fails[0] : "",
    ].filter(Boolean).join(", ");
    console.log(`[${String(i).padStart(2)}/${total}] ${row.model} · ${row.task} · ${tag} (${extra})`);
  },
});

const summaryMd = markdownTable(result);
const taskMd = perTaskTable(result);
const dateStr = result.date.slice(0, 10);

function buildTakeaways(res) {
  if (res.summary.length < 2) return "";
  const [a, b] = res.summary;
  const lines = [];
  if (a.success !== b.success) {
    const better = a.success > b.success ? a : b;
    const other = better === a ? b : a;
    lines.push(`- **Accuracy:** \`${better.model}\` passed more baseline windows (${better.success}/${better.tasks} vs ${other.success}/${other.tasks}).`);
  } else {
    lines.push(`- **Accuracy:** Both models passed ${a.success}/${a.tasks} baseline windows.`);
  }
  if (a.medianLatencyS != null && b.medianLatencyS != null) {
    const faster = a.medianLatencyS <= b.medianLatencyS ? a : b;
    const slower = faster === a ? b : a;
    lines.push(`- **Latency:** \`${faster.model}\` was faster at median (${faster.medianLatencyS.toFixed(2)} s vs ${slower.medianLatencyS.toFixed(2)} s).`);
  }
  if (a.totalCost != null && b.totalCost != null) {
    const cheaper = a.totalCost <= b.totalCost ? a : b;
    const pricier = cheaper === a ? b : a;
    const ratio = cheaper.totalCost > 0 ? `${(pricier.totalCost / cheaper.totalCost).toFixed(1)}×` : "∞";
    lines.push(`- **Cost:** \`${cheaper.model}\` cost ${fmtUsd(cheaper.totalCost)} vs ${fmtUsd(pricier.totalCost)} for \`${pricier.model}\` (${ratio} cheaper at paid rates; free tier is $0).`);
  }
  return lines.join("\n");
}

const takeaways = buildTakeaways(result);
const resultsDoc = `# Baseline Benchmark Results

Run on **${dateStr}** (${result.taskCount} baseline windows × ${result.models.length} models).

## Summary

${summaryMd}

*Cost uses paid-tier prices from \`lib/ai/pricing.js\` (thinking tokens billed as output); on the free tier the actual charge is \$0.*

${takeaways ? `## Key takeaways\n\n${takeaways}\n` : ""}
## Per-task breakdown

${taskMd}

Raw data: [\`docs/results.json\`](results.json)
`;

const anyValid = result.rows.some(r => r.validAfterRetry);
if (!anyValid) {
  console.error("\nEvery run failed to return valid JSON (check GEMINI_API_KEY, model names, or network). Skipping docs/README update.");
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
const jsonPath = resolve(outDir, "results.json");
const mdPath = resolve(outDir, "RESULTS.md");
writeFileSync(jsonPath, JSON.stringify(result, null, 2) + "\n");
writeFileSync(mdPath, resultsDoc);

console.log("\n" + summaryMd + "\n");
console.log(`Wrote ${jsonPath}`);
console.log(`Wrote ${mdPath}`);

if (updateReadme) {
  const readmePath = resolve(ROOT, "README.md");
  if (existsSync(readmePath)) {
    const readme = readFileSync(readmePath, "utf8");
    const block = `<!-- RESULTS_TABLE_START -->\n${summaryMd}\n\n*Measured on ${dateStr} across all ${result.taskCount} baseline windows (paid-tier rates; free tier is $0). Full per-task breakdown in [\`docs/RESULTS.md\`](docs/RESULTS.md) and raw data in [\`docs/results.json\`](docs/results.json).*\n<!-- RESULTS_TABLE_END -->`;
    let updated;
    if (readme.includes("RESULTS_TABLE_PLACEHOLDER")) {
      updated = readme.replace("RESULTS_TABLE_PLACEHOLDER", block);
    } else if (/<!-- RESULTS_TABLE_START -->[\s\S]*?<!-- RESULTS_TABLE_END -->/.test(readme)) {
      updated = readme.replace(/<!-- RESULTS_TABLE_START -->[\s\S]*?<!-- RESULTS_TABLE_END -->/, block);
    }
    if (updated && updated !== readme) {
      writeFileSync(readmePath, updated);
      console.log(`Updated ${readmePath}`);
    }
  }
}
