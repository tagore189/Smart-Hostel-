import {Desk} from '../../components/Experience';
import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Image,
  Animated,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Typography, BorderRadius, Spacing } from '../../constants/Theme';
import {api} from '../../services/api';
import { useAuth } from '../_layout';

export default function LoginScreen() {
  const { signIn, registerOwner } = useAuth();
  const [mode, setMode] = useState<'login'|'owner'|'invite'>('login');
  const owner = mode === 'owner';
  const invited = mode === 'invite';
  const [details, setDetails] = useState({name:'',phone:'',hostelName:'',city:''});
  function choose(next:typeof mode){
    setMode(next);
    setPassword('');
    setShowPassword(false);
    setIdentifier('');
  }
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(50)).current;

  React.useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 700,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 700,
        useNativeDriver: true,
      }),
    ]).start();
  }, []);

  const handleLogin = async () => {
    if (!identifier.trim() || !password.trim()) {
      Alert.alert('Missing Fields', 'Please enter your email/phone and password.');
      return;
    }
    setLoading(true);
    try {
      if (owner) {
        await registerOwner({...details,email:identifier.trim(),password});
      } else await signIn(identifier.trim(), password);
    } catch (err: any) {
      Alert.alert(owner?'Could not create hostel':'Login Failed', err.message || 'Unable to sign in. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      {/* Gradient Background */}
      <View style={styles.gradientTop}>
        <View style={styles.gradientOverlay} />
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.keyboardView}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <Animated.View
            style={[
              styles.headerSection,
              { opacity: fadeAnim, transform: [{ translateY: slideAnim }] },
            ]}
          >
            <Image
              source={require('../../assets/emblem.png')}
              style={styles.logo}
              resizeMode="contain"
            />
            <Text style={styles.appName}>Smart Hostel</Text>
            <Text style={styles.tagline}>One app for owners, staff and residents</Text>
          </Animated.View>

          <Desk/><Animated.View
            style={[
              styles.formCard,
              { opacity: fadeAnim, transform: [{ translateY: slideAnim }] },
            ]}
          >
            <Text style={styles.welcomeTitle}>{owner?'Create your hostel':invited?'Accept invitation':'Welcome back'}</Text>
            <Text style={styles.welcomeSubtitle}>{owner?'Create a private workspace for your hostel. Use your own contact details.':invited?'Enter the email or phone number registered by your hostel and the temporary password from your invitation. It expires after 24 hours.':'Sign in with your registered email or phone.'}</Text>
            {owner && ([
              ['hostelName','Hostel or PG name','business-outline'],
              ['city','City','location-outline'],
              ['name','Your full name','person-outline'],
              ['phone','Your mobile number','call-outline']
            ] as const).map(([key,label,icon])=>
              <View key={key} style={styles.inputWrapper}>
                <View style={styles.inputIconBox}><Ionicons name={icon} size={20} color={Colors.primary}/></View>
                <TextInput style={styles.input} accessibilityLabel={label} placeholder={label} placeholderTextColor={Colors.textMuted} value={details[key]} keyboardType={key==='phone'?'phone-pad':'default'} onChangeText={value=>setDetails(old=>({...old,[key]:value}))}/>
              </View>
            )}

            {/* Email/Phone Input */}
            <View style={styles.inputWrapper}>
              <View style={styles.inputIconBox}>
                <Ionicons name="mail-outline" size={20} color={Colors.primary} />
              </View>
              <TextInput
                style={styles.input}
                placeholder={owner?'Your email address':'Email or phone'}
                placeholderTextColor={Colors.textMuted}
                value={identifier}
                onChangeText={setIdentifier}
                autoCapitalize="none"
                keyboardType="email-address"
                returnKeyType="next"
              />
            </View>

            {/* Password Input */}
            <View style={styles.inputWrapper}>
              <View style={styles.inputIconBox}>
                <Ionicons name="lock-closed-outline" size={20} color={Colors.primary} />
              </View>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                placeholder={owner?'Create password':invited?'Temporary password':'Password'}
                placeholderTextColor={Colors.textMuted}
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                returnKeyType="done"
                onSubmitEditing={handleLogin}
              />
              <TouchableOpacity
                style={styles.eyeButton}
                onPress={() => setShowPassword(!showPassword)}
              >
                <Ionicons
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={22}
                  color={Colors.textMuted}
                />
              </TouchableOpacity>
            </View>

            {owner?<Text style={{color:Colors.textSecondary,lineHeight:20,marginBottom:16}}>Use 10 or more characters with a capital letter, a lowercase letter and a number.</Text>:<TouchableOpacity style={{paddingVertical:14,alignSelf:'flex-end'}} onPress={async()=>{
 if(!identifier.trim())return Alert.alert('Enter your email or phone first');
 try{const result=await api.post('/auth/forgot',{identifier});Alert.alert('Password recovery',result.message)}
 catch(e:any){Alert.alert('Request failed',e.message)}
 }}><Text style={{color:Colors.primary,fontWeight:'700'}}>Forgot password?</Text></TouchableOpacity>}
            <TouchableOpacity
              style={[styles.loginButton, loading && styles.loginButtonDisabled]}
              onPress={handleLogin}
              disabled={loading}
              activeOpacity={0.85}
            >
              {loading ? (
                <ActivityIndicator color="#FFF" size="small" />
              ) : (
                <>
                  <Ionicons name="log-in-outline" size={20} color="#FFF" />
                  <Text style={styles.loginButtonText}>{owner?'Create hostel':invited?'Continue':'Sign in'}</Text>
                </>
              )}
            </TouchableOpacity>

            {mode==='login'?<>
              <TouchableOpacity accessibilityRole="button" disabled={loading} onPress={()=>choose('owner')} style={styles.secondary}>
                <Text style={styles.link}>Create a hostel</Text>
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" disabled={loading} onPress={()=>choose('invite')} style={styles.secondary}>
                <Text style={styles.link}>Join with an invitation</Text>
              </TouchableOpacity>
            </>:<TouchableOpacity accessibilityRole="button" disabled={loading} onPress={()=>choose('login')} style={styles.secondary}><Text style={styles.link}>Back to sign in</Text></TouchableOpacity>}
          </Animated.View>

          {/* Footer */}
          <View style={styles.footer}>
            <Text style={styles.footerText}>
              Residents and staff can request an invitation from their hostel office.
            </Text>
            <Text style={styles.footerVersion}>v1.0.0 · Smart Hostel</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  secondary:{paddingVertical:14,alignItems:'center',borderRadius:14,backgroundColor:Colors.primaryLight,marginTop:12},
  link:{fontWeight:'700',fontSize:15,color:Colors.primaryDark},
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  gradientTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 280,
    backgroundColor: Colors.primary,
    borderBottomLeftRadius: 40,
    borderBottomRightRadius: 40,
  },
  gradientOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(124, 58, 237, 0.9)',
    borderBottomLeftRadius: 40,
    borderBottomRightRadius: 40,
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: Platform.OS === 'ios' ? 70 : 50,
    paddingBottom: 40,
  },
  headerSection: {
    alignItems: 'center',
    marginBottom: 32,
  },
  logo: {
    width: 72,
    height: 72,
    borderRadius: 18,
    marginBottom: 16,
    borderWidth: 3,
    borderColor: 'rgba(255, 255, 255, 0.3)',
  },
  appName: {
    fontSize: 30,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.5,
  },
  appSubtitle: {
    fontSize: 18,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.85)',
    marginTop: 2,
  },
  tagline: {
    fontSize: 13,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.6)',
    marginTop: 8,
  },
  locationBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 5,
    marginTop: 12,
  },
  locationText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  formCard: {
    backgroundColor: Colors.surface,
    borderRadius: 24,
    padding: 24,
    borderWidth: 1,
    borderColor: Colors.border,
    shadowColor: '#7C3AED',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 24,
    elevation: 5,
  },
  welcomeTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: Colors.text,
    textAlign: 'center',
  },
  welcomeSubtitle: {
    fontSize: 14,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 24,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surfaceSecondary,
    borderRadius: BorderRadius.md,
    borderWidth: 1.5,
    borderColor: Colors.border,
    marginBottom: 14,
    height: 52,
    overflow: 'hidden',
  },
  inputIconBox: {
    width: 48,
    height: 52,
    justifyContent: 'center',
    alignItems: 'center',
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: Colors.text,
    paddingRight: 16,
  },
  eyeButton: {
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  loginButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.primary,
    borderRadius: BorderRadius.md,
    paddingVertical: 15,
    gap: 8,
    marginTop: 8,
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  loginButtonDisabled: {
    opacity: 0.7,
  },
  loginButtonText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 20,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: Colors.border,
  },
  dividerText: {
    fontSize: 12,
    color: Colors.textMuted,
    marginHorizontal: 12,
    fontWeight: '600',
  },
  devSection: {
    backgroundColor: Colors.surfaceSecondary,
    borderRadius: BorderRadius.md,
    padding: 12,
    borderWidth: 1,
    borderColor: '#DDD6FE',
    alignItems: 'center',
  },
  devSectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  devRoleRow: {
    flexDirection: 'row',
    gap: 8,
    width: '100%',
  },
  devRoleBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  devRoleText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.primary,
  },
  footer: {
    alignItems: 'center',
    marginTop: 32,
  },
  footerText: {
    fontSize: 12,
    color: Colors.textMuted,
    textAlign: 'center',
  },
  footerVersion: {
    fontSize: 11,
    color: Colors.textMuted,
    marginTop: 6,
    fontWeight: '600',
  },
});
