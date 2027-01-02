import {useDisplay} from './Experience';
import React, { useState } from 'react';
import {
  Alert,
  Text,
  View,
  TextInput,
  ScrollView,
  Pressable,
  ActivityIndicator,
  RefreshControl,
  StyleSheet,
  Modal,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { api } from '../services/api';
import { AppHeader } from './AppHeader';
import { Colors } from '../constants/Theme';

export function useList(path: string, enabled = true) {
  return useQuery({
    queryKey: ['office', path],
    queryFn: async () => (await api.get('/admin/' + path)).data,
    enabled,
    retry: false,
  });
}
export function useSave(close: () => void) {
  const cache = useQueryClient();
  const m = useMutation({
    mutationFn: async ({ path, body, put }: { path: string; body: any; put: boolean }) =>
      (await (put ? api.put : api.post)('/admin/' + path, body)).data,
    onSuccess: (data) => {
      close();
      void cache.invalidateQueries();
      if (data?.temporaryPassword)
        Alert.alert(
          'Temporary password',
          data.temporaryPassword +
            '\n\nShare privately after checking identity. It expires in 24 hours and is shown only once.',
          [{ text: 'Done' }],
          { cancelable: false },
        );
      else Alert.alert('Changes saved');
    },
    onError: (e: Error) => Alert.alert('Could not save', e.message),
  });
  return {
    busy: m.isPending,
    save: (path: string, body: any, put = true) => {
      if (!m.isPending) m.mutate({ path, body, put });
    },
  };
}
export const confirm = (title: string, body: string, act: () => void) =>
  Alert.alert(title, body, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Confirm', onPress: act, style: 'destructive' },
  ]);
export type Kids = { children?: React.ReactNode };
export function Page({ title, queries, children }: Kids & { title: string; queries: any[] }) {
  const error = queries.find((q) => q.error)?.error;
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: useDisplay().dark?'#191529':'#f6f5fb' }}>
      <AppHeader subtitle={title} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={s.page}
        refreshControl={
          <RefreshControl
            refreshing={queries.some((q) => q.isRefetching)}
            onRefresh={() => queries.forEach((q) => q.refetch())}
          />
        }
      >
        {queries.some((q) => q.isLoading) ? (
          <View accessibilityLabel="Loading" style={{gap:14}}>{[1,2,3].map(i=><View key={i} style={{height:92,borderRadius:18,backgroundColor:"#e3dcf4"}}/>)}<ActivityIndicator color={Colors.primary}/></View>
        ) : error ? (
          <Box>
            <Heading>Could not load {title}</Heading>
            <Note>{error.message}</Note>
            <Button label="Retry" onPress={() => queries.forEach((q) => q.refetch())} />
          </Box>
        ) : (
          children
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
export function Box({ children }: Kids) {
  return <View style={[s.card,useDisplay().dark&&{backgroundColor:'#2a2340',borderColor:'#453963'}]}>{children}</View>;
}
export function Row({ children }: Kids) {
  return <View style={s.row}>{children}</View>;
}
export function Heading({ children }: Kids) {
  return <Text style={[s.heading,useDisplay().dark&&{color:'#f4eeff'}]}>{children}</Text>;
}
export function Note({ children }: Kids) {
  return <Text style={[s.note,useDisplay().dark&&{color:'#f4eeff'}]}>{children}</Text>;
}
export function Button({
  label,
  onPress,
  active = false,
  danger = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  active?: boolean;
  danger?: boolean;
  disabled?: boolean;
}) {
  const {t}=useDisplay();return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled, selected: active }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.btn,
        active && { backgroundColor: Colors.primary },
        danger && { backgroundColor: '#fff1f2' },
        (disabled || pressed) && { opacity: 0.45 },
      ]}
    >
      <Text
        style={{
          color: danger ? '#ac193b' : active ? '#fff' : '#5622aa',
          fontWeight: '700',
          textAlign: 'center',
        }}
      >
        {t(label)}
      </Text>
    </Pressable>
  );
}
export function Sheet({
  title,
  close,
  children,
  busy,
}: Kids & { title: string; close: () => void; busy: boolean }) {
  return (
    <Modal animationType="slide" onRequestClose={() => !busy && close()}>
      <SafeAreaView style={{ flex: 1, backgroundColor: useDisplay().dark?'#191529':'#faf9fd' }}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={s.bar}>
            <Heading>{title}</Heading>
            <Button disabled={busy} label="Close" onPress={close} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.page}>
            <View pointerEvents={busy ? 'none' : 'auto'} style={{ gap: 14 }}>
              {children}
            </View>
            {busy && <ActivityIndicator />}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}
export function Field({
  label,
  value,
  change,
  numeric = false,
  long = false,
}: {
  label: string;
  value: any;
  change: (v: string) => void;
  numeric?: boolean;
  long?: boolean;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={[s.label,useDisplay().dark&&{color:'#f4eeff'}]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={String(value ?? '')}
        multiline={long}
        autoCapitalize="none"
        keyboardType={numeric ? 'number-pad' : 'default'}
        onChangeText={change}
        style={[s.input, long && { minHeight: 85, textAlignVertical: 'top' }]}
      />
    </View>
  );
}
export function useForm() {
  const [d, set] = useState<any>({});
  const patch = (p: any) => set((v: any) => ({ ...v, ...p }));
  const field = (key: string, label: string, mode?: 'number' | 'long') => (
    <Field
      key={key}
      label={label}
      value={d[key]}
      numeric={mode === 'number'}
      long={mode === 'long'}
      change={(v) => patch({ [key]: v })}
    />
  );
  const values = (...numbers: string[]) => ({
    ...d,
    ...Object.fromEntries(numbers.map((k) => [k, String(d[k] ?? '').trim() ? Number(d[k]) : null])),
  });
  return { d, set, patch, field, values };
}
export function Reset({
  name,
  path,
  save,
}: {
  name: string;
  path: string;
  save: (p: string, b: any) => void;
}) {
  return (
    <Button
      label="Reset password"
      danger
      onPress={() =>
        confirm(
          'Identity checked?',
          'Confirm you verified ' + name + ' in person. This will sign them out on all devices.',
          () => save(path + '/recover', { verified: true }),
        )
      }
    />
  );
}
const s = StyleSheet.create({
  page: { padding: 18, gap: 14, paddingBottom: 60 },
  bar: {
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderColor: '#e9e4f5',
  },
  card: {
    padding: 17,
    gap: 11,
    borderRadius: 18,
    backgroundColor: 'white',
    borderWidth: 1,
    borderColor: '#e8e4f2',
  },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' },
  heading: { fontSize: 18, color: '#24183d', fontWeight: '800', flexShrink: 1 },
  note: { fontSize: 14, lineHeight: 21, color: '#615b72' },
  label: { fontSize: 14, fontWeight: '600', color: '#372b50' },
  btn: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: 13,
    backgroundColor: '#efe9fc',
  },
  input: {
    fontSize: 16,
    paddingHorizontal: 13,
    paddingVertical: 11,
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 12,
    borderColor: '#ccc6df',
    backgroundColor: '#fff',
    color: '#251937',
  },
});
