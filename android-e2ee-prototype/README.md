# SpiretMod Android E2EE Storage Lab

Isolated Expo native prototype for validating OpenE2EE SDK 15.2.0 encrypted local storage on Android. It is not connected to the SpiretMod PWA, Supabase, user accounts, or production messages.

## Why this prototype exists

The SDK's documented Expo adapter owns an SDK-specific SQLite database and its migrations. With SQLCipher enabled, the SDK requires file encryption and fails closed if the native SQLite binding does not report a cipher. A small wrapping secret belongs in the platform vault; protocol/session records belong in the encrypted database.

Official SDK documentation:
- https://docs.open-e2ee.dev/start/expo
- https://docs.open-e2ee.dev/build/local-storage
- https://docs.open-e2ee.dev/reference/runtime-support

## Runtime baseline

- Expo SDK 59 / React Native 0.89 / React 19.3.
- OpenE2EE Signal Protocol SDK exactly 15.2.0.
- Node.js 22.13 or newer.
- Native Android development build required. Expo Go is not supported for the SQLCipher store.

The project pins Expo SDK 59, React Native 0.89, React 19.3, OpenE2EE 15.2.0, and the SDK-59-matched `expo-sqlite` / `expo-secure-store` packages. Install the native development client with `npx expo install expo-dev-client`, then run `npx expo install --check`. Commit the generated lockfile only after dependency validation and a native build pass.

## Install and build

From this directory:

```sh
npm install
npx expo install --check
npx expo prebuild --platform android
npx expo run:android
```

A physical Android device or emulator with USB debugging is needed for local installation. Alternatively, configure an EAS development build. Do not use Expo Go: SQLCipher is a native build-time configuration.

## First acceptance check

Launch the app and tap **Проверить защищённое хранилище**. It:
1. Opens the SDK-owned store with default `encryptionAtRest: true`.
2. Requires the SDK's `protection` declaration to equal `file-cipher`.
3. Closes the store.
4. Opens it again and checks the same declaration.
5. Closes the store.

A failed cipher check is a hard failure. The app does not set `encryptionAtRest: false`.

This first check is deliberately narrow. It does not create an identity, use the relay, send messages, or prove persistence across OS process death. It also does not independently prove hardware-backed storage: the exact Android implementation and backup behavior must be verified on a physical device.

## Next acceptance gates

- Kill the app process, relaunch, and verify the same store opens without resetting it.
- Inspect the generated app files and Android backup behavior; no plaintext protocol secrets or message content may appear.
- Verify SecureStore's Android backend and Keystore protection on the minimum supported device/API range.
- Test lock-screen changes, biometric/device credential policy, app data clear, uninstall/reinstall, device migration and key-loss behavior.
- Add an SDK client and test identity/session persistence only after the storage gate passes.
- Then test two physical Android devices and the production relay contract.

## Safety constraints

- No production credentials or relay URL in this prototype.
- No production messages, Supabase access, or legacy-history migration.
- Never switch off at-rest encryption to make a build pass.
- Never silently reset a store after a key-loss error; surface the failure and preserve evidence.
- Do not merge this prototype into the PWA or advertise production E2EE based on this storage smoke test.
