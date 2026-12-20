#!/usr/bin/env node
// Files the findings a monitor run settled on, as GitHub issues labelled `monitor`:
//   node file-findings.mjs --repo <owner/name> [--max 3] [--fix 0] [--dry-run] < findings.json
// --fix <n>: up to n of the run's new code findings also get the label `factory`, which starts the factory: the
// monitor writes no code, and the factory fixes them with its own locks (a draft pull request for a person).
// A finding is {fingerprint, source, kind: code|ops, title, summary, evidence, count, lastSeen}. The fingerprint rides
// in the issue body, so a finding seen again is a comment on its open issue and one whose issue was closed is a
// regression. Everything is checked before anything is filed, and redacted before it is posted.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { redact } from './redact.mjs';

const args = process.argv.slice(2);
const at = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
const repo = at('--repo');
const max = Number(at('--max') ?? 3);
const fix = Number(at('--fix') ?? 0);
const dry = args.includes('--dry-run');
if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? '') || !Number.isInteger(max) || max < 0 || !Number.isInteger(fix) || fix < 0) {
  console.error('usage: file-findings.mjs --repo <owner/name> [--max 3] [--fix 0] [--dry-run] < findings.json');
  process.exit(64);
}

const findings = JSON.parse(readFileSync(0, 'utf8'));
const problems = [];
findings.forEach((f, i) => {
  const n = `finding ${i + 1}`;
  // The fingerprint closes an HTML comment in the issue body: nothing in it may end that comment early.
  if (!f.fingerprint || /--|>|\n/.test(f.fingerprint)) problems.push(`${n}: no fingerprint, or one with --, > or a line break`);
  if (!['code', 'ops'].includes(f.kind)) problems.push(`${n}: kind must be code or ops`);
  if (!f.title) problems.push(`${n}: no title`);
});
if (problems.length) {
  console.error(`file-findings: nothing filed.\n${problems.join('\n')}`);
  process.exit(1);
}

const gh = (...a) => execFileSync('gh', a, { encoding: 'utf8' });
const marker = (fp) => `<!-- monitor:${fp} -->`;
const issues = JSON.parse(gh('issue', 'list', '--repo', repo, '--label', 'monitor', '--state', 'all', '--limit', '500',
  '--json', 'number,state,title,body') || '[]');
const issueOf = (fp, state) => issues.find((i) => i.state === state && (i.body ?? '').includes(marker(fp)));

const LABELS = { monitor: ['0e8a16', 'Filed by flow-monitor from production signals'], factory: ['1d76db', 'The factory takes it to a draft pull request'], ops: ['d4c5f9', 'Infrastructure or a provider: a person fixes it'], bug: ['d73a4a', "Something isn't working"] };
if (!dry) {
  const have = new Set(JSON.parse(gh('label', 'list', '--repo', repo, '--limit', '200', '--json', 'name')).map((l) => l.name));
  const need = new Set(['monitor', ...findings.map((f) => (f.kind === 'code' ? 'bug' : 'ops')), ...(fix > 0 && findings.some((f) => f.kind === 'code' && !issueOf(f.fingerprint, 'OPEN')) ? ['factory'] : [])]);
  for (const name of need) {
    if (!have.has(name)) gh('label', 'create', name, '--repo', repo, '--color', LABELS[name][0], '--description', LABELS[name][1]);
  }
}

const fence = (s) => redact(s).replace(/```/g, "'''");
const seen = (f) => `${f.count ?? '?'} times, last ${f.lastSeen ?? '?'}`;
const body = (f, regressionOf) => [
  `**Source:** ${f.source ?? '?'} · **Seen:** ${seen(f)}`,
  regressionOf ? `Regression of #${regressionOf}.` : '',
  redact(f.summary ?? ''),
  f.evidence ? `<details><summary>Evidence</summary>\n\n\`\`\`text\n${fence(f.evidence)}\n\`\`\`\n</details>` : '',
  `Filed by flow-monitor. ${f.kind === 'code' ? 'A code fix, for a person to review.' : 'Infrastructure or a provider: a person fixes it.'}`,
  marker(f.fingerprint),
].filter(Boolean).join('\n\n');

let opened = 0;
let handed = 0;
const left = [];
for (const f of findings) {
  const title = redact(f.title).slice(0, 120);
  const open = issueOf(f.fingerprint, 'OPEN');
  if (open) {
    if (dry) console.log(`would comment on #${open.number}: ${title}`);
    else {
      gh('issue', 'comment', String(open.number), '--repo', repo, '--body', `Seen again: ${seen(f)}.`);
      console.log(`commented on #${open.number}: ${title}`);
    }
    continue;
  }
  if (opened >= max) { left.push(title); continue; }
  opened += 1;
  const closed = issueOf(f.fingerprint, 'CLOSED');
  const toFactory = f.kind === 'code' && handed < fix;
  if (toFactory) handed += 1;
  if (dry) {
    console.log(`would open: ${title}${closed ? ` (regression of #${closed.number})` : ''}`);
    if (toFactory) console.log(`would hand to the factory: ${title}`);
    continue;
  }
  const url = gh('issue', 'create', '--repo', repo, '--title', title, '--body', body(f, closed?.number),
    '--label', 'monitor', '--label', f.kind === 'code' ? 'bug' : 'ops', ...(toFactory ? ['--label', 'factory'] : [])).trim();
  console.log(`opened ${url}: ${title}`);
  if (toFactory) console.log(`handed to the factory: ${title}`);
}
if (left.length) console.log(`left for the next run: ${left.join('; ')}`);
