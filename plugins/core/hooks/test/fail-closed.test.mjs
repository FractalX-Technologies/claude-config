import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { runHook } from './helpers.mjs';

// A PATH that holds the shell tools the hooks use and nothing else: no jq, no node.
const TOOLS = ['bash', 'cat', 'dirname', 'awk', 'sed', 'tr', 'grep', 'cut', 'head', 'find', 'printf', 'basename'];
function bareBin(extra = []) {
  const dir = mkdtempSync(path.join(tmpdir(), 'bare-bin-'));
  for (const t of [...TOOLS, ...extra]) {
    const at = execFileSync('bash', ['-c', `command -v ${t} || true`], { encoding: 'utf8' }).trim();
    if (at.startsWith('/')) symlinkSync(at, path.join(dir, t));
  }
  return dir;
}

const bash = { tool_name: 'Bash', permission_mode: 'default', tool_input: { command: 'ls' } };
const read = { tool_name: 'Read', permission_mode: 'default', tool_input: { file_path: '/tmp/notes.txt' } };
// Built in parts so this file holds no skip marker of its own.
const SKIPPED = `it.${'skip'}('x', () => {})\n`;

// Claude Code lets a call through when a hook fails in any way but exit 2, so a guard that cannot read its input
// must refuse: otherwise a missing jq switches the secrets, config and install guards off without a word.
test('the secrets, config and dangerous-command guards refuse when jq is missing, and say how to fix it', () => {
  const env = { PATH: bareBin(), CLAUDE_HOOKS_EXTRA_PATH: '' };
  for (const [hook, payload] of [['protect-secrets', read], ['protect-config', bash], ['dangerous-commands', bash]]) {
    const r = runHook(hook, payload, env);
    assert.equal(r.status, 2, `${hook} let the call through: ${r.stderr}`);
    assert.match(r.stderr, /jq is missing/, hook);
  }
});

// A session started from an app (Orca, the desktop app) may carry a PATH without Homebrew's folders: the guards
// look there too before giving up.
test('a guard finds jq and node in the extra folders when the PATH lacks them', () => {
  const tools = bareBin(['jq', 'node']);
  const env = { PATH: bareBin(), CLAUDE_HOOKS_EXTRA_PATH: tools };
  assert.equal(runHook('protect-secrets', read, env).status, 0);
  assert.equal(runHook('dangerous-commands', bash, env).status, 0);
  const skip = { tool_name: 'Write', permission_mode: 'bypassPermissions',
    tool_input: { file_path: '/tmp/p/src/a.test.ts', content: SKIPPED } };
  assert.equal(runHook('protect-tests', skip, env).status, 2, 'protect-tests never ran: node was not found');
});

test('session start warns when node is missing, since the test and comment guards then stay off', () => {
  const r = runHook('session-context', { source: 'startup' }, { PATH: bareBin(['jq']), CLAUDE_HOOKS_EXTRA_PATH: '' });
  assert.equal(r.status, 0);
  assert.match(JSON.parse(r.stdout).hookSpecificOutput.additionalContext, /node is missing/);
});
