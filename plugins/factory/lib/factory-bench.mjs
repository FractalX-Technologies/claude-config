// Replays a benchmark suite (the Open Factory Spec's benchmarks): each task's issue, from the commit it pins, through
// run.sh's issue stage under each of the suite's configurations; then the task's held-back tests, brought from the
// commit that solved it, decide whether the run solved it too. Offline: a run gets a `gh` that refuses everything and
// may not push, in a scratch worktree removed afterwards.
//   factory-bench <suite dir> [--runs <n>] [--out <dir>] [--score]
// Run it from a clone of the repository the tasks pin. Every run is a paid claude session (and --score a paid judge).
//
// <suite dir>/suite.yml:      name, configurations: [{name, model?, budgetUsd?}], tasks: [<task>]
// <suite dir>/tasks/<task>.yml: title, prompt, startingRef (a full commit), check: {ref, paths, command}
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readYaml } from './config.mjs';

const RUN = fileURLToPath(new URL('../run.sh', import.meta.url));
const argv = process.argv.slice(2);
const opt = (name, fallback) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : fallback);
const fail = (why) => { console.error(`factory-bench: ${why}`); process.exit(2); };
const suiteDir = argv[0];
if (!suiteDir || suiteDir.startsWith('-')) fail('usage: factory-bench <suite dir> [--runs <n>] [--out <dir>] [--score]');
const runs = Number(opt('--runs', '1'));
if (!Number.isInteger(runs) || runs < 1) fail('--runs takes a whole number from 1.');

// Everything is checked before the first paid run.
const SHA = /^[0-9a-f]{40}$/;
const suite = readYaml(path.join(suiteDir, 'suite.yml'));
const configurations = suite.configurations ?? [];
if (!suite.name || configurations.length === 0 || !(suite.tasks?.length > 0)) fail('suite.yml needs a name, configurations and tasks.');
if (new Set(configurations.map((c) => c.name)).size !== configurations.length || configurations.some((c) => !c.name)) {
  fail('suite.yml: every configuration needs a name of its own.');
}
const tasks = suite.tasks.map((name) => {
  const file = path.join(suiteDir, 'tasks', `${name}.yml`);
  if (!existsSync(file)) fail(`suite.yml names a task with no file: tasks/${name}.yml`);
  const t = readYaml(file);
  const where = `tasks/${name}.yml`;
  if (!t.title || !t.prompt) fail(`${where}: a task needs a title and a prompt.`);
  if (!SHA.test(t.startingRef ?? '')) fail(`${where}: startingRef must be a full commit, so the run starts where the task did.`);
  if (!SHA.test(t.check?.ref ?? '') || !(t.check?.paths?.length > 0) || !t.check?.command) {
    fail(`${where}: check needs ref (a full commit), paths (the held-back tests) and command.`);
  }
  return { name, ...t };
});

const out = opt('--out', mkdtempSync(path.join(tmpdir(), 'factory-bench-')));
const git = (cwd, ...args) => spawnSync('git', ['-c', 'core.quotePath=false', ...args], { cwd, encoding: 'utf8' });
// A gh that refuses everything: the run reads its issue from a file, and nothing it does reaches GitHub.
const offline = mkdtempSync(path.join(tmpdir(), 'factory-bench-gh-'));
writeFileSync(path.join(offline, 'gh'), '#!/usr/bin/env bash\necho "factory-bench: a benchmark run has no GitHub" >&2\nexit 1\n');
chmodSync(path.join(offline, 'gh'), 0o755);

const results = [];
for (const c of configurations) {
  for (const t of tasks) {
    for (let i = 1; i <= runs; i += 1) {
      const dir = path.join(out, c.name, t.name, String(i));
      mkdirSync(dir, { recursive: true });
      const work = mkdtempSync(path.join(tmpdir(), 'factory-bench-work-'));
      rmSync(work, { recursive: true });
      if (git('.', 'worktree', 'add', '-q', '--detach', work, t.startingRef).status !== 0) fail(`${t.name}: ${t.startingRef} is not in this clone.`);
      try {
        const issue = path.join(dir, 'issue.json');
        writeFileSync(issue, JSON.stringify({ number: 1, title: t.title, body: t.prompt, author: { login: 'factory-bench' } }));
        spawnSync('bash', [RUN, 'issue', '1'], {
          cwd: work,
          stdio: 'ignore',
          env: { ...process.env, PATH: `${offline}:${process.env.PATH}`, FACTORY_ISSUE_FILE: issue, FACTORY_OUT: dir,
            FACTORY_MODEL: c.model ?? '', FACTORY_BUDGET_USD: c.budgetUsd === undefined ? '' : String(c.budgetUsd),
            FACTORY_SCORE: argv.includes('--score') ? '1' : '0', FACTORY_APP_SLUG: '', GITHUB_RUN_ID: '' },
        });
        // The held-back tests come from the commit that solved the task, over whatever the run left.
        git(work, 'checkout', t.check.ref, '--', ...t.check.paths);
        const check = spawnSync('bash', ['-c', t.check.command], { cwd: work, encoding: 'utf8', timeout: 10 * 60 * 1000 });
        const record = existsSync(path.join(dir, 'issue-1.json')) ? JSON.parse(readFileSync(path.join(dir, 'issue-1.json'), 'utf8')) : {};
        results.push({ configuration: c.name, task: t.name, run: i, solved: check.status === 0, status: record.status ?? null,
          cost_usd: record.cost_usd ?? null, turns: record.turns ?? null, scores: record.scores ?? [] });
      } finally {
        git('.', 'worktree', 'remove', '--force', work);
      }
    }
  }
}
rmSync(offline, { recursive: true, force: true });

const sum = (xs) => Math.round(xs.reduce((a, b) => a + b, 0) * 100) / 100;
const summary = configurations.map((c) => {
  const rs = results.filter((r) => r.configuration === c.name);
  const costs = rs.map((r) => r.cost_usd).filter((x) => typeof x === 'number');
  return { name: c.name, runs: rs.length, solved: rs.filter((r) => r.solved).length, cost_usd: sum(costs), cost_unknown: rs.length - costs.length };
});
writeFileSync(path.join(out, 'results.json'), `${JSON.stringify({ suite: suite.name, configurations: summary, runs: results }, null, 2)}\n`);
console.log([`# ${suite.name}`, '', '| Configuration | Solved | Cost |', '|---|---|---|',
  ...summary.map((s) => `| ${s.name} | ${s.solved}/${s.runs} | $${s.cost_usd.toFixed(2)}${s.cost_unknown ? ` (${s.cost_unknown} unknown)` : ''} |`),
  '', `Results: ${path.join(out, 'results.json')}`].join('\n'));
