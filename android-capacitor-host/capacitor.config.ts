import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Gate A prototype only.
 *
 * Capacitor's remote server URL is used here solely to compare WebView behavior
 * against the existing URL-wrapper app. Do not ship this configuration:
 * production should package trusted local web assets or use a separately
 * reviewed origin-locked loading design before exposing any native bridge.
 */
const config: CapacitorConfig = {
  appId: 'com.htmlapp.spiretmod.qysp',
  appName: 'SpiretMod',
  webDir: 'www',
  server: {
    url: 'https://nsubbotin191-lgtm.github.io/SpiretMod/',
    cleartext: false,
    allowNavigation: ['nsubbotin191-lgtm.github.io']
  },
  android: {
    allowMixedContent: false,
    webContentsDebuggingEnabled: false
  }
};

export default config;
