import { summarize, matches, timeAgo, exportJson, parseImport, isSavable, makeSession } from "../lib/sessions.js";
import { loadSessions, saveSessions, addSession, updateSession, deleteSession, captureWindow } from "../lib/store.js";
import { organizeTabs } from "../lib/ai/organize.js";
import { getAiSettings } from "../lib/ai/settings.js";
import { fmtUsd } from "../lib/ai/pricing.js";

const $ = id => document.getElementById(id);
let toastTimer;

function toast(msg, actionLabel, action) {
  $("toastMsg").textContent = msg;
  const btn = $("toastAction");
  btn.hidden = !actionLabel;
  btn.textContent = actionLabel || "";
  btn.onclick = async () => { $("toast").hidden = true; await action?.(); };
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("toast").hidden = true), 5000);
}

async function showWindowInfo() {
  const tabs = await chrome.tabs.query({ currentWindow: true });
  const n = tabs.filter(t => isSavable(t.url || t.pendingUrl, chrome.runtime.id)).length;
  $("windowInfo").textContent = `this window: ${n} tab${n === 1 ? "" : "s"}`;
}

function card(session, flash) {
  const node = $("card").content.firstElementChild.cloneNode(true);
  const s = summarize(session);
  node.dataset.id = session.id;
  if (flash) node.classList.add("flash");
  node.querySelector(".badge").hidden = !session.auto;
  const title = node.querySelector(".title");
  title.textContent = session.name;

  const bits = [`${s.tabs} tab${s.tabs === 1 ? "" : "s"}`];
  if (s.groups) bits.push(`${s.groups} group${s.groups === 1 ? "" : "s"}`);
  if (s.pinned) bits.push(`${s.pinned} pinned`);
  bits.push(timeAgo(session.createdAt));
  node.querySelector(".meta").textContent = bits.join(" · ");

  const chips = node.querySelector(".chips");
  for (const g of session.groups) {
    const c = document.createElement("span");
    c.className = `chip g-${g.color}`;
    c.textContent = g.title || "Untitled group";
    chips.append(c);
  }

  const icons = node.querySelector(".icons");
  const seen = new Set();
  for (const t of session.tabs) {
    if (!t.icon || seen.has(t.icon) || seen.size >= 14) continue;
    seen.add(t.icon);
    const img = document.createElement("img");
    img.src = t.icon; img.alt = ""; img.title = t.title;
    img.onerror = () => img.remove();
    icons.append(img);
  }

  const list = node.querySelector(".tabs");
  for (const t of session.tabs) {
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.textContent = t.title || t.url;
    a.title = t.url;
    if (t.pinned) a.className = "pin";
    a.onclick = () => chrome.tabs.create({ url: t.url, active: false });
    li.append(a);
    list.append(li);
  }

  const more = node.querySelector(".more");
  more.onclick = () => {
    list.hidden = !list.hidden;
    more.setAttribute("aria-expanded", String(!list.hidden));
    more.textContent = list.hidden ? "Tabs ▾" : "Tabs ▴";
  };

  node.querySelector(".open").onclick = async () => {
    // The popup closes as soon as the new window takes focus, so the
    // background worker does the restoring.
    chrome.runtime.sendMessage({ type: "restore", id: session.id, newWindow: true });
  };
  node.querySelector(".here").onclick = async () => {
    const r = await chrome.runtime.sendMessage({ type: "restore", id: session.id, newWindow: false });
    toast(`Added ${r.tabs} tabs to this window.`);
    showWindowInfo();
  };

  const startRename = () => {
    title.contentEditable = "true";
    title.focus();
    document.getSelection().selectAllChildren(title);
  };
  const finishRename = async () => {
    if (title.contentEditable !== "true") return;
    title.contentEditable = "false";
    const name = title.textContent.trim();
    if (name && name !== session.name) { session.name = name; await updateSession(session.id, { name, auto: false }); render(); }
    else title.textContent = session.name;
  };
  title.ondblclick = startRename;
  node.querySelector(".rename").onclick = startRename;
  title.onblur = finishRename;
  title.onkeydown = e => {
    if (e.key === "Enter") { e.preventDefault(); title.blur(); }
    if (e.key === "Escape") { title.textContent = session.name; title.blur(); }
  };

  node.querySelector(".del").onclick = async () => {
    const removed = await deleteSession(session.id);
    render();
    toast(`Deleted "${removed.name.slice(0, 40)}".`, "Undo", async () => { await addSession(removed); render(); });
  };
  return node;
}

