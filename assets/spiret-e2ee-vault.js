/* SpiretMod E2EE recovery vault v1.
 * Private keys are encrypted on-device; the recovery password is never sent to Supabase.
 * Requires the pinned libsodium-wrappers-sumo browser build loaded as window.sodium.
 */
(function () {
  'use strict';
  const TABLE = 'spiret_e2ee_key_backups';
  const VERSION = 1;
  let unlockedPrivateKey = null;
  let unlockedPublicKey = null;
  let sodiumPromise = null;

  function sodiumReady() {
    if (sodiumPromise) return sodiumPromise;
    sodiumPromise = new Promise((resolve, reject) => {
      if (window.sodium && typeof window.sodium.crypto_box_keypair === 'function') return resolve(window.sodium);
      const existing = document.querySelector('script[data-spiret-sodium]');
      const previous = window.sodium && typeof window.sodium === 'object' ? window.sodium : {};
      window.sodium = Object.assign(previous, {
        onload: function (sodium) { resolve(sodium || window.sodium); }
      });
      const script = existing || document.createElement('script');
      if (!existing) {
        script.src = 'https://cdn.jsdelivr.net/gh/jedisct1/libsodium.js@0.8.4/dist/browsers-sumo/sodium.js';
        script.async = true;
        script.dataset.spiretSodium = '1';
        script.onerror = () => reject(new Error('Не удалось загрузить криптобиблиотеку.'));
        document.head.appendChild(script);
      }
      if (existing && window.sodium?.ready) window.sodium.ready.then(resolve, reject);
    });
    return sodiumPromise;
  }

  function requirePassword(password) {
    if (typeof password !== 'string' || password.length < 16 || password.length > 256) {
      throw new Error('Пароль восстановления должен содержать от 16 до 256 символов.');
    }
  }

  function toB64(s, bytes) { return s.to_base64(bytes, s.base64_variants.URLSAFE_NO_PADDING); }
  function fromB64(s, value) { return s.from_base64(value, s.base64_variants.URLSAFE_NO_PADDING); }
  function associatedData(s, userId) { return s.from_string('SpiretMod E2EE recovery v1:' + userId); }

  async function deriveKey(s, password, salt, opslimit, memlimit) {
    return s.crypto_pwhash(
      s.crypto_aead_xchacha20poly1305_ietf_KEYBYTES,
      password,
      salt,
      opslimit,
      memlimit,
      s.crypto_pwhash_ALG_ARGON2ID13
    );
  }

  async function createBackup(password) {
    requirePassword(password);
    if (typeof supabaseClient === 'undefined' || typeof currentUser === 'undefined' || !currentUser?.id) throw new Error('Сначала войди в аккаунт SpiretMod.');
    const s = await sodiumReady();
    const userId = currentUser.id;
    const existing = await supabaseClient.from(TABLE).select('user_id').eq('user_id', userId).maybeSingle();
    if (existing.error) throw existing.error;
    if (existing.data) throw new Error('Резервная копия уже существует. Сначала используй восстановление или отдельную процедуру смены ключа.');

    const pair = s.crypto_box_keypair();
    const salt = s.randombytes_buf(s.crypto_pwhash_SALTBYTES);
    const nonce = s.randombytes_buf(s.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES);
    const opslimit = s.crypto_pwhash_OPSLIMIT_INTERACTIVE;
    const memlimit = s.crypto_pwhash_MEMLIMIT_INTERACTIVE;
    let wrappingKey;
    try {
      wrappingKey = await deriveKey(s, password, salt, opslimit, memlimit);
      const ciphertext = s.crypto_aead_xchacha20poly1305_ietf_encrypt(
        pair.privateKey, associatedData(s, userId), null, nonce, wrappingKey
      );
      const row = {
        user_id: userId, version: VERSION, kdf: 'argon2id13',
        kdf_opslimit: opslimit, kdf_memlimit: memlimit,
        salt: toB64(s, salt), nonce: toB64(s, nonce),
        ciphertext: toB64(s, ciphertext), public_key: toB64(s, pair.publicKey),
        updated_at: new Date().toISOString()
      };
      const saved = await supabaseClient.from(TABLE).insert(row);
      if (saved.error) throw saved.error;
      unlockedPrivateKey = new Uint8Array(pair.privateKey);
      unlockedPublicKey = new Uint8Array(pair.publicKey);
      s.memzero(pair.privateKey);
      return { publicKey: row.public_key, created: true };
    } catch (error) {
      s.memzero(pair.privateKey);
      throw error;
    } finally {
      if (wrappingKey) s.memzero(wrappingKey);
      s.memzero(salt);
      s.memzero(nonce);
    }
  }

  async function restoreBackup(password) {
    requirePassword(password);
    if (typeof supabaseClient === 'undefined' || typeof currentUser === 'undefined' || !currentUser?.id) throw new Error('Сначала войди в аккаунт SpiretMod.');
    const s = await sodiumReady();
    const userId = currentUser.id;
    const result = await supabaseClient.from(TABLE)
      .select('version,kdf,kdf_opslimit,kdf_memlimit,salt,nonce,ciphertext,public_key')
      .eq('user_id', userId).maybeSingle();
    if (result.error) throw result.error;
    const row = result.data;
    if (!row) throw new Error('Резервная копия ключей не найдена.');
    if (row.version !== VERSION || row.kdf !== 'argon2id13') throw new Error('Формат резервной копии не поддерживается.');

    let wrappingKey, privateKey;
    const salt = fromB64(s, row.salt);
    const nonce = fromB64(s, row.nonce);
    const ciphertext = fromB64(s, row.ciphertext);
    try {
      wrappingKey = await deriveKey(s, password, salt, Number(row.kdf_opslimit), Number(row.kdf_memlimit));
      privateKey = s.crypto_aead_xchacha20poly1305_ietf_decrypt(
        null, ciphertext, associatedData(s, userId), nonce, wrappingKey
      );
      unlockedPrivateKey = new Uint8Array(privateKey);
      unlockedPublicKey = fromB64(s, row.public_key);
      return { publicKey: row.public_key, restored: true };
    } catch (_) {
      throw new Error('Не удалось восстановить ключи. Проверь пароль восстановления.');
    } finally {
      if (wrappingKey) s.memzero(wrappingKey);
      if (privateKey) s.memzero(privateKey);
      s.memzero(salt); s.memzero(nonce); s.memzero(ciphertext);
    }
  }

  function getUnlockedKeys() {
    if (!unlockedPrivateKey || !unlockedPublicKey) throw new Error('Ключи ещё не разблокированы.');
    return { publicKey: new Uint8Array(unlockedPublicKey), privateKey: new Uint8Array(unlockedPrivateKey) };
  }

  async function lock() {
    const s = await sodiumReady().catch(() => null);
    if (s && unlockedPrivateKey) s.memzero(unlockedPrivateKey);
    if (s && unlockedPublicKey) s.memzero(unlockedPublicKey);
    unlockedPrivateKey = null;
    unlockedPublicKey = null;
  }

  window.SpiretE2EEVault = Object.freeze({
    createBackup, restoreBackup, getUnlockedKeys, lock,
    isUnlocked: () => !!unlockedPrivateKey
  });
})();