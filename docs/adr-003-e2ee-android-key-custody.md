# ADR-003: Android key custody and persistent E2EE storage

- **Status:** Proposed; implementation blocked on SDK adapter verification and native Android prototype.
- **Date:** 2026-12-22
- **Scope:** SpiretMod Android distribution (including RuStore) and the boundary between the existing PWA and a future native Android shell.
- **Related work:** PR #17 (device registry/message envelope foundation); PR #18 (isolated OpenE2EE SDK 15.2.0 relay Sandbox spike).

## Context verified in the repository

1. The application is currently a static PWA: the repository root contains `index.html`, `manifest.webmanifest`, static assets and Supabase migrations. No Gradle project, Android manifest, Kotlin source tree or Capacitor configuration was present in the inspected branch root.
2. The active chat path in `index.html` reads message rows directly from Supabase in `loadMessages()` and inserts plaintext `content` in `sendMessage()`. The E2EE envelope helper is loaded as a script but is not called by these functions.
3. `assets/spiret-e2ee-vault.js` creates a libsodium key pair and uploads a password-wrapped private key backup. After create/restore it keeps a copy of the unwrapped private key in JavaScript memory; `lock()` clears that in-memory copy. This is a recovery-vault experiment, not Android Keystore custody or a messaging protocol.
4. The OpenE2EE 15.2.0 work is an isolated hosted-relay Sandbox round-trip. Its quickstart uses in-memory stores for two test clients. It proves that the SDK can complete that test exchange; it does not prove persistent storage, Android Keystore integration, production relay compatibility, or production readiness.
5. The existing E2EE device registry stores public identity/prekey material. It is not a private-key vault and does not provide the full relay contract required by the SDK.

## Decision

Do not treat browser storage as equivalent to Android Keystore. Do not connect the current recovery vault or a mock crypto adapter to the production send/load path.

For the RuStore Android target, evaluate a native Android shell with a narrow, versioned bridge between the JavaScript application and native key custody. The native side must use Android Keystore to protect a non-exportable wrapping key (or another design explicitly supported by the selected protocol SDK). Protocol state and private material must be persisted in an encrypted store whose database-encryption key is protected by that Keystore key. The exact SDK store adapter and native integration approach remain **unapproved** until a working prototype demonstrates that the SDK can use them without exporting long-term secrets into ordinary JavaScript storage.

The web/PWA build remains a separate platform profile. It may use a documented browser storage adapter only after threat-model review; it must not claim Android Keystore protection.

## Proposed security boundaries

- **Native custody boundary:** Android Keystore owns the device-bound wrapping key. JavaScript must not receive the raw Keystore key. Prefer native operations that unwrap/use narrowly scoped data rather than exporting a long-lived master secret.
- **Persistent protocol state:** identity keys, signed prekeys, one-time prekeys and ratchet/session state are persisted atomically in encrypted storage. The database key is wrapped by the Keystore key. No private protocol state in localStorage, plaintext files, logs, analytics or crash reports.
- **Backup and recovery:** distinguish device-bound keys from account recovery material. Keystore keys are generally device-bound and may be invalidated or unavailable after device changes, lock-screen changes or hardware reset. Recovery must be an explicit, tested protocol flow; do not silently copy device private keys to Supabase.
- **Multi-device:** each linked device has its own identity and protocol state. Adding/removing a device must be authenticated and visible to the user; revocation and key-change warnings are required. Do not assume one account-wide private key can safely represent every device.
- **Lock/logout:** define app-lock, background timeout, logout, account deletion, device revocation and key invalidation behavior. Clear in-memory secret buffers where possible; JavaScript zeroization is best-effort, not a guarantee.
- **Transport:** server stores ciphertext and routing metadata only for personal/group conversations. Channel posts remain public plaintext by product policy. Do not leak plaintext via notifications, previews, search indexes, logs, reactions metadata or attachment URLs.
- **Legacy history:** migration is a separate staged project. Preserve sender and original timestamp as historical metadata; record the migrating device/time separately. Never represent the migrating device as the original author. Keep legacy plaintext until every authorized participant/device has confirmed decryptable ciphertext and a recovery path exists.

## Threat model to validate

Protect against database/storage disclosure, stolen backups, casual filesystem extraction, server/operator access to message content, and unauthorized linked devices. Explicitly document residual risks: a compromised unlocked device, malicious same-origin JavaScript/XSS in the PWA, rooted devices, OS compromise, screenshots, recipient copying, and metadata leakage cannot be solved merely by encrypting the database.

## Prototype acceptance gates

1. **Native shell:** build and run a minimal Android app locally; document package id, supported Android API range and signing/build process. No production publishing until the target SDK and RuStore requirements are checked.
2. **Keystore:** generate a non-exportable Android Keystore wrapping key; verify it cannot be exported; test encrypt/decrypt across process death and app restart.
3. **Lifecycle:** test screen lock, biometric/device-credential policy if used, app background/foreground, logout, reinstall, backup/restore, Keystore invalidation and device migration. Fail closed when key custody is unavailable.
4. **Encrypted persistence:** persist SDK protocol state across process restarts; inspect app files and backups to confirm no plaintext private keys or message plaintext is written.
5. **SDK adapter:** verify the exact OpenE2EE 15.2.0 store interface and whether a native-backed adapter is supported. Demonstrate two real devices, not only two in-memory clients. If unsupported, evaluate a different integration boundary rather than inventing a custom protocol.
6. **Protocol behavior:** test identity changes, one-time-prekey exhaustion/replenishment, offline delivery, replay/duplicate handling, multi-device fan-out, group membership changes and session recovery.
7. **Security review:** review dependency provenance, update policy, threat model, native bridge attack surface and independent protocol/security audit status before production approval.

## Consequences

- This adds native Android engineering and a second platform-specific storage implementation.
- The PWA cannot honestly advertise Keystore-backed custody.
- Production E2EE remains disabled until all applicable acceptance gates pass.
- Existing public channels remain plaintext; personal and group chats must fail closed rather than silently fall back to plaintext once an account/conversation is enrolled in E2EE.
- PR #17 and PR #18 remain separate, unmerged foundations/spikes. This ADR does not authorize merging them or deploying a production crypto path.

## Open questions

- Does the pinned SDK expose a supported custom persistent-store interface suitable for a native bridge, and what exact operations must be implemented?
- Can the SDK run inside the intended Android WebView environment, or does it require a native/React Native integration?
- Which Android Keystore algorithms and API levels are supported on the minimum target devices?
- What is the approved account recovery and linked-device verification UX?
- What RuStore-specific SDK, target API, privacy disclosure and cryptography review requirements apply at submission time?
