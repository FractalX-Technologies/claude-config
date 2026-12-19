// no-secrets-in-files: refuse an edit that writes a live-looking credential into a file.

import { contentAfter, contentBefore, readPayload } from './edit.mjs';
import { TEST_FILE } from './test-files.mjs';

// Shapes a provider gives its real keys, specific enough that a placeholder ("ghp_your_token_here") never matches.
const KEYS = [
  ['GitHub token', /\b(gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b/g],
  ['AWS access key', /\b(AKIA|ASIA)[0-9A-Z]{16}\b/g],
  ['Stripe live key', /\b[rs]k_live_[0-9A-Za-z]{24,}\b/g],
  ['Anthropic key', /\bsk-ant-[A-Za-z0-9_-]{32,}/g],
  ['OpenAI key', /\bsk-(proj-)?[A-Za-z0-9_-]{40,}/g],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/g],
  ['Slack token', /\bxox[abposr]-[0-9A-Za-z-]{10,}/g],
  ['private key', /-----BEGIN ([A-Z]+ )?PRIVATE KEY-----/g],
];

// Fixtures and examples hold fake keys on purpose (shared security: synthetic test keys are legitimate).
const EXEMPT = /\.(example|sample|template|dist)$|(^|\/)(fixtures?|testdata|__fixtures__)\//;

const found = (text) => new Set(KEYS.flatMap(([kind, re]) => [...text.matchAll(re)].map((m) => `${kind}\u0000${m[0]}`)));

const payload = readPayload();
const input = payload.tool_input ?? {};
const file = String(input.file_path ?? '').replace(/\\/g, '/');
if (!file || TEST_FILE.test(file) || EXEMPT.test(file)) process.exit(0);

const before = contentBefore(file);
const after = contentAfter(payload.tool_name ?? '', input, before);
if (after === null) process.exit(0);

// Only a key the edit adds: one already in the file is the user's to move, and must not block every other edit.
const had = found(before);
const kinds = [...new Set([...found(after)].filter((k) => !had.has(k)).map((k) => k.split('\u0000')[0]))];
if (kinds.length === 0) process.exit(0);

process.stderr.write(`DENIED — this edit writes what looks like a real ${kinds.join(', ')} into ${file}. A key in a file leaves the machine with the next commit, and a pushed key must be rotated. Read it from the environment or the secrets manager (Infisical: the flow-secrets skill) instead; a fake one for a test belongs in a test file or a fixture.\n`);
process.exit(2);
