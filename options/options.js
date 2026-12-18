import { getAiSettings, setAiSettings } from "../lib/ai/settings.js";
import { PRICES, fmtUsd } from "../lib/ai/pricing.js";
import { streamGenerate } from "../lib/ai/gemini.js";
import { TASKS } from "../eval/baseline-tasks.js";
import { runBaseline, markdownTable, perTaskTable } from "../eval/run-baseline.js";

const $ = id => document.getElementById(id);
let lastResult = null;

$("models").replaceChildren(...Object.keys(PRICES).map(m => Object.assign(document.createElement("option"), { value: m })));
$("taskCount").textContent = `${TASKS.length}`;

async function load() {
  const s = await getAiSettings();
  $("apiKey").value = s.apiKey;
  $("model").value = s.model;
  $("modelA").value = s.compareModels[0];
  $("modelB").value = s.compareModels[1];
}

$("saveSettings").onclick = async () => {
  await setAiSettings({ apiKey: $("apiKey").value.trim(), model: $("model").value.trim(), compareModels: [$("modelA").value.trim(), $("modelB").value.trim()] });
  $("settingsMsg").textContent = "Saved.";
};

$("testKey").onclick = async () => {
  const s = await getAiSettings();
  const key = $("apiKey").value.trim();
  const model = $("model").value.trim() || s.model;
  $("settingsMsg").textContent = `Asking ${model}…`;
  try {
    const r = await streamGenerate({ apiKey: key, model, base: s.aiBase, contents: [{ role: "user", parts: [{ text: 'Reply with {"ok": true}' }] }], schema: { type: "object", properties: { ok: { type: "boolean" } }, required: ["ok"] } });
    $("settingsMsg").textContent = `✓ Key works: ${r.text.trim()} in ${(r.ms / 1000).toFixed(2)} s.`;
  } catch (e) { $("settingsMsg").textContent = `✗ ${e.message}`; }
};

function renderTables(result) {
  const s = result.summary;
  const pct = (a, b) => `${a}/${b} (${Math.round((100 * a) / b)}%)`;
  const sec = x => (x == null ? "n/a" : `${x.toFixed(2)} s`);
  $("summaryTable").innerHTML = `<table><tr><th>Model</th><th>Success</th><th>Valid JSON, 1st try</th><th>Valid after 1 retry</th><th>Median latency</th><th>p95 latency</th><th>Median first token</th><th>Tokens in / out</th><th>Cost (${result.taskCount} tasks)</th><th>API errors</th></tr>${s.map(x =>
    `<tr><td><code>${x.model}</code></td><td>${pct(x.success, x.tasks)}</td><td>${pct(x.validFirstTry, x.tasks)}</td><td>${pct(x.validAfterRetry, x.tasks)}</td><td>${sec(x.medianLatencyS)}</td><td>${sec(x.p95LatencyS)}</td><td>${sec(x.medianFirstTokenS)}</td><td>${x.tokensIn} / ${x.tokensOut}</td><td>${fmtUsd(x.totalCost)}</td><td>${x.apiErrors ?? 0}</td></tr>`).join("")}</table>
    <p class="muted">Cost uses paid-tier prices; on the free tier the actual charge is $0. Output includes thinking tokens.</p>`;
  const tasks = [...new Set(result.rows.map(r => r.task))];
  $("taskTable").innerHTML = `<table><tr><th>Task</th>${result.models.map(m => `<th><code>${m}</code></th>`).join("")}</tr>${tasks.map(t => `<tr><td>${t}</td>${result.models.map(m => {
    const r = result.rows.find(x => x.model === m && x.task === t);
    if (!r) return "<td></td>";
    const cls = r.success ? "pass" : r.validAfterRetry ? "warn" : "fail";
    const mark = r.success ? "✓" : r.validAfterRetry ? "valid, checks failed" : "✗";
    return `<td class="${cls}">${mark} · ${r.latencyS.toFixed(2)} s${r.attempts > 1 ? " · retried" : ""}${r.fails.length ? `<br><small>${r.fails.join("; ")}</small>` : ""}</td>`;
  }).join("")}</tr>`).join("")}</table>`;
  $("results").hidden = false;
}

$("run").onclick = async () => {
  const s = await getAiSettings();
  const key = $("apiKey").value.trim() || s.apiKey;
  if (!key) { $("now").textContent = "Add your API key above first."; return; }
  const models = [$("modelA").value.trim(), $("modelB").value.trim()].filter(Boolean);
  await setAiSettings({ compareModels: models });
  $("run").disabled = true; $("stop").hidden = false; $("progress").hidden = false; $("results").hidden = true;
  const ctrl = new AbortController();
  $("stop").onclick = () => ctrl.abort();
  try {
    lastResult = await runBaseline({
      apiKey: key, models, base: s.aiBase, signal: ctrl.signal, gapMs: 800,
      onEvent: e => {
        if (e.type === "attempt") { $("stream").textContent = ""; $("now").textContent = `${e.model} · ${e.task}${e.n > 1 ? " · retry with error message" : ""}`; }
        if (e.type === "text") { $("stream").textContent = e.text; $("stream").scrollTop = 1e9; }
      },
      onProgress: ({ i, total, row }) => {
        $("bar").style.width = `${(100 * i) / total}%`;
        $("now").textContent = `${i}/${total} done · last: ${row.model} · ${row.task} · ${row.success ? "✓" : "✗"} ${row.latencyS.toFixed(2)} s`;
      },
    });
    $("now").textContent = `Done: ${lastResult.rows.length} runs.`;
    renderTables(lastResult);
    await chrome.storage.local.set({ lastBenchmark: lastResult });
  } catch (e) {
    $("now").textContent = `Stopped: ${e.message}`;
  } finally {
    $("run").disabled = false; $("stop").hidden = true;
  }
};

$("copyMd").onclick = async () => {
  if (!lastResult) return;
  await navigator.clipboard.writeText(`${markdownTable(lastResult)}\n\n${perTaskTable(lastResult)}\n`);
  $("copyMsg").textContent = "Copied.";
};
$("downloadJson").onclick = () => {
  if (!lastResult) return;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(lastResult, null, 2)], { type: "application/json" }));
  a.download = "results.json";
  a.click();
};

(async () => {
  await load();
  const { lastBenchmark } = await chrome.storage.local.get("lastBenchmark");
  if (lastBenchmark) { lastResult = lastBenchmark; renderTables(lastBenchmark); $("now").textContent = `Last run: ${new Date(lastBenchmark.date).toLocaleString()}`; }
})();
