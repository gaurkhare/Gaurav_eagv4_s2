// End-to-end test for Assignment 2 ("Organize with AI" and the in-browser
// baseline benchmark) against a local fake Gemini SSE server.
// Run: npm run e2e:ai
// (CHROME=/path/to/chrome to choose the browser binary.)
import { chromium } from "playwright";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { TASKS } from "../eval/baseline-tasks.js";

const ext = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");
const checks = [];
const check = (name, ok, detail = "") => {
  checks.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  (" + detail + ")" : ""}`);
};

// Local pages so the browser has real tab titles & URLs with no internet needed.
const pageServer = http.createServer((req, res) => {
  const title = decodeURIComponent(req.url.slice(1)).replace(/-/g, " ");
  res.writeHead(200, { "content-type": "text/html" });
  res.end(`<title>${title}</title><h1>${title}</h1>`);
}).listen(0, "127.0.0.1");
await new Promise(r => pageServer.once("listening", r));
const pageBase = `http://127.0.0.1:${pageServer.address().port}`;

// Local fake Gemini SSE server:
// - For Test key: returns {"ok": true}
// - For popup Organize with AI: streams slowly; attempt 1 leaves tab 5 out on
//   purpose so validation catches it and retries with the error message.
// - In "alwaysFail" mode: returns invalid JSON on every attempt.
// - For benchmark runs: returns a valid grouping that satisfies each task's checks.
let alwaysFail = false;
const recordedPrompts = [];

function buildPassingGroupingForTask(promptText) {
  for (const t of TASKS) {
    if (promptText.includes(t.tabs[0].title) && promptText.includes(`has ${t.tabs.length} tabs`)) {
      // Build groups from t.checks.together + place remaining tabs in valid groups.
      const used = new Set();
      const colors = ["blue", "green", "purple", "orange", "cyan", "pink", "yellow", "red"];
      const groups = [];
      for (const set of t.checks.together || []) {
        const tabs = set.filter(i => !used.has(i));
        tabs.forEach(i => used.add(i));
        if (tabs.length) groups.push({ name: `Group ${groups.length + 1}`, color: colors[groups.length % colors.length], tabs });
      }
      const rest = [];
      for (let i = 0; i < t.tabs.length; i++) if (!used.has(i)) rest.push(i);
      if (rest.length) {
        const [, maxG] = t.checks.groups || [1, 8];
        if (groups.length < maxG) groups.push({ name: "Other", color: colors[groups.length % colors.length], tabs: rest });
        else groups[0].tabs.push(...rest);
      }
      return { session_name: `Session: ${t.id}`, summary: t.about, groups };
    }
  }
  return null;
}

const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, x-goog-api-key", "access-control-allow-methods": "POST, OPTIONS" };
const geminiServer = http.createServer((req, res) => {
  // Extension pages need CORS to reach a local server (the manifest only allows googleapis.com).
  if (req.method === "OPTIONS") { res.writeHead(204, CORS); return res.end(); }
  let raw = "";
  req.on("data", c => { raw += c; });
  req.on("end", async () => {
    const body = JSON.parse(raw || "{}");
    const contents = body.contents || [];
    const lastText = contents.at(-1)?.parts?.[0]?.text || "";
    const firstText = contents[0]?.parts?.[0]?.text || "";
    recordedPrompts.push({ url: req.url, turns: contents.length, lastText });

    let replyObj;
    let slow = false;
    if (firstText.includes('{"ok": true}')) {
      replyObj = { ok: true };
    } else if (alwaysFail) {
      replyObj = { session_name: "Broken", summary: "Missing all tabs.", groups: [{ name: "Only", color: "blue", tabs: [0] }] };
    } else {
      const benchReply = buildPassingGroupingForTask(firstText);
      if (benchReply) {
        replyObj = benchReply;
      } else {
        // Popup Organize with AI (6 tabs: 0..2 course, 3..5 Goa).
        slow = true;
        if (contents.length === 1) {
          // Deliberately omit tab 5 on attempt 1!
          replyObj = {
            session_name: "Course + Goa Trip",
            summary: "EAG study tabs and Goa travel planning.",
            groups: [
              { name: "EAG Course", color: "blue", tabs: [0, 1, 2] },
              { name: "Goa Trip", color: "green", tabs: [3, 4] },
            ],
          };
        } else {
          replyObj = {
            session_name: "Course + Goa Trip",
            summary: "EAG study tabs and Goa travel planning.",
            groups: [
              { name: "EAG Course", color: "blue", tabs: [0, 1, 2] },
              { name: "Goa Trip", color: "green", tabs: [3, 4, 5] },
            ],
          };
        }
      }
    }

    res.writeHead(200, { ...CORS, "content-type": "text/event-stream", "cache-control": "no-cache" });
    const text = JSON.stringify(replyObj);
    const step = slow ? 22 : text.length;
    for (let i = 0; i < text.length; i += step) {
      const piece = text.slice(i, i + step);
      const isLast = i + step >= text.length;
      const ev = {
        candidates: [{ content: { parts: [{ text: piece }] }, ...(isLast ? { finishReason: "STOP" } : {}) }],
        ...(isLast ? { usageMetadata: { promptTokenCount: 250, candidatesTokenCount: 90, thoughtsTokenCount: 20 } } : {}),
      };
      res.write(`data: ${JSON.stringify(ev)}\n\n`);
      if (slow && !isLast) await new Promise(r => setTimeout(r, 45));
    }
    res.end();
  });
}).listen(0, "127.0.0.1");
await new Promise(r => geminiServer.once("listening", r));
const aiBase = `http://127.0.0.1:${geminiServer.address().port}/v1beta`;

