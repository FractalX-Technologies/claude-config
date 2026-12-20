// The factory's settings (factory.yml) are YAML, written for people to read; yq turns them into JSON. Without yq
// this throws: a run that quietly lost its gates or its review agents would pass for one that has them.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { validate } from './schema.mjs';

// Any YAML file, as JSON: a benchmark's suite and tasks too.
export function readYaml(file) {
  const r = spawnSync('yq', ['-o=json', '.', file], { encoding: 'utf8' });
  if (r.error || r.status !== 0) throw new Error(`yq could not read ${file}: ${r.error?.message ?? r.stderr.trim()}`);
  return JSON.parse(r.stdout);
}

// factory.yml, checked against factory.schema.json: a reader never acts on a file with a typo in it.
export function readSettings() {
  const settings = readYaml(fileURLToPath(new URL('../factory.yml', import.meta.url)));
  const schema = JSON.parse(readFileSync(fileURLToPath(new URL('../factory.schema.json', import.meta.url)), 'utf8'));
  const problems = validate(settings, schema);
  if (problems.length) throw new Error(`factory.yml breaks factory.schema.json:\n${problems.map((p) => `- ${p}`).join('\n')}`);
  return settings;
}

// `node config.mjs check`: what run.sh asks before a run starts.
if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === 'check') {
  try {
    readSettings();
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
