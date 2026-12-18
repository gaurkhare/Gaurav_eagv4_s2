# Tab Session Saver

A Chrome extension that saves every tab in a window as a named **session**, including tab groups (with their names and colours) and pinned tabs, and reopens it later in one click. Saving and restoring work fully offline, with no account or API key.

**New in v2 (EAG V4, Session 2 assignment):** ✨ **Organize with AI**. Gemini reads the window's tab titles and URLs and streams back JSON that names the window and sorts its tabs into groups. Every reply is checked against a schema and retried once with the error. Then one click turns the groups into real Chrome tab groups, or saves them as a session. See [Assignment 2](#assignment-2-organize-with-ai) and the [results table](#results-two-models-on-the-baseline-set).

Built for **EAG V4** (The School of AI). Session 1 asked for "something unique and really useful that you can use".

![Popup after saving a window](docs/popup-saved.png)

## Why

I keep windows open for days because closing them means losing a set of tabs I'll need again: a week of course material, a literature search, a trip I'm planning. Chrome's history doesn't bring back a whole window with its groups, and bookmarking 25 tabs one by one takes too long. With this extension, I save the window, close it, and get it back exactly as it was whenever I need it.

## Features

- **Save window**: saves the current window's tabs in order, with their pins, tab groups, group names, colours and collapsed state. Leave the name blank to get one like `Thu 10 Dec, 16:40 · github, arxiv, youtube`.
- **Save & close**: saves, then closes the window. If it's your last window, the tabs are cleared instead so Chrome stays open.
- **Open window**: restores the session in a new window, with groups and pins rebuilt.
- **Add here**: appends the session's tabs to the current window.
- **Tabs ▾**: shows the saved tabs. Click one to open just that tab.
- **Rename** (✎ or double-click) and **Delete** (🗑) with **Undo**.
- **Search** across session names, tab titles and URLs.
- **Autosave closed windows**: when you close a window with 2 or more tabs, it is kept as a session. The newest 5 autosaves are kept; your own sessions are never pruned.
- **Export / Import** all sessions as JSON, for backup or for moving to another computer.
- Keyboard shortcut **Alt+Shift+S** opens the popup.
- **✨ Organize with AI** (optional, needs your Gemini key): streams a name, a one-line summary and tab groups for the current window. You can then click **Group tabs** to make real tab groups, or **Save as session** to keep them.

## Install

