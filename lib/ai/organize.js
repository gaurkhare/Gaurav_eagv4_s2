// "Organize with AI": ask the model to name a window and sort its tabs into
// groups, as JSON that follows ORGANIZE_SCHEMA. Every reply is validated; on
// failure we retry once, sending the model its reply and the exact errors.

import { hostOf } from "../sessions.js";
import { ORGANIZE_SCHEMA, validateOrganize, parseJsonReply } from "./schema.js";
import { streamGenerate } from "./gemini.js";
import { costOf } from "./pricing.js";

export const MAX_ATTEMPTS = 2; // first try + one retry with the error message

export const SYSTEM_PROMPT = `You organise a browser window's tabs into Chrome tab groups.
Return only JSON that matches the given schema:
- session_name: a short, specific name for the whole window (3-60 characters).
- summary: one sentence on what the window is for (max 200 characters).
- groups: 1 to 8 groups. Each has a short label (max 24 characters), a colour, and the indices of its tabs.
Rules: put every tab index in exactly one group. Group by the user's task or topic, not by website.
Use as few groups as make sense; a window about one topic can be a single group. Use different colours for different groups.`;

/** Compact tab list for the prompt: index, title, host and a short path. */
export function tabLines(tabs) {
  return tabs.map((t, i) => {
    let path = "";
    try { const u = new URL(t.url); path = (u.pathname + u.search).slice(0, 60); } catch { /* ignore */ }
    const title = String(t.title || "").replace(/\s+/g, " ").slice(0, 90);
    return `${i}. ${title} | ${hostOf(t.url)}${path === "/" ? "" : path}`;
  }).join("\n");
}

export function firstPrompt(tabs) {
  return `This window has ${tabs.length} tabs (indices 0 to ${tabs.length - 1}):\n${tabLines(tabs)}`;
}

export function retryPrompt(errors) {
  return `Your JSON failed validation:\n- ${errors.join("\n- ")}\nReturn the corrected JSON only, following the schema and the rules.`;
}

/**
 * Run the organise loop.
 * onEvent receives { type: "attempt", n } | { type: "text", delta, text, n } | { type: "invalid", errors, n } | { type: "valid", n }.
 * Returns { ok, value, attempts: [{ text, errors, usage, ms, firstTokenMs }], firstTryValid, ms, usage, cost, error }.
 */
export async function organizeTabs({ tabs, apiKey, model, onEvent = () => {}, ...clientOpts }) {
  const contents = [{ role: "user", parts: [{ text: firstPrompt(tabs) }] }];
  const attempts = [];
  const usage = { input: 0, output: 0, thoughts: 0 };
  const t0 = Date.now();
  let value = null;
  for (let n = 1; n <= MAX_ATTEMPTS; n++) {
    onEvent({ type: "attempt", n });
    let r;
    try {
      r = await streamGenerate({
        apiKey, model, contents, system: SYSTEM_PROMPT, schema: ORGANIZE_SCHEMA,
        onText: (delta, text) => onEvent({ type: "text", delta, text, n }), ...clientOpts,
      });
    } catch (e) {
      return summary({ ok: false, error: e.message, status: e.status });
    }
    for (const k of Object.keys(usage)) usage[k] += r.usage[k] || 0;
    const parsed = parseJsonReply(r.text);
    let errors = parsed.error ? [parsed.error] : validateOrganize(parsed.value, tabs.length);
    if (!errors.length && r.finishReason && !["STOP", "FINISH_REASON_UNSPECIFIED"].includes(r.finishReason)) errors = [`Reply stopped early (${r.finishReason}).`];
    attempts.push({ text: r.text, errors, usage: r.usage, ms: r.ms, firstTokenMs: r.firstTokenMs, mode: r.mode });
    if (!errors.length) { value = parsed.value; onEvent({ type: "valid", n }); break; }
    onEvent({ type: "invalid", errors, n });
    contents.push({ role: "model", parts: [{ text: r.text || "(empty reply)" }] });
    contents.push({ role: "user", parts: [{ text: retryPrompt(errors) }] });
  }
  return summary({ ok: !!value });

  function summary(extra) {
    return {
      value, attempts,
      firstTryValid: attempts.length > 0 && attempts[0].errors.length === 0,
      ms: Date.now() - t0, usage, cost: costOf(model, usage), model,
      ...extra,
    };
  }
}
