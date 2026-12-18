// factory-prove [--base <ref>] [--fails-with <regex>] -- <test command>
// Proves a pull request's tests: they pass on the branch and fail once its code (every changed file that is not a
// test) is put back as it was at the base. A run's word that it "saw the test red" is not checked by anyone; this
// is, and its last line is what run.sh reads.
// A red that comes from code that no longer loads (a test importing a function only the change adds) proves
// nothing: the test would fail the same way against any wrong code. So it has to fail inside the test.
// Last line: FACTORY_PROOF: status=PROVEN | NOTHING_TO_PROVE | WAIVED | NOT_GREEN | NOT_RED | NOT_PROVEN | MISCONFIGURED
import { spawnSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { TEST_FILE } from '../../core/hooks/lib/test-files.mjs';

// What a test run prints when the code under test did not build or load, per stack. Such a red is not a proof.
const LOAD_ERROR = new RegExp([
  'SyntaxError', 'does not provide an export named', 'Cannot find module', 'ERR_MODULE_NOT_FOUND',
  'is not a function', 'is not a constructor', 'is not defined', // JavaScript: a name only the change adds
  'error TS\\d+', // TypeScript
  'Unresolved reference', 'cannot find symbol', 'Compilation error', 'compile\\w*Kotlin\\w* FAILED', // Kotlin, Java
  'ModuleNotFoundError', 'ImportError', 'NameError', 'has no attribute', // Python
  "cannot find '[^']+' in scope", 'has no member', // Swift
  'error CS\\d+', // C#
  'undefined: ', '\\[build failed\\]', // Go
  'error\\[E\\d+\\]', // Rust
].join('|'));

const args = process.argv.slice(2);
let base = process.env.FACTORY_BASE ?? '';
let failsWith = null;
while (args.length && args[0] !== '--') {
  const flag = args.shift();
  if (flag === '--base' && args.length) base = args.shift();
  else if (flag === '--fails-with' && args.length) failsWith = new RegExp(args.shift());
  else usage();
}
args.shift();
const command = args.join(' ');
if (!command || !base) usage();

function usage() {
  console.error('usage: factory-prove [--base <ref>] [--fails-with <regex>] -- <test command>  (or FACTORY_BASE=<ref>)');
  process.exit(64);
}

function verdict(status, detail = '') {
  console.log(`FACTORY_PROOF: status=${status}${detail ? ` ${detail}` : ''} command=${JSON.stringify(command)}`);
  process.exit({ PROVEN: 0, NOTHING_TO_PROVE: 0, WAIVED: 0, MISCONFIGURED: 2 }[status] ?? 1);
}

const git = (...a) => spawnSync('git', a, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const lines = (s) => s.split('\n').filter(Boolean);

if (git('rev-parse', '--git-dir').status !== 0) verdict('MISCONFIGURED', 'reason=not-a-git-repository');
const mb = git('merge-base', base, 'HEAD');
if (mb.status !== 0) verdict('MISCONFIGURED', `reason=no-merge-base base=${base}`);
const from = mb.stdout.trim();
// Untracked files (build output) stay; a tracked change would be lost when the code is put back.
if (git('status', '--porcelain', '--untracked-files=no').stdout.trim()) verdict('MISCONFIGURED', 'reason=working-tree-not-clean');

const changed = lines(git('diff', '--name-only', '--no-renames', from, 'HEAD').stdout);
const tests = changed.filter((f) => TEST_FILE.test(f));
const code = changed.filter((f) => !TEST_FILE.test(f));
if (!code.length) verdict('NOTHING_TO_PROVE', 'reason=no-code-change');
if (!tests.length) {
  // The rules' way out for what can't be tested is a waiver, and a waiver is a file the change writes.
  if (changed.includes('tasks/waivers.md')) verdict('WAIVED', 'reason=tasks/waivers.md');
  verdict('NOT_PROVEN', 'reason=no-test-changed');
}

function run(label) {
  const r = spawnSync('bash', ['-c', command], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const output = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  console.log(`--- ${label}: exit ${r.status ?? r.signal}`);
  console.log(lines(output).slice(-40).join('\n'));
  return { status: r.status ?? 128, output };
}

const green = run('with the change');
if (green.status !== 0) verdict('NOT_GREEN', `exit=${green.status}`);

// Put the code back as it was at the base, the tests kept; whatever happens next, the branch's files come back.
const patch = git('diff', '--binary', '--no-renames', from, 'HEAD', '--', ...code).stdout;
const atHead = new Set(lines(git('ls-tree', '-r', '--name-only', 'HEAD', '--', ...code).stdout));
function restore() {
  const kept = code.filter((f) => atHead.has(f));
  if (kept.length) git('checkout', 'HEAD', '--', ...kept);
  for (const f of code) if (!atHead.has(f) && existsSync(f)) rmSync(f, { force: true });
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { restore(); process.exit(130); });
const reverted = spawnSync('git', ['apply', '-R', '--binary'], { input: patch, encoding: 'utf8' });
if (reverted.status !== 0) { restore(); verdict('MISCONFIGURED', 'reason=code-could-not-be-put-back'); }
let red;
try { red = run('with the code as it was at the base'); } finally { restore(); }

if (red.status === 0) verdict('NOT_RED', `tests=${tests.join(',')}`);
if (red.status === 126 || red.status === 127 || red.status > 128) verdict('MISCONFIGURED', `reason=command-did-not-run exit=${red.status}`);
const load = red.output.match(LOAD_ERROR);
if (load) verdict('NOT_PROVEN', `reason=red-not-in-test saw=${JSON.stringify(load[0])}`);
if (failsWith && !failsWith.test(red.output)) verdict('NOT_PROVEN', 'reason=red-not-as-expected');
verdict('PROVEN', `red_exit=${red.status} tests=${tests.join(',')}`);