const ctx = await chromium.launchPersistentContext("/tmp/tss-ai-profile-" + Date.now(), {
  headless: true,
  executablePath: process.env.CHROME || undefined,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--headless=new"],
  acceptDownloads: true,
});
let [sw] = ctx.serviceWorkers();
if (!sw) sw = await ctx.waitForEvent("serviceworker");
const id = new URL(sw.url()).host;
const inSW = (fn, arg) => sw.evaluate(fn, arg);

// 1. Settings page saves key/model and Test key works against local fake Gemini.
const opts = await ctx.newPage();
await opts.goto(`chrome-extension://${id}/options/options.html`);
await opts.evaluate(base => chrome.storage.local.set({ aiBase: base }), aiBase);
await opts.fill("#apiKey", "fake-test-key");
await opts.fill("#model", "gemini-3.5-flash");
await opts.fill("#modelA", "gemini-3.5-flash");
await opts.fill("#modelB", "gemini-3.1-flash-lite");
await opts.click("#saveSettings");
await opts.waitForTimeout(150);
await opts.click("#testKey");
await opts.waitForFunction(() => document.getElementById("settingsMsg").textContent.includes("✓ Key works"));
check("Settings save and Test key succeeds", (await opts.textContent("#settingsMsg")).includes("✓ Key works"));

// Create a window with 6 tabs (3 course + 3 Goa) and open the popup in it.
const urls = [
  `${pageBase}/EAG-Session-2-LLM-Internals`,
  `${pageBase}/Gemini-Structured-Output-Docs`,
  `${pageBase}/GPT-Tokenizer-Video`,
  `${pageBase}/Goa-Flights-Mumbai-to-Goa`,
  `${pageBase}/Candolim-Goa-Hotels`,
  `${pageBase}/North-Goa-Beaches-Guide`,
];
const winId = await inSW(async urls => {
  const w = await chrome.windows.create({ url: urls[0] });
  for (const u of urls.slice(1)) await chrome.tabs.create({ windowId: w.id, url: u });
  return w.id;
}, urls);
await new Promise(r => setTimeout(r, 600));

const popup = await ctx.newPage();
await popup.goto(`chrome-extension://${id}/popup/popup.html`);
await inSW(async ({ wid, id }) => {
  const [t] = await chrome.tabs.query({ url: `chrome-extension://${id}/popup/popup.html` });
  await chrome.tabs.move(t.id, { windowId: wid, index: -1 });
  await chrome.tabs.update(t.id, { active: true });
}, { wid: winId, id });
await popup.reload();

// 2–5. Click Organize with AI: observe streaming, validation error on missing tab 5, retry, final result.
const observedLengths = [];
const poll = setInterval(async () => {
  try {
    const len = await popup.evaluate(() => document.getElementById("aiStream").textContent.length);
    if (len > 0) observedLengths.push(len);
  } catch { /* ignore */ }
}, 30);

await popup.click("#aiOrganize");
await popup.waitForSelector("#aiResult:not([hidden])", { timeout: 15000 });
clearInterval(poll);

