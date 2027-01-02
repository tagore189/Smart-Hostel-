import {Experience,clearOffline} from '../components/Experience';
import React, { useEffect, useState, createContext, useContext } from 'react';
import { Stack, useRootNavigationState, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { View, Text, ActivityIndicator, StyleSheet, Alert, AppState } from 'react-native';
import { getToken, saveToken, clearAuthStorage } from '../services/storage';
import { api, selectHostel, listenForExpiry } from '../services/api';
import { Colors } from '../constants/Theme';

// ─── Auth Context ─────────────────────────────────────────────────────────
interface AuthContextType {
  user: any | null;
  resident: any | null;
  token: string | null;
  isLoading: boolean;
  signIn: (identifier: string, password: string) => Promise<void>;
  registerOwner: (details: Record<string,string>) => Promise<void>;
  devSignIn: (role?: string) => Promise<void>;
  signOut: () => Promise<void>;
  switchHostel: (id: string | null) => Promise<void>;
  refreshUser: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
}

export const AuthContext = createContext<AuthContextType>({
  user: null,
  resident: null,
  token: null,
  isLoading: true,
  signIn: async () => {},
  registerOwner: async () => {},
  devSignIn: async () => {},
  signOut: async () => {},
  switchHostel: async () => {},
  refreshUser: async () => {},
  changePassword: async () => {},
});

export const useAuth = () => useContext(AuthContext);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 2, staleTime: 30_000 },
  },
});

