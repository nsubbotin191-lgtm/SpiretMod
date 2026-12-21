# SpiretMod — isolated OpenE2EE protocol spike

This directory is a **standalone evaluation project**. It is not imported by the SpiretMod PWA, does not alter the production send/load path, and must not be deployed as part of the application.

## Goal

Run a real encrypted message exchange between two independent test identities using the exact SDK version `15.2.0` and the provider's Sandbox relay:

1. Alice and Bob each create their own in-memory protocol store.
2. Both clients register independently with the Sandbox relay.
3. Alice sends a message to Bob.
4. The relay transports the encrypted envelope.
5. Bob's client decrypts it and the test reports success.

The test uses the SDK's real protocol implementation and a real Sandbox relay. It is not a locally mocked crypto adapter.

## Requirements

- Node.js **22.18 or newer**.
- npm.
- An OpenE2EE account and a Sandbox Relay project.

## Setup

From this directory:

```sh
npm install
npm install --global @open-e2ee/oe
oe auth login
oe new
```

If you already created a Sandbox project, use `oe link YOUR_PROJECT_SLUG` instead of `oe new`.

The CLI writes the Sandbox relay URL to `.env.local`. This file is ignored by Git. Never commit credentials or local environment files. The relay URL itself is public configuration, but keeping local setup out of commits avoids accidentally adding future secrets.

If the CLI did not create `.env.local`, copy `.env.example` to `.env.local` and set `OPEN_E2EE_SIGNAL_RELAY_URL` to the Sandbox URL.

Run the exchange:

```sh
npm run test:roundtrip
```

Expected result includes:

```text
DECRYPTED MESSAGE RECEIVED
sender: <Alice Sandbox account ID>
plaintext: SpiretMod E2EE protocol spike: real encrypted round trip
PASS: Bob received and decrypted Alice's message.
```

## Important limitations

- `inMemoryStore()` is deliberately used only for this disposable test. Identity keys, sessions, prekeys and ratchet state disappear when the process exits. Each run creates fresh Sandbox identities.
- This test does **not** implement or validate SpiretMod's Supabase relay adapter.
- This test does **not** migrate existing messages or modify production data.
- This test does **not** integrate the SDK into `index.html` or the production PWA.
- A successful round trip proves only this narrow protocol path. It does not prove group messaging, multi-device lifecycle, identity verification, recovery, attachment encryption, offline delivery, or production readiness.
- The SDK is not wire-compatible with Signal Messenger/libsignal. Its independent security audit status and documented limitations remain part of the adoption decision.
- Do not use Sandbox identities, the in-memory store, or Sandbox relay endpoints in a released application.

## Next acceptance tests

After the first round trip succeeds, extend the isolated test suite to cover duplicate and out-of-order delivery, prekey exhaustion, identity changes, corrupted local session state, offline/retry behavior, multi-device fan-out, group membership removal/key rotation, and encrypted attachments. Only then should we design and implement a complete SpiretMod relay adapter and native Android key custody for RuStore.

See the parent repository's `docs/adr-002-open-e2ee-sdk-spike.md` for the decision record and production gates.
