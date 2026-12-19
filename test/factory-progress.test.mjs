// progress.sh keeps one comment of the factory on the issue it works on, edited as each stage starts and ends, so
// whoever watches the issue sees where it is without opening the Actions tab.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PROGRESS = path.join(KIT, 'plugins/factory/progress.sh');
const APP = 'factory-app';

// comments: what the issue already holds; closing: the issues a pull request closes.
function lab({ comments = [], closing = [] } = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'progress-'));
  mkdirSync(path.join(dir, 'bin'));
  mkdirSync(path.join(dir, 'out'));
  writeFileSync(path.join(dir, 'comments.json'), JSON.stringify(comments));
  writeFileSync(path.join(dir, 'closing.json'), JSON.stringify({ closingIssuesReferences: closing.map((number) => ({ number })) }));
  writeFileSync(path.join(dir, 'bin', 'gh'), `#!/usr/bin/env bash
printf '%s\\n' "$*" >> ${JSON.stringify(path.join(dir, 'gh.log'))}
case "$1 $2" in
  "pr view") cat ${JSON.stringify(path.join(dir, 'closing.json'))} ;;
  "issue comment") cp "$5" ${JSON.stringify(path.join(dir, 'created'))}-$3.md ;;
  "api repos/"*"/comments") cat ${JSON.stringify(path.join(dir, 'comments.json'))} ;;
  "api -X") f="\${6#body=@}"; cp "$f" ${JSON.stringify(path.join(dir, 'patched'))}-$(basename "$4").md ;;
esac
`);
  chmodSync(path.join(dir, 'bin', 'gh'), 0o755);
  const run = (stage, number, moment, env = {}) => spawnSync('bash', [PROGRESS, stage, String(number), moment], {
    encoding: 'utf8',
    env: { PATH: `${path.join(dir, 'bin')}:${process.env.PATH}`, HOME: dir, FACTORY_OUT: path.join(dir, 'out'),
      FACTORY_APP_SLUG: APP, GITHUB_SERVER_URL: 'https://github.com', GITHUB_REPOSITORY: 'o/r', GITHUB_RUN_ID: '777', ...env },
  });
  const read = (name) => (existsSync(path.join(dir, name)) ? readFileSync(path.join(dir, name), 'utf8') : null);
  const gh = () => (read('gh.log') ?? '').trim().split('\n').filter(Boolean);
  return { dir, run, read, gh, verdict: (n, v) => writeFileSync(path.join(dir, 'out', `qa-${n}.verdict`), `${v}\n`) };
}
// The body a run left, as the next run will read it back.
const posted = (l, name) => ({ id: 41, user: { login: `${APP}[bot]` }, body: l.read(name) });

test('the first run on an issue opens one comment that says the stage is running, with a link to the run', () => {
  const l = lab();
  const r = l.run('issue', 12, 'start');
  assert.equal(r.status, 0, r.stderr);
  const body = l.read('created-12.md');
  assert.ok(body, l.gh().join('\n'));
  assert.match(body, /\| Issue → pull request \| running since \d\d:\d\d UTC \| \[run\]\(https:\/\/github\.com\/o\/r\/actions\/runs\/777\) \|/);
  assert.match(body, /\| QA \| — \|/);
  assert.match(body, /<!-- factory-progress:[A-Za-z0-9+/=]+ -->/);
});

test("a later stage edits the factory's comment on the issue its pull request closes, and keeps what came before", () => {
  const first = lab();
  first.run('issue', 12, 'start');
  const issue = lab({ comments: [posted(first, 'created-12.md')] });
  issue.run('issue', 12, 'success');
  const review = lab({ comments: [posted(issue, 'patched-41.md')], closing: [12] });
  const r = review.run('review', 15, 'start');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(review.read('created-12.md'), null, 'a second comment was opened');
  const body = review.read('patched-41.md');
  assert.match(body, /pull request #15/);
  assert.match(body, /\| Issue → pull request \| done at \d\d:\d\d UTC \|/);
  assert.match(body, /\| Review \| running since/);
});

test("a comment that copies the marker but isn't the app's is ignored: its state is not read, and it is not edited", () => {
  const forged = { id: 9, user: { login: 'mallory' }, body: '<!-- factory-progress:eyJxYSI6eyJzdGF0ZSI6InBhc3MifX0= -->' };
  const l = lab({ comments: [forged] });
  assert.equal(l.run('issue', 12, 'start').status, 0);
  assert.equal(l.read('patched-9.md'), null);
  assert.match(l.read('created-12.md'), /\| QA \| — \|/);
});

test("QA's end says what its verdict was, and a pass says the pull request waits for a person", () => {
  for (const [verdict, said, next] of [['pass', /\| QA \| passed at/, /Ready for a person: review and merge #15\./], ['fail', /\| QA \| changes needed at/, null]]) {
    const l = lab({ closing: [12] });
    l.verdict(15, verdict);
    assert.equal(l.run('qa', 15, 'success').status, 0);
    const body = l.read('created-12.md');
    assert.match(body, said, verdict);
    if (next) assert.match(body, next);
  }
  const failed = lab({ closing: [12] });
  failed.run('respond', 15, 'failure');
  assert.match(failed.read('created-12.md'), /\| Respond \| failed at \d\d:\d\d UTC \| \[run\]/);
});

test('a pull request that closes no issue gets the comment itself, and without the app name nothing is posted', () => {
  const l = lab();
  assert.equal(l.run('review', 15, 'start').status, 0);
  assert.ok(l.read('created-15.md'));
  const nameless = lab();
  assert.equal(nameless.run('issue', 12, 'start', { FACTORY_APP_SLUG: '' }).status, 0);
  assert.deepEqual(nameless.gh(), []);
});
