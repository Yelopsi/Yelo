import React, { useState, useEffect } from 'react';
import { View, Text, Image, TouchableOpacity, Platform, AppState } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../contexts/AuthContext';
import { resolvePhotoUrl } from '../utils/imageUrl';
import ProfileSwitcherModal from './ProfileSwitcherModal';
import VerifiedBadgeIcon from './VerifiedBadgeIcon';
import {
  getUnreadAnnouncementsCount,
  refreshUnreadAnnouncementsCount,
  setUnreadAnnouncementsCount,
  subscribeUnreadAnnouncements,
} from '../utils/announcementsBadge';

export default function MobileHeader() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, refreshUser, canAccessAdmin } = useAuth();
  const [unreadCount, setUnreadCount] = useState<number>(() => getUnreadAnnouncementsCount());
  const [switcherVisible, setSwitcherVisible] = useState(false);
  const fotoUri = resolvePhotoUrl(user?.fotoUrl);

  useEffect(() => {
    const unsubscribe = subscribeUnreadAnnouncements(setUnreadCount);
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (user && user.type === 'psychologist' && !user.fotoUrl) {
      refreshUser();
    }
  }, [user?.type, user?.fotoUrl, refreshUser]);

  useEffect(() => {
    if (!user || user.type === 'patient') {
      setUnreadAnnouncementsCount(0);
      return;
    }

    refreshUnreadAnnouncementsCount();
    const interval = setInterval(() => {
      refreshUnreadAnnouncementsCount();
    }, 60000);

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        refreshUnreadAnnouncementsCount();
      }
    });

    return () => {
      clearInterval(interval);
      appStateSub.remove();
    };
  }, [user?.id, user?.type]);

  return (
    <>
    <View 
      className="flex-row items-center bg-white border-b border-[#e0e0e0]"
      style={{ 
        paddingTop: Math.max(insets.top, Platform.OS === 'ios' ? 44 : 20) + 10,
        paddingBottom: 10,
        paddingHorizontal: 15
      }}
    >
      {/* AVATAR */}
      <TouchableOpacity onPress={() => router.navigate('/(tabs)/meu_perfil')} className="relative mr-2" activeOpacity={0.7}>
        <Image 
          key={fotoUri}
          source={{ uri: fotoUri }} 
          className="w-[36px] h-[36px] rounded-full border-2 border-[#1B4332] bg-[#e8f5e9]"
        />
      </TouchableOpacity>

      {/* STATUS & BADGES */}
      <View
        style={{
          flex: 1,
          flexDirection: 'row',
          alignItems: 'center',
          marginLeft: 6,
          marginRight: 4,
          gap: 12,
        }}
      >
        {/* Badge de Nível Ativo */}
        <View className="bg-[#e8f5e9] px-[8px] py-[4px] rounded-[20px] justify-center items-center">
          <Text className="font-sans text-[12px] text-[#1B4332]" numberOfLines={1}>
            🔥 Nível: <Text className="font-bold">Ativo</Text>
          </Text>
        </View>

        {/* Container de Conquistas */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          {/* Autêntico */}
          <VerifiedBadgeIcon size={18} />
          {/* Semeador */}
          <Text style={{ fontSize: 15, lineHeight: 19 }}>🌱</Text>
          {/* Voz Ativa */}
          <Text style={{ fontSize: 15, lineHeight: 19 }}>💬</Text>
          {/* Pioneiro */}
          <Text style={{ fontSize: 15, lineHeight: 19 }}>🏅</Text>
        </View>
      </View>

      {/* ALTERNADOR DE PERFIL ADMIN (se tiver permissão) */}
      {canAccessAdmin && (
        <TouchableOpacity 
          activeOpacity={0.8}
          onPress={() => setSwitcherVisible(true)}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: '#1B4332',
            paddingHorizontal: 10,
            paddingVertical: 5,
            borderRadius: 999,
            marginRight: 6,
            gap: 4,
          }}
        >
          <Feather name="shield" size={12} color="#FFEE8C" />
          <Text style={{ fontFamily: 'Inter_700Bold', color: '#FFEE8C', fontSize: 11 }}>Admin</Text>
        </TouchableOpacity>
      )}

      {/* NOTIFICAÇÕES (Últimos Avisos) */}
      <TouchableOpacity 
        className="p-1.5 rounded-full items-center justify-center relative"
        onPress={() => router.navigate('/(tabs)/avisos')}
        activeOpacity={0.7}
      >
        <Feather name="bell" size={22} color="#1B4332" />
        {unreadCount > 0 && (
          <View 
            className="absolute top-1 right-1 w-2.5 h-2.5 rounded-full bg-[#e63946] border border-white"
            style={{ minWidth: 10, minHeight: 10 }}
          />
        )}
      </TouchableOpacity>
    </View>
    <ProfileSwitcherModal
      visible={switcherVisible}
      onClose={() => setSwitcherVisible(false)}
      currentRole="psychologist"
    />
    </>
  );
}
