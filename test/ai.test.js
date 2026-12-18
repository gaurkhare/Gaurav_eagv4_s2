import { test } from "node:test";
import assert from "node:assert/strict";
import { ORGANIZE_SCHEMA, validateOrganize, parseJsonReply } from "../lib/ai/schema.js";
import { buildBody, sseEvents, streamGenerate, _resetGeminiCache } from "../lib/ai/gemini.js";
import { organizeTabs, tabLines, retryPrompt } from "../lib/ai/organize.js";
import { costOf, fmtUsd } from "../lib/ai/pricing.js";
import { TASKS, checkTask } from "../eval/baseline-tasks.js";
import { summarize, markdownTable, perTaskTable } from "../eval/run-baseline.js";

function streamFromStrings(chunks) {
  const enc = new TextEncoder();
  return new ReadableStream({
    start(ctrl) {
      for (const c of chunks) ctrl.enqueue(enc.encode(c));
      ctrl.close();
    },
  });
}

function sseResponse(events, status = 200) {
  const chunks = events.map(ev => `data: ${typeof ev === "string" ? ev : JSON.stringify(ev)}\n\n`);
  return new Response(streamFromStrings(chunks), { status, headers: { "content-type": "text/event-stream" } });
}

test("validateOrganize accepts a valid reply covering every tab once", () => {
  const reply = {
    session_name: "EAG course + Goa trip",
    summary: "Course reading alongside flight and hotel tabs for Goa.",
    groups: [
      { name: "EAG Course", color: "blue", tabs: [0, 1] },
      { name: "Goa Trip", color: "green", tabs: [2, 3] },
    ],
  };
  assert.deepEqual(validateOrganize(reply, 4), []);
});

test("validateOrganize catches missing, duplicate, out-of-range tabs and schema violations", () => {
  const bad = {
    session_name: "Ok name",
    summary: "Short summary.",
    extra: 1,
    groups: [
      { name: "Work", color: "neon", tabs: [0, 1] },
      { name: "work", color: "blue", tabs: [1, 9] },
    ],
  };
  const errs = validateOrganize(bad, 4);
  assert.ok(errs.some(e => e.includes('Unexpected field "extra"')));
  assert.ok(errs.some(e => e.includes("used twice")));
  assert.ok(errs.some(e => e.includes("color must be one of")));
  assert.ok(errs.some(e => e.includes("out of range")));
  assert.ok(errs.some(e => e.includes("Tab 1 is in both")));
  assert.ok(errs.some(e => e.includes("Tabs 2, 3 are not in any group")));
});

test("parseJsonReply handles raw JSON, markdown fences and invalid JSON", () => {
  assert.deepEqual(parseJsonReply('{"a": 1}'), { value: { a: 1 }, error: null });
  assert.deepEqual(parseJsonReply("```json\n{\"a\": 2}\n```"), { value: { a: 2 }, error: null });
  const bad = parseJsonReply("not json");
  assert.equal(bad.value, null);
  assert.match(bad.error, /not valid JSON/);
});

test("sseEvents parses chunked SSE payloads across split frames and skips [DONE]", async () => {
  const stream = streamFromStrings([
    'data: {"n":',
    '1}\n\ndata: {"n":2}\r\n\r\n',
    'data: [DONE]\n\n',
  ]);
  const got = [];
  for await (const ev of sseEvents(stream)) got.push(ev);
  assert.deepEqual(got, [{ n: 1 }, { n: 2 }]);
});

test("buildBody formats schema modes and thinkingConfig for Gemini 2.x vs 3.x", () => {
  const b3 = buildBody({ contents: [], schema: ORGANIZE_SCHEMA, mode: "responseJsonSchema", model: "gemini-3.5-flash", thinking: "low" });
  assert.ok(b3.generationConfig.responseJsonSchema);
  assert.deepEqual(b3.generationConfig.thinkingConfig, { thinkingLevel: "low" });

  const b2 = buildBody({ contents: [], schema: ORGANIZE_SCHEMA, mode: "responseSchema", model: "gemini-2.5-flash", thinking: "off" });
  assert.ok(b2.generationConfig.responseSchema);
  assert.equal(b2.generationConfig.responseSchema.additionalProperties, undefined);
  assert.deepEqual(b2.generationConfig.thinkingConfig, { thinkingBudget: 0 });

  const bMime = buildBody({ contents: [], schema: ORGANIZE_SCHEMA, mode: "mimeOnly", model: "gemini-3.1-flash-lite", thinking: "" });
  assert.equal(bMime.generationConfig.responseJsonSchema, undefined);
  assert.equal(bMime.generationConfig.responseSchema, undefined);
  assert.equal(bMime.generationConfig.thinkingConfig, undefined);
});