// ─── Root Layout ──────────────────────────────────────────────────────────
export default function RootLayout() {
  const [user, setUser] = useState<any | null>(null);
  const [resident, setResident] = useState<any | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();
  const ready = !!useRootNavigationState()?.key;
  const segments: readonly string[] = useSegments();

  // Restore and validate the secure session with the backend before routing.
  useEffect(() => {
    (async () => {
      try {
        const storedToken = await getToken();
        if (!storedToken) return;

        setToken(storedToken);
        const response = await api.get<any>('/auth/me');
        if (!response?.success || !response.user) {
          throw new Error('Session is no longer valid');
        }
        setUser(response.user);
        setResident(response.resident || null);
      } catch (e) {
        if ((e as any)?.statusCode === 401) await clearAuthStorage();
        setToken(null);
        setUser(null);
        setResident(null);
      } finally {
        setIsLoading(false);
      }
    })();
  }, []);

  // Protect routes with role-based routing
  useEffect(() => {
    if (isLoading || !ready || segments.length === 0) return;

    const inAuthGroup = segments[0] === '(auth)';
    const inAdminGroup = (segments[0] as string) === '(admin)';
    const inResidentGroup = (segments[0] as string) === '(resident)';

    if (!user) {
      if (!inAuthGroup) {
        router.replace('/(auth)/login');
      }
      return;
    }

    if (user.mustChangePassword) {
      if ((segments[0] as string) !== '(auth)' || (segments[1] as string) !== 'change-password') {
        router.replace('/(auth)/change-password' as any);
      }
      return;
    }

    if(user.role==='STAFF'){
      if(segments[0]!=='duty')router.replace('/duty' as any);
      return;
    }
    if(segments[0]==='duty'){router.replace('/' as any);return;}
    const isAdminRole = ['ADMIN', 'WARDEN', 'SUPER_ADMIN'].includes(user.role);

    // If authenticated user lands in (auth) group, redirect based on role
    if (inAuthGroup) {
      if (isAdminRole) {
        router.replace('/(admin)/dashboard' as any);
      } else {
        router.replace('/(resident)/home');
      }
      return;
    }

    if (
      inAdminGroup &&
      isAdminRole &&
      user.grants &&
      segments[1] &&
      !['dashboard', 'more'].includes(segments[1]) &&
      !user.grants.includes(segments[1])
    ) {
      router.replace('/(admin)/dashboard' as any);
      Alert.alert('Access restricted', 'Ask your hostel owner for access.');
      return;
    }
    // Role protection: Residents can NEVER access (admin) screens
    if (!isAdminRole && inAdminGroup) {
      router.replace('/(resident)/home');
      return;
    }

    // Role protection: Admins/Wardens without resident profile entering resident routes redirect to admin dashboard
    if (isAdminRole && inResidentGroup) {
      router.replace('/(admin)/dashboard' as any);
      return;
    }
  }, [ready, user, resident, segments, isLoading]);

  const signIn = async (identifier: string, password: string) => {
    const response = await api.post<any>('/auth/login', { identifier, password });
    if (response.success) {
      await saveToken(response.token);
      setToken(response.token);
      setUser(response.user);
      setResident(response.resident);
    } else {
      throw new Error(response.message || 'Login failed');
    }
  };

  const registerOwner = async (details: Record<string,string>) => {
    const result = await api.post('/auth/register-owner', details);
    if (!result.success || !result.token || !result.user) throw new Error('Please sign in to continue.');
    selectHostel(null);
    queryClient.clear();
    await clearOffline().catch(() => {});
    await saveToken(result.token);
    setResident(null);
    setToken(result.token);
    setUser(result.user);
  };

  const devSignIn = async (role: string = 'RESIDENT') => {
    const response = await api.post<any>('/auth/dev-login', { role });
    if (response.success) {
      await saveToken(response.token);
      setToken(response.token);
      setUser(response.user);
      setResident(response.resident);
    } else {
      throw new Error(response.message || 'Dev login failed');
    }
  };

  const clearSession = async () => {
    await clearOffline().catch(()=>{});selectHostel(null);
    await clearAuthStorage();
    setUser(null);
    setResident(null);
    setToken(null);
    queryClient.clear();
  };

  useEffect(() => {
    listenForExpiry(() => {
      void clearSession();
    });
    return () => listenForExpiry();
  }, []);
  const signOut = async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      Alert.alert(
        'Signed out locally',
        'The server could not confirm revocation. Other devices may remain signed in.',
      );
    } finally {
      await clearSession();
    }
  };
  const switchHostel = async (id: string | null) => {
    const response = await api.get('/auth/me', { 'X-Hostel': id || 'primary' });
    if ((response.user.hostel ?? null) !== id) throw new Error('Could not verify property.');
    await clearOffline().catch(()=>{});selectHostel(id);
    queryClient.clear();
    setUser(response.user);
    router.replace('/(admin)/dashboard' as any);
  };
  const refreshUser = async () => {
    try {
      const response = await api.get<any>('/auth/me');
      if (response.success) {
        setUser(response.user);
        setResident(response.resident);
      }
    } catch (e) {
      if (e instanceof Error && 'statusCode' in e && (e as any).statusCode === 401) {
        await clearAuthStorage();
        setUser(null);
        setResident(null);
        setToken(null);
        queryClient.clear();
      }
    }
  };

  useEffect(() => {
    if (!user || !token) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void refreshUser();
        void queryClient.invalidateQueries();
      }
    });
    return () => sub.remove();
  }, [user, token]);
  const changePassword = async (currentPassword: string, newPassword: string) => {
    const response = await api.post('/auth/change-password', { currentPassword, newPassword });
    await saveToken(response.token);
    setToken(response.token);
    await refreshUser();
  };

  if (isLoading) {
    return (
      <View style={styles.loader}>
        <Text style={{ fontSize: 24, fontWeight: '700', color: Colors.primary }}>Smart Hostel</Text>
        <Text style={{ marginVertical: 16 }}>Checking your saved session…</Text>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        resident,
        token,
        isLoading,
        signIn,
        registerOwner,
        devSignIn,
        signOut,
        switchHostel,
        refreshUser,
        changePassword,
      }}
    >
      <QueryClientProvider client={queryClient}>
        <Experience key={user?.id||"guest"} user={user} signOut={signOut}><StatusBar style="dark" />
        <Stack
          key={user?.hostel || 'primary'}
          screenOptions={{ headerShown: false, animation: 'slide_from_right' }}
        >
          <Stack.Screen name="(auth)" />
          <Stack.Screen name="(resident)" />
          <Stack.Screen name="(admin)" />
        </Stack></Experience>
      </QueryClientProvider>
    </AuthContext.Provider>
  );
}

const styles = StyleSheet.create({
  loader: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Colors.background,
  },
});
