// Autosave: keep a snapshot of every open window; when a window with
// 2+ tabs is closed, store its last snapshot as an "Autosaved" session.
import { captureWindow, addSession, loadSessions, restoreSession } from "./lib/store.js";
import { defaultName } from "./lib/sessions.js";

const SNAP = "snapshots";
const timers = new Map();

async function getSnaps() {
  return (await chrome.storage.session.get(SNAP))[SNAP] || {};
}

async function snapshot(windowId) {
  try {
    const win = await chrome.windows.get(windowId);
    if (win.type !== "normal" || win.incognito) return;
    const { session } = await captureWindow(windowId, { auto: true });
    const snaps = await getSnaps();
    snaps[windowId] = session;
    await chrome.storage.session.set({ [SNAP]: snaps });
  } catch { /* window already gone */ }
}

function schedule(windowId) {
  if (windowId === undefined || windowId === chrome.windows.WINDOW_ID_NONE) return;
  clearTimeout(timers.get(windowId));
  timers.set(windowId, setTimeout(() => snapshot(windowId), 800));
}

chrome.tabs.onCreated.addListener(t => schedule(t.windowId));
chrome.tabs.onUpdated.addListener((id, info, t) => { if (info.url || info.pinned !== undefined || info.groupId !== undefined || info.status === "complete") schedule(t.windowId); });
chrome.tabs.onMoved.addListener((id, info) => schedule(info.windowId));
chrome.tabs.onAttached.addListener((id, info) => schedule(info.newWindowId));
chrome.tabs.onDetached.addListener((id, info) => schedule(info.oldWindowId));
chrome.tabs.onRemoved.addListener((id, info) => { if (!info.isWindowClosing) schedule(info.windowId); });
chrome.tabGroups.onUpdated.addListener(g => schedule(g.windowId));

chrome.windows.onRemoved.addListener(async windowId => {
  clearTimeout(timers.get(windowId));
  const snaps = await getSnaps();
  const s = snaps[windowId];
  delete snaps[windowId];
  await chrome.storage.session.set({ [SNAP]: snaps });
  const { autosave = true } = await chrome.storage.local.get("autosave");
  if (!autosave || !s || s.tabs.length < 2) return;
  s.name = "Closed window · " + defaultName(s.tabs, new Date());
  s.createdAt = Date.now();
  await addSession(s);
});

// Snapshot whatever is open when the worker starts.
chrome.windows.getAll({ windowTypes: ["normal"] }).then(ws => ws.forEach(w => schedule(w.id)));

// Restores run here, not in the popup, because the popup closes when a new window opens.
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.type !== "restore") return;
  (async () => {
    const s = (await loadSessions()).find(x => x.id === msg.id);
    if (!s) return reply({ tabs: 0, groups: 0, ms: 0 });
    const r = await restoreSession(s, { newWindow: msg.newWindow });
    const { restores = [] } = await chrome.storage.local.get("restores");
    restores.push({ at: Date.now(), tabs: r.tabs, groups: r.groups, ms: r.ms });
    await chrome.storage.local.set({ restores: restores.slice(-50) });
    reply(r);
  })();
  return true;
});

// Exposed for the end-to-end test only.
self.__tss = { captureWindow, addSession, loadSessions, restoreSession };
