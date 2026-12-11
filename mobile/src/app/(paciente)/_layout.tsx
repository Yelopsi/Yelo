import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, Image, ActivityIndicator, Platform } from 'react-native';
import { Tabs, usePathname, useRootNavigation, useRouter, useSegments } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useAuth } from '../../contexts/AuthContext';
import { resolvePhotoUrl } from '../../utils/imageUrl';
import ProfileSwitcherModal from '../../components/ProfileSwitcherModal';
import { APP_TAB_BAR_TRANSITION } from '../../utils/transitions';
import { clearExplicitLogoutFlag, isExplicitLogoutInProgress, navigateToRootHome } from '../../utils/navigation';

type PatientHubKey = 'index' | 'conexoes' | 'ajustes';

const PATIENT_HUBS = new Set<PatientHubKey>(['index', 'conexoes', 'ajustes']);

function resolvePatientActiveHub(segments: string[], pathname: string): PatientHubKey {
  let seg = '';
  if (Array.isArray(segments) && segments.length > 0) {
    seg = segments[0] === '(paciente)' ? (segments[1] || 'index') : segments[0];
  } else {
    const cleanPath = String(pathname || '').replace(/^\/+|\/+$/g, '');
    const parts = cleanPath.split('/');
    seg = parts[0] === '(paciente)' ? (parts[1] || 'index') : (parts[0] || 'index');
  }
  if (PATIENT_HUBS.has(seg as PatientHubKey)) {
    return seg as PatientHubKey;
  }
  return 'index';
}

const PatientTabIcon = ({ name, focused }: { name: keyof typeof Feather.glyphMap; focused: boolean }) => (
  <View style={{ width: 24, height: 24, alignItems: 'center', justifyContent: 'center' }}>
    <Feather name={name} size={20} color={focused ? '#1B4332' : '#9ca3af'} />
  </View>
);

