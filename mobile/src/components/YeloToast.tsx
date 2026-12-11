import React, { useEffect, useRef } from 'react';
import { Animated, Text, StyleSheet, Platform, View, TouchableOpacity } from 'react-native';
import { Feather } from '@expo/vector-icons';

export type ToastType = 'success' | 'error' | 'info';

interface YeloToastProps {
  message: string | null;
  onDismiss?: () => void;
  type?: ToastType;
  bottomOffset?: number;
  duration?: number;
  toastKey?: number;
}

/**
 * Notificação global em formato de pílula (paridade exata com .pill-notification da Web).
 * Surge deslizando de baixo para cima e se recolhe suavemente.
 */
export default function YeloToast({
  message,
  onDismiss,
  type = 'success',
  bottomOffset = Platform.OS === 'ios' ? 104 : 96,
  duration = 3500,
  toastKey = 0,
}: YeloToastProps) {
  const anim = useRef(new Animated.Value(0)).current;
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  const dismissAnimated = () => {
    Animated.timing(anim, {
      toValue: 0,
      duration: 240,
      useNativeDriver: true,
    }).start(() => {
      if (onDismissRef.current) onDismissRef.current();
    });
  };

  useEffect(() => {
    if (message) {
      anim.setValue(0);
      Animated.spring(anim, {
        toValue: 1,
        useNativeDriver: true,
        tension: 65,
        friction: 9,
      }).start();

      const timer = setTimeout(() => {
        dismissAnimated();
      }, duration);

      return () => clearTimeout(timer);
    } else {
      anim.setValue(0);
    }
  }, [message, duration, toastKey, anim]);

  if (!message) return null;

  const iconName: keyof typeof Feather.glyphMap =
    type === 'error' ? 'alert-circle' : type === 'info' ? 'info' : 'check-circle';
  const iconColor =
    type === 'error' ? '#f87171' : type === 'info' ? '#60a5fa' : '#4ade80';

  return (
    <View pointerEvents="box-none" style={[styles.outerWrapper, { bottom: bottomOffset }]}>
      <Animated.View
        style={{
          opacity: anim.interpolate({
            inputRange: [0, 0.15, 1],
            outputRange: [0, 0.85, 1],
          }),
          transform: [
            {
              translateY: anim.interpolate({
                inputRange: [0, 1],
                outputRange: [90, 0],
              }),
            },
          ],
          maxWidth: '94%',
        }}
      >
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={dismissAnimated}
          style={styles.pillNotification}
        >
          <View style={styles.iconWrap}>
            <Feather name={iconName} size={17} color={iconColor} />
          </View>
          <Text style={styles.text} numberOfLines={3}>
            {message}
          </Text>
        </TouchableOpacity>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  outerWrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 999999,
    elevation: 30,
  },
  pillNotification: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(27, 67, 50, 0.96)',
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 50,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 6 },
    elevation: 14,
  },
  iconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  text: {
    color: '#FFFFFF',
    fontFamily: 'Inter_500Medium',
    fontSize: 13.5,
    textAlign: 'left',
    lineHeight: 18,
    flexShrink: 1,
  },
});
