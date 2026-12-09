import React from 'react';
import { View, Text, TouchableOpacity, Modal, StyleProp, ViewStyle } from 'react-native';
import { Feather } from '@expo/vector-icons';

export interface MetricTipData {
  title: string;
  body: string;
  footer?: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface YeloMetricTipButtonProps {
  onPress: () => void;
  variant?: 'default' | 'hero';
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

export function YeloMetricTipButton({
  onPress,
  variant = 'default',
  accessibilityLabel = 'Ver explicação',
  style,
}: YeloMetricTipButtonProps) {
  const isHero = variant === 'hero';
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={onPress}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={[
        {
          width: 20,
          height: 20,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: isHero ? 'rgba(255, 255, 255, 0.45)' : '#CBD5E1',
          backgroundColor: isHero ? 'rgba(255, 255, 255, 0.22)' : '#FFFFFF',
          alignItems: 'center',
          justifyContent: 'center',
          marginLeft: 6,
          flexShrink: 0,
        },
        style,
      ]}
    >
      <Text
        style={{
          fontFamily: 'Inter_700Bold',
          fontSize: 11,
          lineHeight: 13,
          color: isHero ? '#FFEE8C' : '#64748B',
        }}
      >
        ?
      </Text>
    </TouchableOpacity>
  );
}

interface YeloMetricTipModalProps {
  tip: MetricTipData | null;
  onClose: () => void;
}

export default function YeloMetricTipModal({ tip, onClose }: YeloMetricTipModalProps) {
  return (
    <Modal
      visible={!!tip}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <TouchableOpacity
        activeOpacity={1}
        onPress={onClose}
        style={{
          flex: 1,
          backgroundColor: 'rgba(15, 23, 42, 0.55)',
          justifyContent: 'center',
          alignItems: 'center',
          padding: 20,
        }}
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => {}}
          style={{
            backgroundColor: '#FFFFFF',
            borderRadius: 20,
            padding: 22,
            width: '100%',
            maxWidth: 400,
            shadowColor: '#000',
            shadowOpacity: 0.18,
            shadowRadius: 16,
            elevation: 8,
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 10,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 8 }}>
              <View
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 10,
                  backgroundColor: '#ECFDF5',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginRight: 10,
                }}
              >
                <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 16, color: '#1B4332' }}>
                  ?
                </Text>
              </View>
              <Text
                style={{
                  fontFamily: 'Inter_700Bold',
                  fontSize: 16,
                  color: '#1B4332',
                  flexShrink: 1,
                }}
              >
                {tip?.title}
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Feather name="x" size={20} color="#64748B" />
            </TouchableOpacity>
          </View>

          <Text
            style={{
              fontFamily: 'Inter_400Regular',
              fontSize: 14,
              color: '#334155',
              lineHeight: 21,
              marginBottom: tip?.footer ? 12 : 18,
            }}
          >
            {tip?.body}
          </Text>

          {!!tip?.footer && (
            <View
              style={{
                backgroundColor: '#F8FAFC',
                borderRadius: 12,
                padding: 12,
                marginBottom: 16,
                borderWidth: 1,
                borderColor: '#E2E8F0',
              }}
            >
              <Text
                style={{
                  fontFamily: 'Inter_500Medium',
                  fontSize: 12.5,
                  color: '#475569',
                  lineHeight: 18,
                }}
              >
                {tip.footer}
              </Text>
            </View>
          )}

          <View style={{ flexDirection: 'row', gap: 10 }}>
            {!!tip?.actionLabel && !!tip?.onAction && (
              <TouchableOpacity
                onPress={() => {
                  const action = tip.onAction;
                  onClose();
                  action?.();
                }}
                style={{
                  flex: 1.2,
                  paddingVertical: 12,
                  borderRadius: 999,
                  borderWidth: 1.5,
                  borderColor: '#1B4332',
                  backgroundColor: '#FFFFFF',
                  alignItems: 'center',
                }}
              >
                <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 13.5, color: '#1B4332' }}>
                  {tip.actionLabel}
                </Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              onPress={onClose}
              style={{
                flex: 1,
                paddingVertical: 12,
                borderRadius: 999,
                backgroundColor: '#1B4332',
                alignItems: 'center',
              }}
            >
              <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 13.5, color: '#FFFFFF' }}>
                Entendi
              </Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
}
