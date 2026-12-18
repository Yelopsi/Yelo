import React, { useState, useEffect, useRef } from 'react';
import { View, Text, TouchableOpacity, Animated, Easing, Dimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import Svg, { Path } from 'react-native-svg';
import YeloScrollView from '../../components/YeloScrollView';
import PublicHeader from '../../components/PublicHeader';
import Footer from '../../components/Footer';
import PublicBottomNav from '../../components/PublicBottomNav';
import { goBackOrHome } from '../../utils/navigation';

const { width } = Dimensions.get('window');

type PatternKey = 'calma' | 'quadrada' | 'profunda';

interface BreathStep {
  label: string;
  seconds: number;
  scale: number;
}

const PATTERNS: Record<PatternKey, { title: string; hint: string; steps: BreathStep[] }> = {
  calma: {
    title: 'Calma (4-4-6)',
    hint: 'Inspire 4s • Segure 4s • Expire 6s',
    steps: [
      { label: 'Inspire...', seconds: 4, scale: 1.75 },
      { label: 'Segure...', seconds: 4, scale: 1.75 },
      { label: 'Expire...', seconds: 6, scale: 1.0 },
    ],
  },
  quadrada: {
    title: 'Foco (4-4-4-4)',
    hint: 'Inspire 4s • Segure 4s • Expire 4s • Pausa 4s',
    steps: [
      { label: 'Inspire...', seconds: 4, scale: 1.75 },
      { label: 'Segure...', seconds: 4, scale: 1.75 },
      { label: 'Expire...', seconds: 4, scale: 1.0 },
      { label: 'Aguarde...', seconds: 4, scale: 1.0 },
    ],
  },
  profunda: {
    title: 'Profunda (4-7-8)',
    hint: 'Inspire 4s • Segure 7s • Expire 8s',
    steps: [
      { label: 'Inspire...', seconds: 4, scale: 1.75 },
      { label: 'Segure...', seconds: 7, scale: 1.75 },
      { label: 'Expire...', seconds: 8, scale: 1.0 },
    ],
  },
};

export default function SosAnsiedade() {
  const router = useRouter();
  const [isScrolled, setIsScrolled] = useState(false);
  const [patternKey, setPatternKey] = useState<PatternKey>('calma');
  const [isBreathing, setIsBreathing] = useState(false);
  const [instruction, setInstruction] = useState('Acalme-se');
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [cyclesDone, setCyclesDone] = useState(0);

  const scaleAnim = useRef(new Animated.Value(1)).current;
  const haloAnim = useRef(new Animated.Value(1)).current;
  const stepTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tickTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const activeRunRef = useRef(false);

  const clearAllTimers = () => {
    if (stepTimerRef.current) {
      clearTimeout(stepTimerRef.current);
      stepTimerRef.current = null;
    }
    if (tickTimerRef.current) {
      clearInterval(tickTimerRef.current);
      tickTimerRef.current = null;
    }
  };

  const resetVisuals = () => {
    activeRunRef.current = false;
    clearAllTimers();
    scaleAnim.stopAnimation();
    haloAnim.stopAnimation();
    Animated.parallel([
      Animated.timing(scaleAnim, { toValue: 1, duration: 350, useNativeDriver: true }),
      Animated.timing(haloAnim, { toValue: 1, duration: 350, useNativeDriver: true }),
    ]).start();
    setInstruction('Acalme-se');
    setSecondsLeft(null);
  };

  const runStep = (pKey: PatternKey, stepIdx: number, cycleCount: number) => {
    if (!activeRunRef.current) return;
    const steps = PATTERNS[pKey].steps;
    let nextIdx = stepIdx;
    let nextCycleCount = cycleCount;

    if (nextIdx >= steps.length) {
      nextIdx = 0;
      nextCycleCount += 1;
      setCyclesDone(nextCycleCount);
    }

    const step = steps[nextIdx];
    setInstruction(step.label);

    let remaining = step.seconds;
    setSecondsLeft(remaining);
    if (tickTimerRef.current) clearInterval(tickTimerRef.current);
    tickTimerRef.current = setInterval(() => {
      remaining -= 1;
      if (remaining > 0) setSecondsLeft(remaining);
    }, 1000);

    Animated.parallel([
      Animated.timing(scaleAnim, {
        toValue: step.scale,
        duration: step.seconds * 1000,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      }),
      Animated.timing(haloAnim, {
        toValue: step.scale > 1 ? 2.02 : 1,
        duration: step.seconds * 1000,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      }),
    ]).start();

    stepTimerRef.current = setTimeout(() => {
      runStep(pKey, nextIdx + 1, nextCycleCount);
    }, step.seconds * 1000);
  };

  useEffect(() => {
    if (isBreathing) {
      activeRunRef.current = true;
      setCyclesDone(0);
      runStep(patternKey, 0, 0);
    } else {
      resetVisuals();
    }
    return () => {
      activeRunRef.current = false;
      clearAllTimers();
      scaleAnim.stopAnimation();
      haloAnim.stopAnimation();
    };
  }, [isBreathing, patternKey]);

  const activePattern = PATTERNS[patternKey];

  return (
    <View style={{ flex: 1, backgroundColor: '#1B4332' }}>
      <SafeAreaView style={{ flex: 1, backgroundColor: isScrolled ? '#ffffff' : '#1B4332' }} edges={['top']}>
        <PublicHeader isScrolled={isScrolled} />

        <YeloScrollView
          style={{ flex: 1, backgroundColor: '#1B4332' }}
          showsVerticalScrollIndicator={false}
          refreshColor="#ffffff"
          onScroll={(e) => setIsScrolled(e.nativeEvent.contentOffset.y > 20)}
          scrollEventThrottle={16}
        >
          <View className="bg-white">
            {/* HERO VERDE + ONDA BRANCA */}
            <View className="bg-[#1B4332] pt-[32px] relative z-10">
              <View className="px-5 pb-[80px] items-center">
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => goBackOrHome(router, '/ferramentas')}
                  className="flex-row items-center gap-1.5 bg-white/10 border border-white/20 px-3.5 py-1.5 rounded-full mb-4"
                >
                  <Feather name="arrow-left" size={13} color="#ffffff" />
                  <Text className="font-sans font-semibold text-white text-[12.5px]">
                    Todas as Ferramentas
                  </Text>
                </TouchableOpacity>

                <Text className="font-title text-[34px] text-white text-center mb-3 leading-tight font-black">
                  SOS Ansiedade
                </Text>
                <Text className="font-sans text-[15.5px] text-white/90 text-center px-2 leading-relaxed max-w-[330px]">
                  Respiração guiada com 3 ritmos clínicos para ajudar seu corpo a desacelerar em poucos minutos.
                </Text>
              </View>

              <View className="w-full -mb-1">
                <Svg viewBox="0 0 1440 320" width="100%" height={width * (320 / 1440)} preserveAspectRatio="none">
                  <Path
                    fill="#ffffff"
                    fillOpacity="1"
                    d="M0,96L48,112C96,128,192,160,288,160C384,160,480,128,576,112C672,96,768,96,864,112C960,128,1056,160,1152,165.3C1248,171,1344,149,1392,138.7L1440,128L1440,320L1392,320C1344,320,1248,320,1152,320C1056,320,960,320,864,320C768,320,672,320,576,320C480,320,384,320,288,320C192,320,96,320,48,320L0,320Z"
                  />
                </Svg>
              </View>
            </View>

            {/* CONTEÚDO PRINCIPAL */}
            <View className="px-5 pt-4 pb-[80px] max-w-[900px] mx-auto w-full">
              {/* Palco respiratório escuro em destaque */}
              <View className="bg-[#1B4332] rounded-[28px] p-6 items-center shadow-md">
                <View className="bg-[#FFEE8C]/15 border border-[#FFEE8C]/40 px-3.5 py-1 rounded-full mb-5">
                  <Text className="font-sans font-bold text-[#FFEE8C] text-[11.5px]">
                    Escolha um ritmo e acompanhe o círculo
                  </Text>
                </View>

                {/* Seletor de Ritmos */}
                <View className="flex-row flex-wrap justify-center bg-white/10 border border-white/15 rounded-full p-1 mb-6">
                  {(Object.keys(PATTERNS) as PatternKey[]).map((key) => {
                    const selected = patternKey === key;
                    return (
                      <TouchableOpacity
                        key={key}
                        activeOpacity={0.85}
                        onPress={() => setPatternKey(key)}
                        className={`px-3 py-1.5 rounded-full ${selected ? 'bg-[#FFEE8C]' : 'bg-transparent'}`}
                      >
                        <Text
                          className={`font-sans font-bold text-[11.5px] ${
                            selected ? 'text-[#1B4332]' : 'text-white/90'
                          }`}
                        >
                          {PATTERNS[key].title}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* Círculo Interativo */}
                <View className="relative justify-center items-center w-[250px] h-[250px]">
                  <View className="absolute w-[224px] h-[224px] rounded-full border border-[#FFEE8C]/30 border-dashed" />

                  <Animated.View
                    style={{ transform: [{ scale: haloAnim }] }}
                    className="absolute w-[118px] h-[118px] rounded-full bg-[#FFEE8C]/20"
                  />

                  <Animated.View
                    style={{ transform: [{ scale: scaleAnim }] }}
                    className="absolute w-[118px] h-[118px] rounded-full bg-[#FFEE8C]"
                  />

                  <View className="items-center justify-center z-10 pointer-events-none">
                    <Text className="font-title text-[#1B4332] text-[22px] text-center">
                      {instruction}
                    </Text>
                    <Text className="font-sans font-bold text-[#1B4332]/85 text-[13px] mt-1">
                      {secondsLeft !== null ? `${secondsLeft}s` : 'Toque abaixo'}
                    </Text>
                  </View>
                </View>

                <Text className="font-sans text-white/80 text-[12px] text-center mt-2 mb-5">
                  {isBreathing && cyclesDone > 0
                    ? `${cyclesDone} ${cyclesDone === 1 ? 'ciclo concluído' : 'ciclos concluídos'} • ${activePattern.hint}`
                    : activePattern.hint}
                </Text>

                {!isBreathing ? (
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={() => setIsBreathing(true)}
                    className="bg-[#FFEE8C] px-8 py-3.5 rounded-full"
                  >
                    <Text className="font-sans text-[#1B4332] font-bold text-[15px]">
                      Começar a respirar
                    </Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={() => setIsBreathing(false)}
                    className="bg-white/15 border border-white/25 px-7 py-3 rounded-full"
                  >
                    <Text className="font-sans text-white font-semibold text-[14px]">
                      Pausar / Reiniciar
                    </Text>
                  </TouchableOpacity>
                )}

                <Text className="text-white/65 font-sans text-[11.5px] text-center mt-5">
                  Em situação de emergência emocional, ligue gratuitamente para o CVV (188).
                </Text>
              </View>

              {/* CTA orgânico estilo FAQ */}
              <View
                className="bg-[#F8F3ED] p-7 items-center mt-8 border border-black/5"
                style={{
                  borderTopLeftRadius: 48,
                  borderTopRightRadius: 20,
                  borderBottomRightRadius: 48,
                  borderBottomLeftRadius: 20,
                  shadowColor: '#000',
                  shadowOffset: { width: 0, height: 4 },
                  shadowOpacity: 0.05,
                  shadowRadius: 16,
                  elevation: 2,
                }}
              >
                <Text className="font-title text-[22px] text-[#1B4332] mb-2 text-center">
                  Quando estiver melhor, cuide da causa raiz
                </Text>
                <Text className="font-sans text-[#555] mb-5 text-center leading-relaxed text-[14px]">
                  A respiração alivia o momento da crise. Para compreender e tratar a ansiedade com continuidade, encontre um psicólogo compatível pelo Match da Yelo.
                </Text>
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={() => router.push('/questionario')}
                  className="bg-[#1B4332] py-3.5 px-7 rounded-full"
                >
                  <Text className="font-black text-white text-[15px]">Encontrar meu psicólogo</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* RODAPÉ GLOBAL */}
            <Footer />
          </View>
        </YeloScrollView>

        <PublicBottomNav />
      </SafeAreaView>
    </View>
  );
}
