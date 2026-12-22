# Android E2EE integration plan for the existing SpiretMod app

## Decision

Keep the existing SpiretMod web UI and app identity. Do not replace it with the standalone Expo demo. Introduce an Android native host for the existing web app (a Capacitor-based wrapper is the preferred first evaluation because the current production app is static HTML/CSS/JS), then expose a narrowly scoped native security bridge to the existing UI.

This document is a plan only. It does not enable E2EE, change message storage, or touch production chat traffic.

## Current repository facts

- The production app is a static PWA: the root has a large `index.html` and assets; it does not currently have a root `package.json` or checked-in Android project.
- The E2EE browser test lab is isolated and uses Web Crypto. It is not a native security implementation.
- `android-e2ee-prototype/` in PR #20 is a separate Expo/React Native storage lab. Its UI is not the SpiretMod UI and it is not integrated with the production PWA.
- The Expo lab's first smoke check opens an SDK-owned store and checks the SDK's `file-cipher` protection declaration. Its own README correctly says this does not prove hardware-backed key custody or production E2EE.

## Target architecture

1. Preserve the existing SpiretMod UI and static assets as the web layer.
2. Package that web layer in an Android host app, evaluating Capacitor first. Keep the same app name, icon, application ID only after confirming the existing RuStore identity/signing requirements.
3. Add a native bridge with a small reviewed API. The web layer must never receive raw Android Keystore private keys or SQLCipher database keys.
4. Generate/unwrap a random database key inside native code; keep key material protected by Android Keystore-backed wrapping. Prefer non-exportable Keystore keys where the selected design supports it. Document device/OS fallback behavior; do not silently downgrade.
5. Use SQLCipher through a maintained native SQLite integration for local sensitive data. Verify cipher availability at runtime and fail closed. Define migrations and backup exclusions before moving any real data.
6. Keep cryptographic protocol state separate from local database encryption. Use a maintained Signal Protocol implementation rather than a custom ratchet. Do not connect the current browser demo or the static recovery-vault prototype to the production send path.
7. Keep channels plaintext as currently intended; only direct and group conversations enter the future E2EE protocol.
8. Add an explicit capability/status screen so the app reports native bridge, Keystore, and SQLCipher availability without claiming protection that was not verified.

## Required implementation gates

### Gate A — Android host, no chat changes
- Build a signed/debuggable native host that loads the existing SpiretMod UI.
- Verify login, navigation, push/deep-link assumptions, file upload/download, camera/media permissions, keyboard, back navigation, and service-worker/update behavior.
- Confirm the app identity and RuStore update/signing continuity before distributing any build.
- No native E2EE or database migration yet.

### Gate B — native key custody
- Add native create/use/delete operations for a test-only wrapping key.
- Confirm the private/wrapping key is non-exportable through app-level APIs.
- Test app process death, device reboot, lock-screen changes, biometric/device-credential policy, backup/restore, uninstall/reinstall, and key invalidation.
- Never put raw keys in JavaScript, localStorage, IndexedDB, logs, analytics, or Supabase.

### Gate C — SQLCipher storage lab in the same host
- Create a disposable test database only.
- Verify SQLCipher is actually active (not merely a configuration flag); check wrong-key failure and inspect that the DB is not readable as plaintext SQLite.
- Test close/reopen and process restart; test backup exclusion and key-loss behavior.
- Do not use production messages.

### Gate D — protocol and test accounts
- Select and audit a maintained Signal Protocol SDK compatible with the Android host and its storage adapter.
- Verify identity/pre-key lifecycle, session establishment, replay handling, device linking, group membership changes, key rotation, and recovery.
- Test with two physical devices before production rollout. A two-virtual-user single-device demo is not sufficient.

### Gate E — production rollout (separate approval)
- Define a versioned message envelope and server relay contract; server stores ciphertext only for E2EE conversations.
- Add a staged opt-in rollout, key-change warnings, encrypted backups/recovery design, and migration for historical messages.
- Preserve original sender/time metadata during any client-side history migration.
- Never delete plaintext history until all authorized devices have verified ciphertext and recovery.
- Keep channels out of E2EE unless product requirements change.

## Immediate next implementation task

Build Gate A only: create a minimal Android host that loads the existing SpiretMod web app without changing its chat code. First validate a debug build and compare its behavior with the currently installed app. Only after that succeeds should the native bridge be added.

## Non-goals

- No claim that E2EE is production-ready.
- No custom Double Ratchet implementation.
- No direct use of the Expo demo as the production app shell.
- No change to Supabase schema, message send/receive paths, or existing user data in this planning change.
- No merge of experimental protocol/storage code into production without separate review and explicit rollout approval.