const PatientTabLabel = ({ label, focused }: { label: string; focused: boolean }) => (
  <View style={{ alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>
    <Text
      style={{
        fontSize: 9.5,
        fontWeight: focused ? '700' : '500',
        color: focused ? '#1B4332' : '#9ca3af',
        textAlign: 'center',
      }}
    >
      {label}
    </Text>
    <View
      style={{
        width: 4,
        height: 4,
        borderRadius: 2,
        backgroundColor: focused ? '#1B4332' : 'transparent',
        marginTop: 2,
      }}
    />
  </View>
);

export default function PacienteLayout() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const rootNavigation = useRootNavigation();
  const segments = useSegments();
  const pathname = usePathname();
  const { user, loading, refreshUser } = useAuth();
  const [switcherVisible, setSwitcherVisible] = useState(false);
  const hasRedirectedRef = useRef(false);

  const activeHub = resolvePatientActiveHub(segments as string[], pathname);

  useEffect(() => {
    if (user) {
      hasRedirectedRef.current = false;
      clearExplicitLogoutFlag();
      if (user.type === 'patient' && !user.fotoUrl) {
        refreshUser();
      }
      return;
    }
    if (!loading && !user && !hasRedirectedRef.current && !isExplicitLogoutInProgress()) {
      hasRedirectedRef.current = true;
      navigateToRootHome(router, rootNavigation);
    }
  }, [loading, user, router, rootNavigation, refreshUser]);

  if (loading) {
    return (
      <View className="flex-1 justify-center items-center bg-[#f9fafb]">
        <ActivityIndicator size="large" color="#1B4332" />
      </View>
    );
  }

  if (!user) {
    return <View style={{ flex: 1, backgroundColor: '#1B4332' }} />;
  }

  const HeaderLeft = () => (
    <TouchableOpacity
      activeOpacity={0.75}
      onPress={() => setSwitcherVisible(true)}
      style={{ flexDirection: 'row', alignItems: 'center', marginLeft: 18, gap: 8 }}
    >
      {user?.fotoUrl ? (
        <Image
          source={{ uri: resolvePhotoUrl(user.fotoUrl) }}
          style={{ width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: '#1B4332' }}
        />
      ) : (
        <View
          style={{
            width: 36,
            height: 36,
            borderRadius: 18,
            borderWidth: 2,
            borderColor: '#1B4332',
            backgroundColor: '#1B4332',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: '#FFEE8C', fontWeight: 'bold', fontSize: 14 }}>
            {user?.nome ? user.nome.charAt(0).toUpperCase() : 'P'}
          </Text>
        </View>
      )}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: '#e8f5e9',
          borderWidth: 1,
          borderColor: '#c8e6c9',
          paddingHorizontal: 10,
          paddingVertical: 4,
          borderRadius: 50,
          gap: 4,
        }}
      >
        <Text style={{ color: '#1B4332', fontFamily: 'Inter_700Bold', fontSize: 12 }}>
          👤 Paciente
        </Text>
        <Feather name="chevron-down" size={13} color="#1B4332" />
      </View>
    </TouchableOpacity>
  );

  const HeaderRight = () => (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={() => setSwitcherVisible(true)}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#f0fdf4',
        borderColor: '#bbf7d0',
        borderWidth: 1,
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 999,
        marginRight: 16,
        gap: 5,
      }}
    >
      <Feather name="repeat" size={12} color="#1B4332" />
      <Text style={{ fontFamily: 'Inter_700Bold', color: '#1B4332', fontSize: 11 }}>
        Alternar Perfil
      </Text>
    </TouchableOpacity>
  );

  return (
    <>
      <StatusBar style="dark" />
      <Tabs
        backBehavior="history"
        screenOptions={{
          ...APP_TAB_BAR_TRANSITION,
          headerStyle: {
            backgroundColor: '#ffffff',
            height: 60 + insets.top,
          },
          headerShadowVisible: false,
          headerTitle: '',
          headerLeft: () => <HeaderLeft />,
          headerRight: () => <HeaderRight />,
          tabBarActiveTintColor: '#1B4332',
          tabBarInactiveTintColor: '#9ca3af',
          tabBarStyle: {
            position: 'absolute',
            bottom: Platform.OS === 'ios' ? 24 : 20,
            marginHorizontal: 16,
            backgroundColor: 'transparent',
            borderRadius: 50,
            elevation: 10,
            shadowColor: '#000',
            shadowOpacity: 0.15,
            shadowRadius: 20,
            shadowOffset: { width: 0, height: 10 },
            borderTopWidth: 0,
            height: 64,
            paddingTop: 0,
            paddingBottom: 0,
            alignItems: 'center',
            justifyContent: 'center',
          },
          tabBarBackground: () => (
            <View
              style={{
                flex: 1,
                borderRadius: 50,
                overflow: 'hidden',
                borderWidth: 1,
                borderColor: 'rgba(0,0,0,0.06)',
              }}
            >
              <BlurView
                intensity={95}
                tint="light"
                style={{ flex: 1, backgroundColor: 'rgba(255,255,255,0.96)' }}
              />
            </View>
          ),
          tabBarActiveBackgroundColor: 'transparent',
          tabBarItemStyle: {
            marginVertical: 4,
            marginHorizontal: 0,
            padding: 0,
            alignItems: 'center',
            justifyContent: 'center',
          },
          tabBarLabelStyle: {
            fontSize: 9.5,
            fontWeight: '600',
            textAlign: 'center',
            marginTop: 2,
            marginBottom: 0,
            padding: 0,
            alignSelf: 'center',
          },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: 'Início',
            tabBarIcon: ({ focused }) => (
              <PatientTabIcon name="home" focused={activeHub === 'index' || focused} />
            ),
            tabBarLabel: ({ focused }) => (
              <PatientTabLabel label="Início" focused={activeHub === 'index' || focused} />
            ),
          }}
        />
        <Tabs.Screen
          name="conexoes"
          options={{
            title: 'Conexões',
            tabBarIcon: ({ focused }) => (
              <PatientTabIcon name="users" focused={activeHub === 'conexoes' || focused} />
            ),
            tabBarLabel: ({ focused }) => (
              <PatientTabLabel label="Conexões" focused={activeHub === 'conexoes' || focused} />
            ),
          }}
        />
        <Tabs.Screen
          name="ajustes"
          options={{
            title: 'Ajustes',
            tabBarIcon: ({ focused }) => (
              <PatientTabIcon name="settings" focused={activeHub === 'ajustes' || focused} />
            ),
            tabBarLabel: ({ focused }) => (
              <PatientTabLabel label="Ajustes" focused={activeHub === 'ajustes' || focused} />
            ),
          }}
        />
      </Tabs>
      <ProfileSwitcherModal
        visible={switcherVisible}
        onClose={() => setSwitcherVisible(false)}
        currentRole="patient"
      />
    </>
  );
}
