import React, { useState, useEffect, useRef } from 'react';
import { View, Text, TouchableOpacity, Image, Dimensions, Animated, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import Svg, { Path, Rect, Circle } from 'react-native-svg';
import YeloScrollView from '../components/YeloScrollView';
import Footer from '../components/Footer';
import PublicBottomNav from '../components/PublicBottomNav';
import PublicHeader from '../components/PublicHeader';
import api from '../services/api';

const { width } = Dimensions.get('window');
const gap = 8;
// 16px outer horizontal padding * 2 + 20px card inner padding * 2 + 2px border + 2px subpixel buffer = 76px
const itemWidth = Math.floor((width - 76 - (gap * 2)) / 3);

export default function SobrePsisScreen() {
  const [isScrolled, setIsScrolled] = useState(false);
  const [photos, setPhotos] = useState<string[]>([]);
  const poolRef = useRef<string[]>([]);
  const visibleSlotsRef = useRef<string[]>([]);
  const opacitiesRef = useRef<Animated.Value[]>(
    Array.from({ length: 12 }, () => new Animated.Value(1))
  );

  useEffect(() => {
    let isMounted = true;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const registerTimer = (fn: () => void, ms: number) => {
      const id = setTimeout(fn, ms);
      timers.push(id);
      return id;
    };

    api.get('/api/psychologists/showcase?limit=1000')
      .then((res) => {
        if (!isMounted || !Array.isArray(res.data)) return;
        const validPhotos = Array.from(new Set(
          res.data
            .filter((p: any) =>
              p &&
              p.id !== 0 &&
              p.id !== 232 &&
              p.fotoUrl &&
              p.fotoUrl !== 'null' &&
              String(p.fotoUrl).trim() !== '' &&
              !p.fotoUrl.includes('googleusercontent') &&
              !p.fotoUrl.includes('placehold') &&
              !p.fotoUrl.includes('placeholder') &&
              !p.fotoUrl.includes('default-avatar') &&
              !p.fotoUrl.includes('profile-232')
            )
            .map((p: any) => String(p.fotoUrl))
        ));

        if (validPhotos.length === 0) return;

        const shuffled = [...validPhotos].sort(() => 0.5 - Math.random());
        const initialDisplay: string[] = [];
        for (let i = 0; i < 12; i++) {
          initialDisplay.push(shuffled[i % shuffled.length]);
        }
        const spreadDisplay = initialDisplay.sort(() => 0.5 - Math.random());

        poolRef.current = shuffled;
        visibleSlotsRef.current = [...spreadDisplay];
        setPhotos(spreadDisplay);

        if (validPhotos.length <= 1) return;

        const slotIndices = Array.from({ length: 12 }, (_, i) => i).sort(() => 0.5 - Math.random());
        slotIndices.forEach((slotIdx, order) => {
          const runCycle = () => {
            if (!isMounted) return;
            const pool = poolRef.current;
            const currentSlots = visibleSlotsRef.current;
            const currentUri = currentSlots[slotIdx];

            const visibleCounts: Record<string, number> = {};
            pool.forEach((uri) => { visibleCounts[uri] = 0; });
            currentSlots.forEach((uri) => {
              if (visibleCounts[uri] !== undefined) visibleCounts[uri] += 1;
            });

            let options = pool.filter((uri) => uri !== currentUri);
            if (options.length === 0) {
              options = pool;
            } else {
              const minAppearances = Math.min(...options.map((uri) => visibleCounts[uri] ?? 0));
              options = options.filter((uri) => (visibleCounts[uri] ?? 0) === minAppearances);
            }

            const nextUri = options[Math.floor(Math.random() * options.length)] || currentUri;
            Image.prefetch(nextUri).catch(() => {});

            Animated.timing(opacitiesRef.current[slotIdx], {
              toValue: 0,
              duration: 900,
              useNativeDriver: true,
            }).start(({ finished }) => {
              if (!isMounted || !finished) return;
              visibleSlotsRef.current[slotIdx] = nextUri;
              setPhotos((prev) => {
                const next = [...prev];
                next[slotIdx] = nextUri;
                return next;
              });

              registerTimer(() => {
                if (!isMounted) return;
                Animated.timing(opacitiesRef.current[slotIdx], {
                  toValue: 1,
                  duration: 900,
                  useNativeDriver: true,
                }).start(() => {
                  if (!isMounted) return;
                  const nextWait = Math.random() * 12000 + 10000;
                  registerTimer(runCycle, nextWait);
                });
              }, 80);
            });
          };

          const initialDelay = order === 0 ? 600 : (order * 2200) + (Math.random() * 900);
          registerTimer(runCycle, initialDelay);
        });
      })
      .catch(() => {});

    return () => {
      isMounted = false;
      timers.forEach(clearTimeout);
      opacitiesRef.current.forEach((anim) => anim.stopAnimation());
    };
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: '#FDFAF6' }}>
      <SafeAreaView style={{ flex: 1, backgroundColor: '#FDFAF6' }} edges={['top']}>
        <PublicHeader isScrolled={isScrolled} alwaysLight={true} />
        <YeloScrollView
          refreshColor="#1B4332"
          contentContainerStyle={{ flexGrow: 1, backgroundColor: '#FDFAF6' }}
          onScroll={(e) => setIsScrolled(e.nativeEvent.contentOffset.y > 20)}
          scrollEventThrottle={16}
        >
          <View className="px-[16px] pt-[18px] pb-[28px]">

            {/* 1. HERO CARD VERDE YELO (SEM MOSAICO DENTRO) */}
            <View
              style={{
                backgroundColor: '#1B4332',
                borderRadius: 24,
                padding: 22,
                marginBottom: 24,
              }}
            >
              <View
                style={{
                  alignSelf: 'flex-start',
                  backgroundColor: 'rgba(255, 238, 140, 0.18)',
                  borderColor: 'rgba(255, 238, 140, 0.42)',
                  borderWidth: 1,
                  borderRadius: 999,
                  paddingHorizontal: 12,
                  paddingVertical: 5,
                  marginBottom: 14,
                }}
              >
                <Text className="font-sans font-bold text-[11px] text-[#FFEE8C]">
                  Rede Verificada • 100% CRP Ativo
                </Text>
              </View>

              <Text className="font-title text-white text-[31px] leading-[35px] mb-[12px]">
                Quem vai caminhar com você nessa jornada?
              </Text>

              <Text className="font-sans text-[15px] leading-[23px] mb-[16px]" style={{ color: 'rgba(255,255,255,0.9)' }}>
                A tecnologia aproxima, mas é o ser humano que acolhe. Nossa rede reúne psicólogos reais, diversos e comprometidos em ouvir sua história{' '}
                <Text className="font-bold text-[#FFEE8C]">sem julgamentos</Text>.
              </Text>

              <View className="flex-row flex-wrap mb-[18px]" style={{ gap: 8 }}>
                {['100% CRP Verificado', 'Match em menos de 1 min', 'Online e Presencial'].map((label) => (
                  <View
                    key={label}
                    style={{
                      backgroundColor: 'rgba(255,255,255,0.12)',
                      borderColor: 'rgba(255,255,255,0.22)',
                      borderWidth: 1,
                      borderRadius: 999,
                      paddingHorizontal: 11,
                      paddingVertical: 5,
                    }}
                  >
                    <Text className="font-sans font-semibold text-[11px] text-white">{label}</Text>
                  </View>
                ))}
              </View>

              <TouchableOpacity
                activeOpacity={0.88}
                onPress={() => router.push('/questionario')}
                style={{
                  backgroundColor: '#FFEE8C',
                  borderRadius: 999,
                  paddingVertical: 14,
                  paddingHorizontal: 20,
                  alignItems: 'center',
                }}
              >
                <Text className="font-sans font-extrabold text-[15px] text-[#1B4332]">
                  Começar meu Match →
                </Text>
              </TouchableOpacity>
            </View>

            {/* 2. PILARES DE QUALIDADE E ACOLHIMENTO */}
            <View className="mb-[24px]">
              <Text className="font-sans font-extrabold text-[11px] uppercase tracking-[0.8px] text-[#2D6A4F] mb-[4px] px-[2px]">
                Curadoria e cuidado
              </Text>
              <Text className="font-title text-[#1B4332] text-[24px] leading-[29px] mb-[14px] px-[2px]">
                O que garante uma escolha segura na Yelo
              </Text>

              <View style={{ gap: 14 }}>
                <View className="bg-white rounded-[20px] p-[20px] border border-[#E5E7EB]">
                  <View className="flex-row items-center mb-[10px]" style={{ gap: 12 }}>
                    <View className="w-[46px] h-[46px] rounded-[13px] bg-[#E8F5EE] items-center justify-center">
                      <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="#1B4332" strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
                        <Path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                        <Path d="m9 12 2 2 4-4" />
                      </Svg>
                    </View>
                    <Text className="font-title text-[#1B4332] text-[19px] flex-1">CRP Verificado</Text>
                  </View>
                  <Text className="font-sans text-[#475569] text-[14px] leading-[22px]">
                    Todos os profissionais possuem registro ativo no Conselho Federal de Psicologia (CRP), conferido individualmente antes de entrar na rede.
                  </Text>
                </View>

                <View className="bg-white rounded-[20px] p-[20px] border border-[#E5E7EB]">
                  <View className="flex-row items-center mb-[10px]" style={{ gap: 12 }}>
                    <View className="w-[46px] h-[46px] rounded-[13px] bg-[#FEF3C7] items-center justify-center">
                      <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="#92400E" strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
                        <Path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                        <Circle cx={9} cy={7} r={4} />
                        <Path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                        <Path d="M16 3.13a4 4 0 0 1 0 7.75" />
                      </Svg>
                    </View>
                    <Text className="font-title text-[#1B4332] text-[19px] flex-1">Diversidade e Identificação</Text>
                  </View>
                  <Text className="font-sans text-[#475569] text-[14px] leading-[22px]">
                    Acreditamos que o vínculo começa quando você se sente compreendido. Reunimos profissionais de diferentes vivências, identidades e abordagens clínicas.
                  </Text>
                </View>

                <View className="bg-white rounded-[20px] p-[20px] border border-[#E5E7EB]">
                  <View className="flex-row items-center mb-[10px]" style={{ gap: 12 }}>
                    <View className="w-[46px] h-[46px] rounded-[13px] bg-[#E6F4F1] items-center justify-center">
                      <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="#0F5132" strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
                        <Rect x={3} y={11} width={18} height={11} rx={2} ry={2} />
                        <Path d="M7 11V7a5 5 0 0 1 10 0v4" />
                      </Svg>
                    </View>
                    <Text className="font-title text-[#1B4332] text-[19px] flex-1">Sigilo e Ética Clínica</Text>
                  </View>
                  <Text className="font-sans text-[#475569] text-[14px] leading-[22px]">
                    Seguimos rigorosamente o Código de Ética Profissional do Psicólogo, garantindo privacidade, respeito e um espaço livre de julgamentos.
                  </Text>
                </View>
              </View>
            </View>

            {/* 3. CARD PRÓPRIO DO MOSAICO 3x4 (FORA DO HERO) */}
            <View className="bg-[#F8F3ED] border border-[#ECE4D8] rounded-[24px] p-[20px] mb-[24px]">
              <Text className="font-sans font-extrabold text-[11px] uppercase tracking-[0.8px] text-[#2D6A4F] mb-[4px]">
                Nossa Comunidade
              </Text>
              <Text className="font-title text-[#1B4332] text-[23px] leading-[28px] mb-[10px]">
                Psicólogos reais, diversos e verificados pelo CRP
              </Text>
              <Text className="font-sans text-[#475569] text-[14px] leading-[22px] mb-[16px]">
                Aqui você encontra escuta ativa e acolhimento profissional para lidar com ansiedade, carreira, relacionamentos, autoestima e tantos outros desafios do dia a dia, no formato online ou presencial.
              </Text>

              <View className="flex-row flex-wrap justify-between" style={{ gap }}>
                {Array.from({ length: 12 }).map((_, index) => {
                  const photoUri = photos[index];
                  return (
                    <View
                      key={index}
                      style={{
                        width: itemWidth,
                        height: itemWidth,
                        borderRadius: 10,
                        overflow: 'hidden',
                        backgroundColor: '#E8E1D7',
                      }}
                    >
                      {photoUri ? (
                        <Animated.Image
                          source={{ uri: photoUri }}
                          style={{ width: '100%', height: '100%', opacity: opacitiesRef.current[index] }}
                          resizeMode="cover"
                        />
                      ) : null}
                    </View>
                  );
                })}
              </View>

              <Text className="font-sans text-[12px] font-semibold text-[#64748B] text-center mt-[12px]">
                Psicólogos reais com CRP verificado atendendo em todo o Brasil
              </Text>
            </View>

            {/* 4. COMO FUNCIONA PARA VOCÊ */}
            <View className="bg-white rounded-[22px] p-[20px] border border-[#DCEBE4] mb-[24px]">
              <Text className="font-sans font-extrabold text-[11px] uppercase tracking-[0.8px] text-[#2D6A4F] mb-[4px]">
                Simples e transparente
              </Text>
              <Text className="font-title text-[#1B4332] text-[22px] leading-[27px] mb-[12px]">
                Do primeiro passo à sessão, sem burocracia
              </Text>

              <View className="flex-row flex-wrap mb-[16px]" style={{ gap: 7 }}>
                {['Individual', 'Casal', 'Adolescentes', 'Online ou Presencial'].map((chip) => (
                  <View key={chip} className="bg-[#F4F9F6] border border-[#DCEBE4] rounded-full px-[11px] py-[4px]">
                    <Text className="font-sans font-bold text-[11px] text-[#1B4332]">{chip}</Text>
                  </View>
                ))}
              </View>

              <View style={{ gap: 12 }}>
                {[
                  {
                    num: '01',
                    title: 'Questionário em menos de 1 minuto',
                    desc: 'Conte o que você está vivendo, suas preferências e a faixa de valor que cabe na sua rotina.',
                  },
                  {
                    num: '02',
                    title: 'Match com especialistas compatíveis',
                    desc: 'Nosso algoritmo cruza suas necessidades com psicólogos verificados que realmente atendem o seu perfil.',
                  },
                  {
                    num: '03',
                    title: 'Contato direto no WhatsApp',
                    desc: 'Você escolhe com quem quer conversar e combina horários e valores diretamente com o profissional.',
                  },
                ].map((step) => (
                  <View key={step.num} className="bg-[#FDFAF6] border border-[#ECE6DC] rounded-[16px] p-[16px]">
                    <View className="flex-row items-center mb-[6px]" style={{ gap: 10 }}>
                      <View className="w-[30px] h-[30px] rounded-[9px] bg-[#1B4332] items-center justify-center">
                        <Text className="font-sans font-extrabold text-[12px] text-[#FFEE8C]">{step.num}</Text>
                      </View>
                      <Text className="font-title text-[#1B4332] text-[16px] flex-1 leading-[21px]">{step.title}</Text>
                    </View>
                    <Text className="font-sans text-[#475569] text-[13px] leading-[20px]">{step.desc}</Text>
                  </View>
                ))}
              </View>
            </View>

            {/* 5. CTA DUPLO (PACIENTE + PSICÓLOGO) */}
            <View style={{ gap: 14, marginBottom: 20 }}>
              <View style={{ backgroundColor: '#1B4332', borderRadius: 22, padding: 22 }}>
                <Text className="font-title text-white text-[22px] leading-[27px] mb-[8px]">
                  Encontre o acolhimento que você merece
                </Text>
                <Text className="font-sans text-[14px] leading-[21px] mb-[16px]" style={{ color: 'rgba(255,255,255,0.9)' }}>
                  O match é gratuito, sigiloso e leva menos de 1 minuto. Descubra profissionais compatíveis com o seu momento.
                </Text>
                <TouchableOpacity
                  activeOpacity={0.88}
                  onPress={() => router.push('/questionario')}
                  className="bg-[#FFEE8C] rounded-full py-[13px] px-[22px] items-center"
                >
                  <Text className="font-sans font-extrabold text-[15px] text-[#1B4332]">Começar meu Match →</Text>
                </TouchableOpacity>
              </View>

              <View className="bg-[#F0F7F4] border border-[#C9E0D5] rounded-[22px] p-[22px]">
                <View className="self-start bg-white border border-[#C9E0D5] rounded-full px-[11px] py-[4px] mb-[10px]">
                  <Text className="font-sans font-extrabold text-[10px] uppercase tracking-[0.6px] text-[#1B4332]">
                    Para Psicólogos
                  </Text>
                </View>
                <Text className="font-title text-[#1B4332] text-[20px] leading-[25px] mb-[8px]">
                  É psicólogo(a) e quer fazer parte da Yelo?
                </Text>
                <Text className="font-sans text-[#334155] text-[14px] leading-[21px] mb-[16px]">
                  Receba pacientes alinhados à sua abordagem, sem comissão por sessão e com total autonomia na sua agenda.
                </Text>
                <TouchableOpacity
                  activeOpacity={0.88}
                  onPress={() => router.push('/psi_questionario')}
                  className="bg-[#1B4332] rounded-full py-[13px] px-[22px] items-center"
                >
                  <Text className="font-sans font-bold text-[14px] text-white">Cadastrar como Profissional →</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* 6. AVISO DE CRISE */}
            <View className="bg-[#FEF2F2] border border-[#FECACA] rounded-[16px] p-[14px] items-center">
              <Text className="font-sans text-[12px] leading-[18px] text-[#7F1D1D] text-center">
                Se você está em crise, <Text className="font-bold">não</Text> use este app.{' '}
                <Text
                  className="font-bold underline"
                  onPress={() => Linking.openURL('https://www.yelopsi.com.br/ajuda').catch(() => {})}
                >
                  Estes recursos
                </Text>{' '}
                podem fornecer ajuda imediata.
              </Text>
            </View>
          </View>

          <Footer />
        </YeloScrollView>
        <PublicBottomNav />
      </SafeAreaView>
    </View>
  );
}
