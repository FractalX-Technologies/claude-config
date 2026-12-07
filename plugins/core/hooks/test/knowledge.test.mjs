import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { runHook, sandbox } from './helpers.mjs';

const git = (dir, ...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' });

// A knowledge base where "shop" has joined with two pages, and whose affected.mjs reports a page for any src/ file.
function knowledgeBase() {
  const kb = sandbox({
    'catalog/shop.yaml': 'name: shop\n',
    'content/docs/repos/shop/index.mdx': '---\ntitle: Shop\ndescription: What the shop is\n---\n',
    'content/docs/repos/shop/runbooks/deploy.md': '---\ntitle: Deploy\ndescription: Ship it\n---\n',
    'scripts/affected.mjs': `let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{if(s.split('\\n').some(f=>f.startsWith('src/')))console.log('content/docs/repos/shop/runbooks/deploy.md — Deploy')})`,
  });
  git(kb, 'init', '-q');
  return kb;
}

// A project checked out from <name>, with one committed file.
function project(name) {
  const dir = sandbox({ 'README.md': 'x' });
  git(dir, 'init', '-q');
  git(dir, 'remote', 'add', 'origin', `git@example.com:team/${name}.git`);
  git(dir, '-c', 'user.email=t@t', '-c', 'user.name=t', 'add', '.');
  git(dir, '-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'init');
  return dir;
}

const context = (dir, env) => {
  const { stdout } = runHook('knowledge-context', {}, { CLAUDE_PROJECT_DIR: dir, ...env });
  return stdout ? JSON.parse(stdout).hookSpecificOutput.additionalContext : '';
};

test('knowledge-context: silent without a knowledge base, and says so when its clone is missing', () => {
  const home = sandbox({});
  // CLAUDE_CONFIG_DIR too: the machine's own claude-config.json may name a knowledge base.
  assert.equal(context(project('shop'), { HOME: home, CLAUDE_CONFIG_DIR: home, CLAUDE_KNOWLEDGE_DIR: '' }), '');
  assert.match(context(project('shop'), { CLAUDE_KNOWLEDGE_DIR: path.join(home, 'nowhere') }), /no clone there/);
});

test('knowledge-context: a joined repo gets its pages by path, never their bodies; another is told it has not joined', () => {
  const kb = knowledgeBase();
  const joined = context(project('shop'), { CLAUDE_KNOWLEDGE_DIR: kb });
  assert.match(joined, /This repo \(shop\) has joined/);
  assert.match(joined, /content\/docs\/standards\//);
  assert.match(joined, /index\.mdx runbooks\/deploy\.md/);
  assert.doesNotMatch(joined, /What the shop is/);
  assert.match(context(project('blog'), { CLAUDE_KNOWLEDGE_DIR: kb }), /This repo \(blog\) hasn't joined yet/);
});

test('knowledge-context: reads the clone from claude-config.json, ~ included', () => {
  const home = sandbox({});
  const kb = knowledgeBase();
  const rel = path.relative(home, kb);
  const cfg = sandbox({ 'claude-config.json': JSON.stringify({ knowledge: `~/${rel}` }) });
  assert.match(context(project('shop'), { HOME: home, CLAUDE_CONFIG_DIR: cfg, CLAUDE_KNOWLEDGE_DIR: '' }), /has joined/);
});

const stop = (dir, kb) => runHook('knowledge-affected', { stop_hook_active: false }, { CLAUDE_PROJECT_DIR: dir, CLAUDE_KNOWLEDGE_DIR: kb, TMPDIR: mkdtempSync(path.join(tmpdir(), 'kb-marks-')) });

test('knowledge-affected: names the pages a change touches, once, and lets other changes through', () => {
  const kb = knowledgeBase();
  const dir = project('shop');
  assert.equal(stop(dir, kb).stdout, '', 'nothing changed');

  sandboxWrite(dir, 'docs-only.txt');
  assert.equal(stop(dir, kb).stdout, '', 'a change no page covers');

  sandboxWrite(dir, 'src/app.ts');
  const env = { CLAUDE_PROJECT_DIR: dir, CLAUDE_KNOWLEDGE_DIR: kb, TMPDIR: mkdtempSync(path.join(tmpdir(), 'kb-marks-')) };
  const first = runHook('knowledge-affected', { stop_hook_active: false }, env);
  const { decision, reason } = JSON.parse(first.stdout);
  assert.equal(decision, 'block');
  assert.match(reason, /runbooks\/deploy\.md/);
  assert.equal(runHook('knowledge-affected', { stop_hook_active: false }, env).stdout, '', 'reminded once');
});

test('knowledge-affected: never stops a repo that has not joined, or a turn already continued by a stop hook', () => {
  const kb = knowledgeBase();
  const blog = project('blog');
  sandboxWrite(blog, 'src/app.ts');
  assert.equal(stop(blog, kb).stdout, '');
  const shop = project('shop');
  sandboxWrite(shop, 'src/app.ts');
  assert.equal(runHook('knowledge-affected', { stop_hook_active: true }, { CLAUDE_PROJECT_DIR: shop, CLAUDE_KNOWLEDGE_DIR: kb }).stdout, '');
});

function sandboxWrite(dir, rel) {
  execFileSync('bash', ['-c', `mkdir -p "$(dirname "$1")" && echo x > "$1"`, '_', path.join(dir, rel)]);
}
