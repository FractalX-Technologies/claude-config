#!/usr/bin/env node
// Measures a change to a plugin's skills or agents: runs its eval cases against the base (main) and against the
// working tree, and calls each case better, worse or inconclusive. The cases are the working tree's in both arms
// (frozen: only the skill differs), and a delta inside the runs' own spread is noise, not a gain.
//   node scripts/eval.mjs <plugin> [--base main] [--runs 2] [--case <glob>] [--band 0.1] [--max-cost-usd 3]
// Each run is a claude child on your own account and costs money. Reports stay on this machine (--no-publish).
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KIT = process.env.KIT_DIR ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (name, fallback) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : fallback);
const plugin = argv[0];
if (!plugin || plugin.startsWith('-') || !existsSync(path.join(KIT, 'plugins', plugin, 'evals'))) {
  console.error('usage: eval.mjs <plugin with an evals/ folder> [--base main] [--runs 2] [--case <glob>] [--band 0.1] [--max-cost-usd 3]');
  process.exit(2);
}
const runs = opt('--runs', '2');
const band = Number(opt('--band', '0.1'));

const tmp = mkdtempSync(path.join(tmpdir(), 'kit-eval-'));
// The HTML reports outlive the run, beside the plugin's own results: git ignores that folder.
const reports = path.join(KIT, 'plugins', plugin, 'evals/results', `compare-${new Date().toISOString().replace(/[:.]/g, '-')}`);
const git = (...args) => spawnSync('git', args, { cwd: KIT, encoding: 'utf8' });
const cleanup = () => { git('worktree', 'remove', '--force', path.join(tmp, 'base')); rmSync(tmp, { recursive: true, force: true }); };
process.on('SIGINT', () => { cleanup(); process.exit(130); });

const run = (arm, pluginDir) => {
  const json = path.join(tmp, `${arm}.json`);
  const args = ['plugin', 'eval', pluginDir, '--ablation', 'none', '--runs', runs, '--no-publish', '--trust-plugin',
    '--threshold', '0', '--max-cost-usd', opt('--max-cost-usd', '3'), '--output-dir', path.join(reports, arm), '--json', json];
  if (opt('--case')) args.push('--case', opt('--case'));
  console.error(`eval: ${arm} arm (${pluginDir})`);
  const r = spawnSync('claude', args, { stdio: ['ignore', 'ignore', 'inherit'] });
  if (!existsSync(json)) throw new Error(`the ${arm} arm wrote no result (claude exited ${r.status})`);
  return JSON.parse(readFileSync(json, 'utf8'));
};

// An eval loads only the plugin under test, and a plugin whose dependency is missing loads nothing at all: its
// skills are absent and the model answers from memory. So each arm is a copy of the plugin from its own tree, with
// the working tree's cases, its dependencies under `.deps/`, and every case told to load them.
const noResults = (src) => !src.split(path.sep).includes('results');
const stage = (arm, tree) => {
  const dir = path.join(tmp, arm, plugin);
  const from = path.join(tree, 'plugins', plugin);
  cpSync(from, dir, { recursive: true, filter: (src) => src === from || path.relative(from, src).split(path.sep)[0] !== 'evals' });
  cpSync(path.join(KIT, 'plugins', plugin, 'evals'), path.join(dir, 'evals'), { recursive: true, filter: noResults });
  const manifest = path.join(from, '.claude-plugin', 'plugin.json');
  const deps = ((existsSync(manifest) && JSON.parse(readFileSync(manifest, 'utf8')).dependencies) || []).map((d) => d.name ?? d);
  if (deps.length === 0) return dir;
  for (const dep of deps) {
    const depFrom = path.join(tree, 'plugins', dep);
    cpSync(depFrom, path.join(dir, '.deps', dep), { recursive: true, filter: (src) => path.relative(depFrom, src).split(path.sep)[0] !== 'evals' });
  }
  const list = `plugins: ${JSON.stringify(['../../..', ...deps.map((d) => `../../../.deps/${d}`)]).replace(/","/g, '", "')}`;
  for (const target of readdirSync(path.join(dir, 'evals'))) {
    if (!existsSync(path.join(dir, 'evals', target)) || ['results', 'mocks'].includes(target)) continue;
    for (const name of readdirSync(path.join(dir, 'evals', target))) {
      const prompt = path.join(dir, 'evals', target, name, 'prompt.md');
      if (!existsSync(prompt)) continue;
      const text = readFileSync(prompt, 'utf8');
      if (/^---\n/.test(text) && !/^plugins:/m.test(text.split('\n---\n')[0])) writeFileSync(prompt, text.replace(/^---\n/, `---\n${list}\n`));
    }
  }
  return dir;
};

let code = 0;
try {
  const added = git('worktree', 'add', '--detach', path.join(tmp, 'base'), opt('--base', 'main'));
  if (added.status !== 0) throw new Error(added.stderr.trim());
  const base = run('base', stage('base-arm', path.join(tmp, 'base')));
  const change = run('change', stage('change-arm', KIT));

  const scores = (c) => (c.arms?.with ?? []).map((r) => r.score).filter((s) => typeof s === 'number');
  const spread = (xs) => (xs.length ? Math.max(...xs) - Math.min(...xs) : 0);
  const count = { better: 0, worse: 0, inconclusive: 0 };
  const fix = (n) => n.toFixed(2);
  for (const c of change.cases) {
    const b = base.cases.find((x) => x.name === c.name);
    if (!b) { console.log(`EVAL: ${c.name} base=none change=${fix(c.aggregates.score)} new`); continue; }
    const delta = c.aggregates.score - b.aggregates.score;
    const noise = Math.max(band, spread(scores(b)), spread(scores(c)));
    const call = Math.abs(delta) <= noise ? 'inconclusive' : delta > 0 ? 'better' : 'worse';
    count[call] += 1;
    console.log(`EVAL: ${c.name} base=${fix(b.aggregates.score)} change=${fix(c.aggregates.score)} delta=${delta >= 0 ? '+' : ''}${fix(delta)} ${call}`);
  }
  const cost = (base.costUsd ?? 0) + (change.costUsd ?? 0);
  console.log(`EVAL_RESULT: better=${count.better} worse=${count.worse} inconclusive=${count.inconclusive} cost=$${fix(cost)}`);
  if (count.worse > 0) code = 1;
} catch (e) {
  console.error(`eval: ${e.message}`);
  code = 2;
} finally {
  cleanup();
}
process.exit(code);
