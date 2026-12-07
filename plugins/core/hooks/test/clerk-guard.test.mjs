import assert from 'node:assert/strict';
import { test } from 'node:test';

import { asks, runHook } from './helpers.mjs';

const call = (tool, input = {}, mode = 'default') =>
  runHook('clerk-guard', { tool_name: `mcp__clerk__${tool}`, permission_mode: mode, tool_input: input });
const passes = (r) => r.status === 0 && r.stdout === '' && r.stderr === '';

test('clerk-guard: making a production instance is refused, in every mode', () => {
  for (const mode of ['default', 'bypassPermissions', 'auto']) {
    const r = call('create_production_instance', { confirm: true }, mode);
    assert.equal(r.status, 2, mode);
    assert.match(r.stderr, /DENIED.*production/s, mode);
  }
});

test('clerk-guard: asking for secret keys is refused, in every mode', () => {
  for (const include of [true, 'true']) {
    for (const mode of ['default', 'bypassPermissions']) {
      const r = call('get_application', { application_id: 'app_1', include_secret_keys: include }, mode);
      assert.equal(r.status, 2, `${include} in ${mode}`);
      assert.match(r.stderr, /DENIED.*secret/s);
    }
  }
  assert.ok(passes(call('get_application', { application_id: 'app_1', include_secret_keys: false })), 'false');
});

test('clerk-guard: reading the account, its config and the SDK snippets passes', () => {
  for (const t of ['whoami', 'list_applications', 'get_application', 'get_instance_config', 'get_instance_config_schema',
    'list_native_applications', 'list_redirect_urls', 'list_users', 'get_user', 'list_organizations',
    'list_organization_memberships', 'list_user_organization_memberships', 'list_domains', 'get_domain_status',
    'check_domain_dns', 'check_mcp_server', 'get_deploy_oauth_providers', 'list_application_feedback',
    'clerk_sdk_snippet', 'list_clerk_sdk_snippets']) {
    assert.ok(passes(call(t)), t);
  }
  // Claude Code's own sign-in tools for a server that needs OAuth: the user approves in the browser.
  for (const t of ['authenticate', 'complete_authentication']) assert.ok(passes(call(t, {}, 'auto')), t);
});

test('clerk-guard: every other tool asks first, and refuses where a prompt is not guaranteed', () => {
  for (const t of ['create_application', 'update_application', 'patch_instance_config', 'put_instance_config',
    'create_ios_application', 'create_android_application', 'enable_native_api', 'create_redirect_url',
    'create_user', 'update_user', 'update_user_metadata', 'create_browser_session', 'configure_mcp_server',
    'submit_feedback', 'some_future_tool']) {
    assert.ok(asks(call(t)), t);
    assert.equal(call(t, {}, 'auto').status, 2, `${t} in auto`);
  }
});

test("clerk-guard: other servers' tools are not its business", () => {
  for (const t of ['mcp__vercel__create_deployment', 'Bash', 'mcp__other__create_production_instance']) {
    assert.equal(runHook('clerk-guard', { tool_name: t, permission_mode: 'default', tool_input: {} }).status, 0, t);
  }
});
