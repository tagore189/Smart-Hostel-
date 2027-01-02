import LoginScreen from './(auth)/login';
import React from 'react';
import { useRouter } from 'expo-router';
import { View, Text, Button, ActivityIndicator, StyleSheet } from 'react-native';
import { useAuth } from './_layout';
import { Colors } from '../constants/Theme';

export default function Index() {
  const { user, isLoading } = useAuth();

  const router = useRouter();
  if (!isLoading && !user) return <LoginScreen />;
  const destination = user?.mustChangePassword ? '/(auth)/change-password'
    : user?.role === 'STAFF' ? '/duty'
    : user?.role === 'RESIDENT' ? '/(resident)/home' : '/(admin)/dashboard';
  return (
    <View style={styles.center}>
      <ActivityIndicator size="large" color={Colors.primary} />
      <Text style={{ marginVertical: 16 }}>Opening {user?.settings?.hostelName || 'Smart Hostel'}…</Text>
      {user && <Button title="Continue" onPress={() => router.replace(destination as any)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Colors.background,
  },
});
