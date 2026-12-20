// Prints the review agents a change calls for, one per line: surfaces.json's `always`, then each surface whose
// paths match a file the branch changed since FACTORY_BASE. The review stage starts them as subagents, so a change
// to a workflow gets the security review whether or not the model thinks of it.
import { readFileSync } from 'node:fs';
import { changesSince } from './git.mjs';
import { matches } from './glob.mjs';

const { always, surfaces } = JSON.parse(readFileSync(new URL('../surfaces.json', import.meta.url), 'utf8'));
const changed = (process.env.FACTORY_BASE && changesSince(process.env.FACTORY_BASE)?.changed) || [];
const called = surfaces.filter((s) => matches(s.paths, changed).length > 0).map((s) => s.agent);
console.log([...new Set([...always, ...called])].join('\n'));
