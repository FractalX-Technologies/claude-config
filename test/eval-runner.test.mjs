// scripts/eval.mjs runs the same frozen cases against the base and the change, and calls the result: a model's
// score moves between runs, so a gain inside that noise is "inconclusive", never "better".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RUNNER = path.join(KIT, 'scripts/eval.mjs');
const GIT = ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'maintenance.auto=false', '-c', 'gc.auto=0', '-c', 'commit.gpgsign=false'];
const write = (dir, files) => {
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    writeFileSync(path.join(dir, rel), text);
  }
};
const CASE = (name) => ({
  [`plugins/p/evals/s/${name}/prompt.md`]: '---\nmax_turns: 2\nallowed_tools: [Read]\n---\n\nDo it.\n',
  [`plugins/p/evals/s/${name}/graders/g.md`]: '---\ntype: llm\nweight: 1\n---\n\nIt did it.\n',
});

// A claude that scores each case with the per-run scores the plugin's score.txt names, and logs how it was called.
const STUB = `#!/usr/bin/env node
const fs = require('fs'), path = require('path');
const a = process.argv.slice(2), dir = a[2], out = a[a.indexOf('--json') + 1];
const prompt = fs.readFileSync(path.join(dir, 'evals/s/c1/prompt.md'), 'utf8');
fs.appendFileSync(process.env.EVAL_LOG, JSON.stringify({ args: a, cases: fs.readdirSync(path.join(dir, 'evals/s')),
  plugins: (prompt.match(/^plugins: (.*)$/m) || [])[1] || null, depSkill: fs.existsSync(path.join(dir, '.deps/core/skills/k/SKILL.md')) }) + '\\n');
const runs = fs.readFileSync(path.join(dir, 'score.txt'), 'utf8').trim().split(',').map(Number);
const cases = fs.readdirSync(path.join(dir, 'evals/s')).map((name) => ({ name,
  aggregates: { score: runs.reduce((x, y) => x + y, 0) / runs.length }, arms: { with: runs.map((score) => ({ score })) } }));
fs.writeFileSync(out, JSON.stringify({ costUsd: 0.25, cases }));
`;

const fixture = (baseRuns, changeRuns, extra = {}, baseExtra = {}) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'eval-runner-'));
  const kit = path.join(dir, 'kit');
  const bin = path.join(dir, 'bin');
  mkdirSync(bin);
  writeFileSync(path.join(bin, 'claude'), STUB);
  chmodSync(path.join(bin, 'claude'), 0o755);
  write(kit, { 'plugins/p/.claude-plugin/plugin.json': '{"name":"p"}', 'plugins/p/skills/s/SKILL.md': '---\nname: s\n---\nold\n',
    'plugins/p/score.txt': baseRuns, ...CASE('c1'), ...baseExtra });
  const git = (...args) => spawnSync('git', [...GIT, ...args], { cwd: kit, encoding: 'utf8' });
  git('init', '-q', '-b', 'main');
  git('add', '.');
  git('commit', '-qm', 'base');
  write(kit, { 'plugins/p/skills/s/SKILL.md': '---\nname: s\n---\nnew\n', 'plugins/p/score.txt': changeRuns, ...extra });
  const log = path.join(dir, 'log.jsonl');
  const run = (...args) => spawnSync('node', [RUNNER, 'p', ...args], {
    cwd: kit, encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, EVAL_LOG: log, KIT_DIR: kit },
  });
  return { run, calls: () => readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) };
};

test('a change that scores above the noise is better, and the base runs the change\'s frozen cases too', () => {
  const f = fixture('0.5,0.5', '1,1', CASE('c2'));
  const r = f.run('--runs', '2');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^EVAL: c1 base=0\.50 change=1\.00 delta=\+0\.50 better$/m);
  assert.match(r.stdout, /^EVAL_RESULT: better=2 worse=0 inconclusive=0 cost=\$0\.50$/m);
  const calls = f.calls();
  assert.equal(calls.length, 2);
  for (const c of calls) {
    assert.deepEqual(c.cases.sort(), ['c1', 'c2'], 'both arms grade the same cases');
    assert.ok(c.args.includes('--no-publish'), 'a report is never published to claude.ai');
    assert.deepEqual(c.args.slice(c.args.indexOf('--ablation'), c.args.indexOf('--ablation') + 2), ['--ablation', 'none']);
    assert.deepEqual(c.args.slice(c.args.indexOf('--runs'), c.args.indexOf('--runs') + 2), ['--runs', '2']);
    // The reports outlive the run, in the results folder git ignores.
    assert.match(c.args[c.args.indexOf('--output-dir') + 1], /\/kit\/plugins\/p\/evals\/results\/compare-[^/]+\/(base|change)$/);
  }
});

test('a gain inside the spread of the runs is inconclusive, and a loss above it is worse and fails', () => {
  const noisy = fixture('0.5,1', '1,1').run();
  assert.equal(noisy.status, 0, noisy.stderr);
  assert.match(noisy.stdout, /^EVAL: c1 base=0\.75 change=1\.00 delta=\+0\.25 inconclusive$/m);
  const worse = fixture('1,1', '0,0.5').run();
  assert.equal(worse.status, 1);
  assert.match(worse.stdout, /^EVAL: c1 base=1\.00 change=0\.25 delta=-0\.75 worse$/m);
});

// An eval loads only the plugin under test, and a plugin whose dependency is missing loads nothing: the skills a
// case names are then not there, and the model answers from memory. Each arm gets its dependencies inside it.
test('a plugin with dependencies is graded with them inside it, named by every case', () => {
  const deps = { 'plugins/p/.claude-plugin/plugin.json': '{"name":"p","dependencies":["core"]}',
    'plugins/core/.claude-plugin/plugin.json': '{"name":"core"}', 'plugins/core/skills/k/SKILL.md': '---\nname: k\n---\n' };
  const f = fixture('0.5,0.5', '1,1', {}, deps);
  assert.equal(f.run().status, 0);
  for (const c of f.calls()) {
    assert.equal(c.depSkill, true, 'core sits inside the plugin under test');
    assert.equal(c.plugins, '["../../..", "../../../.deps/core"]');
  }
  const plain = fixture('0.5,0.5', '1,1');
  assert.equal(plain.run().status, 0);
  for (const c of plain.calls()) assert.equal(c.plugins, null, 'a case of a plugin with no dependency is left as written');
});
