# Assignment 2 demo video (about 2 minutes)

**Record:** press ⌘⇧5, choose "Record Selected Portion" around the Chrome window, then click Record. Press ⌘⌃Esc to stop. Upload the video to YouTube as **Unlisted**, and open the link in an incognito window before you submit it.

**Before recording:**
1. In `chrome://extensions`, click **↻ Reload** on Tab Session Saver (or Load unpacked the new folder). The version should read 2.0.0.
2. Click **AI ⚙** in the popup. Paste your Gemini key, click **Save** and then **Test key**, and check that it shows ✓.
3. Open a window with 10 to 15 ungrouped tabs from two or three tasks. For example: course pages, a Goa trip, and some shopping.

| Time | Do | Say |
|---|---|---|
| 0:00 | Show the messy window | "Last week I built Tab Session Saver. This week it connects to Gemini." |
| 0:08 | Open the popup, click **✨ Organize with AI** | "It sends only the tab titles and URLs to Gemini Flash, and the reply streams in while it arrives." |
| 0:15 | Let the JSON stream in the dark box | "The model has to return JSON that follows a schema: a session name, a summary, and groups of tab indices." |
| 0:25 | Point at the green ✓ line | "Every reply is validated in my code: each tab must be in exactly one group. If validation fails, it retries once and sends the error message back to the model." |
| 0:38 | Point at the group chips and the stats line | "Here are the groups. It took this many seconds and this many tokens, and here's what it would cost at paid rates." |
| 0:45 | Click **Group tabs** | "One click, and these become real Chrome tab groups." |
| 0:52 | Click **Save as session** | "Or I can save them as a session and restore it later, like last week." |
| 1:00 | Click **AI ⚙**, scroll to Baseline benchmark, click **Run benchmark** | "To compare models, I run 12 baseline windows on gemini-3.5-flash and gemini-3.1-flash-lite. They include hard cases: YouTube tabs for two different tasks, Hindi titles, and tabs titled just 'Home'." |
| 1:15 | Let it stream for a few seconds (you can cut while it runs) | "Each one streams, gets validated and is scored against checks, such as 'the Goa tabs share a group'." |
| 1:25 | Show the finished results table | "Success, valid JSON on the first try, latency, and cost, for both models." Read out the main difference. |
| 1:40 | Show README on GitHub with the same table | "The table and the raw results are in the repository." |
| 1:50 | End | "That's Tab Session Saver with AI. Thanks!" |

**If the benchmark fails with HTTP 429:** that's the free-tier rate limit. Wait a minute and run it again. The client already waits and retries 429s up to 3 times.