const distinctLengths = new Set(observedLengths);
check("Reply streams incrementally into popup", distinctLengths.size >= 2, `${distinctLengths.size} progressive stream snapshots`);

const retryReq = recordedPrompts.find(p => p.turns === 3);
check("Validation catches missing tab 5 on attempt 1", !!retryReq && retryReq.lastText.includes("Tab 5 is not in any group"));
check("Retry sends error back and succeeds on attempt 2", (await popup.textContent("#aiStatus")).includes("Valid after one retry"));

const statsText = await popup.textContent("#aiStats");
const groupChips = await popup.$$eval("#aiGroups .chip", els => els.map(e => e.textContent));
check(
  "Popup renders validated groups, name, summary and stats",
  (await popup.textContent("#aiName")).includes("Course + Goa Trip") &&
    groupChips.length === 2 &&
    statsText.includes("2 attempts") &&
    statsText.includes("tokens"),
  statsText
);

// 6. Group tabs builds real Chrome tab groups.
await popup.click("#aiApply");
await popup.waitForTimeout(400);
const chromeGroups = await inSW(async wid => {
  const gs = await chrome.tabGroups.query({ windowId: wid });
  const ts = await chrome.tabs.query({ windowId: wid });
  return gs.map(g => ({ title: g.title, color: g.color, count: ts.filter(t => t.groupId === g.id).length }));
}, winId);
check(
  "Group tabs creates real Chrome tab groups",
  chromeGroups.length === 2 &&
    chromeGroups.some(g => g.title === "EAG Course" && g.color === "blue" && g.count === 3) &&
    chromeGroups.some(g => g.title === "Goa Trip" && g.color === "green" && g.count === 3),
  JSON.stringify(chromeGroups)
);

// 7. Save as session stores the AI-organized session and renders a card.
await popup.click("#aiSave");
await popup.waitForSelector(".card");
const cardText = await popup.textContent(".card");
check("Save as session creates a session card with AI name and groups", cardText.includes("Course + Goa Trip") && cardText.includes("2 groups"));

// 8. If both attempts fail validation, nothing in the browser changes.
alwaysFail = true;
const groupsBeforeFail = JSON.stringify(chromeGroups);
await popup.click("#aiOrganize");
await popup.waitForFunction(() => document.getElementById("aiStatus").textContent.includes("Still invalid after one retry"));
const groupsAfterFail = JSON.stringify(await inSW(async wid => {
  const gs = await chrome.tabGroups.query({ windowId: wid });
  const ts = await chrome.tabs.query({ windowId: wid });
  return gs.map(g => ({ title: g.title, color: g.color, count: ts.filter(t => t.groupId === g.id).length }));
}, winId));
check("Persistent invalid JSON fails cleanly without modifying tabs", groupsBeforeFail === groupsAfterFail);
alwaysFail = false;

// 9–11. Options page Baseline benchmark runs 12 tasks × 2 models, renders tables, exports JSON.
await opts.bringToFront();
await opts.click("#run");
await opts.waitForSelector("#results:not([hidden])", { timeout: 60000 });
const doneText = await opts.textContent("#now");
check("Benchmark runs all 12 tasks across both models", doneText.includes(`Done: ${TASKS.length * 2} runs`), doneText);

const summaryText = await opts.textContent("#summaryTable");
const taskRows = await opts.$$("#taskTable tr");
check(
  "Benchmark renders summary and per-task tables",
  summaryText.includes("gemini-3.5-flash") && summaryText.includes("gemini-3.1-flash-lite") && taskRows.length === TASKS.length + 1,
  `${taskRows.length - 1} task rows`
);

const [dl] = await Promise.all([opts.waitForEvent("download"), opts.click("#downloadJson")]);
const dlPath = `/tmp/tss-bench-${Date.now()}.json`;
await dl.saveAs(dlPath);
const savedBench = await opts.evaluate(async () => (await chrome.storage.local.get("lastBenchmark")).lastBenchmark);
check("Benchmark persists lastBenchmark and downloads results.json", savedBench?.rows?.length === TASKS.length * 2 && dl.suggestedFilename() === "results.json");

const passed = checks.filter(c => c.ok).length;
console.log(`\n${passed}/${checks.length} AI e2e checks passed`);
await ctx.close();
geminiServer.close();
pageServer.close();
process.exit(passed === checks.length ? 0 : 1);
