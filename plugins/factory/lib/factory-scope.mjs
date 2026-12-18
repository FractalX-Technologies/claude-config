// factory-scope [--base <ref>]  (or FACTORY_BASE=<ref>)
// One line for the review and qa stages, as data: the tests that existed at the base and the change edited or
// deleted, the assertions each one lost, and the diff's size against FACTORY_MAX_LINES (400). A test edited to
// match new code is how a change goes green without being right; whether the issue asked for it is the model's call.
import { git, changesSince } from './git.mjs';

// A count, not a parser: what an assertion looks like in the stacks the rules cover (node:assert, Jest and Vitest,
// JUnit and kotlin.test, XCTest and Swift Testing, pytest, NUnit/xUnit, Go's testing).
const ASSERTION = /\b(assert\w*|expect\w*|XCTAssert\w*|#expect|#require|should\w*|Assert\.\w+|t\.(Error|Fatal)\w*)\b/g;

const args = process.argv.slice(2);
let base = process.env.FACTORY_BASE ?? '';
if (args[0] === '--base' && args[1]) base = args[1];
else if (args.length) { console.error('usage: factory-scope [--base <ref>]'); process.exit(64); }

const since = base && changesSince(base);
if (!since) {
  console.log(`FACTORY_SCOPE: unknown reason=no-merge-base base=${base || '(none)'}`);
  process.exit(0);
}
const count = (text) => (text.match(ASSERTION) ?? []).length;
const existed = since.tests.filter((f) => git('cat-file', '-e', `${since.from}:${f}`).status === 0);
const removed = existed.flatMap((f) => {
  const now = git('show', `HEAD:${f}`);
  const lost = count(git('show', `${since.from}:${f}`).stdout) - (now.status === 0 ? count(now.stdout) : 0);
  return lost > 0 ? [`${f}:${lost}`] : [];
});
const [added, deleted] = git('diff', '--numstat', '--no-renames', since.from, 'HEAD').stdout.split('\n')
  .map((l) => l.split('\t')).filter((p) => p.length === 3)
  .reduce(([a, d], [x, y]) => [a + (Number(x) || 0), d + (Number(y) || 0)], [0, 0]);
const limit = Number(process.env.FACTORY_MAX_LINES ?? 400);
console.log(`FACTORY_SCOPE: tests_changed=${existed.join(',')} assertions_removed=${removed.join(',')} lines=+${added}/-${deleted} over_limit=${added + deleted > limit}`);
