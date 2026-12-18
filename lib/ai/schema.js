// The JSON the model must return, and a validator that checks every reply.
// No dependencies, so the same code runs in the extension and in Node.

import { GROUP_COLORS } from "../sessions.js";

export const MAX_GROUPS = 8;

/** JSON Schema sent to the model (only keywords Gemini supports). */
export const ORGANIZE_SCHEMA = {
  type: "object",
  properties: {
    session_name: { type: "string", description: "Short name for the whole window, 3 to 60 characters, e.g. 'EAG course + Goa trip'." },
    summary: { type: "string", description: "One sentence (max 200 characters) saying what this window is for." },
    groups: {
      type: "array",
      minItems: 1,
      maxItems: MAX_GROUPS,
      items: {
        type: "object",
        properties: {
          name: { type: "string", description: "Tab group label, 1 to 24 characters." },
          color: { type: "string", enum: GROUP_COLORS },
          tabs: { type: "array", minItems: 1, items: { type: "integer", minimum: 0 }, description: "Indices of the tabs in this group." },
        },
        required: ["name", "color", "tabs"],
        additionalProperties: false,
      },
    },
  },
  required: ["session_name", "summary", "groups"],
  additionalProperties: false,
};

const LIMITS = { session_name: [3, 60], summary: [1, 200], name: [1, 24] };

/**
 * Validate a parsed reply against the schema and the rules the schema can't
 * express (every tab in exactly one group, unique group names).
 * Returns a list of readable errors; empty means valid.
 */
export function validateOrganize(obj, tabCount) {
  const errs = [];
  const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);
  if (!isObj(obj)) return ["Top level must be a JSON object."];

  const allowed = ["session_name", "summary", "groups"];
  for (const k of Object.keys(obj)) if (!allowed.includes(k)) errs.push(`Unexpected field "${k}".`);
  for (const k of allowed) if (!(k in obj)) errs.push(`Missing required field "${k}".`);

  for (const k of ["session_name", "summary"]) {
    if (!(k in obj)) continue;
    const v = obj[k];
    const [lo, hi] = LIMITS[k];
    if (typeof v !== "string") errs.push(`"${k}" must be a string.`);
    else if (v.trim().length < lo || v.length > hi) errs.push(`"${k}" must be ${lo} to ${hi} characters (got ${v.trim().length}).`);
  }

  if (!("groups" in obj)) return errs;
  const groups = obj.groups;
  if (!Array.isArray(groups)) { errs.push(`"groups" must be an array.`); return errs; }
  if (groups.length < 1 || groups.length > MAX_GROUPS) errs.push(`"groups" must have 1 to ${MAX_GROUPS} items (got ${groups.length}).`);

  const seenTab = new Map();
  const seenName = new Set();
  groups.forEach((g, gi) => {
    const at = `groups[${gi}]`;
    if (!isObj(g)) { errs.push(`${at} must be an object.`); return; }
    for (const k of Object.keys(g)) if (!["name", "color", "tabs"].includes(k)) errs.push(`${at} has unexpected field "${k}".`);
    if (typeof g.name !== "string") errs.push(`${at}.name must be a string.`);
    else {
      const [lo, hi] = LIMITS.name;
      if (g.name.trim().length < lo || g.name.length > hi) errs.push(`${at}.name must be ${lo} to ${hi} characters (got ${g.name.length}).`);
      const key = g.name.trim().toLowerCase();
      if (seenName.has(key)) errs.push(`${at}.name "${g.name}" is used twice; group names must be unique.`);
      seenName.add(key);
    }
    if (!GROUP_COLORS.includes(g.color)) errs.push(`${at}.color must be one of ${GROUP_COLORS.join(", ")} (got ${JSON.stringify(g.color)}).`);
    if (!Array.isArray(g.tabs)) { errs.push(`${at}.tabs must be an array of tab indices.`); return; }
    if (!g.tabs.length) errs.push(`${at}.tabs is empty; every group needs at least one tab.`);
    g.tabs.forEach((t, ti) => {
      if (!Number.isInteger(t)) errs.push(`${at}.tabs[${ti}] must be an integer (got ${JSON.stringify(t)}).`);
      else if (t < 0 || t >= tabCount) errs.push(`${at}.tabs[${ti}] = ${t} is out of range; valid tab indices are 0 to ${tabCount - 1}.`);
      else if (seenTab.has(t)) errs.push(`Tab ${t} is in both groups[${seenTab.get(t)}] and ${at}; each tab must be in exactly one group.`);
      else seenTab.set(t, gi);
    });
  });
  if (Number.isInteger(tabCount)) {
    const missing = [];
    for (let i = 0; i < tabCount; i++) if (!seenTab.has(i)) missing.push(i);
    if (missing.length) errs.push(`${missing.length === 1 ? `Tab ${missing[0]} is` : `Tabs ${missing.join(", ")} are`} not in any group; every tab must be in exactly one group.`);
  }
  return errs;
}

/** Parse model text as JSON. Tolerates a ```json fence, nothing else. */
export function parseJsonReply(text) {
  const t = String(text ?? "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try { return { value: JSON.parse(t), error: null }; }
  catch (e) { return { value: null, error: `Reply is not valid JSON: ${e.message}` }; }
}
