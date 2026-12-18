// Minimal streaming client for the Gemini API (generativelanguage.googleapis.com).
// Works with any fetch: the browser's in the extension, Node 18+'s in the eval script.

export const DEFAULT_BASE = "https://generativelanguage.googleapis.com/v1beta";

/**
 * Ways to ask for JSON, newest first. If the API rejects a field with HTTP 400,
 * the next one is tried and remembered for that model. Our own validator runs
 * on every reply either way, so a model that ignores the schema is still caught.
 */
const SCHEMA_MODES = ["responseJsonSchema", "responseSchema", "mimeOnly"];
const workingMode = new Map();   // model -> index into SCHEMA_MODES
const noThinkingCfg = new Set(); // models that rejected thinkingConfig

/** Gemini's older responseSchema is an OpenAPI subset without additionalProperties. */
function toOpenApi(schema) {
  if (Array.isArray(schema)) return schema.map(toOpenApi);
  if (!schema || typeof schema !== "object") return schema;
  const out = {};
  for (const [k, v] of Object.entries(schema)) {
    if (k === "additionalProperties") continue;
    out[k] = typeof v === "object" ? toOpenApi(v) : v;
  }
  return out;
}

export function buildBody({ contents, system, schema, mode, model, thinking = "low", maxOutputTokens = 2048, temperature }) {
  const generationConfig = { responseMimeType: "application/json", maxOutputTokens };
  if (temperature !== undefined) generationConfig.temperature = temperature;
  if (schema && mode === "responseJsonSchema") generationConfig.responseJsonSchema = schema;
  if (schema && mode === "responseSchema") generationConfig.responseSchema = toOpenApi(schema);
  if (thinking && !noThinkingCfg.has(model)) {
    // Gemini 3.x takes a level; 2.5 takes a token budget.
    generationConfig.thinkingConfig = /^gemini-2\./.test(model)
      ? { thinkingBudget: thinking === "off" ? 0 : 512 }
      : { thinkingLevel: thinking === "off" ? "minimal" : thinking };
  }
  const body = { contents, generationConfig };
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  return body;
}

/** Split an SSE stream into the JSON payloads of its `data:` lines. */
export async function* sseEvents(readable) {
  const reader = readable.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    buf += done ? dec.decode() : dec.decode(value, { stream: true });
    let i;
    while ((i = buf.search(/\r?\n\r?\n/)) >= 0) {
      const block = buf.slice(0, i);
      buf = buf.slice(i).replace(/^\r?\n\r?\n/, "");
      const data = block.split(/\r?\n/).filter(l => l.startsWith("data:")).map(l => l.slice(5).trimStart()).join("\n");
      if (data && data !== "[DONE]") yield JSON.parse(data);
    }
    if (done) {
      const data = buf.split(/\r?\n/).filter(l => l.startsWith("data:")).map(l => l.slice(5).trimStart()).join("\n");
      if (data && data !== "[DONE]") yield JSON.parse(data);
      return;
    }
  }
}

export class GeminiError extends Error {
  constructor(message, status, retryAfterMs) { super(message); this.status = status; this.retryAfterMs = retryAfterMs; }
}

async function readError(res) {
  let msg = `HTTP ${res.status}`;
  let retryAfterMs;
  try {
    const j = await res.json();
    const e = Array.isArray(j) ? j[0]?.error : j?.error;
    if (e?.message) msg = `${msg}: ${e.message}`;
    const info = (e?.details || []).find(d => d.retryDelay);
    if (info) retryAfterMs = parseFloat(info.retryDelay) * 1000;
  } catch { /* not JSON */ }
  return new GeminiError(msg, res.status, retryAfterMs);
}

/**
 * Stream one reply. onText(delta, fullTextSoFar) is called as text arrives.
 * Returns { text, usage: { input, output, thoughts }, ms, firstTokenMs, finishReason, mode }.
 */
export async function streamGenerate({
  apiKey, model, contents, system, schema, onText, thinking = "low",
  base = DEFAULT_BASE, fetchImpl = globalThis.fetch, signal, maxRateLimitRetries = 3, sleep = ms => new Promise(r => setTimeout(r, ms)),
  timeoutMs = 90000, maxNetworkRetries = 1,
}) {
  if (!apiKey) throw new GeminiError("No Gemini API key set. Add one in the extension's settings.", 401);
  let modeIdx = workingMode.get(model) ?? 0;
  let rateLimited = 0, networkRetries = 0;
  for (;;) {
    const mode = SCHEMA_MODES[modeIdx];
    const body = buildBody({ contents, system, schema, mode, model, thinking });
    const t0 = Date.now();
    // Each request gets its own deadline, so a hung connection can't stall a run for minutes.
    const timer = new AbortController();
    const timeout = setTimeout(() => timer.abort(), timeoutMs);
    const reqSignal = signal ? AbortSignal.any([signal, timer.signal]) : timer.signal;
    let res, out;
    try {
      res = await fetchImpl(`${base}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify(body),
        signal: reqSignal,
      });
      out = res.ok ? await readStream(res, t0) : null;
    } catch (e) {
      if (signal?.aborted) throw e;
      if (networkRetries < maxNetworkRetries) { networkRetries++; continue; }
      throw new GeminiError(timer.signal.aborted ? `Timed out after ${timeoutMs / 1000} s` : `Network error: ${e.message}`, 0);
    } finally { clearTimeout(timeout); }
    if (out) { workingMode.set(model, modeIdx); return { ...out, mode, rateLimitRetries: rateLimited, networkRetries }; }
    if (!res.ok) {
      const err = await readError(res);
      if (res.status === 400 && /thinking/i.test(err.message) && !noThinkingCfg.has(model)) { noThinkingCfg.add(model); continue; }
      if (res.status === 400 && modeIdx < SCHEMA_MODES.length - 1 && /response_?json_?schema|response_?schema|unknown name|invalid json payload|schema/i.test(err.message)) { modeIdx++; continue; }
      if ((res.status === 429 || res.status === 503) && rateLimited < maxRateLimitRetries) {
        rateLimited++;
        await sleep(Math.min(err.retryAfterMs ?? 2000 * 2 ** rateLimited, 60000));
        continue;
      }
      throw err;
    }
  }

  async function readStream(res, t0) {
    let text = "", firstTokenMs = null, finishReason = null;
    const usage = { input: 0, output: 0, thoughts: 0 };
    for await (const ev of sseEvents(res.body)) {
      if (ev.error) throw new GeminiError(ev.error.message || "Stream error", ev.error.code);
      const cand = ev.candidates?.[0];
      for (const p of cand?.content?.parts || []) {
        if (p.thought || typeof p.text !== "string") continue;
        if (firstTokenMs === null) firstTokenMs = Date.now() - t0;
        text += p.text;
        onText?.(p.text, text);
      }
      if (cand?.finishReason) finishReason = cand.finishReason;
      const u = ev.usageMetadata;
      if (u) {
        usage.input = u.promptTokenCount ?? usage.input;
        usage.output = u.candidatesTokenCount ?? usage.output;
        usage.thoughts = u.thoughtsTokenCount ?? usage.thoughts;
      }
    }
    return { text, usage, ms: Date.now() - t0, firstTokenMs, finishReason };
  }
}

/** For tests. */
export function _resetGeminiCache() { workingMode.clear(); noThinkingCfg.clear(); }
