import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { asks, HOOKS_DIR, runHook } from './helpers.mjs';

const call = (tool, input = {}, mode = 'default') =>
  runHook('cloudflare-guard', { tool_name: `mcp__cloudflare__${tool}`, permission_mode: mode, tool_input: input });
const execute = (code, mode = 'default') => call('execute', { code }, mode);
const passes = (r) => r.status === 0 && r.stdout === '' && r.stderr === '';

test('cloudflare-guard: searching the spec and docs, and whoami, pass in every mode', () => {
  for (const t of ['search', 'docs', 'whoami', 'authenticate', 'complete_authentication']) {
    for (const mode of ['default', 'bypassPermissions']) {
      assert.ok(passes(call(t, { code: 'async () => spec.paths' }, mode)), `${t} in ${mode}`);
    }
  }
});

test('cloudflare-guard: execute that only reads passes, in every mode', () => {
  for (const code of [
    'async () => cloudflare.request({ method: "GET", path: "/zones" })',
    "async () => cloudflare.request({ method: 'get', path: `/accounts/${accountId}/workers/scripts` })",
    'async () => cloudflare.request({ "method": `HEAD`, path: "/zones" })',
    'async () => cloudflare.request({ path: "/user" })',
    `async () => {
      // fetch every zone, then its records
      const zones = await cloudflare.request({ method: "GET", path: "/zones", query: { per_page: 50 } });
      return Promise.all(zones.result.map((z) => cloudflare.request({
        method: "GET",
        path: \`/zones/\${z.id}/dns_records\`,
      })));
    }`,
    // A word that only contains "method" or "token" is no request option or token endpoint.
    'async () => cloudflare.request({ method: "GET", path: `/zones/${id}/settings/ssl_method` })',
    'async () => cloudflare.request({ method: "GET", path: "/user/tokens" })',
    'async () => cloudflare.request({ method: "GET", path: `/accounts/${accountId}/challenges/widgets` })',
  ]) {
    for (const mode of ['default', 'bypassPermissions']) assert.ok(passes(execute(code, mode)), `${mode}: ${code}`);
  }
});

test('cloudflare-guard: execute that writes, or whose method the code computes, asks first', () => {
  for (const code of [
    'async () => cloudflare.request({ method: "PUT", path: `/accounts/${accountId}/workers/scripts/w`, body: form })',
    'async () => cloudflare.request({ method: "DELETE", path: `/zones/${z}/dns_records/${r}` })',
    'async () => cloudflare.request({ method: "PATCH", path: `/zones/${z}/settings/ssl`, body: { value: "strict" } })',
    // GraphQL reads, but it is a POST like any write: the guard doesn't tell them apart.
    'async () => cloudflare.request({ method: "POST", path: "/graphql", body: { query } })',
    'async () => { await cloudflare.request({ method: "GET", path: "/zones" }); return cloudflare.request({ method: "POST", path: "/zones", body: {} }) }',
    'async () => cloudflare.request({ method: m, path: "/zones" })',
    'async () => { const method = "PUT"; return cloudflare.request({ method, path: "/zones" }) }',
    'async () => { const o = { path: "/zones" }; o.method = "DELETE"; return cloudflare.request(o) }',
    'async () => cloudflare.request({ ["method"]: "PUT", path: "/zones" })',
    'async () => cloudflare.request({ method:\n "PUT", path: "/zones" })',
    // A raw fetch inside the sandbox goes out with the user's token too.
    'async () => fetch("https://api.cloudflare.com/client/v4/zones", { body: "x" })',
    'async () => globalThis.fetch ("https://api.cloudflare.com/client/v4/zones")',
  ]) {
    assert.ok(asks(execute(code)), code);
    const r = execute(code, 'bypassPermissions');
    assert.equal(r.status, 2, `bypass: ${code}`);
    assert.match(r.stderr, /DENIED.*user's OK/s, code);
  }
});

test('cloudflare-guard: reading a secret value is refused, in every mode', () => {
  for (const code of [
    'async () => cloudflare.request({ method: "GET", path: `/accounts/${accountId}/cfd_tunnel/${id}/token` })',
    "async () => cloudflare.request({ path: '/accounts/' + accountId + '/warp_connector/' + id + '/token' })",
    'async () => cloudflare.request({ method: "GET", path: `/accounts/${accountId}/challenges/widgets/${sitekey}` })',
  ]) {
    for (const mode of ['default', 'bypassPermissions']) {
      const r = execute(code, mode);
      assert.equal(r.status, 2, `${mode}: ${code}`);
      assert.match(r.stderr, /DENIED.*secret/s, code);
    }
  }
});

test('cloudflare-guard: every other tool asks first, and refuses where a prompt is not guaranteed', () => {
  for (const t of ['submit_feedback', 'some_future_tool']) {
    assert.ok(asks(call(t)), t);
    assert.equal(call(t, {}, 'auto').status, 2, `${t} in auto`);
  }
});

test("cloudflare-guard: other servers' tools are not its business", () => {
  for (const t of ['mcp__vercel__deploy_to_vercel', 'Bash', 'mcp__other__execute']) {
    assert.equal(runHook('cloudflare-guard', { tool_name: t, permission_mode: 'default', tool_input: {} }).status, 0, t);
  }
});

test('cloudflare-guard: it is wired to every tool of the server install.sh registers as cloudflare', () => {
  const groups = JSON.parse(readFileSync(path.join(HOOKS_DIR, 'hooks.json'), 'utf8')).hooks.PreToolUse;
  const wired = groups.filter((g) => g.hooks.some((h) => h.command.endsWith('/hooks/cloudflare-guard.sh')));
  assert.ok(wired.some((g) => new RegExp(`^(${g.matcher})$`).test('mcp__cloudflare__execute')));
  const servers = JSON.parse(readFileSync(path.join(HOOKS_DIR, '../../local/.mcp.json'), 'utf8')).mcpServers;
  assert.equal(servers.cloudflare?.url, 'https://mcp.cloudflare.com/mcp');
});
