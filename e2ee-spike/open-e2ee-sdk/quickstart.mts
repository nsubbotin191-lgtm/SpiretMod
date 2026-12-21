import {
  createHostedSignalProtocolClient,
  hostedSignalProtocolRelaySandboxIdentity,
} from '@open-e2ee/signal-protocol-sdk';
import { inMemoryStore } from '@open-e2ee/signal-protocol-sdk/local/store/memory';

const variables = [
  'NEXT_PUBLIC_OPEN_E2EE_SIGNAL_RELAY_URL',
  'EXPO_PUBLIC_OPEN_E2EE_SIGNAL_RELAY_URL',
  'VITE_OPEN_E2EE_SIGNAL_RELAY_URL',
  'OPEN_E2EE_SIGNAL_RELAY_URL',
];

const variable = variables.find((name) => process.env[name]);
if (!variable) {
  throw new Error(
    `Missing Sandbox relay URL. Configure one of: ${variables.join(', ')} in .env.local.`,
  );
}

const relayUrl = process.env[variable];
if (!relayUrl) {
  throw new Error(`Environment variable ${variable} is empty.`);
}

const expectedPlaintext = 'SpiretMod E2EE protocol spike: real encrypted round trip';

// Each identity has a completely separate local protocol store.
// inMemoryStore is intentionally test-only: all identity/session/ratchet
// state is lost when this process exits.
const aliceStorage = inMemoryStore();
const alice = await createHostedSignalProtocolClient({
  adapters: { storage: aliceStorage },
  hosted: {
    relayUrl,
    getIdentityAssertion: hostedSignalProtocolRelaySandboxIdentity(aliceStorage),
  },
});

const bobStorage = inMemoryStore();
const bob = await createHostedSignalProtocolClient({
  adapters: { storage: bobStorage },
  hosted: {
    relayUrl,
    getIdentityAssertion: hostedSignalProtocolRelaySandboxIdentity(bobStorage),
  },
});

let resolveDelivery: (() => void) | undefined;
let rejectDelivery: ((error: Error) => void) | undefined;
const delivered = new Promise<void>((resolve, reject) => {
  resolveDelivery = resolve;
  rejectDelivery = reject;
});

bob.registerHook('onMessageDecrypted', async (message) => {
  if (message.senderId !== alice.userId) {
    rejectDelivery?.(new Error(`Unexpected sender: ${message.senderId}`));
    return;
  }
  if (message.content !== expectedPlaintext) {
    rejectDelivery?.(new Error('Decrypted plaintext does not match the test message.'));
    return;
  }

  console.log('DECRYPTED MESSAGE RECEIVED');
  console.log(`sender: ${message.senderId}`);
  console.log(`plaintext: ${message.content}`);
  resolveDelivery?.();
});

let timer: ReturnType<typeof setTimeout> | undefined;

try {
  console.log('Alice user ID:', alice.userId);
  console.log('Bob user ID:', bob.userId);

  // Subscribe before sending so the test cannot miss the incoming event.
  bob.startRelaySubscription();

  const exchange = (async () => {
    const sent = await alice.send(bob.userId, expectedPlaintext);
    // SDK SendResult contains delivery metadata, not message plaintext.
    console.log('Send result (metadata only):', sent);
    await delivered;
  })();

  await Promise.race([
    exchange,
    new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error('Encrypted round trip timed out after 30 seconds. Run oe doctor --env sandbox and inspect the Sandbox project.')),
        30_000,
      );
    }),
  ]);

  console.log('PASS: Bob received the expected plaintext from Alice after protocol decryption.');
} finally {
  if (timer) clearTimeout(timer);
  await Promise.allSettled([bob.stop(), alice.stop()]);
}
