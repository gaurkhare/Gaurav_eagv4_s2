// Records a real demo of Tab Session Saver in headless Chrome.
// Left: the extension's real popup. Right: a live view of Chrome's windows.
import { chromium } from "playwright";
import http from "node:http";
import { writeFileSync, mkdirSync, rmSync } from "node:fs";

const EXT = "/home/user/tab-sessions";
const INSPECTOR = "" + new URL("./inspector", import.meta.url).pathname + "";
const OUT = "/home/user/demo-video/raw";
rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });

const PAGES = [
  ["Gmail - Inbox", "mail", true, null],
  ["Session 1 Lesson - EAG V4", "eag-s1", false, 0], ["Assignment 1 - EAG V4", "eag-a1", false, 0],
  ["chrome.tabs API - Chrome for Developers", "chrome-tabs", false, 0], ["chrome.tabGroups API - Chrome for Developers", "chrome-tabgroups", false, 0],
  ["Learn Git Branching", "git", false, 0], ["Python 101 notes", "python101", false, 0],
  ["Attention Is All You Need - arXiv", "arxiv-attention", false, 1], ["LoRA: Low-Rank Adaptation - arXiv", "arxiv-lora", false, 1],
  ["The Illustrated Transformer", "illustrated-transformer", false, 1], ["Let's build GPT: from scratch - YouTube", "yt-gpt", false, 1],
  ["Universal approximation theorem - Wikipedia", "wiki-uat", false, 1], ["ReAct: Reasoning and Acting - arXiv", "arxiv-react", false, 1],
  ["Flights BLR to GOI - MakeMyTrip", "flights-goa", false, 2], ["Hotels in North Goa - Booking.com", "hotels-goa", false, 2],
  ["Things to do in Goa - Tripadvisor", "todo-goa", false, 2], ["Goa weather in December", "weather-goa", false, 2],
  ["Cricinfo - IND vs AUS live", "cricket", false, null], ["Hacker News", "hn", false, null],
  ["Paneer butter masala recipe", "recipe", false, null], ["lofi beats to study to - YouTube", "lofi", false, null],
];
const GROUPS = [["EAG course", "blue"], ["Papers", "purple"], ["Goa trip", "green"]];

const server = http.createServer((req, res) => {
  const p = PAGES.find(x => "/" + x[1] === req.url);
  res.writeHead(200, { "content-type": "text/html" });
  res.end(`<title>${p ? p[0] : req.url}</title><body style="font:20px system-ui;padding:40px"><h1>${p ? p[0] : req.url}</h1><p>Local test page.</p>`);
}).listen(0, "127.0.0.1");
await new Promise(r => server.once("listening", r));
const base = `http://127.0.0.1:${server.address().port}`;

const ctx = await chromium.launchPersistentContext("/tmp/demo-profile-" + Date.now(), {
  headless: true, executablePath: "/usr/bin/google-chrome",
  args: [`--disable-extensions-except=${EXT},${INSPECTOR}`, `--load-extension=${EXT},${INSPECTOR}`, "--headless=new", "--window-size=1400,1000", "--screen-info={1920x1080}"],
  acceptDownloads: true,
});
const sws = async () => { while (ctx.serviceWorkers().length < 2) await ctx.waitForEvent("serviceworker"); return ctx.serviceWorkers(); };
const all = await sws();
const swT = all.find(w => w.url().endsWith("/background.js"));
const swI = all.find(w => w.url().endsWith("/sw.js"));
const tssId = new URL(swT.url()).host, inspId = new URL(swI.url()).host;
const sw = (fn, a) => swT.evaluate(fn, a);

// Build the busy window.
const win1 = await sw(async ({ base, pages, groups }) => {
  const w = await chrome.windows.create({ url: base + "/" + pages[0][1] });
  const ids = [w.tabs[0].id];
  for (const p of pages.slice(1)) ids.push((await chrome.tabs.create({ windowId: w.id, url: base + "/" + p[1] })).id);
  await chrome.tabs.update(ids[0], { pinned: true });
  for (let gi = 0; gi < groups.length; gi++) {
    const g = await chrome.tabs.group({ tabIds: ids.filter((_, i) => pages[i][3] === gi) });
    await chrome.tabGroups.update(g, { title: groups[gi][0], color: groups[gi][1] });
  }
  return w.id;
}, { base, pages: PAGES, groups: GROUPS });
// Close the blank startup window(s) except win1.
await sw(async keep => { for (const w of await chrome.windows.getAll()) if (w.id !== keep) { /* keep for now */ } }, win1);
await new Promise(r => setTimeout(r, 1500));

