// The sign-off workflow: what its token may do, and that the pull request's number reaches the script through the
// environment, never pasted into the script.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readYaml } from '../plugins/factory/lib/config.mjs';

const KIT = process.env.KIT_DIR ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = path.join(KIT, '.github/workflows/factory-sign-off.yml');

test('the sign-off workflow sets the status with a token that may only read pull requests and write statuses', () => {
  const wf = readYaml(FILE);
  assert.deepEqual(wf.permissions, {});
  const job = wf.jobs.status;
  assert.ok(job['timeout-minutes'] > 0);
  const token = job.steps.find((s) => s.id === 'app');
  assert.match(token.uses, /^actions\/create-github-app-token@[0-9a-f]{40}$/);
  const granted = Object.keys(token.with).filter((k) => k.startsWith('permission-'));
  assert.deepEqual(granted.sort(), ['permission-pull-requests', 'permission-statuses']);
  assert.equal(token.with['permission-statuses'], 'write');
  assert.equal(token.with['permission-pull-requests'], 'read');
  const run = job.steps.find((s) => s.run);
  assert.match(run.run, /plugins\/factory\/sign-off-status\.sh" "\$NUMBER"$/m);
  assert.ok(!/\$\{\{/.test(run.run), 'no expression is pasted into the script');
  assert.equal(wf.on.workflow_call.inputs['require-approval'].default, false, 'a caller that says nothing keeps what it had');
  assert.equal(run.env.FACTORY_APP_SLUG, "${{ inputs.require-approval && steps.app.outputs.app-slug || '' }}");
});
