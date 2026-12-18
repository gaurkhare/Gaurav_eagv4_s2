// End-to-end test: loads the real unpacked extension in headless Chrome and
// measures save/restore fidelity and speed. Run: npm run e2e
// (CHROME=/path/to/chrome to choose the browser binary.)
import { chromium } from "playwright";
import http from "node:http";
import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ext = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");
const results = { date: new Date().toISOString(), checks: [] };
const check = (name, ok, detail = "") => { results.checks.push({ name, ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  (" + detail + ")" : ""}`); };

// Local pages with real titles, so the test needs no internet.
const SITES = ["course", "research", "work", "shop", "travel", "music"];
const server = http.createServer((req, res) => {
  res.writeHead(200, { "content-type": "text/html" });
  res.end(`<title>${decodeURIComponent(req.url.slice(1))}</title><h1>${req.url}</h1>`);
}).listen(0, "127.0.0.1");
await new Promise(r => server.once("listening", r));
const base = `http://127.0.0.1:${server.address().port}`;

const ctx = await chromium.launchPersistentContext("/tmp/tss-profile-" + Date.now(), {
  headless: true, executablePath: process.env.CHROME || undefined,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--headless=new"],
  acceptDownloads: true,
});
let [sw] = ctx.serviceWorkers();
if (!sw) sw = await ctx.waitForEvent("serviceworker");
const id = new URL(sw.url()).host;
const inSW = (fn, arg) => sw.evaluate(fn, arg);

async function openTabs(n, prefix = "") {
  const urls = Array.from({ length: n }, (_, i) => `${base}/${prefix}${SITES[i % SITES.length]}-page-${i}`);
  return inSW(async urls => {
    const win = await chrome.windows.create({ url: urls[0] });
    for (const u of urls.slice(1)) await chrome.tabs.create({ windowId: win.id, url: u });
    return win.id;
  }, urls);
}

async function describeWindow(windowId) {
  return inSW(async wid => {
    const tabs = await chrome.tabs.query({ windowId: wid });
    const groups = await chrome.tabGroups.query({ windowId: wid });
    const g = new Map(groups.map(x => [x.id, `${x.title}/${x.color}`]));
    return tabs.filter(t => (t.pendingUrl || t.url).startsWith("http"))
      .map(t => ({ url: t.pendingUrl || t.url, pinned: t.pinned, group: g.get(t.groupId) || null }));
  }, windowId);
}

// 1. A realistic window: 24 tabs, 2 pinned, 3 named groups.
const winA = await openTabs(24);
await inSW(async wid => {
  const tabs = await chrome.tabs.query({ windowId: wid });
  await chrome.tabs.update(tabs[0].id, { pinned: true });
  await chrome.tabs.update(tabs[1].id, { pinned: true });
  const mk = async (ids, title, color) => { const g = await chrome.tabs.group({ tabIds: ids }); await chrome.tabGroups.update(g, { title, color }); };
  await mk(tabs.slice(2, 8).map(t => t.id), "EAG course", "blue");
  await mk(tabs.slice(8, 14).map(t => t.id), "Papers", "purple");
  await mk(tabs.slice(14, 18).map(t => t.id), "Goa trip", "green");
}, winA);
await new Promise(r => setTimeout(r, 500));
const before = await describeWindow(winA);

// 2. Save through the real popup UI (opened as a tab in that window).
const popup = await ctx.newPage();
await popup.goto(`chrome-extension://${id}/popup/popup.html`);
await inSW(async ({ wid, id }) => { const [t] = await chrome.tabs.query({ url: `chrome-extension://${id}/popup/popup.html` }); await chrome.tabs.move(t.id, { windowId: wid, index: -1 }); await chrome.tabs.update(t.id, { active: true }); }, { wid: winA, id });
await popup.reload();
await popup.fill("#name", "EAG week 1");
let t0 = Date.now();
await popup.click("#save");
await popup.waitForSelector(".card");
const saveMs = Date.now() - t0;
const cardText = await popup.textContent(".card");
check("Save window creates a session card", cardText.includes("EAG week 1") && cardText.includes("24 tabs") && cardText.includes("3 groups") && cardText.includes("2 pinned"), cardText.replace(/\s+/g, " ").slice(0, 90));
await popup.setViewportSize({ width: 400, height: 600 });
mkdirSync(`${ext}/docs`, { recursive: true });
await popup.screenshot({ path: `${ext}/docs/popup-saved.png` });

const stored = await popup.evaluate(async () => (await chrome.storage.local.get("sessions")).sessions);
results.storageBytesFor24Tabs = JSON.stringify(stored[0]).length;
check("Own popup page is not saved", stored[0].tabs.every(t => !t.url.startsWith("chrome-extension://")));

// 3. Restore in a new window via the card button; compare with the original.
await popup.click(".card .open");
let winB;
for (let i = 0; i < 40 && !winB; i++) {
  await new Promise(r => setTimeout(r, 250));
  winB = await inSW(async ids => (await chrome.windows.getAll()).map(w => w.id).find(w => !ids.includes(w)), [winA, ...(await inSW(async () => (await chrome.windows.getAll()).map(w => w.id).slice(0, 1)))]);
}
await new Promise(r => setTimeout(r, 1500));
const wins = await inSW(async () => (await chrome.windows.getAll()).map(w => w.id));
winB = wins.filter(w => w !== winA).pop();
const after = await describeWindow(winB);
const same = (a, b) => a.url === b.url && a.pinned === b.pinned && a.group === b.group;
const exact = before.filter((t, i) => after[i] && same(t, after[i])).length;
check("Restore reopens every tab in order with pins and groups", exact === before.length && after.length === before.length, `${exact}/${before.length} tabs identical`);
const { restores } = await popup.evaluate(() => chrome.storage.local.get("restores"));
results.restore24 = restores?.at(-1);

// 4. Closing a window autosaves it.
await inSW(wid => chrome.windows.remove(wid), winB);
await new Promise(r => setTimeout(r, 800));
await popup.reload();
const names = await popup.$$eval(".card .title", els => els.map(e => e.textContent));
check("Closing a window autosaves it", names.some(n => n.startsWith("Closed window")), names.join(" | ").slice(0, 100));

// 5. Rename, search, delete + undo.
await popup.dblclick(".card:has-text('EAG week 1') .title");
await popup.keyboard.press("Meta+A").catch(() => {});
await popup.evaluate(() => { const t = [...document.querySelectorAll(".card .title")].find(e => e.textContent.includes("EAG week 1")); t.textContent = "EAG week 1 (final)"; });
await popup.keyboard.press("Enter");
await popup.waitForTimeout(300);
check("Rename persists", (await popup.evaluate(async () => (await chrome.storage.local.get("sessions")).sessions.map(s => s.name))).includes("EAG week 1 (final)"));
await popup.fill("#search", "travel-page");
await popup.waitForTimeout(100);
check("Search filters by tab URL", (await popup.$$(".card")).length >= 1);
await popup.fill("#search", "zzzz");
check("Search shows no-match message", (await popup.textContent("#list")).includes("No session matches"));
await popup.fill("#search", "");
const n0 = (await popup.$$(".card")).length;
await popup.click(".card .del");
await popup.waitForTimeout(200);
const n1 = (await popup.$$(".card")).length;
await popup.click("#toastAction");
await popup.waitForTimeout(200);
const n2 = (await popup.$$(".card")).length;
check("Delete then Undo", n1 === n0 - 1 && n2 === n0, `${n0} → ${n1} → ${n2}`);

// 6. Export and import.
const [dl] = await Promise.all([popup.waitForEvent("download"), popup.click("#export")]);
const exportPath = `/tmp/tss-export-${Date.now()}.json`;
await dl.saveAs(exportPath);
await popup.setInputFiles("#importFile", exportPath);
await popup.waitForTimeout(400);
check("Export then Import doubles the list", (await popup.$$(".card")).length === n2 * 2, `${n2} → ${(await popup.$$(".card")).length}`);

// 7. Restore speed at different sizes (time to create tabs and groups, not page loads).
results.scaling = [];
for (const n of [10, 50, 100]) {
  const w = await openTabs(n, `n${n}-`);
  const s = await inSW(async wid => {
    const { captureWindow, addSession } = self.__tss;
    const tabs = await chrome.tabs.query({ windowId: wid });
    const g = await chrome.tabs.group({ tabIds: tabs.slice(0, Math.ceil(tabs.length / 2)).map(t => t.id) });
    await chrome.tabGroups.update(g, { title: "Half", color: "red" });
    const t0 = performance.now();
    const { session } = await captureWindow(wid, { name: "scale" });
    const saveMs = performance.now() - t0;
    await addSession(session);
    return { id: session.id, saveMs: Math.round(saveMs), bytes: JSON.stringify(session).length };
  }, w);
  const r = await sw.evaluate(async sid => {
    const { loadSessions, restoreSession } = self.__tss;
    const s = (await loadSessions()).find(x => x.id === sid);
    return restoreSession(s, { newWindow: true });
  }, s.id);
  const back = await describeWindow(r.windowId);
  results.scaling.push({ tabs: n, saveMs: s.saveMs, restoreMs: r.ms, bytes: s.bytes, restoredTabs: back.length });
  await inSW(async ws => { for (const x of ws) await chrome.windows.remove(x); }, [w, r.windowId]);
}
check("Large sessions restore completely", results.scaling.every(x => x.restoredTabs === x.tabs), results.scaling.map(x => `${x.restoredTabs}/${x.tabs}`).join(", "));

results.saveClickMs = saveMs;
console.log("\nMeasurements");
console.log(`  Save click → card shown (24 tabs): ${saveMs} ms; stored size ${results.storageBytesFor24Tabs} bytes`);
if (results.restore24) console.log(`  Restore 24 tabs + 3 groups from popup: ${results.restore24.ms} ms`);
console.log("  tabs | save ms | restore ms | stored KB");
for (const x of results.scaling) console.log(`  ${String(x.tabs).padStart(4)} | ${String(x.saveMs).padStart(7)} | ${String(x.restoreMs).padStart(10)} | ${(x.bytes / 1024).toFixed(1).padStart(9)}`);
const passed = results.checks.filter(c => c.ok).length;
console.log(`\n${passed}/${results.checks.length} checks passed`);
writeFileSync(`${ext}/docs/e2e-results.json`, JSON.stringify(results, null, 2));
await ctx.close();
server.close();
process.exit(passed === results.checks.length ? 0 : 1);
