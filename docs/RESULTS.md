# Baseline Benchmark Results

Run on **2026-12-18** (12 baseline windows × 2 models).

## Summary

| Model | Success | Valid JSON, 1st try | Valid after 1 retry | Median latency | p95 latency | Median first token | Tokens in / out | Cost (12 tasks) | Cost per task | API errors |
|---|---|---|---|---|---|---|---|---|---|---|
| `gemini-3-flash-preview` | 11/12 (92%) | 12/12 (100%) | 12/12 (100%) | 4.13 s | 48.90 s | 3.87 s | 4,340 / 3,092 | $0.0114 | $0.00095 | 0 |
| `gemini-3.1-flash-lite` | 10/12 (83%) | 12/12 (100%) | 12/12 (100%) | 1.44 s | 3.69 s | 1.12 s | 4,340 / 2,988 | $0.00557 | $0.00046 | 0 |

*Cost uses paid-tier prices from `lib/ai/pricing.js` (thinking tokens billed as output: 1,994 on `gemini-3-flash-preview`, 1,457 on `gemini-3.1-flash-lite`); on the free tier the actual charge is $0. An earlier run on `gemini-3.5-flash` hit the 20 requests/day free-tier cap and showed ~34 s median wait with `0` reported thinking tokens (suggesting free-tier queueing or unreported thinking that could undercount cost), so this clean comparison uses `gemini-3-flash-preview` vs `gemini-3.1-flash-lite`.*

## Key takeaways

- **Accuracy:** `gemini-3-flash-preview` passed more baseline windows (11/12 vs 10/12).
- **Latency:** `gemini-3.1-flash-lite` was faster at median (1.44 s vs 4.13 s).
- **Cost:** `gemini-3.1-flash-lite` cost $0.00557 vs $0.0114 for `gemini-3-flash-preview` (2.1× cheaper at paid rates; free tier is $0).

## Per-task breakdown

| Task | `gemini-3-flash-preview` | `gemini-3.1-flash-lite` |
|---|---|---|
| course-and-trip | ✅ 14.8 s | ✅ 1.2 s |
| single-topic | ⚠️ 5.0 s (tabs 0,1,2,3 should share a group) | ⚠️ 1.2 s (tabs 0,1,2,3 should share a group) |
| same-site-different-tasks | ✅ 3.0 s | ✅ 1.3 s |
| job-hunt | ✅ 3.1 s | ✅ 2.5 s |
| debugging-session | ✅ 1.5 s | ⚠️ 3.3 s (tabs 0,1,2 should share a group) |
| news-shopping-music | ✅ 28.5 s | ✅ 2.1 s |
| research-paper | ✅ 21.6 s | ✅ 1.3 s |
| wedding-planning | ✅ 2.3 s | ✅ 1.8 s |
| non-english-titles | ✅ 48.9 s | ✅ 1.5 s |
| big-window | ✅ 1.8 s | ✅ 1.4 s |
| ambiguous-titles | ✅ 3.3 s | ✅ 1.2 s |
| duplicate-tabs | ✅ 10.7 s | ✅ 3.7 s |

Raw data: [`docs/results.json`](results.json)
