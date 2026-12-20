// A glob as surfaces.json and gates.json write it: `**/` any folders (none too), `*` within one name.
export const toRegExp = (glob) => new RegExp(`^${glob.split(/(\*\*\/|\*\*|\*)/).map((part) => (
  { '**/': '(?:.*/)?', '**': '.*', '*': '[^/]*' }[part] ?? part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))).join('')}$`);

// The files that one of the globs matches, each once.
export const matches = (globs, files) => files.filter((f) => globs.some((g) => toRegExp(g).test(f)));
