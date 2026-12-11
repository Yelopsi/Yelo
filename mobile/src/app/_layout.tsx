import '../global.css';

import { Stack } from 'expo-router';
import { AuthProvider } from '../contexts/AuthContext';
import { ToastProvider } from '../contexts/ToastContext';
import { useFonts } from 'expo-font';
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_900Black } from '@expo-google-fonts/inter';
import { Fraunces_600SemiBold, Fraunces_700Bold } from '@expo-google-fonts/fraunces';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { View, Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import {
  APP_AUTH_ENTRY_OPTIONS,
  APP_FLOW_SHEET_OPTIONS,
  APP_ROOT_FADE_OPTIONS,
  APP_STACK_PUSH_OPTIONS,
} from '../utils/transitions';

// Garante o registro do handler de notificações nativo no ponto de entrada do app
if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

SplashScreen.preventAutoHideAsync();

export const unstable_settings = {
  initialRouteName: 'index',
};

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_900Black,
    Fraunces_600SemiBold,
    Fraunces_700Bold,
    'NewKansas-Regular': require('../../assets/fonts/newkansas-regular.ttf'),
    'NewKansas-Medium': require('../../assets/fonts/newkansas-medium.ttf'),
    'NewKansas-Bold': require('../../assets/fonts/newkansas-bold.ttf'),
  });

  useEffect(() => {
    if (fontsLoaded) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded]);

  if (!fontsLoaded) {
    return <View style={{ flex: 1, backgroundColor: '#f9fafb' }} />;
  }

  return (
    <AuthProvider>
      <ToastProvider>
        <StatusBar style="dark" />
        <Stack screenOptions={APP_STACK_PUSH_OPTIONS}>
          {/* Abas principais da área pública (cross-fade limpo, barra fixa) */}
          <Stack.Screen name="index" options={{ ...APP_ROOT_FADE_OPTIONS, contentStyle: { backgroundColor: '#1B4332' } }} />
          <Stack.Screen name="perguntas" options={APP_ROOT_FADE_OPTIONS} />
          <Stack.Screen name="sobre_psis" options={APP_ROOT_FADE_OPTIONS} />

          {/* Grupos logados (cross-fade suave na entrada/saída, sem voltar por swipe para login) */}
          <Stack.Screen name="(tabs)" options={APP_ROOT_FADE_OPTIONS} />
          <Stack.Screen name="(admin)" options={APP_ROOT_FADE_OPTIONS} />
          <Stack.Screen name="(paciente)" options={APP_ROOT_FADE_OPTIONS} />

          {/* Entrada vertical de autenticação; etapas internas (cadastro/recuperar-senha) herdam push lateral */}
          <Stack.Screen name="login" options={APP_AUTH_ENTRY_OPTIONS} />

          {/* Fluxos em etapas guiadas (Airbnb / Notion step sheet) */}
          <Stack.Screen name="questionario" options={APP_FLOW_SHEET_OPTIONS} />
          <Stack.Screen name="psi_questionario" options={APP_FLOW_SHEET_OPTIONS} />
        </Stack>
      </ToastProvider>
    </AuthProvider>
  );
}
