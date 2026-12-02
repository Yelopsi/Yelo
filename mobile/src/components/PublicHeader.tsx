import React from 'react';
import { View, Text, TouchableOpacity, Image } from 'react-native';
import { useRouter, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useAuth } from '../contexts/AuthContext';
import { getDashboardRoute, navigatePublicRootTab, normalizeRoutePath } from '../utils/navigation';

interface PublicHeaderProps {
  isScrolled?: boolean;
  alwaysLight?: boolean;
}

export default function PublicHeader({ isScrolled = false, alwaysLight = false }: PublicHeaderProps) {
  const router = useRouter();
  const pathname = usePathname();
  const currentPath = normalizeRoutePath(pathname);
  const { user, token } = useAuth();
  const isLoggedIn = Boolean(user && token);

  const isLight = alwaysLight || isScrolled;
  const bgColor = isLight ? 'bg-white' : 'bg-[#1B4332]';
  const textColor = isLight ? 'text-[#333]' : 'text-white';
  const logoSource = isLight 
    ? require('../../assets/images/logo-escura.png')
    : require('../../assets/images/logo-branca.png');

  return (
    <>
      <StatusBar style={isLight ? "dark" : "light"} />
      <View style={{ overflow: 'hidden', paddingBottom: 30, marginBottom: -30, zIndex: 50 }}>
        <View 
          className={`${bgColor} pb-2 pt-2`} 
          style={isScrolled ? {
            shadowColor: "#000",
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 0.1,
            shadowRadius: 12,
            elevation: 5
          } : {}}
        >
          <View className="px-4 py-3.5 flex-row justify-between items-center">
          {/* Logo Yelo */}
          <TouchableOpacity activeOpacity={0.7} onPress={() => navigatePublicRootTab(router, currentPath, '/')}>
            <Image
              source={logoSource}
              style={{ width: 74, height: 30 }}
              resizeMode="contain"
            />
          </TouchableOpacity>

          {/* Links da Direita */}
          <View className="flex-row items-center">
            <TouchableOpacity activeOpacity={0.7} onPress={() => navigatePublicRootTab(router, currentPath, '/sobre_psis')} className="mr-3">
              <Text className={`font-sans font-medium ${textColor} text-[13px]`}>Sobre</Text>
            </TouchableOpacity>
            <TouchableOpacity activeOpacity={0.7} onPress={() => currentPath !== '/faq' && router.push('/faq')} className="mr-3">
              <Text className={`font-sans font-medium ${textColor} text-[13px]`}>FAQ</Text>
            </TouchableOpacity>
            <TouchableOpacity activeOpacity={0.7} onPress={() => currentPath !== '/blog' && router.push('/blog')}>
              <Text className={`font-sans font-medium ${textColor} text-[13px]`}>Blog</Text>
            </TouchableOpacity>
            {isLoggedIn && (
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => router.replace(getDashboardRoute(user) as any)}
                className="ml-3 rounded-full px-3 py-1.5"
                style={{ backgroundColor: isLight ? '#1B4332' : '#FFEE8C' }}
              >
                <Text
                  className="font-sans font-bold text-[12px]"
                  style={{ color: isLight ? '#FFFFFF' : '#1B4332' }}
                >
                  Painel
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>
      </View>
    </>
  );
}
