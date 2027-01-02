import React, { useState, useEffect, useContext, createContext } from 'react';
import { Alert, AppState, Linking, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import * as Secure from 'expo-secure-store';
import * as Local from 'expo-local-authentication';

import Constants from 'expo-constants';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../services/api';
const words: Record<string, string> = {
  Dashboard: 'డ్యాష్‌బోర్డ్',
  Residents: 'నివాసితులు',
  'Floors & Rooms': 'గదులు',
  Complaints: 'ఫిర్యాదులు',
  Operations: 'నిర్వహణ',
  Home: 'హోమ్',
  'My Stay': 'నా గది',
  Services: 'సేవలు',
  Notices: 'ప్రకటనలు',
  Profile: 'ప్రొఫైల్',
  Inbox: 'సందేశాలు',
  Done: 'ముగించు',
  'Night mode': 'చీకటి మోడ్',
  'App lock': 'యాప్ లాక్',
  'Save offline': 'ఆఫ్‌లైన్‌లో దాచు',
  'Clear offline copy': 'కాపీ తొలగించు',
  'Enable push': 'నోటిఫికేషన్లు పొందు',
  'Stop push': 'నోటిఫికేషన్లు ఆపు',
  'No updates yet': 'కొత్త సందేశాలు లేవు',
  Unlock: 'తెరువు',
  'Sign out': 'లాగ్ అవుట్',
  'Hostel emergency contacts': 'అత్యవసర పరిచయాలు',
  'Mark read': 'చదివాను',
  Retry: 'మళ్ళీ ప్రయత్నించు',
  Save: 'దాచు',
  Cancel: 'రద్దు',
  Close: 'మూసివేయి',
  Staff: 'సిబ్బంది',
};
const identity = (s: string) => s;
const Context = createContext({ open: () => {}, count: 0, dark: false, t: identity });
export const useDisplay = () => useContext(Context);
const Push: typeof import('expo-notifications') | null = Constants.expoConfig?.extra?.pushConfigured
  ? require('expo-notifications') : null;
Push?.setNotificationHandler({
  handleNotification: async () => ({ shouldShowAlert: true, shouldPlaySound: false, shouldSetBadge: false }),
});
async function register() {
  const projectId = Constants.expoConfig?.extra?.eas?.projectId;
  if (!projectId || !Push)
    throw Error('Push needs a linked Expo project and Firebase build. Your inbox still works.');
  await Push.setNotificationChannelAsync('hostel', {
    name: 'Hostel',
    importance: Push.AndroidImportance.HIGH,
  });
  if (!(await Push.requestPermissionsAsync()).granted)
    throw Error('Allow notifications in Android settings first.');
  await api.post('/auth/push-token', { pushToken: (await Push.getExpoPushTokenAsync({ projectId })).data });
}
export const clearOffline = () => Secure.deleteItemAsync('desk');
export function Desk() {
  const [copy, set] = useState<any>();
  useEffect(() => {
    Secure.getItemAsync('desk')
      .then((x) => x && set(JSON.parse(x)))
      .catch(() => {});
  }, []);
  if (!copy) return null;
  return (
    <View style={{ padding: 16, backgroundColor: '#eee8ff', borderRadius: 18, gap: 8 }}>
      <Text style={{ color: '#392365' }}>Offline copy · {copy.when}</Text>
      {copy.phones.map(([label, n]: string[]) => (
        <Pressable
          key={label}
          accessibilityRole="button"
          style={{ paddingVertical: 12 }}
          onPress={() => Linking.openURL('tel:' + n).catch(() => Alert.alert('Dial manually', n))}
        >
          <Text style={{ fontWeight: '700', color: '#5524ad' }}>
            {label} · {n}
          </Text>
        </Pressable>
      ))}
      {copy.menu ? <Text style={{ color: '#392365' }}>{copy.menu}</Text> : null}
      <Pressable onPress={() => void clearOffline().then(() => set(null))}>
        <Text style={{ paddingVertical: 12 }}>Remove copy</Text>
      </Pressable>
    </View>
  );
}
export function Experience({
  user,
  signOut,
  children,
}: {
  user: any;
  signOut: () => Promise<void>;
  children: React.ReactNode;
}) {
  const id = user && !user.mustChangePassword ? user.id : null;
  const [show, visible] = useState(false),
    [dark, night] = useState(false),
    [te, language] = useState(false),
    [locked, lock] = useState(true),
    [protect, enable] = useState(false),
    [welcome, intro] = useState(false),
    [busy, wait] = useState(false);
  const cache = useQueryClient();
  const t = (s: string) => (te ? words[s] || s : s);
  const unlock = async () => {
    if (
      !(await Local.authenticateAsync({ promptMessage: 'Unlock Smart Hostel', disableDeviceFallback: true }))
        .success
    )
      throw Error('Authentication cancelled.');
    lock(false);
  };
  const [loadedFor, loaded] = useState<string | null>(null);
  React.useLayoutEffect(() => {
    loaded(null);
    lock(true);
    night(false);
    language(false);
    enable(false);
    intro(false);
    visible(false);
    if (!id) return;
    let live = true;
    Secure.getItemAsync('prefs.' + id)
      .then((value) => {
        if (!live) return;
        const p = JSON.parse(value || '{}');
        night(!!p.dark);
        language(!!p.te);
        enable(!!p.protect);
        lock(!!p.protect);
        intro(!value);
        loaded(id);
      })
       .catch(() => {
        if (live) {
          loaded(id);
          Alert.alert('Could not load device settings', 'Unlock or sign out to continue.');
        }
      });
    return () => {
      live = false;
    };
  }, [id]);
  useEffect(() => {
    if (!id) return;
    const a = AppState.addEventListener('change', (s) => {
      if (s === 'background' && protect) lock(true);
    });
    const b = Push?.addNotificationReceivedListener(() => void cache.invalidateQueries());
    const c = Push?.addNotificationResponseReceivedListener(() => {
      visible(true);
      void cache.invalidateQueries();
    });
    return () => {
      a.remove();
      b?.remove();
      c?.remove();
    };
  }, [id, protect]);
  const inbox = useQuery({
    queryKey: ['inbox', id, user?.hostel],
    queryFn: async () => (await api.get('/notifications')).data,
    enabled: !!id && loadedFor === id && !locked,
    refetchInterval: 30000,
  });
  const items: any[] = Array.isArray(inbox.data) ? inbox.data : [];
  function run(fn: () => Promise<any>) {
    if (busy) return;
    wait(true);
    fn()
      .catch((e) => Alert.alert('Smart Hostel', e.message))
      .finally(() => wait(false));
  }
  async function save(d = dark, l = te, p = protect) {
    await Secure.setItemAsync('prefs.' + id, JSON.stringify({ dark: d, te: l, protect: p }));
    night(d);
    language(l);
    enable(p);
    intro(false);
  }
  async function copy() {
    const s = user.settings;
    const phones = [
      ['Warden', s?.phoneWarden],
      ['Security', s?.phoneSecurity],
    ]
      .map(([k, v]) => [k, String(v || '').replace(/[ -]/g, '')])
      .filter(([, v]) => /^\+?\d{3,15}$/.test(v));
    const data = cache.getQueryData<any>(['mess-weekly']);
    const menu = data
      ? Object.keys(data)
          .map(
            (day) =>
              day + ' · ' + data[day].map((m: any) => m.mealType + ' ' + m.items.join(', ')).join(' / '),
          )
          .join('\n')
          .slice(0, 1300)
      : '';
    if (!phones.length && !menu)
      throw Error('No desk numbers configured. Open your dining menu first to cache meals.');
    await Secure.setItemAsync('desk', JSON.stringify({ phones, menu, when: new Date().toLocaleString() }));
    Alert.alert(
      'Offline copy saved',
      'Available on the sign-in and lock screens. Refresh manually after changes.',
    );
  }
  const ink = dark ? '#f7f4ff' : '#24183d',
    bg = dark ? '#191529' : '#f6f4ff';
  function action(title: string, fn: () => Promise<any>, active = false) {
    return (
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={() => run(fn)}
        style={{
          backgroundColor: active ? '#6631c6' : dark ? '#392e54' : '#e6defe',
          padding: 14,
          borderRadius: 14,
        }}
      >
        <Text style={{ color: active ? 'white' : ink, fontWeight: '700' }}>{t(title)}</Text>
      </Pressable>
    );
  }
  function close() {
    if (!locked)
      run(async () => {
        await save();
        visible(false);
      });
  }
  return (
    <Context.Provider
      value={{ open: () => visible(true), count: items.filter((x) => !x.isRead).length, dark, t }}
    >
      {children}
      {id && (loadedFor !== id || locked || show) && <Modal visible onRequestClose={close} animationType="none">
        <ScrollView
          style={{ backgroundColor: bg }}
          contentContainerStyle={{ padding: 24, paddingTop: 52, gap: 14 }}
        >
          <Text style={{ color: ink, fontSize: 26, fontWeight: '800' }}>
            {locked ? 'Smart Hostel' : t('Inbox')}
          </Text>
          {loadedFor !== id ? <Text style={{ color: ink }}>Loading device settings…</Text> : locked ? (
            <>
              {action('Unlock', unlock, true)}
              {action('Sign out', signOut)}
              <Desk />
            </>
          ) : (
            <>
              {welcome && (
                <Text style={{ color: ink, lineHeight: 22 }}>
                  {te
                    ? 'స్వాగతం! సందేశాలు, సెట్టింగ్‌ల కోసం గంటను నొక్కండి. సిబ్బంది స్పందించేవరకు వేచి ఉండకండి. అవసరమైతే నేరుగా కాల్ చేయండి.'
                    : 'Welcome to Smart Hostel. Tap the bell for updates and settings. ' +
                      (user.role === 'RESIDENT'
                        ? 'Use Services for meals, repairs and welfare requests. For urgent help call directly.'
                        : user.role === 'STAFF'
                          ? 'Check your duty list for assigned work.'
                          : 'Use Operations to manage your hostel and team.')}
                </Text>
              )}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {action(
                  'Done',
                  async () => {
                    await save();
                    visible(false);
                  },
                  true,
                )}
                {action(te ? 'English' : 'తెలుగు', () => save(dark, !te))}
                {action('Night mode', () => save(!dark), dark)}
                {action(
                  'App lock',
                  async () => {
                    if (!(await Local.isEnrolledAsync()))
                      throw Error('Enroll a biometric on this device first.');
                    await unlock();
                    await save(dark, te, !protect);
                  },
                  protect,
                )}
                {process.env.EXPO_PUBLIC_INSTALL_ORIGIN &&
                  action('Check for updates', async () => {
                    const origin = process.env.EXPO_PUBLIC_INSTALL_ORIGIN;
                    if (!origin || !/^https:\/\/[a-z0-9.-]+$/i.test(origin))
                      throw Error('Invalid update site');
                    const res = await fetch(origin + '/release.json');
                    if (!res.ok) throw Error('Release information unavailable');
                    const info = await res.json();
                    if (!Number.isSafeInteger(info.versionCode) || !Constants.nativeBuildVersion)
                      throw Error('Unable to verify version');
                    if (info.versionCode > Number(Constants.nativeBuildVersion))
                      await Linking.openURL(origin);
                    else Alert.alert('Up to date');
                  })}
                {action('Enable push', async () => {
                  await register();
                  Alert.alert('Device registered', 'Delivery needs an active push service.');
                })}
                {action('Stop push', async () => {
                  await api.post('/auth/push-token', { pushToken: null });
                  Alert.alert('Push disabled');
                })}
                {action('Save offline', async () =>
                  Alert.alert(
                    'Visible before unlock',
                    'Save desk numbers and any loaded weekly menu on this phone? Anyone with the device can see them.',
                    [{ text: 'Cancel' }, { text: 'Save', onPress: () => run(copy) }],
                  ),
                )}
                {action('Clear offline copy', async () => {
                  await clearOffline();
                  Alert.alert('Offline copy cleared');
                })}
              </View>
              {inbox.error ? (
                action('Retry', () => inbox.refetch())
              ) : !items.length ? (
                <Text style={{ color: ink }}>{inbox.isLoading ? '…' : t('No updates yet')}</Text>
              ) : null}
              {items.map((n) => (
                <View
                  key={n._id}
                  style={{
                    backgroundColor: dark ? '#2b2541' : 'white',
                    borderRadius: 18,
                    padding: 16,
                    gap: 8,
                  }}
                >
                  <Text style={{ fontWeight: '800', color: ink }}>{n.title}</Text>
                  <Text style={{ color: ink }}>{n.message}</Text>
                  <Text style={{ color: ink }}>{new Date(n.createdAt).toLocaleString()}</Text>
                  {!n.isRead &&
                    action('Mark read', async () => {
                      await api.post('/notifications/' + n._id + '/read');
                      await inbox.refetch();
                    })}
                </View>
              ))}
            </>
          )}
        </ScrollView>
      </Modal>}
    </Context.Provider>
  );
}
