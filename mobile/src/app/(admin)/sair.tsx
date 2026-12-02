import React, { useEffect } from 'react';
import { View } from 'react-native';
import { useAuth } from '../../contexts/AuthContext';

export default function AdminSairScreen() {
  const { signOut } = useAuth();

  useEffect(() => {
    signOut();
  }, []);

  return <View style={{ flex: 1, backgroundColor: '#1B4332' }} />;
}

