'use strict';
const assert = require('node:assert/strict');
const policy = require('../assets/spiret-e2ee-policy.js');

assert.equal(policy.requiresEncryption({ is_channel: true }), false);
assert.equal(policy.requiresEncryption({ is_group: true, is_channel: false }), true);
assert.equal(policy.requiresEncryption({ is_channel: false }), true);
assert.equal(policy.messageState({ content: 'hello' }, { is_channel: false }), 'legacy');
assert.equal(policy.messageState({ encryption_version: 1, encrypted_payload: { body: 'cipher' } }, { is_channel: false }), 'encrypted');
assert.equal(policy.messageState({ content: 'public' }, { is_channel: true }), 'public');

const summary = policy.migrationSummary([
  { content: 'old message' },
  { encryption_version: 1, encrypted_payload: { body: 'cipher' } }
], { is_group: true, is_channel: false });
assert.deepEqual(summary, { total: 2, encrypted: 1, legacy: 1, public: 0, pendingMigration: 1 });

const channelSummary = policy.migrationSummary([{ content: 'post' }], { is_channel: true });
assert.deepEqual(channelSummary, { total: 1, encrypted: 0, legacy: 0, public: 1, pendingMigration: 0 });
console.log('SpiretMod E2EE policy tests passed.');