async function render(flashId) {
  const all = await loadSessions();
  const q = $("search").value.trim();
  const shown = all.filter(s => matches(s, q));
  $("list").replaceChildren(...shown.map(s => card(s, s.id === flashId)));
  $("empty").hidden = all.length > 0;
  if (all.length && !shown.length) {
    const p = document.createElement("p");
    p.className = "empty";
    p.textContent = `No session matches "${q}".`;
    $("list").append(p);
  }
}

async function save(closeAfter) {
  const { session, tabIds } = await captureWindow(undefined, { name: $("name").value });
  if (!session.tabs.length) { toast("Nothing to save in this window."); return; }
  await addSession(session);
  $("name").value = "";
  if (closeAfter) {
    const win = await chrome.windows.getCurrent();
    const all = await chrome.windows.getAll({ windowTypes: ["normal"] });
    if (all.length > 1) { await chrome.windows.remove(win.id); return; }
    // Last window: replace its tabs with one new tab instead of quitting Chrome.
    await chrome.tabs.create({ windowId: win.id, url: "chrome://newtab/" });
    await chrome.tabs.remove(tabIds);
  }
  await render(session.id);
  toast(`Saved ${session.tabs.length} tabs${session.groups.length ? ` and ${session.groups.length} groups` : ""}.`);
}

$("save").onclick = () => save(false);
$("saveClose").onclick = () => save(true);
$("name").onkeydown = e => { if (e.key === "Enter") save(false); };
$("search").oninput = () => render();

$("autosave").onchange = e => chrome.storage.local.set({ autosave: e.target.checked });

