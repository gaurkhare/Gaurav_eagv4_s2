import { test } from "node:test";
import assert from "node:assert/strict";
import { makeSession, restoreOrder, groupPlan, pruneSessions, parseImport, exportJson, matches, isSavable, defaultName, timeAgo, MAX_AUTOSAVES } from "../lib/sessions.js";

const tabs = [
  { id: 1, url: "https://mail.google.com/", title: "Inbox", pinned: true, groupId: -1 },
  { id: 2, url: "https://arxiv.org/abs/1706.03762", title: "Attention", groupId: 10, favIconUrl: "https://arxiv.org/favicon.ico" },
  { id: 3, url: "chrome://settings/", title: "Settings", groupId: -1 },
  { id: 4, url: "https://www.youtube.com/watch?v=kCc8FmEb1nY", title: "Let's build GPT", groupId: 10 },
  { id: 5, url: "https://www.booking.com/x", title: "Hotels", groupId: 20 },
  { id: 6, url: "chrome-extension://me/popup/popup.html", title: "Me", groupId: -1 },
  { id: 7, url: "https://github.com/", title: "GitHub", groupId: 30 }, // group 30 not reported by Chrome
];
const groups = [{ id: 10, title: "Research", color: "blue" }, { id: 20, title: "Goa", color: "purple", collapsed: true }, { id: 99, title: "Unused", color: "red" }];

test("makeSession keeps order, pins and groups; drops chrome:// and own pages", () => {
  const s = makeSession({ tabs, groups, name: "My work", now: 1000, ownExtensionId: "me" });
  assert.equal(s.name, "My work");
  assert.deepEqual(s.tabs.map(t => t.url), [tabs[0].url, tabs[1].url, tabs[3].url, tabs[4].url, tabs[6].url]);
  assert.equal(s.skipped, 2);
  assert.equal(s.tabs[0].pinned, true);
  assert.deepEqual(s.groups.map(g => g.title), ["Research", "Goa", ""]);
  assert.equal(s.groups[1].collapsed, true);
  assert.equal(s.groups[2].color, "grey");
  assert.deepEqual(s.tabs.map(t => t.group), [undefined, 0, 0, 1, 2]);
  assert.equal(s.tabs[1].icon, "https://arxiv.org/favicon.ico");
});

test("default name uses the date and the top sites", () => {
  const name = defaultName([{ url: "https://a.github.com" }, { url: "https://github.com/x" }, { url: "https://arxiv.org" }], new Date(2026, 11, 10, 16, 40));
  assert.match(name, /10 Dec/);
  assert.match(name, /github, arxiv$/);
  assert.match(makeSession({ tabs: [tabs[1]], now: Date.now() }).name, /arxiv/);
});

test("restoreOrder puts pinned tabs first and groupPlan maps positions", () => {
  const s = { tabs: [{ url: "a", group: 0 }, { url: "b", pinned: true }, { url: "c", group: 0 }, { url: "d", group: 1 }],
    groups: [{ title: "G0", color: "blue" }, { title: "G1", color: "red" }, { title: "Empty", color: "grey" }] };
  const ordered = restoreOrder(s);
  assert.deepEqual(ordered.map(t => t.url), ["b", "a", "c", "d"]);
  assert.deepEqual(groupPlan(ordered, s.groups).map(g => [g.title, g.positions]), [["G0", [1, 2]], ["G1", [3]]]);
});

test("pruneSessions keeps every manual session and only the newest autosaves", () => {
  const list = [];
  for (let i = 0; i < 8; i++) list.push({ id: "a" + i, auto: true, createdAt: i });
  for (let i = 0; i < 3; i++) list.push({ id: "m" + i, createdAt: 100 + i });
  const out = pruneSessions(list);
  assert.equal(out.filter(s => s.auto).length, MAX_AUTOSAVES);
  assert.equal(out.filter(s => !s.auto).length, 3);
  assert.equal(out[0].id, "m2");
  assert.ok(!out.some(s => s.id === "a0"));
});

test("export then import round-trips and cleans bad data", () => {
  const s = makeSession({ tabs, groups, name: "Round trip", ownExtensionId: "me" });
  const back = parseImport(exportJson([s]));
  assert.equal(back.length, 1);
  assert.equal(back[0].name, "Round trip");
  assert.deepEqual(back[0].tabs.map(t => t.url), s.tabs.map(t => t.url));
  assert.notEqual(back[0].id, s.id);

  const messy = JSON.stringify([{ name: "x", tabs: [{ url: "javascript:alert(1)" }, { url: "chrome://flags" }, { url: "https://ok.com", group: 7 }], groups: [{ color: "neon" }] }, { nope: 1 }]);
  const got = parseImport(messy);
  assert.equal(got.length, 1);
  assert.deepEqual(got[0].tabs.map(t => t.url), ["https://ok.com"]);
  assert.equal(got[0].tabs[0].group, undefined);
  assert.equal(got[0].groups[0].color, "grey");
  assert.throws(() => parseImport("not json"), /valid JSON/);
  assert.throws(() => parseImport("{}"), /No sessions/);
});

test("isSavable rejects javascript: URLs", () => {
  assert.equal(isSavable("javascript:alert(1)"), false);
  assert.equal(isSavable("https://x.com"), true);
  assert.equal(isSavable("file:///Users/me/a.pdf"), true);
});

test("search matches names, titles and URLs", () => {
  const s = makeSession({ tabs, groups, name: "Thesis" });
  assert.ok(matches(s, "thesis"));
  assert.ok(matches(s, "GPT"));
  assert.ok(matches(s, "booking.com"));
  assert.ok(!matches(s, "zzz"));
});

test("timeAgo", () => {
  assert.equal(timeAgo(0, 30_000), "just now");
  assert.equal(timeAgo(0, 5 * 60_000), "5 min ago");
  assert.equal(timeAgo(0, 3 * 3600_000), "3 h ago");
  assert.equal(timeAgo(0, 30 * 3600_000), "yesterday");
});
