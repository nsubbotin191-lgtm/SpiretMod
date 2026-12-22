# SpiretMod Android host — Gate A prototype

This is an isolated native-host experiment for the existing SpiretMod web UI.

## What it does

- Uses Capacitor Android 8.6.2.
- Keeps the existing application ID `com.htmlapp.spiretmod.qysp` for identity analysis only.
- Loads the current public SpiretMod HTTPS site in a WebView so the existing UI can be compared with the URL-wrapper APK.
- Adds no chat changes, no Supabase changes, no native plugins, no Keystore operations, no SQLCipher, and no E2EE protocol.

## Critical safety limits

**This is not a production-ready configuration. Do not publish or install the debug APK over the existing app.**

The remote `server.url` is used only for Gate A behavior evaluation. Capacitor's remote server mode is not the final production architecture: remotely served JavaScript must not receive a native bridge with privileged capabilities. Before any production native bridge is added, move to trusted packaged assets or implement and review a strict origin-isolated architecture.

The CI artifact is debug-signed. Its signing certificate will not match the currently installed APK's certificate, so Android will reject it as an in-place update. Do not uninstall the current app to test this prototype. First establish a safe signing-continuity path using the original keystore locally; never upload the keystore or its password to GitHub or chat.

The existing URL-wrapper APK remains untouched. This prototype does not replace it.

## Build locally

Requires Node.js 22+, Android Studio, and Android SDK (Capacitor 8 requirements).

```sh
npm ci
npx cap add android
npx cap sync android
cd android
./gradlew assembleDebug
```

Debug APK output: `android/app/build/outputs/apk/debug/app-debug.apk`.

## Gate A acceptance checklist

- [ ] App launches and loads the same SpiretMod account UI.
- [ ] Login/logout and session persistence work.
- [ ] Chat list, direct chats, groups, and public channels render.
- [ ] Camera, microphone, file upload/download, notifications, and back navigation are checked.
- [ ] Keyboard, viewport, safe areas, and orientation are checked.
- [ ] Service-worker/cache/update behavior is documented.
- [ ] No regression or data loss is observed.
- [ ] Existing app signing continuity is confirmed locally before any update is attempted.

Passing Gate A does not enable E2EE. Gates B–E remain separate.
