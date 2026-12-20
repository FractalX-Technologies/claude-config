// The factory's gates (gates.json): points where an issue's work stops for a person's sign-off before it is built.
//   gates.mjs brief <issue> [comment id]  the prompt's Gates section; first line `STATE: <state>`
//   gates.mjs post <answer file>          the sign-off request from a run's answer: exit 1 none asked, 2 unknown gate
//   gates.mjs check <pull request>        for the review stage: the files the pull request changed in a gate's paths
//                                         since FACTORY_BASE, and who signed them off; nothing when it changed none
// Only the app's own gate comment counts, and only an unedited answer of someone who can push (may-start.sh): anyone
// can paste the marker or write `/factory approve`, and a comment edited after the fact is not what was answered.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { changesSince } from './git.mjs';
import { matches } from './glob.mjs';

const { gates } = JSON.parse(readFileSync(new URL('../gates.json', import.meta.url), 'utf8'));
const MAY_START = fileURLToPath(new URL('../may-start.sh', import.meta.url));
const MARKER = /<!-- factory-gate:([a-z0-9_]+) -->\s*$/;
const APPROVE = /^\/factory approve\s*$/;
const REVISE = /^\/factory revise\s+\S/;
const quote = (text) => text.replace(/\r/g, '').split('\n').map((l) => (l ? `> ${l}` : '>')).join('\n');

