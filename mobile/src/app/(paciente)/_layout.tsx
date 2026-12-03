import React, { useEffect, useRef } from 'react';
import { View, Text, TouchableOpacity, Image, ActivityIndicator } from 'react-native';
import { Tabs, useRootNavigation, useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { APP_TAB_BAR_TRANSITION } from '../../utils/transitions';
import { clearExplicitLogoutFlag, isExplicitLogoutInProgress, navigateToRootHome } from '../../utils/navigation';

export default function PacienteLayout() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const rootNavigation = useRootNavigation();
  const { user, loading } = useAuth();
  const hasRedirectedRef = useRef(false);

  useEffect(() => {
    if (user) {
      hasRedirectedRef.current = false;
      clearExplicitLogoutFlag();
      return;
    }
    if (!loading && !user && !hasRedirectedRef.current && !isExplicitLogoutInProgress()) {
      hasRedirectedRef.current = true;
      navigateToRootHome(router, rootNavigation);
    }
  }, [loading, user, router, rootNavigation]);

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
    <View className="flex-row items-center ml-[20px] gap-2.5">
      {user?.fotoUrl ? (
        <Image 
          source={{ uri: user.fotoUrl }} 
          className="w-[36px] h-[36px] rounded-full border-2 border-[#1B4332]" 
        />
      ) : (
        <View className="w-[36px] h-[36px] rounded-full bg-[#1B4332] items-center justify-center">
          <Text className="font-bold text-[#FFEE8C] text-[15px]">
            {user?.nome ? user.nome.charAt(0).toUpperCase() : 'P'}
          </Text>
        </View>
      )}
      <View className="bg-[#e8f5e9] border border-[#c8e6c9] px-[10px] py-[3px] rounded-[50px]">
        <Text className="text-[#1B4332] font-sans font-bold text-[12px]">👤 Paciente</Text>
      </View>
    </View>
  );

  return (
    <Tabs
      screenOptions={{
        ...APP_TAB_BAR_TRANSITION,
        headerStyle: {
          backgroundColor: '#ffffff',
          height: 60 + insets.top,
        },
        headerShadowVisible: false,
        headerTitle: "",
        headerLeft: () => <HeaderLeft />,
        headerRight: () => null,
      }}
      tabBar={(props: any) => {
        const { state, descriptors, navigation } = props;
        return (
          <View 
            className="absolute bottom-8 left-5 right-5 bg-white/95 rounded-[50px] shadow-[0_10px_30px_rgba(0,0,0,0.12)] flex-row justify-between items-center px-2 py-2 border border-[#f0f0f0]" 
            style={{ elevation: 5 }}
          >
            {state.routes.map((route: any, index: number) => {
              const { options } = descriptors[route.key];
              const label = options.title !== undefined ? options.title : route.name;
              const isFocused = state.index === index;

              const onPress = () => {
                const event = navigation.emit({
                  type: 'tabPress',
                  target: route.key,
                  canPreventDefault: true,
                });

                if (!isFocused && !event.defaultPrevented) {
                  navigation.navigate(route.name);
                }
              };

              let iconName = "home";
              if (route.name === "conexoes") iconName = "users";
              if (route.name === "ajustes") iconName = "settings";

              return (
                <TouchableOpacity
                  key={route.key}
                  activeOpacity={0.7}
                  onPress={onPress}
                  className="items-center justify-center flex-1 py-1"
                >
                  <View style={{ width: 24, height: 24, alignItems: 'center', justifyContent: 'center', marginBottom: 1 }}>
                    <Feather name={iconName as any} size={20} color={isFocused ? "#1B4332" : "#9ca3af"} />
                  </View>
                  <Text className={`font-sans font-${isFocused ? 'bold' : 'medium'} text-[9.5px] ${isFocused ? 'text-[#1B4332]' : 'text-[#9ca3af]'}`}>
                    {label}
                  </Text>
                  <View
                    style={{
                      width: 4,
                      height: 4,
                      borderRadius: 2,
                      backgroundColor: isFocused ? '#1B4332' : 'transparent',
                      marginTop: 2,
                    }}
                  />
                </TouchableOpacity>
              );
            })}
          </View>
        );
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Início',
          tabBarIcon: ({ color }) => <Feather name="home" size={22} color={color as string} />,
        }}
      />
      <Tabs.Screen
        name="conexoes"
        options={{
          title: 'Conexões',
          tabBarIcon: ({ color }) => <Feather name="users" size={22} color={color as string} />,
        }}
      />
      <Tabs.Screen
        name="ajustes"
        options={{
          title: 'Ajustes',
          tabBarIcon: ({ color }) => <Feather name="settings" size={22} color={color as string} />,
        }}
      />
    </Tabs>
  );
}
