// flow-monitor's scripts: the Azure collector and the issue filer, against a fake `az` and `gh` that log each call.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPTS = path.join(KIT, 'plugins/local/skills/flow-monitor/scripts');
const AZURE = path.join(SCRIPTS, 'azure-errors.mjs');
const FILE = path.join(SCRIPTS, 'file-findings.mjs');

// rows: what Log Analytics answers; issues: what `gh issue list` answers.
function lab({ rows = [], issues = [] } = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'monitor-'));
  mkdirSync(path.join(dir, 'bin'));
  const script = (name, body) => {
    writeFileSync(path.join(dir, 'bin', name), body);
    chmodSync(path.join(dir, 'bin', name), 0o755);
  };
  const log = (name) => path.join(dir, `${name}.log`);
  script('az', `#!/usr/bin/env node
const fs = require('fs');
const args = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(log('az'))}, JSON.stringify(args) + '\\n');
console.log(JSON.stringify({ tables: [{ columns: ${JSON.stringify(COLUMNS)}, rows: ${JSON.stringify(rows)} }] }));
`);
  writeFileSync(path.join(dir, 'issues.json'), JSON.stringify(issues));
  script('gh', `#!/usr/bin/env node
const fs = require('fs');
const args = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(log('gh'))}, JSON.stringify(args) + '\\n');
const at = (flag) => args[args.indexOf(flag) + 1];
if (args[0] === 'issue' && args[1] === 'list') console.log(fs.readFileSync(${JSON.stringify(path.join(dir, 'issues.json'))}, 'utf8'));
else if (args[0] === 'label' && args[1] === 'list') console.log(JSON.stringify([{ name: 'bug' }]));
else if (args[0] === 'issue' && args[1] === 'create') {
  const n = fs.readdirSync(${JSON.stringify(dir)}).filter((f) => f.startsWith('created-')).length + 100;
  fs.writeFileSync(${JSON.stringify(dir)} + '/created-' + n + '.json', JSON.stringify({ title: at('--title'), body: at('--body'), labels: args.filter((a, i) => args[i - 1] === '--label') }));
  console.log('https://github.com/o/r/issues/' + n);
}
else if (args[0] === 'issue' && args[1] === 'comment') fs.writeFileSync(${JSON.stringify(dir)} + '/comment-' + args[2] + '.md', at('--body'));
`);
  const run = (file, args, input) => spawnSync('node', [file, ...args], {
    encoding: 'utf8',
    input,
    env: { ...process.env, PATH: `${path.join(dir, 'bin')}:${process.env.PATH}` },
  });
  const calls = (name) => (existsSync(log(name)) ? readFileSync(log(name), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
  const created = () => calls('gh').filter((c) => c[0] === 'issue' && c[1] === 'create').map((c, i) => JSON.parse(readFileSync(path.join(dir, `created-${100 + i}.json`), 'utf8')));
  const config = (body) => {
    const f = path.join(dir, 'monitor.json');
    writeFileSync(f, JSON.stringify(body));
    return f;
  };
  return { dir, run, calls, created, config, comment: (n) => readFileSync(path.join(dir, `comment-${n}.md`), 'utf8') };
}

const COLUMNS = ['app', 'level', 'context', 'message', 'n', 'firstSeen', 'lastSeen'].map((name) => ({ name }));
const row = (message, n, context = 'ApiExceptionFilter', app = 'ca-backend') => [app, 'error', context, message, n, '2026-12-18T10:00:00Z', '2026-12-19T04:40:42Z'];
const CONFIG = { azure: [{ workspace: 'd7f57bab-0817-4edb-b635-48f6ee278bf0', apps: ['ca-backend', 'ca-admin'] }] };

// ── azure-errors.mjs ────────────────────────────────────────────────────────────────────────────────────────────────

test('the collector asks Log Analytics for the error lines of the configured apps, and only reads', () => {
  const l = lab();
  const r = l.run(AZURE, [l.config(CONFIG), '--hours', '24']);
  assert.equal(r.status, 0, r.stderr);
  const [call] = l.calls('az');
  assert.deepEqual(call.slice(0, 2), ['rest', '--method']);
  assert.ok(call.includes('https://api.loganalytics.io/v1/workspaces/d7f57bab-0817-4edb-b635-48f6ee278bf0/query'), call.join(' '));
  assert.ok(call.includes('https://api.loganalytics.io'), 'the token is asked for the query API');
  const query = JSON.parse(call[call.indexOf('--body') + 1]).query;
  assert.match(query, /ago\(24h\)/);
  assert.match(query, /"ca-backend", "ca-admin"/);
  assert.match(query, /"error", "fatal"/);
});

test('one finding per kind of error: the same failure with other ids, addresses and numbers is one fingerprint', () => {
  const l = lab({ rows: [
    row('UPSTREAM_UNAVAILABLE 503 GET /v1/me | ApiException: unavailable <- Error: connect ECONNREFUSED 10.40.2.4:5432', 3),
    row('UPSTREAM_UNAVAILABLE 503 GET /v1/me | ApiException: unavailable <- Error: connect ECONNREFUSED 10.40.2.9:5432', 2),
    row('outbox row dead', 13, 'Outbox'),
  ] });
  const r = l.run(AZURE, [l.config(CONFIG)]);
  assert.equal(r.status, 0, r.stderr);
  const findings = JSON.parse(r.stdout);
  assert.equal(findings.length, 2, r.stdout);
  // The most frequent first.
  assert.deepEqual(findings.map((f) => f.count), [13, 5]);
  const first = findings[1];
  assert.match(first.fingerprint, /^azure:ca-backend:/);
  assert.equal(first.source, 'azure');
  assert.equal(first.lastSeen, '2026-12-19T04:40:42Z');
});

test('the collector redacts what a log line may carry before anything else reads it', () => {
  const l = lab({ rows: [row('invite failed for ada.lovelace@example.com with Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc and +56 9 1234 5678', 1, 'Email')] });
  const r = l.run(AZURE, [l.config(CONFIG)]);
  assert.equal(r.status, 0, r.stderr);
  for (const secret of ['ada.lovelace@example.com', 'eyJhbGciOiJIUzI1NiJ9', '1234 5678']) assert.ok(!r.stdout.includes(secret), secret);
  assert.match(r.stdout, /<email>/);
});

// ── file-findings.mjs ───────────────────────────────────────────────────────────────────────────────────────────────

const finding = (over = {}) => ({
  fingerprint: 'azure:ca-backend:Outbox:outbox row dead',
  source: 'azure',
  kind: 'code',
  title: 'Outbox rows go dead after three attempts',
  summary: 'The outbox gives up on rows of topic `booking.created`.',
  evidence: 'outbox row dead ×13, last 2026-12-18T15:19Z',
  count: 13,
  lastSeen: '2026-12-18T15:19:08Z',
  ...over,
});
const marker = (fp) => `<!-- monitor:${fp} -->`;

test('a new finding becomes an issue labelled monitor, carrying its fingerprint; a code one is a bug, an ops one is not', () => {
  const l = lab();
  const r = l.run(FILE, ['--repo', 'o/r'], JSON.stringify([finding(), finding({ fingerprint: 'azure:ca-backend:db', kind: 'ops', title: 'Dev database parked' })]));
  assert.equal(r.status, 0, r.stderr);
  const [code, ops] = l.created();
  assert.equal(code.title, 'Outbox rows go dead after three attempts');
  assert.ok(code.body.includes(marker('azure:ca-backend:Outbox:outbox row dead')), code.body);
  assert.deepEqual(code.labels.sort(), ['bug', 'monitor']);
  assert.deepEqual(ops.labels.sort(), ['monitor', 'ops']);
  assert.ok(l.calls('gh').some((c) => c[0] === 'label' && c[1] === 'create' && c[2] === 'monitor'), 'the missing label is created');
});

test('a finding with an open issue is a comment on it, never a second issue', () => {
  const l = lab({ issues: [{ number: 7, state: 'OPEN', title: 'Outbox', body: `x\n${marker('azure:ca-backend:Outbox:outbox row dead')}` }] });
  const r = l.run(FILE, ['--repo', 'o/r'], JSON.stringify([finding()]));
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(l.created(), []);
  assert.match(l.comment('7'), /Seen again: 13 times, last 2026-12-18T15:19:08Z/);
});

test('a finding whose issue was closed is a regression: a new issue that points at the old one', () => {
  const l = lab({ issues: [{ number: 7, state: 'CLOSED', title: 'Outbox', body: marker('azure:ca-backend:Outbox:outbox row dead') }] });
  assert.equal(l.run(FILE, ['--repo', 'o/r'], JSON.stringify([finding()])).status, 0);
  const [issue] = l.created();
  assert.match(issue.body, /Regression of #7/);
});

test('at most --max new issues a run; the rest are named, and a dry run writes nothing', () => {
  const many = [1, 2, 3].map((i) => finding({ fingerprint: `f${i}`, title: `Finding ${i}` }));
  const l = lab();
  const r = l.run(FILE, ['--repo', 'o/r', '--max', '2'], JSON.stringify(many));
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(l.created().map((i) => i.title), ['Finding 1', 'Finding 2']);
  assert.match(r.stdout, /left for the next run: Finding 3/);

  const dry = lab();
  const d = dry.run(FILE, ['--repo', 'o/r', '--dry-run'], JSON.stringify(many));
  assert.equal(d.status, 0, d.stderr);
  assert.deepEqual(dry.calls('gh').filter((c) => !(c[1] === 'list')), [], 'a dry run only reads');
  assert.match(d.stdout, /would open: Finding 1/);
});

// Phase 2: the monitor writes no code. With --fix, up to that many of the run's new code findings also get the
// label `factory`, the one that starts the factory, which fixes them with its own locks: a draft pull request for a
// person, the test proved, review and QA. An ops finding is a person's, never the factory's.
test('with --fix, the first new code findings are handed to the factory by its label, and an ops one never is', () => {
  const l = lab();
  const findings = [finding({ fingerprint: 'f1', title: 'Code 1' }), finding({ fingerprint: 'f2', kind: 'ops', title: 'Ops 1' }),
    finding({ fingerprint: 'f3', title: 'Code 2' })];
  const r = l.run(FILE, ['--repo', 'o/r', '--fix', '1'], JSON.stringify(findings));
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(l.created().map((i) => [i.title, i.labels.sort()]),
    [['Code 1', ['bug', 'factory', 'monitor']], ['Ops 1', ['monitor', 'ops']], ['Code 2', ['bug', 'monitor']]]);
  assert.match(r.stdout, /handed to the factory: Code 1/);
  assert.ok(l.calls('gh').some((c) => c[0] === 'label' && c[1] === 'create' && c[2] === 'factory'), 'the missing label is created');

  const dry = lab();
  const d = dry.run(FILE, ['--repo', 'o/r', '--fix', '1', '--dry-run'], JSON.stringify(findings));
  assert.match(d.stdout, /would hand to the factory: Code 1/);
  assert.deepEqual(dry.calls('gh').filter((c) => !(c[1] === 'list')), [], 'a dry run only reads');
});

test('a finding already filed is not handed to the factory again, and --fix takes a whole number', () => {
  const l = lab({ issues: [{ number: 7, state: 'OPEN', title: 'Outbox', body: marker('azure:ca-backend:Outbox:outbox row dead') }] });
  assert.equal(l.run(FILE, ['--repo', 'o/r', '--fix', '1'], JSON.stringify([finding()])).status, 0);
  assert.ok(!l.calls('gh').some((c) => c.includes('factory')), 'a comment on an open issue adds no label');
  assert.equal(lab().run(FILE, ['--repo', 'o/r', '--fix', 'all'], JSON.stringify([finding()])).status, 64);
});

test('what reaches an issue is redacted, and a finding without a fingerprint or kind is refused before anything is filed', () => {
  const l = lab();
  assert.equal(l.run(FILE, ['--repo', 'o/r'], JSON.stringify([finding({ summary: 'mail ada@example.com failed' })])).status, 0);
  assert.ok(!l.created()[0].body.includes('ada@example.com'));

  const bad = lab();
  const r = bad.run(FILE, ['--repo', 'o/r'], JSON.stringify([finding(), finding({ fingerprint: '' }), finding({ kind: 'feature' })]));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /finding 2: no fingerprint/);
  assert.match(r.stderr, /finding 3: kind must be code or ops/);
  assert.deepEqual(bad.created(), []);
});

// ── the unattended lock, with the skill's real list ─────────────────────────────────────────────────────────────────

// The Orca automation starts the run with every permission; the kit's hooks hold it to unattended.json. The commands
// the skill tells the model to run must pass, and a write the skill never needs must not.
test("an unattended monitor run may run the skill's commands and nothing that writes", () => {
  const hook = (name, payload, env) => spawnSync('bash', [path.join(KIT, 'plugins/core/hooks', `${name}.sh`)], {
    input: JSON.stringify(payload), encoding: 'utf8', env: { ...process.env, ...env } });
  const env = { UNATTENDED_STATE_DIR: mkdtempSync(path.join(os.tmpdir(), 'lock-')) };
  assert.equal(hook('unattended-start', { session_id: 'm1', prompt: '[unattended:flow-monitor] Run the flow-monitor skill for this repo.' }, env).status, 0);
  const call = (tool_name, tool_input) => hook('unattended-lock', { session_id: 'm1', tool_name, tool_input }, env).status;
  assert.equal(call('Skill', { skill: 'flow-monitor' }), 0);
  assert.equal(call('Bash', { command: `node "${AZURE}" .github/monitor.json --hours 24` }), 0);
  assert.equal(call('Bash', { command: `node "${FILE}" --repo o/r --max 3 <<'EOF'\n[]\nEOF` }), 0);
  assert.equal(call('mcp__claude_ai_Sentry__search_issues', {}), 0);
  assert.equal(call('Bash', { command: 'gh issue close 7' }), 2);
  assert.equal(call('Bash', { command: 'az rest --method delete --url x' }), 2);
  assert.equal(call('mcp__claude_ai_Sentry__update_issue', {}), 2);
  assert.equal(call('Edit', { file_path: 'src/a.ts' }), 2);
});
