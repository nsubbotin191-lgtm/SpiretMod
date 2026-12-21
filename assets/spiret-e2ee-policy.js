/* SpiretMod E2EE conversation policy.
 * This module only classifies chat/message state. It does not encrypt data.
 * Encryption must be provided by an audited, forward-secret protocol adapter.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SpiretE2EEPolicy = Object.freeze(api);
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  function isChannel(conversation) {
    return !!(conversation && conversation.is_channel === true);
  }

  function requiresEncryption(conversation) {
    return !!conversation && !isChannel(conversation);
  }

  function messageState(message, conversation) {
    if (isChannel(conversation)) return 'public';
    if (!message) return 'legacy';
    const version = Number(message.encryption_version || 0);
    const payload = message.encrypted_payload;
    if (version > 0 && payload && typeof payload === 'object' && !Array.isArray(payload)) {
      return 'encrypted';
    }
    return 'legacy';
  }

  function migrationSummary(messages, conversation) {
    const rows = Array.isArray(messages) ? messages : [];
    const summary = { total: rows.length, encrypted: 0, legacy: 0, public: 0 };
    rows.forEach(function (message) {
      const state = messageState(message, conversation);
      summary[state] += 1;
    });
    summary.pendingMigration = requiresEncryption(conversation) ? summary.legacy : 0;
    return summary;
  }

  return {
    isChannel: isChannel,
    requiresEncryption: requiresEncryption,
    messageState: messageState,
    migrationSummary: migrationSummary
  };
});
