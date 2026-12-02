import { useEffect } from 'react';
import { useRouter } from 'expo-router';
import { useAuth } from '../../contexts/AuthContext';
import { View } from 'react-native';

export default function SairScreen() {
  const { signOut } = useAuth();
  const router = useRouter();

  useEffect(() => {
    signOut().finally(() => {
      router.replace('/');
    });
  }, []);

  return <View className="flex-1 bg-[#f0f2f5]" />;
}
