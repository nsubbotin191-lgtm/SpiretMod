/* SpiretMod E2EE message-envelope boundary.
 * This is transport validation, not a cryptographic protocol. A reviewed protocol
 * adapter must supply encrypt/decrypt; private conversations fail closed otherwise.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SpiretE2EEEnvelope = Object.freeze(api);
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  function isChannel(conversation) {
    return !!(conversation && conversation.is_channel === true);
  }

  function requireText(value) {
    if (typeof value !== 'string' || value.length === 0) {
      throw new TypeError('Текст сообщения должен быть непустой строкой.');
    }
    return value;
  }

  function validateEnvelope(envelope) {
    if (!envelope || !Number.isSafeInteger(envelope.version) || envelope.version < 1 ||
        !envelope.payload || typeof envelope.payload !== 'object' ||
        Array.isArray(envelope.payload)) {
      throw new Error('Криптографический адаптер вернул некорректный конверт.');
    }
    return {
      encryption_version: envelope.version,
      encrypted_payload: envelope.payload
    };
  }

  async function prepare(conversation, plaintext, metadata, adapter) {
    const text = requireText(plaintext);
    if (isChannel(conversation)) {
      return { content: text, encryption_version: null, encrypted_payload: null };
    }
    if (!adapter || typeof adapter.encryptMessage !== 'function') {
      throw new Error('E2EE недоступно: криптографический протокол не подключён. Отправка остановлена.');
    }
    const envelope = validateEnvelope(await adapter.encryptMessage({
      plaintext: text,
      conversation: conversation,
      metadata: metadata || {}
    }));
    return {
      content: '',
      encryption_version: envelope.encryption_version,
      encrypted_payload: envelope.encrypted_payload
    };
  }

  async function open(conversation, row, metadata, adapter) {
    if (isChannel(conversation)) {
      return { state: 'public', plaintext: String(row && row.content || '') };
    }
    const version = Number(row && row.encryption_version);
    const payload = row && row.encrypted_payload;
    if (version > 0 && payload && typeof payload === 'object' && !Array.isArray(payload)) {
      if (!adapter || typeof adapter.decryptMessage !== 'function') {
        throw new Error('Не удалось открыть E2EE-сообщение: криптографический протокол не подключён.');
      }
      const plaintext = await adapter.decryptMessage({
        version: version,
        payload: payload,
        conversation: conversation,
        metadata: metadata || {}
      });
      if (typeof plaintext !== 'string') throw new Error('Протокол вернул некорректный открытый текст.');
      return { state: 'encrypted', plaintext: plaintext };
    }
    return { state: 'legacy', plaintext: String(row && row.content || '') };
  }

  return { prepare: prepare, open: open, validateEnvelope: validateEnvelope };
});
