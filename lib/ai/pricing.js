// Paid-tier text prices in USD per 1M tokens, from https://ai.google.dev/gemini-api/docs/pricing
// (checked 18 Dec 2026). Thinking tokens are billed as output tokens.
// On the free tier the real charge is $0; these give the cost at paid rates.
export const PRICES = {
  "gemini-3.5-flash": { input: 1.5, output: 9.0 },
  "gemini-3.1-flash-lite": { input: 0.25, output: 1.5 },
  "gemini-3-flash-preview": { input: 0.5, output: 3.0 },
  "gemini-2.5-flash": { input: 0.3, output: 2.5 },
  "gemini-2.5-flash-lite": { input: 0.1, output: 0.4 },
};

export const DEFAULT_MODELS = ["gemini-3.5-flash", "gemini-3.1-flash-lite"];

/** Cost in USD for one call's usage, or null if the model's price is unknown. */
export function costOf(model, usage) {
  const p = PRICES[model];
  if (!p || !usage) return null;
  return (usage.input * p.input + (usage.output + (usage.thoughts || 0)) * p.output) / 1e6;
}

export function fmtUsd(x) {
  if (x === null || x === undefined) return "n/a";
  if (x === 0) return "$0";
  return x < 0.01 ? `$${x.toFixed(5)}` : `$${x.toFixed(4)}`;
}
