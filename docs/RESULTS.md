# Baseline Benchmark Results

Run on **2026-12-18** (12 baseline windows × 2 models).

## Summary

| Model | Success | Valid JSON, 1st try | Valid after 1 retry | Median latency | p95 latency | Median first token | Tokens in / out | Cost (12 tasks) | Cost per task |
|---|---|---|---|---|---|---|---|---|---|
| `gemini-3.5-flash` | 11/12 (92%) | 11/12 (92%) | 11/12 (92%) | 34.44 s | 100.85 s | 34.07 s | 4,066 / 1,090 | $0.0159 | $0.00133 |
| `gemini-3.1-flash-lite` | 11/12 (92%) | 12/12 (100%) | 12/12 (100%) | 1.45 s | 2.07 s | 1.04 s | 4,340 / 3,073 | $0.00569 | $0.00047 |

*Cost uses paid-tier prices from `lib/ai/pricing.js` (thinking tokens billed as output); on the free tier the actual charge is $0.*

## Key takeaways

- **Accuracy:** Both models passed 11/12 baseline windows.
- **Latency:** `gemini-3.1-flash-lite` was faster at median (1.45 s vs 34.44 s).
- **Cost:** `gemini-3.1-flash-lite` cost $0.00569 vs $0.0159 for `gemini-3.5-flash` (2.8× cheaper at paid rates; free tier is $0).

## Per-task breakdown

| Task | `gemini-3.5-flash` | `gemini-3.1-flash-lite` |
|---|---|---|
| course-and-trip | ✅ 40.7 s | ✅ 2.1 s |
| single-topic | ✅ 39.9 s | ✅ 1.1 s |
| same-site-different-tasks | ✅ 100.8 s | ✅ 1.4 s |
| job-hunt | ✅ 25.3 s | ✅ 1.8 s |
| debugging-session | ✅ 33.3 s | ⚠️ 1.5 s (tabs 0,1,2 should share a group) |
| news-shopping-music | ✅ 26.4 s | ✅ 1.6 s |
| research-paper | ✅ 37.1 s | ✅ 1.4 s |
| wedding-planning | ✅ 34.4 s | ✅ 1.1 s |
| non-english-titles | ✅ 49.0 s | ✅ 1.6 s |
| big-window | ✅ 27.0 s | ✅ 1.6 s |
| ambiguous-titles | ✅ 33.1 s | ✅ 1.3 s |
| duplicate-tabs | ❌ 306.1 s (fetch failed) | ✅ 1.3 s |

Raw data: [`docs/results.json`](results.json)
