import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { runHook, sandbox } from './helpers.mjs';

// Fake keys of each shape, built in parts so no scanner (this hook included) reads this file as holding one.
const KEYS = {
  'GitHub token': `gh${'p'}_${'a'.repeat(36)}`,
  'AWS access key': `AKI${'A'}${'Q'.repeat(16)}`,
  'Stripe live key': `sk_${'live'}_${'4'.repeat(24)}`,
  'private key': `-----BEGIN ${'PRIVATE'} KEY-----`,
  'Anthropic key': `sk-${'ant'}-api03-${'x'.repeat(40)}`,
};

const write = (file, content) => runHook('no-secrets-in-files', { tool_name: 'Write', tool_input: { file_path: file, content } });

// A key pasted into a file leaves the machine with the next commit, and a pushed secret has to be rotated.
test('writing a live-looking key into a source or config file is refused, naming its kind', () => {
  for (const [kind, key] of Object.entries(KEYS)) {
    const r = write('/tmp/p/src/config.ts', `export const token = '${key}';\n`);
    assert.equal(r.status, 2, `${kind} got through`);
    assert.match(r.stderr, new RegExp(kind), kind);
    assert.doesNotMatch(r.stderr, new RegExp(key.slice(8)), 'the refusal repeats the key');
  }
});

test('an edit that adds a key is refused, and one that leaves an existing key alone passes', () => {
  const dir = sandbox({ 'app.env.ts': `const a = 1;\nconst k = '${KEYS['GitHub token']}';\n` });
  const file = path.join(dir, 'app.env.ts');
  const edit = (old_string, new_string) => runHook('no-secrets-in-files', { tool_name: 'Edit', tool_input: { file_path: file, old_string, new_string } });
  assert.equal(edit('const a = 1;', 'const a = 2;').status, 0, 'a key already there blocks every edit of the file');
  writeFileSync(file, 'const a = 1;\n');
  assert.equal(edit('const a = 1;', `const a = '${KEYS['Stripe live key']}';`).status, 2);
});

test('test files, examples and placeholders are not keys', () => {
  assert.equal(write('/tmp/p/src/auth.test.ts', `const t = '${KEYS['GitHub token']}';\n`).status, 0);
  assert.equal(write('/tmp/p/.env.example', `STRIPE_KEY=${KEYS['Stripe live key']}\n`).status, 0);
  assert.equal(write('/tmp/p/src/config.ts', "const t = process.env.GITHUB_TOKEN ?? 'ghp_your_token_here';\n").status, 0);
});
