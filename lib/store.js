// chrome.* side: storage, saving a window, restoring a session.
import { makeSession, restoreOrder, groupPlan, pruneSessions } from "./sessions.js";

const KEY = "sessions";

export async function loadSessions() {
  const { [KEY]: list = [] } = await chrome.storage.local.get(KEY);
  return list;
}

export async function saveSessions(list) {
  await chrome.storage.local.set({ [KEY]: pruneSessions(list) });
}

export async function addSession(session) {
  const list = await loadSessions();
  list.unshift(session);
  await saveSessions(list);
  return session;
}

export async function updateSession(id, patch) {
  const list = await loadSessions();
  const s = list.find(x => x.id === id);
  if (s) Object.assign(s, patch);
  await saveSessions(list);
}

export async function deleteSession(id) {
  const list = await loadSessions();
  const removed = list.find(x => x.id === id);
  await saveSessions(list.filter(x => x.id !== id));
  return removed;
}

/** Snapshot a window (default: the current one) as a session. */
export async function captureWindow(windowId, { name, auto = false } = {}) {
  const tabs = await chrome.tabs.query(windowId ? { windowId } : { currentWindow: true });
  const wid = windowId ?? tabs[0]?.windowId;
  const groups = wid !== undefined ? await chrome.tabGroups.query({ windowId: wid }) : [];
  const session = makeSession({ tabs, groups, name, ownExtensionId: chrome.runtime.id });
  if (auto) session.auto = true;
  return { session, tabIds: tabs.map(t => t.id) };
}

/**
 * Reopen a session. newWindow=true opens a fresh window; otherwise tabs are
 * appended to the current window. Returns timing and counts for the UI.
 */
export async function restoreSession(session, { newWindow = true } = {}) {
  const t0 = performance.now();
  const ordered = restoreOrder(session);
  if (!ordered.length) return { tabs: 0, groups: 0, ms: 0 };
  let windowId, created = [];
  if (newWindow) {
    const win = await chrome.windows.create({ url: ordered[0].url, focused: true });
    windowId = win.id;
    created.push(win.tabs[0]);
    // Create the rest in parallel; an explicit index keeps the saved order.
    created.push(...await Promise.all(ordered.slice(1).map((t, i) =>
      chrome.tabs.create({ windowId, url: t.url, active: false, index: i + 1 }))));
  } else {
    const cur = await chrome.windows.getCurrent();
    windowId = cur.id;
    const start = (await chrome.tabs.query({ windowId })).length;
    created = await Promise.all(ordered.map((t, i) =>
      chrome.tabs.create({ windowId, url: t.url, active: false, index: start + i })));
  }
  await Promise.all(ordered.map((t, i) => t.pinned && chrome.tabs.update(created[i].id, { pinned: true })));
  const plan = groupPlan(ordered, session.groups);
  for (const g of plan) {
    const groupId = await chrome.tabs.group({ tabIds: g.positions.map(p => created[p].id), createProperties: { windowId } });
    await chrome.tabGroups.update(groupId, { title: g.title, color: g.color, collapsed: g.collapsed });
  }
  if (newWindow) await chrome.tabs.update(created[0].id, { active: true });
  return { tabs: created.length, groups: plan.length, ms: Math.round(performance.now() - t0), windowId };
}
