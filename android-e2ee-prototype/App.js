import React, { useState } from 'react';
import { SafeAreaView, ScrollView, Text, View, Pressable, ActivityIndicator } from 'react-native';
import { expoStore } from '@open-e2ee/signal-protocol-sdk/local/store/expo';

const styles = {
  screen: { flex: 1, backgroundColor: '#100b18', padding: 22 },
  title: { color: '#f1e7ff', fontSize: 25, fontWeight: '700', marginBottom: 8 },
  subtitle: { color: '#bcaecc', fontSize: 14, lineHeight: 21, marginBottom: 22 },
  panel: { backgroundColor: '#21172d', borderColor: '#49345f', borderWidth: 1, borderRadius: 16, padding: 16, marginBottom: 14 },
  label: { color: '#bda7d2', fontSize: 12, marginBottom: 7, textTransform: 'uppercase' },
  value: { color: '#f4eaff', fontSize: 16, fontWeight: '600' },
  detail: { color: '#bcaecc', fontSize: 13, lineHeight: 20, marginTop: 9 },
  button: { backgroundColor: '#8a4fd0', borderRadius: 13, padding: 15, alignItems: 'center', marginTop: 5 },
  buttonText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  note: { color: '#9e91aa', fontSize: 12, lineHeight: 18, marginTop: 18 }
};

export default function App() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState({ status: 'not-run', protection: '—', message: 'Проверка ещё не запускалась.' });

  async function checkEncryptedStore() {
    if (busy) return;
    setBusy(true);
    setResult({ status: 'running', protection: 'Проверяется…', message: 'Открываем SDK store с encryptionAtRest по умолчанию.' });
    let store;
    try {
      store = await expoStore({ name: 'spiretmod-e2ee-storage-lab.db' });
      const protection = store.protection || 'unknown';
      if (protection !== 'file-cipher') {
        throw new Error('SDK store не подтвердил file-cipher. Работа остановлена.');
      }
      await store.close();
      store = null;

      // A second open after close checks that the native database/vault can be reopened.
      store = await expoStore({ name: 'spiretmod-e2ee-storage-lab.db' });
      const reopenedProtection = store.protection || 'unknown';
      if (reopenedProtection !== 'file-cipher') {
        throw new Error('Повторное открытие не подтвердило file-cipher.');
      }
      await store.close();
      store = null;
      setResult({
        status: 'pass',
        protection: reopenedProtection,
        message: 'SDK store открылся, подтвердил шифрование файла и успешно открылся повторно. Это проверка хранилища, не полный E2EE-тест.'
      });
    } catch (error) {
      if (store) {
        try { await store.close(); } catch (_) {}
      }
      setResult({
        status: 'fail',
        protection: 'Не подтверждено',
        message: String(error?.message || error)
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={{ paddingBottom: 30 }}>
        <Text style={styles.title}>SpiretMod · E2EE Storage Lab</Text>
        <Text style={styles.subtitle}>Изолированный Android-прототип. Он не подключён к аккаунту SpiretMod, Supabase или реальным перепискам.</Text>

        <View style={styles.panel}>
          <Text style={styles.label}>Платформа</Text>
          <Text style={styles.value}>Expo native development build</Text>
          <Text style={styles.detail}>SDK 15.2.0 · expoStore · SQLCipher · SecureStore</Text>
        </View>

        <View style={styles.panel}>
          <Text style={styles.label}>Защита локальной базы</Text>
          <Text style={styles.value}>{result.protection}</Text>
          <Text style={styles.detail}>Ожидаемое подтверждение SDK: file-cipher</Text>
        </View>

        <View style={styles.panel}>
          <Text style={styles.label}>Результат</Text>
          <Text style={styles.value}>{result.status === 'pass' ? 'Проверка пройдена' : result.status === 'fail' ? 'Проверка не пройдена' : result.status === 'running' ? 'Выполняется…' : 'Ожидание'}</Text>
          <Text style={styles.detail}>{result.message}</Text>
        </View>

        <Pressable accessibilityRole="button" disabled={busy} onPress={checkEncryptedStore} style={[styles.button, busy && { opacity: 0.6 }]}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Проверить защищённое хранилище</Text>}
        </Pressable>

        <Text style={styles.note}>Важно: успешный результат подтверждает только открытие SQLCipher-backed SDK store и его повторное открытие. Он не доказывает аппаратную защиту на конкретном устройстве, сохранность сессии после перезапуска процесса, восстановление после переустановки или готовность E2EE к выпуску. Для этого нужны отдельные тесты на физическом Android-устройстве.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}