const T0 = Date.now();
const marks = [];
const mark = (label) => { marks.push({ t: (Date.now() - T0) / 1000, label }); console.log(((Date.now() - T0) / 1000).toFixed(1), label); };
const wait = ms => new Promise(r => setTimeout(r, ms));

// Capture frames with the DevTools screencast (only these two pages).
async function cast(page, dir) {
  mkdirSync(dir, { recursive: true });
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  cdp.on("Page.screencastFrame", async f => {
    const n = frames.length;
    writeFileSync(`${dir}/${String(n).padStart(5, "0")}.jpg`, Buffer.from(f.data, "base64"));
    frames.push({ n, t: Date.now() });
    cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 90, everyNthFrame: 1 });
  return frames;
}
const view = await ctx.newPage();
await view.setViewportSize({ width: 1100, height: 860 });
const popup = await ctx.newPage();
await popup.setViewportSize({ width: 420, height: 860 });
await view.goto(`chrome-extension://${inspId}/view.html`);
await popup.goto(`chrome-extension://${tssId}/popup/popup.html`);


// Park the view in its own window; put the popup tab into window 1 so "Save window" saves it.
const viewWin = await sw(async ({ inspId, tssId, win1 }) => {
  const [v] = await chrome.tabs.query({ url: `chrome-extension://${inspId}/view.html` });
  const [p] = await chrome.tabs.query({ url: `chrome-extension://${tssId}/popup/popup.html` });
  const vw = await chrome.windows.create({ tabId: v.id, width: 1100, height: 960 });
  await chrome.tabs.move(p.id, { windowId: win1, index: -1 });
  await chrome.tabs.update(p.id, { active: true });
  for (const w of await chrome.windows.getAll()) if (w.id !== win1 && w.id !== vw.id) await chrome.windows.remove(w.id);
  return vw.id;
}, { inspId, tssId, win1 });
await view.setViewportSize({ width: 1100, height: 860 });
await popup.reload();
const vFrames = await cast(view, OUT + "/view");
let pFrames = await cast(popup, OUT + "/popup");
const press = async (sel, label) => {
  await popup.addStyleTag({ content: ".flashclick{outline:3px solid #fbbc04 !important;outline-offset:2px}" });
  await popup.$eval(sel, e => e.classList.add("flashclick"));
  await wait(700);
  await popup.click(sel);
  await popup.$eval(sel, e => e.classList.remove("flashclick")).catch(() => {});
};

mark("start");
await wait(4500);
mark("busy");                       // busy window shown
await wait(4000);
await popup.click("#name");
mark("name");
await popup.type("#name", "EAG week 1", { delay: 90 });
await wait(600);
await press("#save");
mark("saved");
await wait(4500);
await press(".card .more");
mark("tabs");
await wait(5000);
await press(".card .more");

// Move the popup to its own window, then close window 1.
await sw(async ({ tssId }) => {
  const [p] = await chrome.tabs.query({ url: `chrome-extension://${tssId}/popup/popup.html` });
  await chrome.windows.create({ tabId: p.id });
}, { tssId });
await wait(1500);
mark("close");
await sw(id => chrome.windows.remove(id), win1);
await wait(4500);
await popup.reload();
await popup.addStyleTag({ content: ".flashclick{outline:3px solid #fbbc04 !important;outline-offset:2px}" });
mark("autosaved");
await wait(5000);
await press(".card:has-text('EAG week 1') .open");
mark("restored");
await wait(7000);
await popup.click("#search");
await popup.type("#search", "arxiv", { delay: 120 });
mark("search");
await wait(3500);
await popup.fill("#search", "");
await wait(800);
await press(".card:has-text('EAG week 1') .rename");
await popup.keyboard.press("End").catch(() => {});
await popup.evaluate(() => { const t = [...document.querySelectorAll(".card .title")].find(e => e.isContentEditable); const r = document.createRange(); r.selectNodeContents(t); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
await popup.keyboard.type(" (final)", { delay: 90 });
await popup.keyboard.press("Enter");
mark("rename");
await wait(3000);
await press(".card:has-text('Closed window') .del");
mark("delete");
await wait(2500);
await press("#toastAction");
mark("undo");
await wait(3000);
const [dl] = await Promise.all([popup.waitForEvent("download"), press("#export")]);
await dl.saveAs(OUT + "/export.json");
mark("export");
await wait(4000);
mark("end");

await ctx.close();
server.close();
const rel = fr => fr.map(f => ({ n: f.n, t: (f.t - T0) / 1000 }));
writeFileSync(OUT + "/marks.json", JSON.stringify({ marks, view: rel(vFrames), popup: rel(pFrames) }, null, 2));
console.log("done", vFrames.length, pFrames.length);
