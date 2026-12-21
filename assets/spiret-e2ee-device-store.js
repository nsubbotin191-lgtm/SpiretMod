(function (root) {
  'use strict';
  const TABLE = 'spiret_e2ee_devices';
  const PREKEYS = 'spiret_e2ee_one_time_prekeys';

  function context() {
    if (!root.supabaseClient || !root.currentUser || !root.currentUser.id) {
      throw new Error('Войди в SpiretMod, чтобы управлять устройствами E2EE.');
    }
    return root.supabaseClient;
  }

  function requiredText(value, label, min, max) {
    if (typeof value !== 'string' || value.length < min || value.length > max) {
      throw new Error('Некорректное поле: ' + label);
    }
    return value;
  }

  async function registerDevice(input) {
    const db = context();
    input = input || {};
    const row = {
      user_id: root.currentUser.id,
      device_label: requiredText(input.deviceLabel || 'Устройство', 'deviceLabel', 1, 80),
      platform: input.platform,
      registration_id: Number(input.registrationId),
      identity_public_key: requiredText(input.identityPublicKey, 'identityPublicKey', 32, 512),
      signed_prekey_id: Number(input.signedPrekeyId),
      signed_prekey_public: requiredText(input.signedPrekeyPublic, 'signedPrekeyPublic', 32, 512),
      signed_prekey_signature: requiredText(input.signedPrekeySignature, 'signedPrekeySignature', 32, 1024)
    };
    if (!['web', 'android', 'ios', 'desktop'].includes(row.platform)) throw new Error('Неподдерживаемая платформа устройства.');
    if (!Number.isSafeInteger(row.registration_id) || row.registration_id < 1 ||
        !Number.isSafeInteger(row.signed_prekey_id) || row.signed_prekey_id < 1) {
      throw new Error('Некорректные идентификаторы ключей устройства.');
    }
    const result = await db.from(TABLE).insert(row).select('id,user_id,device_label,platform,created_at').single();
    if (result.error) throw result.error;
    return result.data;
  }

  async function listPeerDevices(peerUserId) {
    const db = context();
    requiredText(peerUserId, 'peerUserId', 20, 64);
    const result = await db.from(TABLE)
      .select('id,user_id,device_label,platform,registration_id,identity_public_key,signed_prekey_id,signed_prekey_public,signed_prekey_signature,created_at,updated_at')
      .eq('user_id', peerUserId).is('revoked_at', null).order('created_at', { ascending: true });
    if (result.error) throw result.error;
    return result.data || [];
  }

  async function publishOneTimePrekeys(deviceId, prekeys) {
    const db = context();
    requiredText(deviceId, 'deviceId', 30, 40);
    if (!Array.isArray(prekeys) || prekeys.length < 1 || prekeys.length > 1000) {
      throw new Error('Можно опубликовать от 1 до 1000 одноразовых ключей.');
    }
    const rows = prekeys.map(function (item) {
      const id = Number(item && item.id);
      if (!Number.isSafeInteger(id) || id < 1) throw new Error('Некорректный ID одноразового ключа.');
      return {
        device_id: deviceId,
        prekey_id: id,
        public_key: requiredText(item.publicKey, 'publicKey', 32, 512)
      };
    });
    const result = await db.from(PREKEYS).insert(rows);
    if (result.error) throw result.error;
    return { published: rows.length };
  }

  async function claimOneTimePrekey(deviceId) {
    const db = context();
    requiredText(deviceId, 'deviceId', 30, 40);
    const result = await db.rpc('claim_spiret_e2ee_prekey', { p_device_id: deviceId });
    if (result.error) throw result.error;
    return Array.isArray(result.data) && result.data.length ? result.data[0] : null;
  }

  async function revokeDevice(deviceId) {
    const db = context();
    requiredText(deviceId, 'deviceId', 30, 40);
    const result = await db.from(TABLE)
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', deviceId).eq('user_id', root.currentUser.id).is('revoked_at', null)
      .select('id,revoked_at').maybeSingle();
    if (result.error) throw result.error;
    if (!result.data) throw new Error('Устройство не найдено или уже отозвано.');
    return result.data;
  }

  root.SpiretE2EEDeviceStore = Object.freeze({
    registerDevice: registerDevice,
    listPeerDevices: listPeerDevices,
    publishOneTimePrekeys: publishOneTimePrekeys,
    claimOneTimePrekey: claimOneTimePrekey,
    revokeDevice: revokeDevice
  });
})(typeof window !== 'undefined' ? window : globalThis);
