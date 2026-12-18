// Runs the baseline task set on one or more models and builds the results
// table. Shared by the extension's benchmark page and the Node CLI (eval/cli.mjs).

import { TASKS, checkTask } from "./baseline-tasks.js";
import { organizeTabs } from "../lib/ai/organize.js";
import { fmtUsd } from "../lib/ai/pricing.js";

/**
 * onProgress({ model, task, i, total, row }) after each task.
 * Returns { date, models, rows, summary }.
 */
export async function runBaseline({ apiKey, models, tasks = TASKS, onProgress = () => {}, onEvent, gapMs = 0, ...clientOpts }) {
  const rows = [];
  const total = models.length * tasks.length;
  let i = 0;
  for (const model of models) {
    for (const task of tasks) {
      if (clientOpts.signal?.aborted) throw new Error("Stopped by user");
      const r = await organizeTabs({ tabs: task.tabs, apiKey, model, onEvent: e => onEvent?.({ ...e, model, task: task.id }), ...clientOpts });
      const fails = r.ok ? checkTask(task, r.value) : [r.error || "no valid JSON after retry"];
      const row = {
        model, task: task.id,
        success: r.ok && fails.length === 0,
        apiError: !r.ok && !!r.error,
        validFirstTry: r.firstTryValid,
        validAfterRetry: r.ok,
        attempts: r.attempts.length,
        latencyS: +(r.ms / 1000).toFixed(2),
        firstTokenS: r.attempts[0]?.firstTokenMs != null ? +(r.attempts[0].firstTokenMs / 1000).toFixed(2) : null,
        tokensIn: r.usage.input, tokensOut: r.usage.output, tokensThinking: r.usage.thoughts,
        cost: r.cost,
        fails,
        firstErrors: r.attempts[0]?.errors || [],
        reply: r.value,
      };
      rows.push(row);
      onProgress({ model, task, i: ++i, total, row });
      if (gapMs) await new Promise(res => setTimeout(res, gapMs));
    }
  }
  return { date: new Date().toISOString(), models, taskCount: tasks.length, rows, summary: summarize(rows, models) };
}

const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const p95 = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)]; };

export function summarize(rows, models) {
  return models.map(model => {
    const rs = rows.filter(r => r.model === model);
    const lat = rs.filter(r => r.validAfterRetry).map(r => r.latencyS);
    const ttft = rs.map(r => r.firstTokenS).filter(x => x != null);
    const costs = rs.map(r => r.cost).filter(x => x != null);
    return {
      model,
      tasks: rs.length,
      success: rs.filter(r => r.success).length,
      validFirstTry: rs.filter(r => r.validFirstTry).length,
      validAfterRetry: rs.filter(r => r.validAfterRetry).length,
      retries: rs.filter(r => r.attempts > 1).length,
      apiErrors: rs.filter(r => r.apiError).length,
      medianLatencyS: median(lat),
      p95LatencyS: p95(lat),
      medianFirstTokenS: median(ttft),
      tokensIn: rs.reduce((s, r) => s + r.tokensIn, 0),
      tokensOut: rs.reduce((s, r) => s + r.tokensOut + r.tokensThinking, 0),
      totalCost: costs.length ? costs.reduce((s, x) => s + x, 0) : null,
    };
  });
}

const pct = (a, b) => `${a}/${b} (${Math.round((100 * a) / b)}%)`;
const sec = x => (x == null ? "n/a" : `${x.toFixed(2)} s`);

export function markdownTable(result) {
  const head = "| Model | Success | Valid JSON, 1st try | Valid after 1 retry | Median latency | p95 latency | Median first token | Tokens in / out | Cost (12 tasks) | Cost per task | API errors |\n|---|---|---|---|---|---|---|---|---|---|---|";
  const lines = result.summary.map(s =>
    `| \`${s.model}\` | ${pct(s.success, s.tasks)} | ${pct(s.validFirstTry, s.tasks)} | ${pct(s.validAfterRetry, s.tasks)} | ${sec(s.medianLatencyS)} | ${sec(s.p95LatencyS)} | ${sec(s.medianFirstTokenS)} | ${s.tokensIn.toLocaleString("en-US")} / ${s.tokensOut.toLocaleString("en-US")} | ${fmtUsd(s.totalCost)} | ${fmtUsd(s.totalCost == null ? null : s.totalCost / s.tasks)} | ${s.apiErrors} |`);
  return [head, ...lines].join("\n").replace("(12 tasks)", `(${result.taskCount} tasks)`);
}

export function perTaskTable(result) {
  const models = result.models;
  const head = `| Task | ${models.map(m => `\`${m}\``).join(" | ")} |\n|---|${models.map(() => "---").join("|")}|`;
  const tasks = [...new Set(result.rows.map(r => r.task))];
  const cell = r => {
    if (!r) return "";
    const mark = r.success ? "✅" : r.validAfterRetry ? "⚠️" : "❌";
    const retry = r.attempts > 1 ? ", retried" : "";
    return `${mark} ${r.latencyS.toFixed(1)} s${retry}${r.fails.length ? ` (${r.fails[0]})` : ""}`;
  };
  return [head, ...tasks.map(t => `| ${t} | ${models.map(m => cell(result.rows.find(r => r.model === m && r.task === t))).join(" | ")} |`)].join("\n");
}
