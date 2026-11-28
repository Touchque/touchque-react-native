// Demo Shop for React Native: a shop app that is its customers' approver.
// Start the Demo Shop backend (backend/server.mjs), set SHOP_URL in config.ts, then
// `npm run ios` / `npm run android` (see README.md).

import React, { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  NativeModules,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Touchque, TouchqueError, useTouchque } from '@touchque/react-native';
import { PLACEHOLDER_URL, SHOP_URL, TOUCHQUE_URL } from './config';

const NOT_CONFIGURED = SHOP_URL === PLACEHOLDER_URL;

async function shop(
  method: string,
  path: string,
  session: string | null,
  body?: object,
) {
  if (NOT_CONFIGURED)
    throw new Error('Set SHOP_URL in config.ts to your backend first.');
  const response = await fetch(SHOP_URL + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(session ? { authorization: `Bearer ${session}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await response.json().catch(() => ({}));
  if (response.ok) return json;
  // The backend answers { code, error } and passes Touchque's refusals on with Touchque's code.
  if (response.status === 409 && json.code === 'already_enrolled')
    throw new TouchqueError(
      'already_enrolled',
      'Another phone approves for you.',
    );
  if (json.code === 'account_frozen')
    throw new Error(
      'Approvals are frozen for your account: a request was reported as not yours.',
    );
  // Touchque refused the call: the Mobile SDK is not on for the workspace.
  if (typeof json.error === 'string' && json.error.startsWith('feature_'))
    throw new TouchqueError(json.error, json.message ?? json.error);
  throw new Error(
    json.message ?? json.error ?? `The shop answered ${response.status}.`,
  );
}

// Debug builds only: pretend a phone call is going on, to see Vishing Shield on an
// Android emulator. A test hook of the native SDK, not part of @touchque/react-native.
function simulateCall(state: 'active' | null): Promise<unknown> {
  const native = NativeModules.TouchqueNative as {
    call(method: string, args: object): Promise<unknown>;
  };
  return native.call('simulateCall', { state });
}

export default function App() {
  const touchque = useTouchque();
  const [email, setEmail] = useState('ada@example.com');
  const [session, setSession] = useState<string | null>(null);
  const [address, setAddress] = useState('12 Market Street');
  const [status, setStatus] = useState(
    NOT_CONFIGURED ? 'Set SHOP_URL in config.ts to your backend.' : '',
  );

  useEffect(() => {
    (async () => {
      await Touchque.configure({
        ...(TOUCHQUE_URL ? { baseUrl: TOUCHQUE_URL } : {}),
        promptTitle: 'Approve: {title}',
      });
      // The drop-in screens: every request and "Was this you?" shows over the app, in the shop's colors.
      await Touchque.presentApprovals({
        accent: '#FF6A00',
        displayName: 'Demo Shop',
        strings: { approve: 'Approve' },
      });
    })().catch(e => setStatus(e.message));
  }, []);

  const run = (body: () => Promise<void>) => () =>
    body().catch(e =>
      setStatus(
        e instanceof TouchqueError && e.featureRefusal
          ? 'Approving in the app is not available for this shop yet.'
          : e.message,
      ),
    );

  const enable = (replace = false): Promise<void> =>
    shop(
      'POST',
      '/demo/mobile/enroll',
      session,
      replace ? { replace: true } : {},
    )
      .then(r => Touchque.enroll(r.enrollmentToken))
      .then(() => setStatus('Approvals are on for this phone.'))
      .catch(e => {
        if (!(e instanceof TouchqueError && e.code === 'already_enrolled'))
          throw e;
        // replace: true moves the user's approvals here and stops the other phone, so ask first.
        // A real app also checks the user again (a fresh sign-in or a step-up) before it asks
        // its backend for replace; this backend takes it only within 5 minutes of the sign-in.
        Alert.alert(
          'Another phone approves for you',
          'Move approvals to this phone? That phone will stop approving.',
          [
            {
              text: 'Cancel',
              style: 'cancel',
              onPress: () => setStatus('Approvals stay on your other phone.'),
            },
            { text: 'Move here', onPress: run(() => enable(true)) },
          ],
        );
      });

  const changeAddress = async () => {
    const next = `${Math.floor(Math.random() * 90) + 10} Station Road`;
    const { requestId, number } = await shop('POST', '/demo/address', session, {
      address: next,
    });
    // Number matching: the number shows where the change was asked (here, in the shop); the phone asks for it.
    setStatus(
      number
        ? `Waiting for your approval… Number: ${number}`
        : 'Waiting for your approval…',
    );
    for (let i = 0; i < 90; i++) {
      const r = await shop('GET', `/demo/requests/${requestId}`, session);
      if (r.status !== 'PENDING') {
        if (r.status === 'CONFIRMED') setAddress(next);
        setStatus(
          r.status === 'CONFIRMED'
            ? 'Delivery address updated.'
            : `Address not changed (${String(r.status).toLowerCase()}).`,
        );
        return;
      }
      await new Promise<void>(resolve => setTimeout(resolve, 1000));
    }
  };

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.page}>
        <ScrollView contentContainerStyle={styles.body}>
          <Text style={styles.title}>Demo Shop (React Native)</Text>
          {!session ? (
            <View style={styles.card}>
              <TextInput
                testID="email"
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
              />
              <Button
                testID="signIn"
                title="Sign in"
                onPress={run(async () =>
                  setSession(
                    (await shop('POST', '/demo/session', null, { email }))
                      .session,
                  ),
                )}
              />
            </View>
          ) : (
            <View style={styles.card}>
              <Text>Signed in as {email}</Text>
              <Text>Delivery address: {address}</Text>
              {touchque.enrollment ? (
                <>
                  <Button
                    testID="changeAddress"
                    title="Change delivery address"
                    onPress={run(changeAddress)}
                  />
                  <Button
                    testID="offlineCode"
                    title="Show offline code"
                    onPress={run(() =>
                      Touchque.showOfflineCode({ accent: '#FF6A00' }),
                    )}
                  />
                  {__DEV__ && Platform.OS === 'android' && (
                    <Button
                      testID="simulateCall"
                      title={
                        touchque.onCall
                          ? 'End simulated call'
                          : 'Simulate a call'
                      }
                      onPress={run(async () => {
                        await simulateCall(touchque.onCall ? null : 'active');
                        await Touchque.refreshState();
                      })}
                    />
                  )}
                  <Button
                    title="Sign out"
                    onPress={run(async () => {
                      await Touchque.unenroll();
                      setSession(null);
                    })}
                  />
                </>
              ) : (
                <Button
                  testID="enable"
                  title="Approve with this phone"
                  onPress={run(() => enable())}
                />
              )}
            </View>
          )}
          <Text testID="status" style={styles.status}>
            {status}
          </Text>
          <Text style={styles.small}>
            Touchque {touchque.version} · {touchque.connectionState} ·{' '}
            {touchque.enrollment
              ? `device ${touchque.enrollment.deviceId.slice(
                  0,
                  8,
                )}, hardware key ${touchque.enrollment.hardwareKey}`
              : 'not enrolled'}{' '}
            · {touchque.requests.length} waiting
          </Text>
        </ScrollView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#FFF7F0' },
  body: { padding: 20, gap: 16 },
  title: { fontSize: 24, fontWeight: '700', color: '#FF6A00' },
  card: { backgroundColor: 'white', borderRadius: 14, padding: 16, gap: 10 },
  input: { borderWidth: 1, borderColor: '#DDD', borderRadius: 8, padding: 10 },
  status: { fontSize: 15 },
  small: { fontSize: 12, color: '#6B7280' },
});
