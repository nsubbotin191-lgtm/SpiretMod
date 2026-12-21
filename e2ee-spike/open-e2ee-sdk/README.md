# SpiretMod — isolated OpenE2EE protocol spike

This directory is a **standalone evaluation project**. It is not imported by the SpiretMod PWA, does not alter the production send/load path, and must not be deployed as part of the application.

## Goal

Run a real encrypted message exchange between two independent test identities using the exact-pinned SDK version `15.2.0` and the provider's Sandbox relay:

1. Alice and Bob each create their own in-memory protocol store.
2. Both clients register independently with the Sandbox relay.
3. Bob registers the decryption hook and starts the relay subscription.
4. Alice sends a message to Bob.
5. The test verifies that Bob receives the exact expected plaintext from Alice after SDK decryption.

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
```

Approve the login in the browser. During login, choose **Create a project** to create a fresh Relay project and Sandbox environment. If you choose **Skip**, run `oe new` afterward. If you already created the project in the OpenE2EE Console, run `oe link YOUR_PROJECT_SLUG` instead. Do not run `oe new` again if `oe auth login` already created or linked the project.

Then install any CLI type dependency added by project setup:

```sh
npm install
```

The CLI writes the Sandbox connection URL to `.env.local`. This file is ignored by Git. Never commit credentials or local environment files. The relay URL itself is public configuration, not a credential.

If the CLI did not create `.env.local`, copy `.env.example` to `.env.local` and set `OPEN_E2EE_SIGNAL_RELAY_URL` to the Sandbox URL.

## Run the exchange from GitHub Actions (phone-friendly)

You can run the real Sandbox test without installing Node.js on your phone:

1. In the GitHub repository, open **Settings → Secrets and variables → Actions**.
2. Select **New repository secret**.
3. Set the name to `OPEN_E2EE_SIGNAL_RELAY_URL` and paste the Sandbox Relay URL from your OpenE2EE project. Do not paste it into an issue, pull request, or chat.
4. Open **Actions → E2EE live Sandbox round trip → Run workflow** and start it on this branch.

The workflow installs the exact SDK version pinned in `package.json`, creates two fresh temporary test identities, and checks that Bob decrypts Alice's message. The URL is supplied to the runner as a GitHub Actions secret and is not printed in logs. No production SpiretMod messages or Supabase data are touched.

If the workflow reports that the secret is missing, add it under the exact name above and rerun the workflow. A successful result validates only the isolated 1:1 Sandbox round trip; it does not mean E2EE is integrated into the production app.

## Run the exchange

```sh
npm run check
npm run test:roundtrip
```

The script loads `.env.local` through Node's `--env-file` option. It creates separate ephemeral stores for Alice and Bob, starts Bob's subscription before Alice sends, and fails unless Bob decrypts the exact test message from Alice within 30 seconds.

Expected success output includes:

```text
DECRYPTED MESSAGE RECEIVED
sender: <Alice Sandbox account ID>
plaintext: SpiretMod E2EE protocol spike: real encrypted round trip
PASS: Bob received the expected plaintext from Alice after protocol decryption.
```

After a successful run, verify the recorded Sandbox acknowledgment:

```sh
oe doctor --env sandbox
```

## Important limitations

- `inMemoryStore()` is deliberately used only for this disposable test. Identity keys, sessions, prekeys and ratchet state disappear when the process exits. Each run creates fresh Sandbox identities.
- This test does **not** implement or validate SpiretMod's Supabase relay adapter.
- This test does **not** migrate existing messages or modify production data.
- This test does **not** integrate the SDK into `index.html` or the production PWA.
- A successful round trip proves only this narrow 1:1 protocol path. It does not prove group messaging, multi-device lifecycle, identity verification, recovery, attachment encryption, offline delivery, or production readiness.
- The SDK is not wire-compatible with Signal Messenger/libsignal. Its independent security audit status and documented limitations remain part of the adoption decision.
- Do not use Sandbox identities, the in-memory store, or Sandbox relay endpoints in a released application.

## Follow-up acceptance tests

Once the first live round trip passes, extend the isolated test suite to cover:

1. Duplicate delivery is idempotent.
2. Out-of-order delivery is handled correctly.
3. Prekey exhaustion and replenishment.
4. Identity changes and safety-number verification.
5. Corrupted local session state and recovery behavior.
6. Offline delivery, retry, and process restart.
7. Multi-device fan-out and device revocation.
8. Group membership removal and key rotation.
9. Encrypted attachment upload and download.

Only after these tests should we design and implement a complete SpiretMod relay adapter and native Android key custody for RuStore.

See the parent repository's `docs/adr-002-open-e2ee-sdk-spike.md` for the decision record and production gates.
