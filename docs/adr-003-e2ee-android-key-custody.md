# ADR-003: Android key custody and persistent E2EE storage

- **Status:** Proposed; native prototype and production gates required.
- **Date:** 2026-12-22
- **Scope:** SpiretMod Android distribution (including RuStore), plus the boundary between the existing PWA and a future native Android application.
- **Related work:** PR #17 (device registry/message envelope foundation); PR #18 (isolated OpenE2EE SDK 15.2.0 relay Sandbox spike).

## Context verified in the repository

1. The application is currently a static PWA: the repository root contains `index.html`, `manifest.webmanifest`, static assets and Supabase migrations. No Gradle project, Android manifest, Kotlin source tree or Capacitor configuration was present in the inspected branch root.
2. The active chat path in `index.html` reads message rows directly from Supabase in `loadMessages()` and inserts plaintext `content` in `sendMessage()`. The E2EE envelope helper is loaded as a script but is not called by these functions.
3. `assets/spiret-e2ee-vault.js` creates a libsodium key pair and uploads a password-wrapped private key backup. After create/restore it keeps a copy of the unwrapped private key in JavaScript memory; `lock()` clears that in-memory copy. This is a recovery-vault experiment, not Android Keystore custody or a messaging protocol.
4. The OpenE2EE 15.2.0 work is an isolated hosted-relay Sandbox round-trip. Its quickstart uses in-memory stores for two test clients. It proves that the SDK can complete that test exchange; it does not prove persistent storage, Android integration, production relay compatibility, or production readiness.
5. The existing E2EE device registry stores public identity/prekey material. It is not a private-key vault and does not provide the full relay contract required by the SDK.

## New SDK documentation findings (15.2.x)

The official SDK documentation describes supported native storage paths:
- **Bare React Native:** `reactNativeStore()`, SQLCipher over op-sqlite, with the database key held in a React Native Keychain vault; requires a native build.
- **Expo development/release build:** `expoStore()`, SQLCipher through expo-sqlite, with an Expo SecureStore vault; Expo Go is not supported for this encrypted store.
- **Key-value adapter:** supported only when the host supplies a durable transactional backend and secret vault, and passes the SDK backend-conformance kit.
- **Browser stores:** supported, but browser-held secrets remain exposed to same-origin JavaScript/XSS; browser storage is not equivalent to native Keystore custody.
- **In-memory store:** development-only and loses all protocol state on process exit.

