import { useEffect } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { View } from 'react-native';

export default function SairScreen() {
  const { signOut } = useAuth();

  useEffect(() => {
    signOut();
  }, []);

  return <View style={{ flex: 1, backgroundColor: '#1B4332' }} />;
}
