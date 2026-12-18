// docs/skills.md is the one page that lists every skill by stack, for a developer choosing what to install. It is
// generated from the SKILL.md files, so a skill added, moved or renamed without regenerating it fails here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INDEX = path.join(KIT, 'scripts/skill-index.mjs');

test('docs/skills.md is what scripts/skill-index.mjs writes from the skills there are', () => {
  const r = spawnSync('node', [INDEX, '--check'], { cwd: KIT, encoding: 'utf8' });
  assert.equal(r.status, 0, `${r.stdout}${r.stderr}Regenerate it: node scripts/skill-index.mjs`);
});

test('the catalog names every skill once, under its stack, and marks the stacks a plain install leaves out', () => {
  const page = readFileSync(path.join(KIT, 'docs/skills.md'), 'utf8');
  for (const plugin of readdirSync(path.join(KIT, 'plugins'))) {
    let skills = [];
    try { skills = readdirSync(path.join(KIT, 'plugins', plugin, 'skills')); } catch { continue; }
    const section = page.split(/^## /m).find((s) => s.startsWith(`\`${plugin}\``)) ?? '';
    assert.ok(section, `no section for ${plugin}`);
    for (const skill of skills) assert.equal(page.split(`| \`${skill}\` |`).length - 1, 1, skill);
    for (const skill of skills) assert.ok(section.includes(`| \`${skill}\` |`), `${skill} is not under ${plugin}`);
  }
  assert.match(page.split(/^## /m).find((s) => s.startsWith('`lab`')), /opt-in/);
  // A description written as a YAML block (`description: >`) is read whole, not as its marker.
  const thin = page.split('\n').filter((l) => /^\| `/.test(l)).filter((l) => l.split(' | ')[1].trim().length < 25);
  assert.deepEqual(thin, []);
});