Sources: [SDK runtime support](https://docs.open-e2ee.dev/reference/runtime-support), [local encrypted storage](https://docs.open-e2ee.dev/build/local-storage), [adapter interfaces](https://docs.open-e2ee.dev/reference/adapters), [Expo setup](https://docs.open-e2ee.dev/start/expo).

These docs change the preferred investigation path: before inventing a custom JavaScript-to-Keystore bridge, prototype the SDK's documented Expo or bare React Native adapter in a native Android build. Confirm the exact Android vault implementation and lifecycle behavior on physical devices. Do not assume the SDK can run inside the current PWA/WebView with native-grade key custody.

## Decision

Do not treat browser storage as equivalent to Android Keystore. Do not connect the current recovery vault or a mock crypto adapter to the production send/load path.

For the RuStore Android target, the preferred prototype is a **native Expo development/release build or bare React Native app using the SDK's documented native storage adapter**, not a custom WebView bridge by default. Choose between Expo and bare React Native only after testing build compatibility, Android vault behavior, app lifecycle, and integration effort with SpiretMod's existing UI. The documented SDK storage options are a promising path, not proof that the current PWA can be securely wrapped unchanged.

If a custom storage adapter becomes necessary, it must implement the SDK's complete local-store contract, use a native secret vault for the database key, and pass the vendor's backend-conformance kit plus interruption/storage-pressure tests. Do not implement protocol primitives or a partial store ourselves.

The web/PWA build remains a separate platform profile. It may use a documented browser storage adapter only after threat-model review; it must not claim Android Keystore protection.

## Proposed security boundaries

- **Native custody boundary:** the native OS-backed vault protects the database encryption key. JavaScript must not receive the raw vault key. Verify Android's actual key protection and exportability on target API levels; do not infer this solely from the adapter name.
- **Persistent protocol state:** identity keys, signed prekeys, one-time prekeys and ratchet/session state are persisted atomically in the SDK's encrypted store. No private protocol state in localStorage, plaintext files, logs, analytics or crash reports.
- **Backup and recovery:** distinguish device-bound keys from account recovery material. OS-backed keys may be invalidated or unavailable after device changes, lock-screen changes or hardware reset. Recovery must be an explicit, tested protocol flow; do not silently copy device private keys to Supabase.
- **Multi-device:** each linked device has its own identity and protocol state. Adding/removing a device must be authenticated and visible to the user; revocation and key-change warnings are required. Do not assume one account-wide private key can safely represent every device.
- **Lock/logout:** define app-lock, background timeout, logout, account deletion, device revocation and key invalidation behavior. Clear in-memory secret buffers where possible; JavaScript zeroization is best-effort, not a guarantee.
- **Transport:** server stores ciphertext and routing metadata only for personal/group conversations. Channel posts remain public plaintext by product policy. Do not leak plaintext via notifications, previews, search indexes, logs, reactions metadata or attachment URLs.
- **Legacy history:** migration is a separate staged project. Preserve sender and original timestamp as historical metadata; record the migrating device/time separately. Never represent the migrating device as the original author. Keep legacy plaintext until every authorized participant/device has confirmed decryptable ciphertext and a recovery path exists.

## Threat model to validate

Protect against database/storage disclosure, stolen backups, casual filesystem extraction, server/operator access to message content, and unauthorized linked devices. Explicitly document residual risks: a compromised unlocked device, malicious same-origin JavaScript/XSS in the PWA, rooted devices, OS compromise, screenshots, recipient copying, and metadata leakage cannot be solved merely by encrypting the database.

## Prototype acceptance gates

1. **Native shell:** build and run a minimal Android native development build; document package id, supported Android API range and signing/build process. No production publishing until the target SDK and RuStore requirements are checked.
2. **Keystore/vault:** verify the selected SDK vault's Android implementation, non-exportability and backup behavior. Test database-key use across process death and app restart; verify key invalidation behavior.
3. **Lifecycle:** test screen lock, biometric/device-credential policy if used, app background/foreground, logout, reinstall, backup/restore, vault invalidation and device migration. Fail closed when key custody is unavailable.
4. **Encrypted persistence:** persist SDK protocol state across process restarts; inspect app files and backups to confirm no plaintext private keys or message plaintext is written.
5. **SDK adapter:** use the documented Expo or bare React Native store first. Demonstrate two physical Android devices, not only two in-memory clients. If a custom backend is unavoidable, pass the SDK backend-conformance kit and interruption/storage-pressure suites.
6. **Protocol behavior:** test identity changes, one-time-prekey exhaustion/replenishment, offline delivery, replay/duplicate handling, multi-device fan-out, group membership changes and session recovery.
7. **Security review:** review dependency provenance, update policy, threat model, native bridge attack surface and independent protocol/security audit status before production approval.

## Consequences

- The Android release likely requires a native app project and a deliberate UI/platform integration; a PWA wrapper alone is not enough to claim Keystore-backed custody.
- The PWA cannot honestly advertise Keystore-backed custody.
- Production E2EE remains disabled until all applicable acceptance gates pass.
- Existing public channels remain plaintext; personal and group chats must fail closed rather than silently fall back to plaintext once an account/conversation is enrolled in E2EE.
- PR #17 and PR #18 remain separate, unmerged foundations/spikes. This ADR does not authorize merging them or deploying a production crypto path.

## Open questions

- Does the documented Expo or bare React Native integration fit SpiretMod's RuStore target and existing UI, and which route has the lowest migration risk?
- What exact Android Keystore-backed vault implementation is used by the pinned SDK dependencies on the target Android API levels?
- What is the approved account recovery and linked-device verification UX?
- What production relay path will be used, and how will the complete relay contract map to Supabase or a managed relay?
- What RuStore-specific SDK, target API, privacy disclosure and cryptography review requirements apply at submission time?
