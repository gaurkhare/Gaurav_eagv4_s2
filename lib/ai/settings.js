// AI settings live in chrome.storage.local only (never sync), so the key stays on this computer.
import { DEFAULT_MODELS } from "./pricing.js";
import { DEFAULT_BASE } from "./gemini.js";

export const AI_DEFAULTS = { apiKey: "", model: DEFAULT_MODELS[0], compareModels: DEFAULT_MODELS, aiBase: DEFAULT_BASE };

export async function getAiSettings() {
  const s = await chrome.storage.local.get(Object.keys(AI_DEFAULTS));
  return { ...AI_DEFAULTS, ...Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined && v !== "")) };
}

export async function setAiSettings(patch) {
  await chrome.storage.local.set(patch);
}