1. Download and unzip `tab-session-saver.zip`, or clone this repository.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the folder.
4. Pin the extension (the puzzle-piece menu → 📌) so it sits in the toolbar.
5. Optional, for AI: click **AI ⚙** in the popup, paste a Gemini API key ([free from Google AI Studio](https://aistudio.google.com/apikey)), click **Save**, then **Test key**.

## How it works

```
popup.js ── Save ──▶ store.captureWindow() ── chrome.tabs.query + tabGroups.query
                         │
                         ▼
               sessions.makeSession()   pure function: filter, order, group indices
                         │
                         ▼
               chrome.storage.local "sessions"

popup.js ── Open ──▶ message ──▶ background.js ──▶ store.restoreSession()
                                   windows.create, tabs.create(index) in parallel,
                                   pin, tabs.group + tabGroups.update
background.js ── tab/window events ──▶ debounced snapshot per window (storage.session)
              ── windows.onRemoved  ──▶ last snapshot saved as an autosave
```

Design decisions:

- **Restore runs in the background service worker.** A popup closes as soon as a new window takes focus, so a restore started there would stop halfway.
- **A session stores groups as an index into its own `groups` list.** Chrome group ids change every time a browser starts, so they can't be saved.
- **Only `http`, `https`, `file` and `ftp` pages are saved.** Chrome blocks extensions from opening `chrome://` pages, and an imported file must not be able to replay `javascript:` or `data:` URLs. The unit tests caught this case: my first version used a block-list and let `javascript:` through.
- **Pinned tabs are restored first**, because Chrome requires them to lead the tab strip. They are never put into groups.
- All the logic lives in [`lib/sessions.js`](lib/sessions.js) with no `chrome.*` calls, so it is unit-tested in Node.

## Results for save and restore (measured)

`npm run e2e` loads the real unpacked extension in headless Chrome (Linux, Chrome stable), builds a window with 24 tabs, 2 pinned tabs and 3 named groups, and drives the real popup UI. Results are saved to [`docs/e2e-results.json`](docs/e2e-results.json).

| Check | Result |
|---|---|
| Restore fidelity: URL, order, pin and group (name and colour) per tab | **24 / 24 tabs identical** |
| Save click until the card appears (24 tabs) | 79 ms |
| Restore 24 tabs and 3 groups from the popup | 569 ms |
| Storage for a 24-tab session | 2.1 KB |
| Autosave on window close, rename, search, delete and undo, export and import | all pass (10 / 10 checks) |
| Pure logic for 100 tabs: capture, JSON round trip, restore plan (`npm run bench`, 2,000 runs) | median about 0.1 ms, 95th percentile under 0.2 ms |

How it scales. Restore time is the time to create the tabs and groups, not to load the pages:

| Tabs | Save | Restore | Stored |
|---|---|---|---|
| 10 | 4 ms | 278 ms | 1.0 KB |
| 50 | 4 ms | 1.2 s | 4.3 KB |
| 100 | 14 ms | 2.5 s | 8.6 KB |

Creating tabs in parallel with an explicit `index` (instead of one after another) cut the 100-tab restore from 3.4 s to 2.5 s while keeping the order exact. `chrome.storage.local` allows 10 MB, which is roughly 1,000 sessions of 100 tabs each.

## Assignment 2: Organize with AI

The brief asked for five things. This is where each one lives:

| Requirement | Where |
|---|---|
| Connect the Session 1 extension to Gemini Flash | [`lib/ai/gemini.js`](lib/ai/gemini.js): a small client for `streamGenerateContent` that runs on `fetch`, with no SDK. You add your key in the extension's settings page (**AI ⚙** in the popup). |
| Streaming: the reply appears while it arrives | Server-sent events (`?alt=sse`), parsed in `sseEvents()`. The popup prints the JSON as it arrives, with a blinking cursor. Validation runs only once the reply is complete. |
| JSON that follows a schema, validate every reply, retry once with the error | [`lib/ai/schema.js`](lib/ai/schema.js) holds `ORGANIZE_SCHEMA` and `validateOrganize()`. [`lib/ai/organize.js`](lib/ai/organize.js) runs the loop: parse, validate, and on failure send the model its own reply plus the exact errors, once. If it still fails, nothing in the browser changes. |
| Baseline task set on two models: success, valid-JSON rate, latency, cost | [`eval/baseline-tasks.js`](eval/baseline-tasks.js) has 12 windows. [`eval/run-baseline.js`](eval/run-baseline.js) does the scoring. Run it from the settings page (**Run benchmark**) or with `npm run eval`. |
| Results table in the repository | [below](#results-two-models-on-the-baseline-set) and [`docs/RESULTS.md`](docs/RESULTS.md), with raw data in [`docs/results.json`](docs/results.json) |

### The schema

```json
{
  "session_name": "string, 3-60 chars",
  "summary": "string, max 200 chars",
  "groups": [
    { "name": "string, 1-24 chars", "color": "grey|blue|red|yellow|green|pink|purple|cyan|orange", "tabs": [0, 1, 2] }
  ]
}
```

The schema goes to the API in `generationConfig.responseJsonSchema`, so Gemini constrains its output. **We still validate every reply in our own code**, because the schema can't express the rules that matter most here:

- every tab index is in range,
- every tab is in **exactly one** group (no tab missing, none duplicated),
- group names are unique,
- the reply wasn't cut short (`finishReason` must be `STOP`).

Errors are written for the model to read. An example from the end-to-end test:

```
Your JSON failed validation:
- Tab 5 is not in any group; every tab must be in exactly one group.
Return the corrected JSON only, following the schema and the rules.
```

If a version of the API rejects `responseJsonSchema`, the client falls back to `responseSchema` (OpenAPI subset) and then to JSON mode alone, and remembers the choice for each model. On HTTP 429/503 it waits as long as the server asks and tries again (up to 3 times); the latency figures count only the request that succeeded.

### How a task is scored

A **success** means the final reply is valid **and** the grouping passes that window's checks. Each check is something any person would agree with, for example "the three Goa tabs share a group", "the cricket tabs and the headphone tabs are in different groups", "2 to 3 groups". The names the model picks are never scored. The 12 windows include hard cases on purpose: two unrelated tasks on one site (YouTube), Hindi and English titles, generic titles like "Home" and "Untitled" where only the URL helps, duplicate tabs, and a 20-tab window.

| Measure | How it's recorded |
|---|---|
| Success | tasks passed out of 12 |
| Valid JSON, 1st try | replies that passed validation with no retry |
| Valid after 1 retry | replies valid on the first try or after one retry |
| Latency | seconds from sending the request to the complete reply, including the retry when there was one (median and p95). First token is measured too. |
| Cost | (input tokens × input price + (output + thinking tokens) × output price), at paid-tier prices from [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing) checked on 18 Dec 2026. The free tier costs $0. |

### Results: two models on the baseline set

<!-- RESULTS_TABLE_START -->
| Model | Success | Valid JSON, 1st try | Valid after 1 retry | Median latency | p95 latency | Median first token | Tokens in / out | Cost (12 tasks) | Cost per task | API errors |
|---|---|---|---|---|---|---|---|---|---|---|
| `gemini-3-flash-preview` | 11/12 (92%) | 12/12 (100%) | 12/12 (100%) | 4.13 s | 48.90 s | 3.87 s | 4,340 / 3,092 | $0.0114 | $0.00095 | 0 |
| `gemini-3.1-flash-lite` | 10/12 (83%) | 12/12 (100%) | 12/12 (100%) | 1.44 s | 3.69 s | 1.12 s | 4,340 / 2,988 | $0.00557 | $0.00046 | 0 |

*Measured on 2026-12-18 across all 12 baseline windows (`thinking=low`, paid-tier rates; free tier is $0). Both models report thinking tokens (`1,994` on `gemini-3-flash-preview`, `1,457` on `gemini-3.1-flash-lite`), included in output tokens and cost. Full per-task breakdown in [`docs/RESULTS.md`](docs/RESULTS.md) and raw data in [`docs/results.json`](docs/results.json).*

**Takeaway:** `gemini-3-flash-preview` had higher grouping accuracy (11/12 vs 10/12), while `gemini-3.1-flash-lite` was 2.9× faster at median (`1.44 s` vs `4.13 s`), 13× faster at p95 (`3.69 s` vs `48.90 s`), and 2.1× cheaper (`$0.00557` vs `$0.0114`), with 100% first-try valid JSON and 0 API errors on both models. *(Note: an earlier test run on `gemini-3.5-flash` hit the 20 requests/day free-tier cap and showed ~34 s median wait-to-first-token with `0` reported thinking tokens — suggesting free-tier queueing or unreported thinking, which would undercount its paid-tier cost — so this clean head-to-head uses `gemini-3-flash-preview` vs `gemini-3.1-flash-lite`.)*
<!-- RESULTS_TABLE_END -->

### Privacy

Only tab titles and URLs (path cut to 60 characters) are sent, and only when you click **Organize with AI** or **Run benchmark**. The key is stored in `chrome.storage.local` on your computer and is never synced. Save and restore never touch the network. The only host permission is `https://generativelanguage.googleapis.com/*`.

## Tests

```bash
npm test        # 19 unit tests: sessions logic, plus validator, SSE parser, API fallback/429/timeout, retry loop, scoring
npm run e2e     # 10 end-to-end checks of save/restore in headless Chrome (needs playwright)
npm run e2e:ai  # 11 end-to-end checks of Organize with AI and the benchmark page, against a local fake Gemini
npm run bench   # times the pure logic for a 100-tab window
GEMINI_API_KEY=... npm run eval   # the real two-model benchmark; writes docs/RESULTS.md and docs/results.json
```

`npm run e2e:ai` uses a fake Gemini server that streams slowly and leaves one tab out of its first reply on purpose. That proves the reply streams into the popup, validation catches the missing tab, the retry carries the error, and **Group tabs** builds real Chrome tab groups.

## Files

```
manifest.json      MV3; permissions: tabs, tabGroups, storage; host: generativelanguage.googleapis.com
background.js      autosave on window close; runs restores
lib/sessions.js    pure logic (tested in Node)
lib/store.js       chrome.storage and chrome.tabs / tabGroups calls
lib/ai/            Gemini streaming client, schema + validator, organize loop, prices, settings
popup/             the UI (Organize with AI panel included)
options/           AI settings (key, model) and the in-browser benchmark
eval/              baseline task set, scoring, and the Node CLI
test/              unit tests and the headless Chrome end-to-end test
docs/              screenshot, e2e results, results card, demo script
tools/make_video.sh  turns a raw screen recording into the final video with the results card
```

## Limitations and next steps

- Restored tabs load right away. On a slow machine, a 100-tab session is heavy; a "load lazily" option could open them discarded.
- Sessions live in local storage on one computer. Export and Import move them by hand; `chrome.storage.sync` has a 100 KB limit, which is too small for many sessions.
- Ideas: update an existing session from the current window, merge two sessions, and a scheduled daily autosave.
