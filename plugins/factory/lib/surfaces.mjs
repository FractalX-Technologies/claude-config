// Prints the review agents a change calls for, one per line: surfaces.json's `always`, then each surface whose
// paths match a file the branch changed since FACTORY_BASE. The review stage starts them as subagents, so a change
// to a workflow gets the security review whether or not the model thinks of it.
import { readFileSync } from 'node:fs';
import { changesSince } from './git.mjs';

// A glob as surfaces.json writes it: `**/` any folders (none too), `*` within one name.
const toRegExp = (glob) => new RegExp(`^${glob.split(/(\*\*\/|\*\*|\*)/).map((part) => (
  { '**/': '(?:.*/)?', '**': '.*', '*': '[^/]*' }[part] ?? part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))).join('')}$`);

const { always, surfaces } = JSON.parse(readFileSync(new URL('../surfaces.json', import.meta.url), 'utf8'));
const changed = (process.env.FACTORY_BASE && changesSince(process.env.FACTORY_BASE)?.changed) || [];
const called = surfaces.filter((s) => s.paths.map(toRegExp).some((re) => changed.some((f) => re.test(f)))).map((s) => s.agent);
console.log([...new Set([...always, ...called])].join('\n'));
