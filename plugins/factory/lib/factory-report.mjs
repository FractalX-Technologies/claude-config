// Sums up the factory's run records (the `<stage>-<number>.json` each run leaves, kept by the workflow as
// `factory-record-*` artifacts) found anywhere under the folders given: what flow-factory-tune reads first.
//   factory-report [--json] <folder>...
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const json = args.includes('--json');
const folders = args.filter((a) => a !== '--json');

const files = (at) => (statSync(at).isDirectory() ? readdirSync(at).flatMap((f) => files(path.join(at, f))) : [at]);
const records = folders.flatMap(files).filter((f) => f.endsWith('.json')).flatMap((f) => {
  try {
    const r = JSON.parse(readFileSync(f, 'utf8'));
    return r && typeof r.stage === 'string' && Number.isInteger(r.number) ? [r] : [];
  } catch {
    return [];
  }
});
if (records.length === 0) {
  console.error(`factory-report: no run record under ${folders.join(', ') || '(no folder given)'}.`);
  process.exit(1);
}

const median = (xs) => {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const stages = {};
for (const stage of [...new Set(records.map((r) => r.stage))].sort()) {
  const rs = records.filter((r) => r.stage === stage);
  // A run cut short records its cost as null: counted apart, never as zero.
  const known = rs.filter((r) => typeof r.cost_usd === 'number');
  stages[stage] = {
    runs: rs.length,
    failed: rs.filter((r) => r.status !== 0).length,
    cost_usd: Math.round(known.reduce((sum, r) => sum + r.cost_usd, 0) * 100) / 100,
    cost_unknown: rs.length - known.length,
    median_turns: median(rs.map((r) => r.turns).filter((t) => typeof t === 'number')),
  };
}

const byRule = new Map();
for (const r of records) {
  for (const { n, text } of r.refusals ?? []) {
    const seen = byRule.get(text) ?? { text, refusals: 0, runs: 0 };
    seen.refusals += n;
    seen.runs += 1;
    byRule.set(text, seen);
  }
}
const refusals = [...byRule.values()].sort((a, b) => b.refusals - a.refusals || b.runs - a.runs);

const qaRuns = records.filter((r) => r.stage === 'qa');
const proofs = {};
for (const r of qaRuns) {
  const status = r.proof?.match(/status=(\w+)/)?.[1];
  if (status) proofs[status] = (proofs[status] ?? 0) + 1;
}
const qa = {
  pass: qaRuns.filter((r) => r.verdict === 'pass').length,
  fail: qaRuns.filter((r) => r.verdict === 'fail').length,
  proofs,
  over_limit: records.filter((r) => /over_limit=true/.test(r.scope ?? '')).length,
  tests_changed: records.filter((r) => /tests_changed=\S/.test(r.scope ?? '')).length,
};

// Each scorer's mean over the runs its judge labelled; a run with no label is counted, never scored as zero.
const scores = {};
for (const s of records.flatMap((r) => r.scores ?? [])) {
  const t = (scores[s.scorer] ??= { runs: 0, scored: 0, mean: null, passed: 0, labels: {}, cost_usd: 0, cost_unknown: 0, sum: 0 });
  t.runs += 1;
  if (typeof s.cost_usd === 'number') t.cost_usd += s.cost_usd;
  else t.cost_unknown += 1;
  if (typeof s.score !== 'number') continue;
  t.scored += 1;
  t.sum += s.score;
  if (s.passed) t.passed += 1;
  t.labels[s.label] = (t.labels[s.label] ?? 0) + 1;
}
for (const t of Object.values(scores)) {
  t.mean = t.scored ? Math.round((t.sum / t.scored) * 100) / 100 : null;
  t.cost_usd = Math.round(t.cost_usd * 100) / 100;
  delete t.sum;
}

if (json) {
  console.log(JSON.stringify({ runs: records.length, stages, refusals, qa, scores }, null, 2));
  process.exit(0);
}
const money = (n) => `$${n.toFixed(2)}`;
const out = [`# Factory runs: ${records.length}`, '', '| Stage | Runs | Failed | Cost | Median turns |', '|---|---|---|---|---|'];
for (const [stage, s] of Object.entries(stages)) {
  const unknown = s.cost_unknown ? ` (${s.cost_unknown} unknown)` : '';
  out.push(`| ${stage} | ${s.runs} | ${s.failed} | ${money(s.cost_usd)}${unknown} | ${s.median_turns ?? '-'} |`);
}
const proofLine = Object.entries(proofs).map(([k, v]) => `${k} ${v}`).join(', ') || 'none';
out.push('', `QA: ${qa.pass} pass, ${qa.fail} fail. Proofs: ${proofLine}.`,
  `Scope: ${qa.over_limit} over the line limit, ${qa.tests_changed} changed an existing test.`);
for (const [name, t] of Object.entries(scores)) {
  const labels = Object.entries(t.labels).map(([k, v]) => `${k} ${v}`).join(', ') || 'none';
  const unknown = t.cost_unknown ? ` (${t.cost_unknown} unknown)` : '';
  out.push(`Score ${name}: mean ${t.mean ?? '-'} over ${t.scored} of ${t.runs} runs, ${t.passed} passed (${labels}), judges ${money(t.cost_usd)}${unknown}.`);
}
out.push('', '## Refusals');
out.push(...(refusals.length ? refusals.slice(0, 10).map((r) => `- ${r.refusals}× in ${r.runs} runs: ${r.text}`) : ['- none']));
console.log(out.join('\n'));
