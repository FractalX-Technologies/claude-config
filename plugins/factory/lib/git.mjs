// What factory-prove and factory-scope ask git, in the checkout they are started from.
import { spawnSync } from 'node:child_process';
import { TEST_FILE } from '../../core/hooks/lib/test-files.mjs';

// The top of the checkout. Every command runs there: a diff names files from the top, and from a subfolder git would
// look for those names under the subfolder and find none.
export const ROOT = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).stdout?.trim() || process.cwd();

// quotePath off: a path with an accent would come back in quotes, and no glob would match it.
export const git = (...args) => spawnSync('git', ['-c', 'core.quotePath=false', ...args], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
export const lines = (text) => text.split('\n').filter(Boolean);

// Where the branch left its base, and the files it changed since, split into tests and the rest. Null when the
// base can't be found: the caller says so in its own words.
export function changesSince(base) {
  const mb = git('merge-base', base, 'HEAD');
  if (mb.status !== 0) return null;
  const from = mb.stdout.trim();
  const changed = lines(git('diff', '--name-only', '--no-renames', from, 'HEAD').stdout);
  return { from, changed, tests: changed.filter((f) => TEST_FILE.test(f)), code: changed.filter((f) => !TEST_FILE.test(f)) };
}
