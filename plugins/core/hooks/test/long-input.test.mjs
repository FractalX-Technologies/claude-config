import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { HOOKS_DIR, runHook, sandbox } from './helpers.mjs';

// Longer than a pipe holds (64 KB): `printf "$text" | grep -q` then dies of SIGPIPE at an early match, and under
// pipefail the guard reads that as no match and lets the command through.
const long = (command) => `${command}\n${'echo filler line of a long script\n'.repeat(4000)}`;
const bash = (hook, command, cwd = '/tmp') => runHook(hook, { tool_name: 'Bash', cwd, tool_input: { command } }).status;

test('a command that is refused alone is refused at the top of a long script too', () => {
  const dir = sandbox({ '.env': 'A=1\n' });
  for (const [hook, command] of [
    ['dangerous-commands', 'brew install foo'],
    ['protect-secrets', 'cat .env'],
  ]) {
    assert.equal(bash(hook, command, dir), 2, `${hook}, alone`);
    assert.equal(bash(hook, long(command), dir), 2, `${hook}, long`);
  }
});

test('no guard under pipefail pipes a text into grep -q', () => {
  for (const file of readdirSync(HOOKS_DIR).filter((f) => f.endsWith('.sh'))) {
    const text = readFileSync(path.join(HOOKS_DIR, file), 'utf8');
    if (text.includes('pipefail')) assert.doesNotMatch(text, /[^|]\| *grep -[a-zA-Z]*q/, file);
  }
});
