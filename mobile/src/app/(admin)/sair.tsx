import React, { useEffect } from 'react';
import { View } from 'react-native';
import { useRootNavigation, useRouter } from 'expo-router';
import { useAuth } from '../../contexts/AuthContext';
import { logoutToHome } from '../../utils/navigation';

export default function AdminSairScreen() {
  const { signOut } = useAuth();
  const router = useRouter();
  const rootNavigation = useRootNavigation();

  useEffect(() => {
    logoutToHome(signOut, router, rootNavigation);
  }, []);

  return <View style={{ flex: 1, backgroundColor: '#1B4332' }} />;
}

