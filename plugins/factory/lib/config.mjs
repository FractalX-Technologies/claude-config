// The factory's settings (factory.yml) are YAML, written for people to read; yq turns them into JSON. Without yq
// this throws: a run that quietly lost its gates or its review agents would pass for one that has them.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export function readSettings() {
  const file = fileURLToPath(new URL('../factory.yml', import.meta.url));
  const r = spawnSync('yq', ['-o=json', '.', file], { encoding: 'utf8' });
  if (r.error || r.status !== 0) throw new Error(`yq could not read factory.yml: ${r.error?.message ?? r.stderr.trim()}`);
  return JSON.parse(r.stdout);
}
