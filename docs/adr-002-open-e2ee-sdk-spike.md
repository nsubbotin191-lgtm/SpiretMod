# ADR-002: Isolated protocol spike candidate and integration boundary

Status: Accepted for an isolated evaluation only; production adoption is not approved.

Date: 2026-12-22

## Decision

Evaluate `@open-e2ee/signal-protocol-sdk` at the exact version `15.2.0` in a disposable, isolated spike. Do not add it to the production PWA bundle, do not switch message sending, and do not claim production E2EE until the acceptance gates below pass.

The package is a plausible browser-capable protocol candidate, but it is not Signal Messenger/libsignal wire-compatible and its maintainers explicitly state that it has not received an independent security audit. It is not approved as a production dependency on that evidence alone.

## Verified candidate properties

- The package advertises a pure-TypeScript protocol runtime for browser, Node, Expo, and React Native.
- The package documentation describes PQXDH session establishment, ratcheting, multi-device messaging, groups, sealed sender, and encrypted attachments.
- The browser store uses OPFS-backed encrypted SQLite where available, with an IndexedDB fallback. The web SQLite path needs a CSP that permits `wasm-unsafe-eval`.
- The browser storage key is held in IndexedDB on the same origin. Same-origin JavaScript can read the stored records and key. This means an XSS or compromised first-party script can cross the browser key boundary; encrypted-at-rest browser storage does not protect against a compromised origin.
- The package's public security statement says it has not been audited by an independent firm. JavaScript runtimes also do not guarantee constant-time execution or reliable zeroization.
- The package is independent of Signal Messenger and is not wire-compatible with Signal Messenger/libsignal. It must not be marketed as interoperable with Signal.
- The package's local in-memory store and in-process relay are explicitly development/test-only and must never enter a release bundle.

References reviewed on 2026-12-22:
- npm package/version and security statement: https://www.npmjs.com/package/@open-e2ee/signal-protocol-sdk
- Browser store and threat model: https://docs.open-e2ee.dev/start/browser
- Quickstart and runtime prerequisites: https://docs.open-e2ee.dev/start/quickstart
- Adapter contracts: https://docs.open-e2ee.dev/reference/adapters
- Relay and atomic prekey requirements: https://docs.open-e2ee.dev/build/relay-and-prekeys
- Testing encrypted flows: https://docs.open-e2ee.dev/operate/testing

## Compatibility assessment for SpiretMod

The SDK does not provide a relay server implementation. A production integration that keeps Supabase as the transport requires an application-owned implementation of the SDK's `SignalProtocolRelayServer` contract.

The existing SpiretMod schema is only a partial protocol-neutral foundation:
- `spiret_e2ee_devices` stores a subset of public device identity and signed-prekey fields.
- `spiret_e2ee_one_time_prekeys` supports atomic one-time-prekey claiming.
- `messages.encryption_version` and `messages.encrypted_payload` can hold an opaque envelope.

This is not yet a compatible relay implementation. The SDK relay contract also covers device registration/removal and server-assigned device slots, identity provisioning/rotation, prekey bundle fetch and inventory/replenishment, envelope send/subscribe/acknowledgement, and group membership/state/change sequencing. The current schema and RPCs do not implement that complete contract. Do not connect the SDK to the existing tables by guessing or silently dropping required methods.

In particular, the SDK assigns linked-device slots on the server. A client-supplied device ID must not be trusted. The existing SpiretMod registry currently accepts a client-generated row UUID and has no explicit account-level slot allocator. That difference must be resolved before multi-device linking.

## Required isolated spike

Create a separate Node 22.18+ workspace, not imported by `index.html`, with the exact dependency pin `@open-e2ee/signal-protocol-sdk@15.2.0` and a committed lockfile. Use only development in-memory storage and an in-process test relay. Do not use production Supabase credentials, production user identities, or the hosted relay service.

The spike must prove, with two independently instantiated clients and independent stores:
1. Alice/Bob session establishment and a real encrypted round trip.
2. Relay inspection confirms only opaque ciphertext/envelope data is stored, never plaintext or private keys.
3. Duplicate delivery is idempotent.
4. Out-of-order delivery (1, 3, 2) is handled correctly; excessive skipped messages fail with a surfaced error.
5. Prekey exhaustion and atomic one-time-prekey consumption are covered.
6. Identity-key rotation is rejected until the user explicitly verifies/accepts the new identity.
7. Multi-device fanout reaches every active device; a newly linked device does not silently receive old history.
8. Group member removal rotates sender-key state and the removed member cannot decrypt later messages.
9. Persistence survives process restart in a separate Node SQLCipher-store test; in-memory tests alone do not prove persistence.

The package's documented test relay is a real protocol test substrate, not a cryptographic mock. Keep test relay and in-memory stores outside all production build paths.

## Production adoption gates

Before any production dependency or client integration:
- Independent cryptographic audit of the exact selected version and review of its documented protocol deviations; if no independent audit is available, retain the explicit non-production status unless the project owner knowingly accepts that residual risk.
- Full API/license/dependency and supply-chain review, exact package pin and lockfile, reproducible build, and dependency vulnerability scan.
- Browser XSS/CSP/OPFS threat-model review; decide whether this browser security boundary is acceptable for the product.
- A complete Supabase relay design implementing every required SDK method and authorization invariant, including server-assigned device slots, ownership enforcement, atomic prekey consumption, delivery idempotency, and group state sequencing.
- Native Android architecture using Android Keystore-backed custody; the current static PWA cannot claim Keystore protection.
- All protocol, multi-device, group-removal, persistence, offline, and migration tests pass on real supported runtimes.

## Consequences

- The SDK is selected only as a candidate for a throwaway test harness, not as the production protocol.
- No production dependency, message-path change, database migration, or user-facing encryption claim is made by this ADR.
- Existing legacy messages remain unchanged. Channels remain public. Private chats remain in their current legacy state until a reviewed protocol and relay are actually integrated.
