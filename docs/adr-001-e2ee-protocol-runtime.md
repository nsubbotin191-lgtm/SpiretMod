# ADR-001: E2EE protocol runtime for SpiretMod

Status: Proposed — production protocol not selected.

Date: 2026-12-22

## Context

SpiretMod currently ships as a static HTML/CSS/JavaScript PWA. The repository has no package manifest, bundler, native Android project, or native bridge. The existing libsodium vault creates and recovers a long-lived X25519 keypair, but it does not implement a ratcheting messaging protocol.

The product requires E2EE for direct and group conversations, public channels without E2EE, browser/PWA support, and a future RuStore Android release.

## Candidates reviewed

### Signal's official libsignal

The official repository implements the Signal Protocol, including Double Ratchet, and exposes Java, Swift, and TypeScript APIs. Its maintainers state that the TypeScript package is published for Signal's own use, depends on native platform bindings, and use outside Signal is unsupported. It does not provide a ready-to-drop-in browser PWA bundle.

The old `libsignal-protocol-javascript` browser library is archived and explicitly no longer maintained. Do not adopt it for a new production messenger.

### OpenE2EE Signal Protocol SDK

The current `@open-e2ee/signal-protocol-sdk` advertises a pure-TypeScript browser runtime and a device-local browser store. Its protocol profile is independent and not wire-compatible with Signal Messenger/libsignal. Its published security statement says it has not been audited by an independent firm. Its browser store also cannot protect secrets from same-origin JavaScript/XSS; the browser documentation explicitly describes that threat boundary.

This is a plausible technical spike candidate, not an approved production dependency. Before adoption, review the exact pinned release, source, license, dependency tree, protocol profile, migration compatibility, test evidence, and arrange an independent cryptographic security audit.

## Decision

Do not write a custom Double Ratchet and do not connect the existing static X25519 vault directly to message sending.

Keep the additive device registry and versioned message envelope schema as protocol-neutral infrastructure. Keep the existing message path in legacy mode until a protocol implementation passes review and round-trip/interoperability tests.

For the PWA, any browser protocol store must be treated as exposed to same-origin script compromise. Harden the origin, add a restrictive CSP compatible with the selected SDK, and keep private keys/session state out of Supabase.

For RuStore, add a native Android wrapper/bridge and use Android Keystore-backed custody for the protocol store key. The current repository does not yet contain that native project; a PWA-only implementation must not claim Android Keystore protection.

## Required acceptance gates

1. Independent review of the chosen protocol implementation and its exact version.
2. Two-account and multi-device encryption/decryption tests, including replay, out-of-order delivery, duplicate delivery, and identity-key change handling.
3. Group membership-change tests and key rotation.
4. Browser storage recovery, clear-site-data, XSS threat-model, and CSP review.
5. Native Android Keystore integration and WebView bridge review before RuStore release.
6. Attachment encryption and notification-preview redaction.
7. Legacy-history migration tests proving that plaintext is never deleted before all authorized participants/devices have acknowledged the encrypted copy.

## References

- Signal libsignal: https://github.com/signalapp/libsignal
- Archived browser implementation: https://github.com/signalapp/libsignal-protocol-javascript
- OpenE2EE SDK: https://github.com/open-e2ee/signal-protocol-js
- OpenE2EE browser storage and threat model: https://docs.open-e2ee.dev/start/browser
- OpenE2EE package security statement: https://www.npmjs.com/package/@open-e2ee/signal-protocol-sdk
