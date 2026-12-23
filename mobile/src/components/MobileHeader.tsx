import React, { useState, useEffect, useMemo } from 'react';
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

const LEVEL_META: Record<string, { label: string; icon: string; isMax?: boolean }> = {
  nivel_iniciante: { label: 'Iniciante', icon: '🔥' },
  nivel_verificado: { label: 'Verificado', icon: '🔥' },
  nivel_ativo: { label: 'Ativo', icon: '🔥' },
  nivel_especialista: { label: 'Especialista', icon: '🔥' },
  nivel_mentor: { label: 'Mentor', icon: '👑', isMax: true },
};

function resolveAuthorityLevel(user: any): string {
  const xp = Number(user?.xp || 0);
  const raw = String(user?.authority_level || '').trim();
  if (raw === 'nivel_mentor' || xp >= 15000) return 'nivel_mentor';
  if (raw === 'nivel_especialista' || xp >= 5000) return 'nivel_especialista';
  if (raw === 'nivel_ativo' || xp >= 1500) return 'nivel_ativo';
  if (raw === 'nivel_verificado' || xp >= 500) return 'nivel_verificado';
  return 'nivel_iniciante';
}

export default function MobileHeader() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, refreshUser, canAccessAdmin } = useAuth();
  const [unreadCount, setUnreadCount] = useState<number>(() => getUnreadAnnouncementsCount());
  const [switcherVisible, setSwitcherVisible] = useState(false);
  const fotoUri = resolvePhotoUrl(user?.fotoUrl);

  const levelSlug = useMemo(() => resolveAuthorityLevel(user), [user?.authority_level, user?.xp]);
  const levelInfo = LEVEL_META[levelSlug] || LEVEL_META.nivel_iniciante;
  const isMaxLevel = Boolean(levelInfo.isMax);

  const activeBadges = useMemo(() => {
    if (isMaxLevel) {
      return {
        autentico: true,
        semeador: true,
        voz_ativa: true,
        conselheiro: true,
        pioneiro: true,
      };
    }
    const raw = user?.badges && typeof user.badges === 'object' ? user.badges : {};
    return {
      autentico: Boolean(raw.autentico),
      semeador: Boolean(raw.semeador),
      voz_ativa: Boolean(raw.voz_ativa),
      conselheiro: Boolean(raw.conselheiro),
      pioneiro: Boolean(raw.pioneiro),
    };
  }, [isMaxLevel, user?.badges]);

  useEffect(() => {
    const unsubscribe = subscribeUnreadAnnouncements(setUnreadCount);
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (
      user &&
      user.type === 'psychologist' &&
      (!user.fotoUrl || !user.authority_level || user.xp === undefined || !user.badges)
    ) {
      refreshUser();
    }
  }, [user?.type, user?.fotoUrl, user?.authority_level, user?.xp, user?.badges, refreshUser]);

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
        if (user.type === 'psychologist') {
          refreshUser();
        }
      }
    });

    return () => {
      clearInterval(interval);
      appStateSub.remove();
    };
  }, [user?.id, user?.type, refreshUser]);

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
          marginLeft: 4,
          marginRight: 4,
          gap: 8,
        }}
      >
        {/* Badge de Nível Dinâmico (clicável para abrir Jornada) */}
        <TouchableOpacity
          activeOpacity={0.75}
          onPress={() => router.navigate('/(tabs)/jornada')}
          style={{
            backgroundColor: isMaxLevel ? '#FFF8DB' : '#e8f5e9',
            borderColor: isMaxLevel ? '#FDE68A' : 'transparent',
            borderWidth: isMaxLevel ? 1 : 0,
            paddingHorizontal: 8,
            paddingVertical: 4,
            borderRadius: 20,
            justifyContent: 'center',
            alignItems: 'center',
          }}
        >
          <Text className="font-sans text-[12px] text-[#1B4332]" numberOfLines={1}>
            {levelInfo.icon} Nível: <Text className="font-bold">{levelInfo.label}</Text>
          </Text>
        </TouchableOpacity>

        {/* Container de Conquistas Dinâmicas */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
          {activeBadges.autentico && <VerifiedBadgeIcon size={17} />}
          {activeBadges.semeador && <Text style={{ fontSize: 14, lineHeight: 18 }}>🌱</Text>}
          {activeBadges.voz_ativa && <Text style={{ fontSize: 14, lineHeight: 18 }}>💬</Text>}
          {activeBadges.conselheiro && <Text style={{ fontSize: 14, lineHeight: 18 }}>💡</Text>}
          {activeBadges.pioneiro && <Text style={{ fontSize: 14, lineHeight: 18 }}>🏅</Text>}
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
