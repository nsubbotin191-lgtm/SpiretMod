'use strict';
const assert = require('node:assert/strict');
const envelope = require('../assets/spiret-e2ee-envelope.js');

(async function () {
  const channel = { is_channel: true };
  const direct = { is_channel: false };
  const publicRow = await envelope.prepare(channel, 'Публичный пост', {}, null);
  assert.deepEqual(publicRow, { content: 'Публичный пост', encryption_version: null, encrypted_payload: null });

  await assert.rejects(
    envelope.prepare(direct, 'секрет', {}, null),
    /E2EE недоступно/
  );

  const adapter = {
    async encryptMessage(input) {
      assert.equal(input.plaintext, 'секрет');
      return { version: 1, payload: { ciphertext: 'opaque-ciphertext' } };
    },
    async decryptMessage(input) {
      assert.equal(input.version, 1);
      return 'секрет';
    }
  };
  const encryptedRow = await envelope.prepare(direct, 'секрет', { id: 'conversation-1' }, adapter);
  assert.equal(encryptedRow.content, '');
  assert.equal(encryptedRow.encryption_version, 1);
  assert.deepEqual(encryptedRow.encrypted_payload, { ciphertext: 'opaque-ciphertext' });

  const opened = await envelope.open(direct, encryptedRow, {}, adapter);
  assert.deepEqual(opened, { state: 'encrypted', plaintext: 'секрет' });
  await assert.rejects(envelope.open(direct, encryptedRow, {}, null), /протокол не подключён/);

  const legacy = await envelope.open(direct, { content: 'старое сообщение' }, {}, null);
  assert.deepEqual(legacy, { state: 'legacy', plaintext: 'старое сообщение' });

  await assert.rejects(
    envelope.prepare(direct, 'секрет', {}, { encryptMessage: async () => ({ version: 1, payload: [] }) }),
    /некорректный конверт/
  );
  console.log('SpiretMod E2EE envelope tests passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
