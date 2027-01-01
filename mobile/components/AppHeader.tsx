import {useDisplay} from './Experience';
import React from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet } from 'react-native';
import {useAuth} from '../app/_layout';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../constants/Theme';

interface AppHeaderProps {
  title?: string;
  subtitle?: string;
  showBack?: boolean;
  avatarUrl?: string;
  showNotification?: boolean;
}

export const AppHeader: React.FC<AppHeaderProps> = ({
  title = 'SLG Luxury PG',
  subtitle = 'Home',
  showBack = false,
  avatarUrl,
  showNotification = false,
}) => {
  const {open,count,dark,t}=useDisplay();const router = useRouter();const {user}=useAuth();

  return (
    <View style={[styles.headerContainer,dark&&{backgroundColor:"#211937"}]}>
      <View style={styles.leftSection}>
        {showBack ? (
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => router.back()}
            activeOpacity={0.7}
          >
            <Ionicons name="arrow-back" size={24} color={Colors.text} />
          </TouchableOpacity>
        ) : (
          <Image
            source={require('../assets/emblem.png')}
            style={styles.emblem}
            resizeMode="contain"
          />
        )}
        <View style={styles.textContainer}>
          <Text style={styles.brandTitle} numberOfLines={1}>
            {user?.settings?.hostelName||title}
          </Text>
          <Text style={[styles.subtitle,dark&&{color:"white"}]} numberOfLines={1}>
            {t(subtitle)}
          </Text>
        </View>
      </View>

      <View style={styles.rightSection}>
 <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("Inbox")+" "+count} style={{minWidth:44,minHeight:44,alignItems:'center',justifyContent:'center'}} onPress={open}>
 <Ionicons name="notifications-outline" color={dark?'white':Colors.text} size={23}/>
 {count>0&&<Text style={{position:'absolute',right:0,top:0,color:'white',backgroundColor:'#b5184d',borderRadius:12,paddingHorizontal:5,fontSize:12}}>{count}</Text>}
 </TouchableOpacity>
        <TouchableOpacity
          style={styles.avatarButton}
          onPress={() => user?.role==="STAFF"?open():router.push(user?.role==='RESIDENT'?'/(resident)/profile':'/(admin)/more')}
          activeOpacity={0.8}
        >
          {avatarUrl ? (
            <Image source={{ uri: avatarUrl }} style={styles.avatar} />
          ) : (
            <View style={[styles.avatar, { backgroundColor: Colors.primaryLight, alignItems: 'center', justifyContent: 'center' }]}>
              <Ionicons name="person" size={20} color={Colors.primary} />
            </View>
          )}
          <View style={styles.activeDot} />
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  headerContainer: {
    height: 60,
    backgroundColor: 'rgba(251, 251, 254, 0.95)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(229, 226, 240, 0.6)',
  },
  leftSection: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  backButton: {
    padding: 6,
    borderRadius: 999,
  },
  emblem: {
    width: 34,
    height: 34,
    borderRadius: 8,
  },
  textContainer: {
    flex: 1,
  },
  brandTitle: {
    fontSize: 10,
    fontWeight: '700',
    color: Colors.primary,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  subtitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.text,
  },
  rightSection: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  avatarButton: {
    position: 'relative',
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: Colors.primaryLight,
  },
  activeDot: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: Colors.success,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
});
