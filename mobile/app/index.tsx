import LoginScreen from './(auth)/login';
import React from 'react';
import { Redirect } from 'expo-router';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { useAuth } from './_layout';
import { Colors } from '../constants/Theme';

export default function Index() {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  if (user) {
    if (user.mustChangePassword) return <Redirect href={'/(auth)/change-password' as any} />;
    if(user.role==='STAFF')return <Redirect href={'/duty' as any}/>;
    const isAdmin = ['ADMIN', 'WARDEN', 'SUPER_ADMIN'].includes(user.role);
    if (isAdmin) {
      return <Redirect href={'/(admin)/dashboard' as any} />;
    }
    return <Redirect href="/(resident)/home" />;
  }

  return <LoginScreen />;
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Colors.background,
  },
});
