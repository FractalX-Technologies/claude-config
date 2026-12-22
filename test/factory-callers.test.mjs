// The caller workflows a repository copies (plugins/factory/callers, docs/factory-setup.md) against the reusable
// workflows they call: GitHub refuses a call with an input the workflow does not have, or without one it requires,
// and says so only once the copy is in a repository.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readYaml } from '../plugins/factory/lib/config.mjs';

const KIT = process.env.KIT_DIR ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CALLERS = path.join(KIT, 'plugins/factory/callers');
const callers = readdirSync(CALLERS).filter((f) => f.endsWith('.yml'));
const jobs = callers.flatMap((file) => Object.entries(readYaml(path.join(CALLERS, file)).jobs).map(([name, job]) => ({ at: `${file} ${name}`, job })));

test('every caller job passes what the reusable workflow it calls declares, and all it requires', () => {
  assert.ok(jobs.length > 0);
  for (const { at, job } of jobs) {
    const called = job.uses.match(/^acme\/claude-config\/\.github\/workflows\/([\w-]+\.yml)@main$/);
    assert.ok(called, `${at} calls ${job.uses}`);
    const { inputs, secrets } = readYaml(path.join(KIT, '.github/workflows', called[1])).on.workflow_call;
    for (const [kind, given, declared] of [['input', job.with ?? {}, inputs], ['secret', job.secrets ?? {}, secrets]]) {
      for (const name of Object.keys(given)) assert.ok(name in declared, `${at}: ${called[1]} has no ${kind} ${name}`);
      for (const [name, d] of Object.entries(declared)) if (d.required) assert.ok(name in given, `${at}: missing ${kind} ${name}`);
    }
  }
});

test('the callers start every stage, and set the sign-off status on each push and label change', () => {
  const stages = jobs.map(({ job }) => job.with.stage).filter(Boolean);
  assert.deepEqual(stages.sort(), ['comment', 'issue', 'qa', 'respond', 'review', 'update']);
  const signOff = readYaml(path.join(CALLERS, 'factory-sign-off.yml'));
  assert.deepEqual(signOff.on.pull_request.types.sort(), ['labeled', 'opened', 'reopened', 'synchronize', 'unlabeled']);
  // A review is what approves the factory's own pull request, and a dismissal takes it back.
  assert.deepEqual(signOff.on.pull_request_review.types.sort(), ['dismissed', 'submitted']);
  assert.equal(signOff.jobs['sign-off'].with['require-approval'], true);
  // Two events close together: only the later one's reading of the label may stand.
  assert.equal(signOff.concurrency['cancel-in-progress'], true);
});

test('the setup guide asks for the permissions the workflows take, no fewer and no more', () => {
  const rank = { read: 1, write: 2 };
  const needed = {};
  for (const file of readdirSync(path.join(KIT, '.github/workflows')).filter((f) => f.startsWith('factory'))) {
    for (const [, name, level] of readFileSync(path.join(KIT, '.github/workflows', file), 'utf8').matchAll(/^\s+permission-([\w-]+): (.+)$/gm)) {
      const key = name.replace(/-/g, '_');
      const most = level.includes("'write'") || level === 'write' ? 'write' : 'read';
      if (!needed[key] || rank[most] > rank[needed[key]]) needed[key] = most;
    }
  }
  const guide = readFileSync(path.join(KIT, 'docs/factory-setup.md'), 'utf8');
  const url = new URL(guide.match(/https:\/\/github\.com\/organizations\/acme\/settings\/apps\/new\?\S+/)[0]);
  const asked = Object.fromEntries([...url.searchParams].filter(([k]) => !['name', 'url', 'public', 'webhook_active'].includes(k)));
  assert.deepEqual(asked, needed);
});
