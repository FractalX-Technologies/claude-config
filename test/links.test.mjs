// Every relative link in the kit's Markdown leads somewhere: a skill or a rule that points at a moved file sends
// the agent to nothing, and nobody notices until it needs that page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KIT = process.env.KIT_DIR ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Adopted stacks are copies of other repos: their links are their authors', checked by meta-skill-updates.
const ADOPTED = /^plugins\/(aws|seo)\//;
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '*.md'], { cwd: KIT, encoding: 'utf8' })
  .split('\n').filter((f) => f && !ADOPTED.test(f) && existsSync(path.join(KIT, f)));

// macOS finds `Readme.md` for `README.md`; Linux CI does not. Compare each name as the folder spells it.
const existsExactly = (abs) => {
  const rel = path.relative(KIT, abs);
  if (rel.startsWith('..')) return existsSync(abs);
  let at = KIT;
  for (const part of rel.split(path.sep).filter(Boolean)) {
    if (!existsSync(at) || !statSync(at).isDirectory() || !readdirSync(at).includes(part)) return false;
    at = path.join(at, part);
  }
  return true;
};
// GitHub's heading anchors: lower case, punctuation dropped, spaces as hyphens.
const anchors = (text) => new Set(text.split('\n').filter((l) => /^#{1,6} /.test(l))
  .map((l) => l.replace(/^#+ /, '').trim().toLowerCase().replace(/[^\w\- ]/g, '').replace(/ /g, '-')));

test('every relative link and anchor in the kit\'s Markdown resolves', () => {
  const broken = [];
  for (const file of files) {
    const text = readFileSync(path.join(KIT, file), 'utf8').replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
    for (const [, target] of text.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
      if (/^(https?:|mailto:|<)/.test(target)) continue;
      const [rel, hash] = target.split('#');
      const abs = rel ? path.resolve(path.dirname(path.join(KIT, file)), decodeURI(rel)) : path.join(KIT, file);
      if (!existsExactly(abs)) { broken.push(`${file}: ${target}`); continue; }
      if (hash && abs.endsWith('.md') && !anchors(readFileSync(abs, 'utf8')).has(hash.toLowerCase())) broken.push(`${file}: ${target} (no such heading)`);
    }
  }
  assert.deepEqual(broken, []);
});

test('every skill\'s name is its folder, and it says when to use it', () => {
  const wrong = [];
  for (const file of files.filter((f) => f.endsWith('/SKILL.md'))) {
    const front = readFileSync(path.join(KIT, file), 'utf8').match(/^---\n([\s\S]*?)\n---/)?.[1] ?? '';
    const name = front.match(/^name: *(.+)$/m)?.[1]?.trim();
    if (name !== path.basename(path.dirname(file))) wrong.push(`${file}: name ${name}`);
    if (!/^description: *\S/m.test(front)) wrong.push(`${file}: no description`);
  }
  assert.deepEqual(wrong, []);
});