$("export").onclick = async () => {
  const blob = new Blob([exportJson(await loadSessions())], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `tab-sessions-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
};
$("import").onclick = () => $("importFile").click();
$("importFile").onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const incoming = parseImport(await file.text());
    await saveSessions([...incoming, ...(await loadSessions())]);
    render();
    toast(`Imported ${incoming.length} session${incoming.length === 1 ? "" : "s"}.`);
  } catch (err) { toast(err.message); }
  e.target.value = "";
};

// ---------- Organize with AI ----------
let aiTabs = [], aiValue = null, aiWindowId = null;

function aiStatus(html) { $("aiStatus").innerHTML = html; }
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

async function organize() {
  const settings = await getAiSettings();
  if (!settings.apiKey) { chrome.runtime.openOptionsPage(); toast("Add your Gemini API key first."); return; }
  const win = await chrome.windows.getCurrent();
  aiWindowId = win.id;
  aiTabs = (await chrome.tabs.query({ windowId: win.id })).filter(t => isSavable(t.url || t.pendingUrl, chrome.runtime.id))
    .map(t => ({ id: t.id, title: t.title, url: t.url || t.pendingUrl, pinned: t.pinned, favIconUrl: t.favIconUrl }));
  if (!aiTabs.length) { toast("No web pages in this window to organize."); return; }
  aiValue = null;
  $("ai").hidden = false;
  $("aiResult").hidden = true;
  $("aiStats").textContent = "";
  $("aiStream").textContent = "";
  $("aiModel").textContent = settings.model;
  $("aiOrganize").disabled = true;
  aiStatus(`Sending ${aiTabs.length} tab titles to Gemini…`);

  const r = await organizeTabs({
    tabs: aiTabs, apiKey: settings.apiKey, model: settings.model, base: settings.aiBase,
    onEvent: e => {
      const pre = $("aiStream");
      if (e.type === "attempt") { pre.textContent = ""; pre.classList.add("typing"); if (e.n > 1) aiStatus(`${$("aiStatus").innerHTML}<div>Retrying with the error message (attempt ${e.n} of 2)…</div>`); else aiStatus("Streaming reply…"); }
      if (e.type === "text") { pre.textContent = e.text; pre.scrollTop = pre.scrollHeight; }
      if (e.type === "invalid") { pre.classList.remove("typing"); aiStatus(`<span class="bad">✗ Attempt ${e.n} failed validation:</span><ul>${e.errors.slice(0, 4).map(x => `<li>${esc(x)}</li>`).join("")}</ul>`); }
      if (e.type === "valid") { pre.classList.remove("typing"); }
    },
  });
  $("aiOrganize").disabled = false;
  $("aiStream").classList.remove("typing");
  const tok = `${r.usage.input} in / ${r.usage.output + r.usage.thoughts} out tokens`;
  $("aiStats").textContent = `${(r.ms / 1000).toFixed(2)} s · ${r.attempts.length} attempt${r.attempts.length === 1 ? "" : "s"} · ${tok} · ${fmtUsd(r.cost)} at paid rates`;
  if (!r.ok) {
    aiStatus(r.error ? `<span class="bad">✗ ${esc(r.error)}</span>` : `${$("aiStatus").innerHTML}<div class="bad">✗ Still invalid after one retry. Nothing was changed.</div>`);
    return;
  }
  aiValue = r.value;
  aiStatus(r.firstTryValid ? `<span class="ok">✓ Valid JSON on the first try</span> — matches the schema, every tab placed once.`
    : `<span class="ok">✓ Valid after one retry</span> — the model fixed its reply from the error message.`);
  $("aiName").textContent = aiValue.session_name;
  $("aiSummary").textContent = aiValue.summary;
  $("aiGroups").replaceChildren(...aiValue.groups.map(g => {
    const d = document.createElement("div");
    d.className = "ai-group";
    const chip = document.createElement("span");
    chip.className = `chip g-${g.color}`;
    chip.textContent = `${g.name} · ${g.tabs.length}`;
    const list = document.createElement("div");
    list.className = "gtabs";
    list.textContent = g.tabs.map(i => aiTabs[i].title || aiTabs[i].url).join(" · ");
    d.append(chip, list);
    return d;
  }));
  $("aiResult").hidden = false;
}

async function applyGroups() {
  if (!aiValue) return;
  let made = 0;
  for (const g of aiValue.groups) {
    const ids = g.tabs.map(i => aiTabs[i]).filter(t => !t.pinned).map(t => t.id);
    if (!ids.length) continue;
    try {
      const groupId = await chrome.tabs.group({ tabIds: ids, createProperties: { windowId: aiWindowId } });
      await chrome.tabGroups.update(groupId, { title: g.name, color: g.color });
      made++;
    } catch (e) { console.warn("group failed", e); }
  }
  toast(`Made ${made} tab group${made === 1 ? "" : "s"} in this window.`);
  showWindowInfo();
}

async function saveAiSession() {
  if (!aiValue) return;
  const groupOf = new Map();
  aiValue.groups.forEach((g, gi) => g.tabs.forEach(i => groupOf.set(i, gi + 1)));
  const session = makeSession({
    tabs: aiTabs.map((t, i) => ({ ...t, groupId: groupOf.get(i) ?? -1 })),
    groups: aiValue.groups.map((g, gi) => ({ id: gi + 1, title: g.name, color: g.color })),
    name: aiValue.session_name, ownExtensionId: chrome.runtime.id,
  });
  session.ai = { summary: aiValue.summary };
  await addSession(session);
  await render(session.id);
  toast(`Saved "${session.name}" with ${session.groups.length} groups.`);
}

$("aiOrganize").onclick = organize;
$("aiApply").onclick = applyGroups;
$("aiSave").onclick = saveAiSession;
$("aiClose").onclick = () => { $("ai").hidden = true; };
$("aiSettings").onclick = () => chrome.runtime.openOptionsPage();

(async () => {
  const { autosave = true } = await chrome.storage.local.get("autosave");
  $("autosave").checked = autosave;
  showWindowInfo();
  render();
})();