function gh(...args) {
  const r = spawnSync('gh', args, { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`gh ${args.slice(0, 2).join(' ')}: ${(r.stderr ?? '').trim()}`);
  return JSON.parse(r.stdout);
}
// --slurp gathers the pages into one array of pages.
const comments = (issue) => [gh('api', `repos/{owner}/{repo}/issues/${issue}/comments`, '--paginate', '--slurp')].flat(2);
const mayStart = (login, slug) => spawnSync('bash', [MAY_START, login, slug], { encoding: 'utf8' }).stdout?.trim() === 'true';
const unedited = (c) => !c.updated_at || c.updated_at === c.created_at;

// The issue's latest gate comment and the answer that counts for it, if any.
function state(issue) {
  const slug = process.env.FACTORY_APP_SLUG ?? '';
  if (!slug) return { state: 'none' };
  const all = comments(issue);
  const at = all.findLastIndex((c) => c.user?.login === `${slug}[bot]` && MARKER.test(c.body ?? ''));
  if (at === -1) return { state: 'none' };
  const gate = all[at];
  const answer = all.slice(at + 1)
    .filter((c) => c.user?.type !== 'Bot' && unedited(c) && (APPROVE.test((c.body ?? '').trim()) || REVISE.test((c.body ?? '').trim())))
    .findLast((c) => mayStart(c.user.login, slug));
  // A gate comment changed after it was answered is not the plan that was answered.
  if (!answer || (gate.updated_at && gate.updated_at > answer.created_at)) return { state: 'waiting', gate };
  return { state: APPROVE.test(answer.body.trim()) ? 'approved' : 'revise', gate, answer };
}

const list = () => Object.entries(gates).map(([name, g]) => `- \`${name}\`: ${g.when}`).join('\n');
const howToAsk = `build nothing: no branch, no commit, no pull request, and post nothing yourself. Your final message is the only reply: the plan a person signs off on, its first line \`GATE: <gate name>\`, then what changes and why, the migration or the contract change exactly, how it is tested, and how it rolls out. The run posts it on the issue, and the work waits for the answer.`;
const check = `Before you change any code, read the issue and the code it touches, and check each gate below: it opens when its \`when\` holds for the change this issue needs.

${list()}

If one opens, ${howToAsk}`;

function brief(issue, commentId) {
  let s;
  try { s = state(issue); } catch (e) { return `STATE: unreadable\n${e.message}`; }
  const name = s.gate?.body.match(MARKER)[1];
  const plan = s.gate ? `\n\n${quote(s.gate.body)}` : '';
  // An answer is used by the run it started; any other run on the issue reads the gate as still to be checked.
  const mine = s.answer && String(s.answer.id) === String(commentId);
  const text = s.state === 'waiting' ? `A plan for gate \`${name}\` waits for a person's \`/factory approve\` or \`/factory revise <what to change>\`: build nothing until then.${plan}`
    : s.state === 'approved' && mine ? `\`${s.answer.user.login}\` signed off gate \`${name}\` on the plan below: build what it says, and nothing it does not cover.${plan}\n\nAnything else this issue needs that opens one of these gates needs its own sign-off:\n\n${list()}\n\nFor that, ${howToAsk}`
    : s.state === 'revise' && mine ? `\`${s.answer.user.login}\` asked to revise the plan below:\n\n${quote(s.answer.body)}\n\nWrite the revised plan, its first line \`GATE: ${name}\`, and ${howToAsk}${plan}`
    : check;
  return `STATE: ${s.state === 'waiting' ? 'waiting' : mine ? s.state : 'none'}\n## Gates\n\n${text}`;
}

// The plan is shown to a person who approves what they see: raw HTML would hide text (a comment, a collapsed block)
// that the next run would read and build, so every `<` is shown as written.
function post(file) {
  const lines = readFileSync(file, 'utf8').replace(/\r/g, '').trim().split('\n');
  // Markdown around the line (bold, a heading, code) is not part of it.
  const name = lines[0].replace(/^[\s*#_`]+|[\s*_`]+$/g, '').match(/^GATE:\s*([a-z0-9_]+)$/)?.[1];
  if (!name) return 1;
  if (!Object.hasOwn(gates, name)) {
    console.log(`This run asked for a sign-off on gate \`${name}\`, which this factory does not have (\`gates.json\`), so it built nothing. Say in the issue how the work should go, then label it again.`);
    return 2;
  }
  const g = gates[name];
  const plan = lines.slice(1).join('\n').trim().replace(/</g, '&lt;');
  console.log(`**Sign-off needed: \`${name}\`**: ${g.prompt}\n\n${plan}\n\n${g.outputs}\n\n<!-- factory-gate:${name} -->`);
  return 0;
}

function checkPr(pr) {
  const changed = (process.env.FACTORY_BASE && changesSince(process.env.FACTORY_BASE)?.changed) || [];
  const hits = Object.entries(gates).flatMap(([name, g]) => matches(g.paths, changed).map((f) => ({ name, f })));
  if (hits.length === 0) return 0;
  const issues = (gh('pr', 'view', String(pr), '--json', 'closingIssuesReferences').closingIssuesReferences ?? []).map((i) => i.number);
  const signed = issues.map((n) => ({ n, s: state(n) })).filter(({ s }) => s.state === 'approved');
  const marker = createHash('sha1').update(hits.map((h) => `${h.name} ${h.f}`).join('\n')).digest('hex').slice(0, 12);
  const files = hits.map((h) => `- \`${h.f}\` (\`${h.name}\`)`).join('\n');
  const who = signed.length > 0
    ? signed.map(({ n, s }) => `\`${s.answer.user.login}\` signed off gate \`${s.gate.body.match(MARKER)[1]}\` on #${n}`).join('; ')
      + ': check that these changes stay within the plan they approved.'
    : 'Nobody signed off a plan for them: a person reads these changes and approves them in a review before the pull request is merged.';
  console.log(`LABEL: ${signed.length > 0 ? 'no' : 'yes'}\nMARKER: factory-gate-check:${marker}\nThis pull request changes files that a gate covers:\n\n${files}\n\n${who}\n\n<!-- factory-gate-check:${marker} -->`);
  return 0;
}

const [cmd, arg, extra] = process.argv.slice(2);
const run = { brief: () => (console.log(brief(arg, extra)), 0), post: () => post(arg), check: () => checkPr(arg) }[cmd];
if (!run || !arg) {
  console.error('usage: gates.mjs brief <issue> [comment id] | post <answer file> | check <pull request>');
  process.exit(64);
}
process.exit(run());
