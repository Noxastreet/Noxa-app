import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = fs.readFileSync('src/features/group-drive/driveLifecycle.ts', 'utf8');
const output = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const module = { exports: {} };
new Function('require', 'module', 'exports', output)(require, module, module.exports);
const { getGroupDriveLifecycleFlags, STALE_GROUP_DRIVE_DRAFT_AGE_MS } = module.exports;
const now = Date.parse('2026-12-11T00:00:00.000Z');

assert.deepEqual(getGroupDriveLifecycleFlags('scheduled', '2026-12-10T23:59:59.000Z', '2026-12-01T00:00:00.000Z', now), {
  isExpired: true, isStaleDraft: false,
});
assert.deepEqual(getGroupDriveLifecycleFlags('scheduled', '2026-12-11T00:00:00.000Z', '2026-12-01T00:00:00.000Z', now), {
  isExpired: false, isStaleDraft: false,
});
assert.deepEqual(getGroupDriveLifecycleFlags('draft', null, new Date(now - STALE_GROUP_DRIVE_DRAFT_AGE_MS - 1).toISOString(), now), {
  isExpired: false, isStaleDraft: true,
});
assert.deepEqual(getGroupDriveLifecycleFlags('draft', null, new Date(now - STALE_GROUP_DRIVE_DRAFT_AGE_MS).toISOString(), now), {
  isExpired: false, isStaleDraft: false,
});
assert.deepEqual(getGroupDriveLifecycleFlags('active', '2020-01-01T00:00:00.000Z', '2020-01-01T00:00:00.000Z', now), {
  isExpired: false, isStaleDraft: false,
});
assert.deepEqual(getGroupDriveLifecycleFlags('scheduled', 'not-a-date', 'not-a-date', now), {
  isExpired: false, isStaleDraft: false,
});
console.log('Group Drive lifecycle: expired schedules and recoverable old drafts PASS (6 cases).');
