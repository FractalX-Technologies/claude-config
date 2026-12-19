#!/usr/bin/env node
// Reads the error lines of a repo's Container Apps from Log Analytics, one finding per kind of error:
//   node azure-errors.mjs <monitor.json> [--hours 24]
// Read-only: the query API through `az rest` with the person's own session (global rules: never
// `az monitor log-analytics`, which installs an extension). Prints findings as JSON on stdout, redacted.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { redact } from './redact.mjs';

const [file, ...rest] = process.argv.slice(2);
const hoursAt = rest.indexOf('--hours');
const hours = hoursAt === -1 ? 24 : Number(rest[hoursAt + 1]);
if (!file || !Number.isInteger(hours) || hours < 1 || hours > 720) {
  console.error('usage: azure-errors.mjs <monitor.json> [--hours 1-720]');
  process.exit(64);
}

// The names reach a query as text: only the shapes Azure allows get in, so a config can't widen what is read.
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const APP = /^[a-z0-9][a-z0-9-]{0,62}$/;
const sources = JSON.parse(readFileSync(file, 'utf8')).azure ?? [];
for (const s of sources) {
  if (!GUID.test(s.workspace ?? '') || !Array.isArray(s.apps) || !s.apps.length || !s.apps.every((a) => APP.test(a))) {
    console.error(`azure-errors: each azure entry needs a workspace id (a GUID) and apps (Container App names): ${JSON.stringify(s)}`);
    process.exit(65);
  }
}

// The same failure with another id, address or count is one kind of error.
const shape = (message) => String(message)
  .split(' | ')[0]
  .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '#')
  .replace(/\d+/g, '#')
  .replace(/--|[<>\n\r]/g, ' ')
  .trim()
  .slice(0, 120);

const findings = new Map();
for (const { workspace, apps } of sources) {
  const query = `ContainerAppConsoleLogs
| where TimeGenerated > ago(${hours}h) and ContainerAppName in (${apps.map((a) => `"${a}"`).join(', ')})
| extend r = parse_json(Log)
| where tostring(r.level) in ("error", "fatal")
| summarize n = count(), firstSeen = min(TimeGenerated), lastSeen = max(TimeGenerated)
    by app = ContainerAppName, level = tostring(r.level), context = tostring(r.context), message = tostring(r.message)
| top 500 by n`;
  const out = execFileSync('az', ['rest', '--method', 'post',
    '--url', `https://api.loganalytics.io/v1/workspaces/${workspace}/query`,
    '--resource', 'https://api.loganalytics.io',
    '--body', JSON.stringify({ query }), '-o', 'json'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const [table] = JSON.parse(out).tables;
  const col = Object.fromEntries(table.columns.map((c, i) => [c.name, i]));
  for (const r of table.rows) {
    const app = r[col.app], context = r[col.context] || '-';
    const fingerprint = `azure:${app}:${context}:${shape(redact(r[col.message]))}`;
    const f = findings.get(fingerprint) ?? { fingerprint, source: 'azure', app, context, level: r[col.level], count: 0,
      firstSeen: r[col.firstSeen], lastSeen: r[col.lastSeen], sample: redact(r[col.message]).slice(0, 800) };
    f.count += r[col.n];
    if (r[col.firstSeen] < f.firstSeen) f.firstSeen = r[col.firstSeen];
    if (r[col.lastSeen] > f.lastSeen) f.lastSeen = r[col.lastSeen];
    findings.set(fingerprint, f);
  }
}
console.log(JSON.stringify([...findings.values()].sort((a, b) => b.count - a.count), null, 2));
