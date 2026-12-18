// factory-report reads the run records the workflow keeps (one JSON per run, as `gh run download` lays them out)
// and sums them up: what a person tuning the factory looks at first, computed the same way every time, for free.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPORT = path.join(KIT, 'plugins/factory/bin/factory-report');
const WALL = 'Bash(git push --force) was denied by the dangerous-commands hook';
const rec = (o) => ({ stage: 'issue', number: 1, status: 0, model: 'sonnet', kit_ref: null, turns: 10, cost_usd: 1,
  duration_s: 60, verdict: null, proof: null, scope: null, refusals: [], ...o });

const records = (list) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'factory-report-'));
  list.forEach((r, i) => {
    const at = path.join(dir, `factory-record-${r.stage}-${r.number}-${i}`);
    mkdirSync(at);
    writeFileSync(path.join(at, `${r.stage}-${r.number}.json`), JSON.stringify(r));
  });
  writeFileSync(path.join(dir, 'unrelated.json'), '{"name":"not a record"}');
  return dir;
};
const report = (dir, ...args) => spawnSync('bash', [REPORT, ...args, dir], { encoding: 'utf8' });

const RUNS = [
  rec({ number: 1, turns: 10, cost_usd: 1, refusals: [{ n: 3, text: WALL }] }),
  rec({ number: 2, turns: 30, cost_usd: 3, status: 1, refusals: [{ n: 1, text: WALL }] }),
  rec({ number: 3, turns: 20, cost_usd: null, status: 1 }),
  rec({ stage: 'qa', number: 8, verdict: 'pass', proof: 'FACTORY_PROOF: status=PROVEN command="npm test"', cost_usd: 0.5,
    scope: 'FACTORY_SCOPE: tests_changed= assertions_removed= lines=+10/-2 over_limit=false' }),
  rec({ stage: 'qa', number: 9, verdict: 'fail', proof: 'FACTORY_PROOF: status=NOT_PROVEN reason=no-test-changed', cost_usd: 0.5,
    scope: 'FACTORY_SCOPE: tests_changed=a.test.ts assertions_removed=a.test.ts:2 lines=+900/-10 over_limit=true' }),
];

test('the report counts runs, failures, cost and turns per stage, and keeps an unknown cost out of the sums', () => {
  const r = report(records(RUNS), '--json');
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.runs, 5);
  assert.deepEqual(j.stages.issue, { runs: 3, failed: 2, cost_usd: 4, cost_unknown: 1, median_turns: 20 });
  assert.deepEqual(j.stages.qa, { runs: 2, failed: 0, cost_usd: 1, cost_unknown: 0, median_turns: 10 });
});

test('the report ranks the rules that refused the most, and sums QA verdicts, proofs and scope', () => {
  const j = JSON.parse(report(records(RUNS), '--json').stdout);
  assert.deepEqual(j.refusals[0], { text: WALL, refusals: 4, runs: 2 });
  assert.deepEqual(j.qa, { pass: 1, fail: 1, proofs: { PROVEN: 1, NOT_PROVEN: 1 }, over_limit: 1, tests_changed: 1 });
});

test('the report reads as Markdown by default, and says so when a folder holds no record', () => {
  const md = report(records(RUNS));
  assert.equal(md.status, 0);
  assert.match(md.stdout, /^# Factory runs: 5$/m);
  assert.match(md.stdout, /^\| issue \| 3 \| 2 \| \$4\.00 \(1 unknown\) \| 20 \|$/m);
  assert.match(md.stdout, /^- 4× in 2 runs: Bash\(git push --force\)/m);
  const none = report(records([]));
  assert.equal(none.status, 1);
  assert.match(none.stdout + none.stderr, /no run record/);
});
