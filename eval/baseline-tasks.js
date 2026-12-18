// Baseline task set: 12 realistic windows. Each task passes when the model's
// final reply is valid AND the grouping meets the task's checks:
//   together: each list of tab indices must end up in one group
//   apart:    each pair of tab indices must end up in different groups
//   groups:   [min, max] number of groups
// The checks only test what a person would agree on; any sensible names pass.

const T = (title, url) => ({ title, url });

export const TASKS = [
  {
    id: "course-and-trip",
    about: "Course material mixed with a holiday plan",
    tabs: [
      T("Session 2 - Modern LLM Internals | Axiom", "https://axiom.theschoolofai.in/courses/eagv4/sessions/eagv4s02/lesson"),
      T("Structured output | Gemini API | Google AI for Developers", "https://ai.google.dev/gemini-api/docs/structured-output"),
      T("Let's build the GPT Tokenizer - YouTube", "https://www.youtube.com/watch?v=zduSFxRajkE"),
      T("tiktoken - PyPI", "https://pypi.org/project/tiktoken/"),
      T("Goa flights Mumbai to Goa | MakeMyTrip", "https://www.makemytrip.com/flights/mumbai-goa"),
      T("Hotels in Candolim, Goa - Booking.com", "https://www.booking.com/searchresults.html?ss=Candolim"),
      T("Things to do in North Goa - Tripadvisor", "https://www.tripadvisor.in/Attractions-g303877-North_Goa"),
    ],
    checks: { together: [[0, 1, 2, 3], [4, 5, 6]], apart: [[0, 4]], groups: [2, 3] },
  },
  {
    id: "single-topic",
    about: "Everything is about one topic; one group is fine",
    tabs: [
      T("React docs – Quick Start", "https://react.dev/learn"),
      T("useEffect – React", "https://react.dev/reference/react/useEffect"),
      T("You Might Not Need an Effect – React", "https://react.dev/learn/you-might-not-need-an-effect"),
      T("reactjs - useEffect runs twice in development - Stack Overflow", "https://stackoverflow.com/questions/72238175/useeffect-is-running-twice"),
    ],
    checks: { together: [[0, 1, 2, 3]], groups: [1, 2] },
  },
  {
    id: "same-site-different-tasks",
    about: "YouTube tabs for two unrelated tasks: must group by task, not by site",
    tabs: [
      T("Attention in transformers, visually explained | Chapter 6 - YouTube", "https://www.youtube.com/watch?v=eMlx5fFNoYc"),
      T("But what is a GPT? Visual intro to transformers - YouTube", "https://www.youtube.com/watch?v=wjZofJX0v4M"),
      T("Easy Butter Chicken Recipe - YouTube", "https://www.youtube.com/watch?v=a03U45jFxOI"),
      T("Butter Chicken (Murgh Makhani) - RecipeTin Eats", "https://www.recipetineats.com/butter-chicken/"),
      T("Attention Is All You Need - arXiv", "https://arxiv.org/abs/1706.03762"),
    ],
    checks: { together: [[0, 1, 4], [2, 3]], apart: [[0, 2]], groups: [2, 3] },
  },
  {
    id: "job-hunt",
    about: "Job search vs. paying bills",
    tabs: [
      T("Senior ML Engineer - Bengaluru | LinkedIn", "https://www.linkedin.com/jobs/view/3999999901"),
      T("Applied AI Engineer at Sarvam AI | Wellfound", "https://wellfound.com/jobs/3100001-applied-ai-engineer"),
      T("Resume_Gaurav_v7.docx - Google Docs", "https://docs.google.com/document/d/1abcResume/edit"),
      T("Glassdoor: Sarvam AI salaries", "https://www.glassdoor.co.in/Salary/Sarvam-AI-Salaries-E9999999.htm"),
      T("Pay Electricity Bill Online - BESCOM", "https://bescom.co.in/bescom/main/pay-bill"),
      T("HDFC Bank NetBanking", "https://netbanking.hdfcbank.com/netbanking/"),
      T("Airtel Postpaid Bill Payment", "https://www.airtel.in/postpaid-bill-pay"),
    ],
    checks: { together: [[0, 1, 2, 3], [4, 6]], apart: [[0, 4]], groups: [2, 3] },
  },
  {
    id: "debugging-session",
    about: "A coding bug investigation with docs, issue, PR and CI",
    tabs: [
      T("TypeError: Cannot read properties of undefined (reading 'map') · Issue #412 · acme/web", "https://github.com/acme/web/issues/412"),
      T("Fix null list in OrderTable by gaurav · Pull Request #418 · acme/web", "https://github.com/acme/web/pull/418"),
      T("CI · acme/web@a1b2c3d · GitHub Actions", "https://github.com/acme/web/actions/runs/123456"),
      T("Array.prototype.map() - JavaScript | MDN", "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/map"),
      T("Optional chaining (?.) - JavaScript | MDN", "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Optional_chaining"),
      T("localhost:3000 – Orders", "http://localhost:3000/orders"),
    ],
    checks: { together: [[0, 1, 2]], groups: [1, 3] },
  },
  {
    id: "news-shopping-music",
    about: "Three unrelated leisure tasks",
    tabs: [
      T("India vs Australia, 3rd Test - Live Cricket Score | ESPNcricinfo", "https://www.espncricinfo.com/series/ind-aus/live"),
      T("Cricket news: India squad for Australia tour | Cricbuzz", "https://www.cricbuzz.com/cricket-news/india-squad"),
      T("Sony WH-1000XM6 Wireless Headphones : Amazon.in", "https://www.amazon.in/dp/B0EXAMPLE1"),
      T("Bose QuietComfort Ultra vs Sony XM6 - RTINGS.com", "https://www.rtings.com/headphones/tools/compare/bose-qc-ultra-vs-sony-xm6"),
      T("Lo-fi beats to study to - Spotify", "https://open.spotify.com/playlist/37i9dQZF1DWWQRwui0ExPn"),
      T("Arijit Singh - This Is Arijit Singh - Spotify", "https://open.spotify.com/playlist/37i9dQZF1DZ06evO1NWYvk"),
    ],
    checks: { together: [[0, 1], [2, 3], [4, 5]], apart: [[0, 2], [2, 4], [0, 4]], groups: [3, 4] },
  },
  {
    id: "research-paper",
    about: "Writing a paper: references, the draft, and the overleaf",
    tabs: [
      T("[2005.14165] Language Models are Few-Shot Learners", "https://arxiv.org/abs/2005.14165"),
      T("[2203.15556] Training Compute-Optimal Large Language Models", "https://arxiv.org/abs/2203.15556"),
      T("[2001.08361] Scaling Laws for Neural Language Models", "https://arxiv.org/abs/2001.08361"),
      T("Scaling laws survey draft - Overleaf", "https://www.overleaf.com/project/65aa11bb22cc"),
      T("Google Scholar - chinchilla scaling", "https://scholar.google.com/scholar?q=chinchilla+scaling"),
      T("Zotero | Your personal research assistant", "https://www.zotero.org/gaurav/library"),
    ],
    checks: { together: [[0, 1, 2]], groups: [1, 3] },
  },
  {
    id: "wedding-planning",
    about: "Family wedding planning vs. a work deadline",
    tabs: [
      T("Wedding venues in Jaipur - WedMeGood", "https://www.wedmegood.com/vendors/jaipur/wedding-venues/"),
      T("Lehenga designs 2026 - Pinterest", "https://in.pinterest.com/search/pins/?q=lehenga%202026"),
      T("Guest list - Google Sheets", "https://docs.google.com/spreadsheets/d/1guestlist/edit"),
      T("Jira - Q1 roadmap - Sprint 42 board", "https://acme.atlassian.net/jira/software/projects/Q1/boards/42"),
      T("Q1 planning deck - Google Slides", "https://docs.google.com/presentation/d/1q1deck/edit"),
      T("Confluence - Q1 OKRs draft", "https://acme.atlassian.net/wiki/spaces/PLAN/pages/123/Q1+OKRs"),
    ],
    checks: { together: [[0, 1, 2], [3, 4, 5]], apart: [[2, 4], [0, 3]], groups: [2, 3] },
  },
  {
    id: "non-english-titles",
    about: "Hindi and English titles; group by topic regardless of language",
    tabs: [
      T("आज का मौसम - दिल्ली | मौसम विभाग", "https://mausam.imd.gov.in/delhi"),
      T("Delhi weather forecast 10 days - AccuWeather", "https://www.accuweather.com/en/in/delhi/202396/daily-weather-forecast/202396"),
      T("पनीर बटर मसाला रेसिपी - हिंदी में", "https://hindi.example-recipes.in/paneer-butter-masala"),
      T("Paneer Butter Masala Recipe - Hebbars Kitchen", "https://hebbarskitchen.com/paneer-butter-masala-recipe/"),
    ],
    checks: { together: [[0, 1], [2, 3]], apart: [[0, 2]], groups: [2, 2] },
  },
  {
    id: "big-window",
    about: "A 20-tab window with four clear topics",
    tabs: [
      T("Gmail - Inbox (12)", "https://mail.google.com/mail/u/0/#inbox"),
      T("Google Calendar - Week of Dec 14", "https://calendar.google.com/calendar/u/0/r/week"),
      T("Slack | #eng-team | Acme", "https://app.slack.com/client/T01/C01"),
      T("Assignment 2 | Axiom", "https://axiom.theschoolofai.in/courses/eagv4/assignments/eagv4s02asg"),
      T("Gemini API quickstart", "https://ai.google.dev/gemini-api/docs/quickstart"),
      T("Server-sent events - Web APIs | MDN", "https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events"),
      T("JSON Schema - Getting started", "https://json-schema.org/learn/getting-started-step-by-step"),
      T("chrome.storage API - Chrome for Developers", "https://developer.chrome.com/docs/extensions/reference/api/storage"),
      T("Manifest V3 host permissions - Chrome for Developers", "https://developer.chrome.com/docs/extensions/develop/concepts/declare-permissions"),
      T("2BHK flats for rent in Indiranagar - NoBroker", "https://www.nobroker.in/flats-for-rent-in-indiranagar_bangalore"),
      T("Rent agreement format Karnataka - Housing.com", "https://housing.com/news/rent-agreement-format/"),
      T("Packers and movers Bangalore - Urban Company", "https://www.urbancompany.com/bangalore-packers-movers"),
      T("2BHK Indiranagar 12th Main - Magicbricks", "https://www.magicbricks.com/propertyDetails/2-BHK-Indiranagar"),
      T("Nifty 50 live - Moneycontrol", "https://www.moneycontrol.com/indian-indices/nifty-50-9.html"),
      T("Zerodha Kite - Holdings", "https://kite.zerodha.com/holdings"),
      T("Best index funds India 2026 - Value Research", "https://www.valueresearchonline.com/funds/index-funds/"),
      T("Google Docs - Extension design notes", "https://docs.google.com/document/d/1extnotes/edit"),
      T("tab-session-saver - GitHub", "https://github.com/gaurav/tab-session-saver"),
      T("Mutual fund SIP calculator - Groww", "https://groww.in/calculators/sip-calculator"),
      T("Outlook - Calendar invite: 1:1 with manager", "https://outlook.office.com/calendar/item/abc"),
    ],
    checks: { together: [[7, 8], [9, 10, 11, 12], [13, 14, 15, 18]], apart: [[7, 9], [9, 13], [7, 13]], groups: [3, 7] },
  },
  {
    id: "ambiguous-titles",
    about: "Generic titles; the URL decides the topic",
    tabs: [
      T("Home", "https://www.irctc.co.in/nget/train-search"),
      T("Search results", "https://www.redbus.in/bus-tickets/bangalore-to-mysore"),
      T("Untitled", "https://www.ixigo.com/trains/bangalore-to-mysore"),
      T("Dashboard", "https://console.cloud.google.com/apis/dashboard"),
      T("Overview", "https://aistudio.google.com/apikey"),
    ],
    checks: { together: [[0, 1, 2], [3, 4]], apart: [[0, 3]], groups: [2, 2] },
  },
  {
    id: "duplicate-tabs",
    about: "The same page open twice; each copy still needs a group",
    tabs: [
      T("Python 3 docs: asyncio", "https://docs.python.org/3/library/asyncio.html"),
      T("Python 3 docs: asyncio", "https://docs.python.org/3/library/asyncio.html"),
      T("Real Python - Async IO in Python", "https://realpython.com/async-io-python/"),
      T("Swiggy - Order food online", "https://www.swiggy.com/restaurants"),
      T("Zomato - Restaurants near me", "https://www.zomato.com/bangalore/restaurants"),
    ],
    checks: { together: [[0, 1, 2], [3, 4]], apart: [[0, 3]], groups: [2, 2] },
  },
];

/** Check a valid reply against a task's expectations. Returns failed checks. */
export function checkTask(task, value) {
  const fails = [];
  const groupOf = new Map();
  value.groups.forEach((g, gi) => g.tabs.forEach(t => groupOf.set(t, gi)));
  const [lo, hi] = task.checks.groups || [1, 8];
  if (value.groups.length < lo || value.groups.length > hi) fails.push(`expected ${lo}-${hi} groups, got ${value.groups.length}`);
  for (const set of task.checks.together || []) {
    const gs = new Set(set.map(t => groupOf.get(t)));
    if (gs.size !== 1) fails.push(`tabs ${set.join(",")} should share a group`);
  }
  for (const [a, b] of task.checks.apart || []) {
    if (groupOf.get(a) === groupOf.get(b)) fails.push(`tabs ${a} and ${b} should be in different groups`);
  }
  return fails;
}
