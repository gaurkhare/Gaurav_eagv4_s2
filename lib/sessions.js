// Pure logic for Tab Session Saver. No chrome.* calls, so Node can test it.

export const GROUP_COLORS = ["grey", "blue", "red", "yellow", "green", "pink", "purple", "cyan", "orange"];
export const MAX_AUTOSAVES = 5;
export const SCHEMA_VERSION = 1;

// Only reopen ordinary pages. chrome://, javascript:, data: and the like are
// either blocked for extensions or unsafe to replay from an imported file.
const SAVABLE = /^(https?|file|ftp):/i;

export function isSavable(url, ownExtensionId) {
  if (!url) return false;
  if (url === "chrome://newtab/") return false;
  if (ownExtensionId && url.startsWith(`chrome-extension://${ownExtensionId}/`)) return false;
  return SAVABLE.test(url);
}

export function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}

/** A default name like "Thu 10 Dec, 16:40 · github, arxiv, youtube". */
export function defaultName(tabs, now = new Date()) {
  const counts = new Map();
  for (const t of tabs) {
    const host = hostOf(t.url);
    const h = /^[\d.]+$|^localhost$/.test(host) ? host : host.split(".").slice(-2, -1)[0];
    if (h) counts.set(h, (counts.get(h) || 0) + 1);
  }
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([h]) => h);
  const when = now.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return top.length ? `${when} · ${top.join(", ")}` : when;
}

/**
 * Build a session from chrome.tabs.Tab[] and chrome.tabGroups.TabGroup[].
 * Tabs keep their order; group membership is stored as an index into `groups`.
 */
export function makeSession({ tabs, groups = [], name, now = Date.now(), ownExtensionId, id } = {}) {
  const kept = tabs.filter(t => isSavable(t.url || t.pendingUrl, ownExtensionId));
  const usedGroupIds = [...new Set(kept.map(t => t.groupId).filter(g => g !== undefined && g !== -1))];
  const groupIndex = new Map(usedGroupIds.map((gid, i) => [gid, i]));
  const byId = new Map(groups.map(g => [g.id, g]));
  return {
    v: SCHEMA_VERSION,
    id: id || `s_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    name: (name || "").trim() || defaultName(kept, new Date(now)),
    createdAt: now,
    groups: usedGroupIds.map(gid => {
      const g = byId.get(gid) || {};
      return { title: g.title || "", color: GROUP_COLORS.includes(g.color) ? g.color : "grey", collapsed: !!g.collapsed };
    }),
    tabs: kept.map(t => {
      const out = { url: t.url || t.pendingUrl, title: (t.title || "").slice(0, 200) };
      if (t.pinned) out.pinned = true;
      if (groupIndex.has(t.groupId)) out.group = groupIndex.get(t.groupId);
      if (t.favIconUrl && /^https:/.test(t.favIconUrl)) out.icon = t.favIconUrl;
      return out;
    }),
    skipped: tabs.length - kept.length,
  };
}

/** Pinned tabs must come first in a Chrome window; keep relative order otherwise. */
export function restoreOrder(session) {
  const tabs = session.tabs.map((t, i) => ({ ...t, i }));
  return [...tabs.filter(t => t.pinned), ...tabs.filter(t => !t.pinned)];
}

/** Which restored tab positions go into which saved group. */
export function groupPlan(orderedTabs, groups) {
  const plan = groups.map((g, gi) => ({ ...g, positions: [] }));
  orderedTabs.forEach((t, pos) => {
    if (!t.pinned && Number.isInteger(t.group) && plan[t.group]) plan[t.group].positions.push(pos);
  });
  return plan.filter(g => g.positions.length);
}

export function summarize(session) {
  const hosts = new Set(session.tabs.map(t => hostOf(t.url)).filter(Boolean));
  return {
    tabs: session.tabs.length,
    groups: session.groups.length,
    pinned: session.tabs.filter(t => t.pinned).length,
    sites: hosts.size,
  };
}

export function matches(session, query) {
  if (!query) return true;
  const q = query.toLowerCase();
  return session.name.toLowerCase().includes(q) ||
    session.tabs.some(t => t.title.toLowerCase().includes(q) || t.url.toLowerCase().includes(q));
}

/** Keep manual sessions; keep only the newest MAX_AUTOSAVES autosaves. Newest first. */
export function pruneSessions(sessions) {
  const sorted = [...sessions].sort((a, b) => b.createdAt - a.createdAt);
  let auto = 0;
  return sorted.filter(s => !s.auto || ++auto <= MAX_AUTOSAVES);
}

/** Validate and normalise an imported JSON file. Throws with a readable message. */
export function parseImport(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error("That file isn't valid JSON."); }
  const list = Array.isArray(data) ? data : data?.sessions;
  if (!Array.isArray(list)) throw new Error("No sessions found in that file.");
  const out = [];
  for (const s of list) {
    if (!s || !Array.isArray(s.tabs)) continue;
    const tabs = s.tabs.filter(t => t && typeof t.url === "string" && isSavable(t.url))
      .map(t => ({ ...t, title: String(t.title || t.url).slice(0, 200) }));
    if (!tabs.length) continue;
    const groups = Array.isArray(s.groups) ? s.groups.map(g => ({
      title: String(g?.title || ""), color: GROUP_COLORS.includes(g?.color) ? g.color : "grey", collapsed: !!g?.collapsed,
    })) : [];
    tabs.forEach(t => { if (!(Number.isInteger(t.group) && groups[t.group])) delete t.group; });
    out.push({
      v: SCHEMA_VERSION,
      id: `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      name: String(s.name || "Imported session").slice(0, 120),
      createdAt: Number(s.createdAt) || Date.now(),
      groups, tabs, skipped: 0,
    });
  }
  if (!out.length) throw new Error("No usable sessions found in that file.");
  return out;
}

export function exportJson(sessions) {
  return JSON.stringify({ app: "tab-session-saver", v: SCHEMA_VERSION, exportedAt: new Date().toISOString(), sessions }, null, 2);
}

export function timeAgo(ts, now = Date.now()) {
  const s = Math.round((now - ts) / 1000);
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
}
