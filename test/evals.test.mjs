// The free half of the evals: every case is well formed and names a skill or agent the plugin has, so a renamed
// skill or a grader with no weight fails here, in CI, instead of in a paid run nobody looks at for weeks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KIT = process.env.KIT_DIR ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dirs = (at) => (existsSync(at) ? readdirSync(at, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name) : []);
const front = (file) => readFileSync(file, 'utf8').match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);

const cases = dirs(path.join(KIT, 'plugins')).flatMap((plugin) => {
  const evals = path.join(KIT, 'plugins', plugin, 'evals');
  return dirs(evals).filter((t) => t !== 'results' && t !== 'mocks')
    .flatMap((target) => dirs(path.join(evals, target)).map((name) => ({ plugin, target, name, dir: path.join(evals, target, name) })));
});

test('every eval case has a prompt with its limits, weighted graders, and a target the plugin has', () => {
  const wrong = [];
  for (const c of cases) {
    const id = `${c.plugin}/evals/${c.target}/${c.name}`;
    const plugin = path.join(KIT, 'plugins', c.plugin);
    if (!existsSync(path.join(plugin, 'skills', c.target, 'SKILL.md')) && !existsSync(path.join(plugin, 'agents', `${c.target}.md`))) {
      wrong.push(`${id}: no skill or agent ${c.target}`);
    }
    const prompt = path.join(c.dir, 'prompt.md');
    const p = existsSync(prompt) && front(prompt);
    if (!p) { wrong.push(`${id}: no prompt.md with frontmatter`); continue; }
    if (!/^max_turns: *\d+$/m.test(p[1])) wrong.push(`${id}: prompt.md has no max_turns`);
    if (!/^allowed_tools: *\[.+\]$/m.test(p[1])) wrong.push(`${id}: prompt.md has no allowed_tools`);
    if (/^TODO: describe/m.test(p[2])) wrong.push(`${id}: prompt.md still says TODO`);
    const graders = dirs(c.dir).includes('graders') ? readdirSync(path.join(c.dir, 'graders')).filter((f) => f.endsWith('.md')) : [];
    if (graders.length === 0) wrong.push(`${id}: no graders`);
    for (const g of graders) {
      const m = front(path.join(c.dir, 'graders', g));
      if (!m || !/^type: *\S+$/m.test(m[1]) || !/^weight: *\d+(\.\d+)?$/m.test(m[1])) wrong.push(`${id}/graders/${g}: needs type and weight`);
      else if (/^TODO: describe/m.test(m[2]) || !m[2].trim()) wrong.push(`${id}/graders/${g}: says nothing to grade`);
    }
  }
  assert.ok(cases.length > 0, 'no eval case found');
  assert.deepEqual(wrong, []);
});
