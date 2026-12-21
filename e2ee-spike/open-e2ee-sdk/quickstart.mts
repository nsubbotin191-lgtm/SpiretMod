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
  console.log('DECRYPTED MESSAGE RECEIVED');
  console.log(`sender: ${message.senderId}`);
  console.log(`plaintext: ${message.content}`);
  resolveDelivery?.();
});

let timer: ReturnType<typeof setTimeout> | undefined;

try {
  console.log('Alice user ID:', alice.userId);
  console.log('Bob user ID:', bob.userId);

  const sent = await alice.send(bob.userId, 'SpiretMod E2EE protocol spike: real encrypted round trip');
  console.log('Send result (metadata only):', sent);

  bob.startRelaySubscription();

  await Promise.race([
    delivered,
    new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error('No decrypted message arrived within 30 seconds. Check Sandbox setup and relay health.')),
        30_000,
      );
    }),
  ]);

  console.log('PASS: Bob received and decrypted Alice\'s message.');
} catch (error) {
  rejectDelivery?.(error instanceof Error ? error : new Error(String(error)));
  throw error;
} finally {
  if (timer) clearTimeout(timer);
  await Promise.allSettled([bob.stop(), alice.stop()]);
}
