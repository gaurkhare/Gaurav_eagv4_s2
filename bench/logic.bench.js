// Times the pure logic (no Chrome calls) for a 100-tab window:
// makeSession + JSON round trip + restoreOrder + groupPlan. Run: npm run bench
import { makeSession, restoreOrder, groupPlan } from "../lib/sessions.js";

const N = 100, RUNS = 2000;
const tabs = Array.from({ length: N }, (_, i) => ({
  id: i, url: `https://site${i % 12}.example.com/page/${i}?q=${i}`, title: `Page ${i} of a realistic title length`,
  pinned: i < 2, groupId: i < 2 ? -1 : 10 + (i % 4), favIconUrl: `https://site${i % 12}.example.com/favicon.ico`,
}));
const groups = [10, 11, 12, 13].map((id, k) => ({ id, title: `Group ${k}`, color: ["blue", "red", "green", "purple"][k] }));

const once = () => {
  const s = makeSession({ tabs, groups, name: "bench" });
  const back = JSON.parse(JSON.stringify(s));
  const ordered = restoreOrder(back);
  return groupPlan(ordered, back.groups);
};
for (let i = 0; i < 200; i++) once(); // warm up
const times = [];
for (let i = 0; i < RUNS; i++) { const t = process.hrtime.bigint(); once(); times.push(Number(process.hrtime.bigint() - t) / 1e6); }
times.sort((a, b) => a - b);
const pick = p => times[Math.floor(p * (times.length - 1))].toFixed(3);
console.log(`${N}-tab capture + JSON round trip + restore plan, ${RUNS} runs (Node ${process.version}):`);
console.log(`  median ${pick(0.5)} ms · p95 ${pick(0.95)} ms · max ${pick(1)} ms`);