test("streamGenerate falls back on unsupported schema/thinking fields and caches the working mode", async () => {
  _resetGeminiCache();
  const seenModes = [];
  const fetchImpl = async (_url, init) => {
    const body = JSON.parse(init.body);
    const gc = body.generationConfig;
    seenModes.push({
      hasJsonSchema: "responseJsonSchema" in gc,
      hasSchema: "responseSchema" in gc,
      hasThinking: "thinkingConfig" in gc,
    });
    if ("thinkingConfig" in gc) {
      return new Response(JSON.stringify({ error: { message: "Unknown name \"thinkingConfig\"" } }), { status: 400 });
    }
    if ("responseJsonSchema" in gc) {
      return new Response(JSON.stringify({ error: { message: "Unknown name \"responseJsonSchema\"" } }), { status: 400 });
    }
    return sseResponse([
      { candidates: [{ content: { parts: [{ text: '{"ok":true}' }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } },
    ]);
  };

  const r1 = await streamGenerate({ apiKey: "k", model: "test-fallback-model", contents: [{ role: "user", parts: [{ text: "hi" }] }], schema: ORGANIZE_SCHEMA, fetchImpl });
  assert.equal(r1.mode, "responseSchema");
  assert.equal(r1.text, '{"ok":true}');
  assert.equal(seenModes.length, 3);

  // Second call should reuse cached mode & noThinkingCfg directly (only 1 request).
  const r2 = await streamGenerate({ apiKey: "k", model: "test-fallback-model", contents: [{ role: "user", parts: [{ text: "hi" }] }], schema: ORGANIZE_SCHEMA, fetchImpl });
  assert.equal(r2.mode, "responseSchema");
  assert.equal(seenModes.length, 4);
});

test("streamGenerate retries HTTP 429 with server retryDelay and skips thought parts", async () => {
  _resetGeminiCache();
  let calls = 0;
  const waits = [];
  const fetchImpl = async () => {
    calls++;
    if (calls === 1) {
      return new Response(JSON.stringify({ error: { message: "Quota exceeded", details: [{ retryDelay: "1.5s" }] } }), { status: 429 });
    }
    return sseResponse([
      { candidates: [{ content: { parts: [{ thought: true, text: "thinking..." }, { text: '{"a":' }] } }] },
      { candidates: [{ content: { parts: [{ text: "1}" }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20, thoughtsTokenCount: 30 } },
    ]);
  };
  const r = await streamGenerate({
    apiKey: "k", model: "gemini-3.5-flash", contents: [{ role: "user", parts: [{ text: "go" }] }],
    fetchImpl, sleep: async ms => waits.push(ms),
  });
  assert.equal(calls, 2);
  assert.deepEqual(waits, [1500]);
  assert.equal(r.text, '{"a":1}');
  assert.equal(r.rateLimitRetries, 1);
  assert.deepEqual(r.usage, { input: 100, output: 20, thoughts: 30 });
});

test("organizeTabs streams deltas, validates on first try, and computes cost with thinking tokens", async () => {
  _resetGeminiCache();
  const reply = {
    session_name: "React Debugging",
    summary: "Docs and Stack Overflow for a React hook bug.",
    groups: [{ name: "React Docs", color: "blue", tabs: [0, 1] }],
  };
  const json = JSON.stringify(reply);
  const fetchImpl = async () => sseResponse([
    { candidates: [{ content: { parts: [{ text: json.slice(0, 30) }] } }] },
    { candidates: [{ content: { parts: [{ text: json.slice(30) }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 100, thoughtsTokenCount: 50 } },
  ]);

  const events = [];
  const res = await organizeTabs({
    tabs: [
      { title: "React Quick Start", url: "https://react.dev/learn" },
      { title: "useEffect - React", url: "https://react.dev/reference/react/useEffect" },
    ],
    apiKey: "k", model: "gemini-3.5-flash", fetchImpl, onEvent: e => events.push(e),
  });
  assert.equal(res.ok, true);
  assert.equal(res.firstTryValid, true);
  assert.equal(res.attempts.length, 1);
  assert.ok(events.filter(e => e.type === "text").length >= 2);
  assert.equal(res.cost, costOf("gemini-3.5-flash", { input: 1000, output: 100, thoughts: 50 }));
  assert.equal(fmtUsd(res.cost), "$0.00285");
  assert.match(tabLines([{ title: "Home", url: "https://www.example.com/a/b?x=1" }]), /0\. Home \| example\.com\/a\/b\?x=1/);
});

test("organizeTabs retries once with the validation error and recovers on attempt 2", async () => {
  _resetGeminiCache();
  const seenBodies = [];
  const badReply = {
    session_name: "Mixed Tabs",
    summary: "Two topics.",
    groups: [{ name: "Topic A", color: "blue", tabs: [0] }], // missing tab 1
  };
  const fixedReply = {
    session_name: "Mixed Tabs",
    summary: "Two topics.",
    groups: [
      { name: "Topic A", color: "blue", tabs: [0] },
      { name: "Topic B", color: "green", tabs: [1] },
    ],
  };
  const fetchImpl = async (_url, init) => {
    const body = JSON.parse(init.body);
    seenBodies.push(body);
    const out = seenBodies.length === 1 ? badReply : fixedReply;
    return sseResponse([
      { candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 40 } },
    ]);
  };

  const res = await organizeTabs({
    tabs: [
      { title: "Tab 0", url: "https://a.example.com" },
      { title: "Tab 1", url: "https://b.example.com" },
    ],
    apiKey: "k", model: "gemini-3.1-flash-lite", fetchImpl,
  });
  assert.equal(res.ok, true);
  assert.equal(res.firstTryValid, false);
  assert.equal(res.attempts.length, 2);
  assert.match(res.attempts[0].errors[0], /Tab 1 is not in any group/);
  // Second request includes original user message, model's bad reply, and retry prompt with error.
  assert.equal(seenBodies[1].contents.length, 3);
  assert.equal(seenBodies[1].contents[2].parts[0].text, retryPrompt(res.attempts[0].errors));
});

test("checkTask, summarize, and markdown table formatters score baseline tasks accurately", () => {
  const t = TASKS.find(x => x.id === "course-and-trip");
  const good = { groups: [{ name: "Course", color: "blue", tabs: [0, 1, 2, 3] }, { name: "Goa", color: "green", tabs: [4, 5, 6] }] };
  assert.deepEqual(checkTask(t, good), []);

  const wrong = { groups: [{ name: "All", color: "grey", tabs: [0, 1, 2, 3, 4, 5, 6] }] };
  const fails = checkTask(t, wrong);
  assert.ok(fails.some(f => f.includes("expected 2-3 groups")));
  assert.ok(fails.some(f => f.includes("different groups")));

  const rows = [
    { model: "mA", task: "course-and-trip", success: true, validFirstTry: true, validAfterRetry: true, attempts: 1, latencyS: 1.2, firstTokenS: 0.4, tokensIn: 400, tokensOut: 100, tokensThinking: 20, cost: 0.001, fails: [] },
    { model: "mB", task: "course-and-trip", success: false, validFirstTry: false, validAfterRetry: true, attempts: 2, latencyS: 2.5, firstTokenS: 0.3, tokensIn: 800, tokensOut: 200, tokensThinking: 0, cost: 0.0005, fails: ["expected 2-3 groups, got 1"] },
  ];
  const result = { date: "2026-12-18T00:00:00Z", models: ["mA", "mB"], taskCount: 1, rows, summary: summarize(rows, ["mA", "mB"]) };
  assert.equal(result.summary[0].success, 1);
  assert.equal(result.summary[1].retries, 1);
  const md = markdownTable(result);
  assert.match(md, /\| `mA` \| 1\/1 \(100%\) \|/);
  assert.match(md, /Cost \(1 tasks\)/);
  const pt = perTaskTable(result);
  assert.match(pt, /✅ 1\.2 s/);
  assert.match(pt, /⚠️ 2\.5 s, retried/);
});

test("a hung request times out, is retried once, then reported as an API error", async () => {
  _resetGeminiCache();
  let calls = 0;
  const hang = (url, init) => { calls++; return new Promise((_, rej) => init.signal.addEventListener("abort", () => rej(new Error("aborted")))); };
  await assert.rejects(
    streamGenerate({ apiKey: "k", model: "m", contents: [], fetchImpl: hang, timeoutMs: 30 }),
    /Timed out after 0.03 s/);
  assert.equal(calls, 2);
});
