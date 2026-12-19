// unattended-start / unattended-lock: a session started by a prompt that opens with `[unattended:<skill>]` (an Orca
// automation, a cron) is held, for the rest of its life, to the tools that skill lists in its unattended.json. Such
// runs start with every permission (--dangerously-skip-permissions) and nobody to ask, and hooks run whatever the
// mode: this is what keeps a run that reads untrusted text (logs, issues) from using the person's sessions to write.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const mode = process.argv[2];
const input = JSON.parse(readFileSync(0, 'utf8'));
// The kit's plugins, from this file's real path: the list comes from the kit, never from the repo being worked on.
const PLUGINS = process.env.UNATTENDED_PLUGINS_DIR ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const STATE = process.env.UNATTENDED_STATE_DIR ?? path.join(tmpdir(), `claude-unattended-${userInfo().uid}`);
const sid = String(input.session_id ?? '');
const lockFile = /^[\w-]+$/.test(sid) ? path.join(STATE, `${sid}.json`) : null;
const ALWAYS = ['ToolSearch'];

function deny(message) {
  process.stderr.write(`${message}\n`);
  process.exit(2);
}

if (mode === 'prompt') {
  const m = /^\s*\[unattended:([^\]]*)\]/.exec(String(input.prompt ?? ''));
  if (!m) process.exit(0);
  if (lockFile && existsSync(lockFile)) process.exit(0);
  const skill = m[1];
  const lists = /^[a-z0-9-]+$/.test(skill)
    ? readdirSync(PLUGINS).map((p) => path.join(PLUGINS, p, 'skills', skill, 'unattended.json')).filter((f) => existsSync(f))
    : [];
  if (!lists.length || !lockFile) {
    deny(`REFUSED — "${skill}" has no unattended.json in the kit listing the tools it may use, so it would run with every permission. Add one to the skill, or start it from a normal session.`);
  }
  const { tools } = JSON.parse(readFileSync(lists[0], 'utf8'));
  if (!Array.isArray(tools) || !tools.length) deny(`REFUSED — ${lists[0]} lists no tools.`);
  mkdirSync(STATE, { recursive: true });
  writeFileSync(lockFile, JSON.stringify({ skill, tools }));
  process.exit(0);
}

// mode === 'tool'
if (!lockFile || !existsSync(lockFile)) process.exit(0);
const { skill, tools } = JSON.parse(readFileSync(lockFile, 'utf8'));
const glob = (g) => new RegExp(`^${g.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);

// A command's words, or null when it is more than one plain command: an unquoted ; & | < > ( ) { } $ ` \ or a glob,
// a $ ` \ inside double quotes, or a heredoc whose delimiter is not quoted (its body would be expanded).
function words(command) {
  const lines = command.split('\n');
  let head = lines[0];
  if (lines.length > 1) {
    const h = /^(.*?)\s*<<\s*'([A-Za-z_]+)'\s*$/.exec(head);
    if (!h) return null;
    const body = lines.slice(1);
    while (body.length && body[body.length - 1] === '') body.pop();
    if (body[body.length - 1] !== h[2] || body.slice(0, -1).includes(h[2])) return null;
    head = h[1];
  }
  const out = [];
  let word = null, quote = null;
  for (const c of head) {
    if (quote === "'") { if (c === "'") quote = null; else word += c; continue; }
    if (quote === '"') {
      if (c === '"') quote = null;
      else if ('$`\\'.includes(c)) return null;
      else word += c;
      continue;
    }
    if (c === "'" || c === '"') { quote = c; word ??= ''; continue; }
    if (/\s/.test(c)) { if (word !== null) out.push(word); word = null; continue; }
    if (';&|<>(){}$`\\*?[]~#!'.includes(c)) return null;
    word = (word ?? '') + c;
  }
  if (quote) return null;
  if (word !== null) out.push(word);
  return out;
}

function allowed(rule) {
  const r = /^(\w+)\((.*)\)$/.exec(rule);
  if (!r) return glob(rule).test(input.tool_name);
  const [, tool, arg] = r;
  if (tool !== input.tool_name) return false;
  if (tool === 'Skill') return (input.tool_input?.skill ?? input.tool_input?.name) === arg;
  if (tool === 'Bash') {
    const got = words(String(input.tool_input?.command ?? ''));
    const want = arg.split(/\s+/);
    if (!got) return false;
    const rest = want[want.length - 1] === '*';
    const fixed = rest ? want.slice(0, -1) : want;
    if (rest ? got.length < fixed.length : got.length !== fixed.length) return false;
    return fixed.every((w, i) => glob(w).test(got[i]));
  }
  return false;
}

if (ALWAYS.includes(input.tool_name) || tools.some(allowed)) process.exit(0);
deny(`DENIED — this session runs unattended for ${skill}, which may use only: ${tools.join(', ')}. Do the rest from a session a person watches.`);
