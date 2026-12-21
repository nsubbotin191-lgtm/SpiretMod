# SpiretMod E2EE rollout contract

## Product scope

- Every direct conversation and group conversation requires E2EE.
- Channels remain public/plaintext publishing surfaces.
- Saved Messages are private and follow the encrypted-chat path.
- Existing rows remain legacy until each authorized client migrates them locally.

## Device and key registry

Migrations `202612220001_spiretmod_e2ee_device_registry_and_message_envelopes.sql`, `202612220002_spiretmod_e2ee_prekey_rpc_invoker_wrapper.sql`, and `202612220003_spiretmod_e2ee_envelope_constraint_null_safety.sql` add:
- `spiret_e2ee_devices`: public per-device identity and signed-prekey material only; private keys are never stored in Supabase.
- `spiret_e2ee_one_time_prekeys`: public single-use prekeys, privately visible to the owner and claimed atomically by peers through a narrowly granted RPC.
- `messages.encryption_version` and `messages.encrypted_payload`: a versioned ciphertext envelope while preserving legacy rows.

RLS limits device bundle reads to the owner and users sharing a non-channel conversation. One-time prekeys are not directly readable by peers. The exposed claim RPC is invoker-only; its narrowly scoped helper in the non-exposed private schema checks shared conversation membership and atomically consumes one available prekey. Device identity keys are immutable; revocation is irreversible.

## Security protocol gate

The current recovery vault stores a long-lived X25519 keypair. That is a recovery mechanism, not a complete messaging protocol. A static `crypto_box` exchange does not provide forward secrecy or post-compromise security and must not be presented as production E2EE.

Before encrypting production messages, select and integrate an audited Signal-compatible implementation with:
- per-device identity keys and authenticated device registration;
- signed prekeys and one-time prekeys (or an equivalent audited session bootstrap);
- Double Ratchet for direct chats;
- an audited group sender-key protocol or per-recipient session encryption with membership-change rekeying;
- explicit device revocation and key-change warnings;
- authenticated key transparency / fingerprint verification.

Do not roll a custom ratchet or use the recovery-vault key directly as a message key.

## Storage contract

The existing `messages.content` column remains for legacy compatibility. Encrypted rows use `encryption_version` and object-valued `encrypted_payload`, with `content = ''`; the database constraint prevents a row from simultaneously claiming to be encrypted while retaining plaintext in `content`. The current message sender does not yet write encrypted rows.

Supabase still sees conversation membership, sender, timestamps, message size, and traffic patterns.

## Legacy-history migration

- Never perform a server-side plaintext-to-ciphertext SQL conversion. The server does not possess users' private keys.
- Each legacy message must be read by an authorized client and encrypted locally for the current conversation participants.
- Preserve original `sender_id` and timestamp as historical metadata, but separately record who performed the migration and when. A migrated record must not imply that the original sender cryptographically signed it.
- In groups, re-encrypt for the current membership and rotate group keys after membership changes. Define an explicit policy for former members and devices before rollout.
- Keep old history readable during staged migration; show progress and retry failures without losing source messages.
- Do not delete plaintext history until all authorized members/devices acknowledge successful migration and a recoverable encrypted backup exists. Deletion requires a separate explicit product decision.

## Rollout sequence

1. Land conversation classification and compatibility tests.
2. Add device-key registry and versioned message envelope schema with strict RLS.
3. Integrate the audited protocol adapter and verify sender/recipient round trips.
4. Switch direct chats, then groups; channels remain plaintext.
5. Encrypt attachments client-side and suppress plaintext notification previews.
6. Add history migration UX, device recovery, revocation, and key-change verification.
7. Run security review and Android WebView/RuStore testing before calling the feature production-ready.

## Protocol candidate evaluation

`docs/adr-002-open-e2ee-sdk-spike.md` records the current evaluation of `@open-e2ee/signal-protocol-sdk@15.2.0`. It is approved only for an isolated development spike, not production adoption. The SDK's browser store has a same-origin JavaScript threat boundary and the package has no independent security audit. Its custom relay contract is broader than the current SpiretMod device/prekey/message schema; do not wire it to Supabase until every required method and authorization invariant is designed and tested.

## Current implementation boundary

`assets/spiret-e2ee-policy.js` classifies conversations and messages. `assets/spiret-e2ee-device-store.js` manages public device/prekey records only. `assets/spiret-e2ee-envelope.js` defines the storage boundary: public channels retain plaintext, private conversations fail closed unless a protocol adapter encrypts the message, and encrypted rows store an empty `content` field plus a validated versioned payload. Its adapter is intentionally not a cryptographic implementation; the production send path is not yet switched over.
