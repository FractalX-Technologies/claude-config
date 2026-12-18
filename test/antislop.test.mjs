// The antislop stack is four skills adopted from miqdadbadjuber/anti-slop. What this config changed is what these
// tests pin: it installs only when named, it pre-approves no tool, its overrides come before the author's rules,
// and it runs no server of its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STACK = path.join(KIT, 'plugins/antislop');
const SKILLS = ['antislop', 'antislop-copywriting', 'antislop-human', 'antislop-ui'];
const skill = (name) => readFileSync(path.join(STACK, 'skills', name, 'SKILL.md'), 'utf8');

test('the antislop stack is opt-in, carries the author\'s licence, and holds the four adopted skills', () => {
  assert.ok(existsSync(path.join(STACK, 'OPT-IN.md')), 'a plain install must leave it out');
  assert.match(readFileSync(path.join(STACK, 'LICENSE'), 'utf8'), /MIT License[\s\S]*Miqdad Badjuber/);
  assert.deepEqual(readdirSync(path.join(STACK, 'skills')).sort(), SKILLS);
  const manifest = JSON.parse(readFileSync(path.join(STACK, '.claude-plugin/plugin.json'), 'utf8'));
  assert.equal(manifest.name, 'antislop');
  const market = JSON.parse(readFileSync(path.join(KIT, '.claude-plugin/marketplace.json'), 'utf8'));
  assert.ok(market.plugins.some((p) => p.name === 'antislop' && p.source === './plugins/antislop'));
});

test('every antislop skill records its source, pre-approves no tool, and puts the overrides before the rules', () => {
  for (const name of SKILLS) {
    const text = skill(name);
    const front = text.match(/^---\n([\s\S]*?)\n---/)[1];
    assert.doesNotMatch(front, /^allowed-tools:/m, `${name} must not pre-approve tools`);
    assert.match(front, /^  source: https:\/\/github\.com\/miqdadbadjuber\/anti-slop$/m, name);
    assert.match(front, new RegExp(`^  source-path: skills/${name}$`, 'm'), name);
    const overrides = text.indexOf('\n## Project overrides\n');
    assert.ok(overrides > 0, `${name} has no Project overrides`);
    assert.ok(overrides < text.indexOf('\n## ', overrides + 1) && overrides < text.search(/\n## (Two Usage Modes|How to use this skill)\n/), `${name}: overrides come first`);
    if (name !== 'antislop') assert.match(text.slice(overrides, overrides + 600), /`antislop`'s Project overrides apply/, name);
  }
  // Every mode question, settings file and audit folder of the author is switched off where it is defined.
  const core = skill('antislop').slice(0, skill('antislop').indexOf('\n## Two Usage Modes'));
  for (const off of ['mode question', 'settings file', '`anti-slop/`', 'Delivery Gate', 'design system', 'em dash']) assert.ok(core.includes(off), off);
});

test('the contrast checker comes without its server, and still agrees with the table in its skill', () => {
  const human = path.join(STACK, 'skills/antislop-human');
  assert.ok(!existsSync(path.join(human, 'contrast-mcp.py')), 'no MCP server is installed from a skill');
  const r = spawnSync('python3', [path.join(human, 'contrast-check.py'), '--selftest'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /selftest: 9 reference pairs OK/);
});
