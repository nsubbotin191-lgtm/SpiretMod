# SpiretMod E2EE rollout contract

## Product scope

- Every direct conversation and group conversation requires E2EE.
- Channels remain public/plaintext publishing surfaces.
- Saved Messages are a private conversation and follow the encrypted-chat path.
- Existing rows are legacy until a client-side migration has completed. Never relabel plaintext as encrypted.

## Security protocol gate

The current recovery vault stores a long-lived X25519 keypair. That is a recovery mechanism, not a complete messaging protocol. A static `crypto_box` exchange does not provide forward secrecy or post-compromise security and must not be presented as production E2EE.

Before encrypting production messages, select and integrate an audited Signal-compatible implementation with:
- per-device identity keys and authenticated device registration;
- signed prekeys and one-time prekeys (or an equivalent audited session bootstrap);
- Double Ratchet for direct chats;
- an audited group sender-key protocol or per-recipient session encryption with membership-change rekeying;
- explicit device revocation and key-change warnings;
- authenticated key transparency / fingerprint verification.

Do not roll a custom ratchet or use the vault key directly as a message key.

## Storage contract

The existing `messages.content` column is NOT NULL and is currently used by legacy UI paths. Keep it during the compatibility rollout. Add a versioned ciphertext envelope in a separate nullable field; encrypted rows should contain no plaintext in `content` (use a fixed empty/sentinel value only after all readers understand the envelope). Keep legacy rows explicitly distinguishable.

Recommended message envelope metadata:
- protocol and envelope version;
- ciphertext and nonce/header required by the selected protocol;
- sender device identifier;
- recipient/session routing metadata needed by that protocol;
- attachment key material encrypted inside the message envelope, never in Storage metadata.

Supabase still sees conversation membership, sender, timestamps, message size, and traffic patterns.

## Legacy-history migration

- Do not run a server-side plaintext-to-ciphertext SQL conversion. The server does not possess users' private keys.
- Each legacy message must be read by an authorized client and encrypted locally for the current conversation participants.
- Preserve the original `sender_id` and timestamp as historical metadata, but separately record who performed the migration and when. A migrated record must not imply that the original sender cryptographically signed it.
- In groups, re-encrypt for the current membership and rotate group keys after membership changes. Define an explicit policy for former members and devices before rollout.
- Keep old history readable during a staged migration; show migration progress and retry failures without losing source messages.
- Do not delete plaintext history until all authorized members/devices have acknowledged successful migration and a recoverable encrypted backup exists. Deletion requires a separate, explicit product decision.

## Rollout sequence

1. Land classification and compatibility tests (this branch).
2. Add device-key registry and versioned message envelope schema with strict RLS.
3. Integrate the audited protocol adapter and verify sender/recipient round trips.
4. Switch direct chats, then groups; channels remain plaintext.
5. Encrypt attachments client-side and suppress plaintext notification previews.
6. Add history migration UX, device recovery, revocation, and key-change verification.
7. Run security review and Android WebView/RuStore testing before calling the feature production-ready.

## Current implementation boundary

`assets/spiret-e2ee-policy.js` only classifies conversations and message rows. It does not encrypt, decrypt, migrate, or change existing message behavior. That deliberate boundary prevents a partial static-key implementation from being mistaken for secure E2EE.
