import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, Dimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useRouter, useLocalSearchParams } from 'expo-router';
import Svg, { Path } from 'react-native-svg';
import YeloScrollView from '../../components/YeloScrollView';
import PublicHeader from '../../components/PublicHeader';
import Footer from '../../components/Footer';
import PublicBottomNav from '../../components/PublicBottomNav';

const { width } = Dimensions.get('window');

type TabKey = 'pacientes' | 'psicologos';

interface ToolCardItem {
  slug: string;
  title: string;
  badge: string;
  bgColor: string;
  borderRadiusStyle: any;
  icon: keyof typeof Feather.glyphMap;
  description: string;
  cta: string;
  route: string;
}

const PACIENTES_TOOLS: ToolCardItem[] = [
  {
    slug: 'sos-ansiedade',
    title: 'SOS Ansiedade',
    badge: '2 min • Acalma agora',
    bgColor: '#F8F3ED',
    borderRadiusStyle: { borderTopLeftRadius: 24, borderTopRightRadius: 48, borderBottomRightRadius: 24, borderBottomLeftRadius: 48 },
    icon: 'wind',
    description:
      'Respiração guiada com 3 ritmos clínicos (4-4-6, Quadrada e 4-7-8) para desacelerar crises de ansiedade no seu tempo.',
    cta: 'Iniciar respiração',
    route: '/ferramentas/sos-ansiedade',
  },
  {
    slug: 'teste-terapia',
    title: 'Teste de Abordagem Ideal',
    badge: '7 perguntas • Quiz',
    bgColor: '#E6F4F1',
    borderRadiusStyle: { borderTopLeftRadius: 48, borderTopRightRadius: 24, borderBottomRightRadius: 48, borderBottomLeftRadius: 24 },
    icon: 'compass',
    description:
      'Descubra se o seu momento combina mais com TCC, Psicanálise ou Abordagem Humanista com gráfico de afinidade.',
    cta: 'Descobrir abordagem',
    route: '/ferramentas/teste-terapia',
  },
  {
    slug: 'roda-da-vida',
    title: 'Roda da Vida',
    badge: 'Gráfico interativo',
    bgColor: '#FFF8E1',
    borderRadiusStyle: { borderTopLeftRadius: 24, borderTopRightRadius: 48, borderBottomRightRadius: 24, borderBottomLeftRadius: 48 },
    icon: 'pie-chart',
    description:
      'Mapeie os 6 pilares do seu momento atual e veja automaticamente onde sua energia está fluindo ou pedindo cuidado.',
    cta: 'Avaliar meu momento',
    route: '/ferramentas/roda-da-vida',
  },
];

const PSICOLOGOS_TOOLS: ToolCardItem[] = [
  {
    slug: 'calculadora-psi',
    title: 'Calculadora de Honorários',
    badge: 'Planejamento clínico',
    bgColor: '#F8F3ED',
    borderRadiusStyle: { borderTopLeftRadius: 24, borderTopRightRadius: 48, borderBottomRightRadius: 24, borderBottomLeftRadius: 48 },
    icon: 'sliders',
    description:
      'Calcule o valor sustentável da sessão considerando renda líquida, custos do consultório, ocupação da agenda e férias.',
    cta: 'Calcular honorário',
    route: '/ferramentas/calculadora-psi',
  },
  {
    slug: 'gerador-bio',
    title: 'Gerador de Biografia',
    badge: '3 formatos prontos',
    bgColor: '#E6F4F1',
    borderRadiusStyle: { borderTopLeftRadius: 48, borderTopRightRadius: 24, borderBottomRightRadius: 48, borderBottomLeftRadius: 24 },
    icon: 'edit-3',
    description:
      'Crie em segundos textos éticos e acolhedores para seu perfil na Yelo, WhatsApp Business e bio do Instagram.',
    cta: 'Gerar minha bio',
    route: '/ferramentas/gerador-bio',
  },
];

export default function FerramentasHubScreen() {
  const router = useRouter();
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const [activeTab, setActiveTab] = useState<TabKey>('pacientes');
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    if (tab === 'psicologos') {
      setActiveTab('psicologos');
    }
  }, [tab]);

  const tools = activeTab === 'pacientes' ? PACIENTES_TOOLS : PSICOLOGOS_TOOLS;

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
            {/* HERO VERDE + ONDA BRANCA (Paridade FAQ) */}
            <View className="bg-[#1B4332] pt-[32px] relative z-10">
              <View className="px-5 pb-[84px] items-center">
                <View className="bg-[#FFEE8C]/15 border border-[#FFEE8C]/40 px-3.5 py-1 rounded-full mb-3.5">
                  <Text className="font-sans font-bold text-[#FFEE8C] text-[12px]">
                    100% Gratuito • Yelo
                  </Text>
                </View>

                <Text className="font-title text-[34px] text-white text-center mb-3 leading-tight font-black">
                  Ferramentas Gratuitas Yelo
                </Text>
                <Text className="font-sans text-[15.5px] text-white/90 text-center px-2 leading-relaxed max-w-[340px]">
                  Recursos práticos para cuidar do seu equilíbrio emocional ou fortalecer a sua prática como psicólogo.
                </Text>

                {/* Toggle segmentado */}
                <View className="flex-row w-full max-w-[360px] bg-white/10 border border-white/20 rounded-full p-1 mt-7">
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={() => setActiveTab('pacientes')}
                    className={`flex-1 flex-row items-center justify-center gap-1.5 py-2.5 rounded-full ${
                      activeTab === 'pacientes' ? 'bg-[#FFEE8C]' : 'bg-transparent'
                    }`}
                  >
                    <Text
                      className={`font-sans font-bold text-[13.5px] ${
                        activeTab === 'pacientes' ? 'text-[#1B4332]' : 'text-white/90'
                      }`}
                    >
                      Para Você
                    </Text>
                    <View className={`px-1.5 py-0.5 rounded-full ${activeTab === 'pacientes' ? 'bg-[#1B4332]/15' : 'bg-white/15'}`}>
                      <Text className={`font-sans font-bold text-[11px] ${activeTab === 'pacientes' ? 'text-[#1B4332]' : 'text-white'}`}>
                        3
                      </Text>
                    </View>
                  </TouchableOpacity>

                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={() => setActiveTab('psicologos')}
                    className={`flex-1 flex-row items-center justify-center gap-1.5 py-2.5 rounded-full ${
                      activeTab === 'psicologos' ? 'bg-[#FFEE8C]' : 'bg-transparent'
                    }`}
                  >
                    <Text
                      className={`font-sans font-bold text-[13.5px] ${
                        activeTab === 'psicologos' ? 'text-[#1B4332]' : 'text-white/90'
                      }`}
                    >
                      Para Psicólogos
                    </Text>
                    <View className={`px-1.5 py-0.5 rounded-full ${activeTab === 'psicologos' ? 'bg-[#1B4332]/15' : 'bg-white/15'}`}>
                      <Text className={`font-sans font-bold text-[11px] ${activeTab === 'psicologos' ? 'text-[#1B4332]' : 'text-white'}`}>
                        2
                      </Text>
                    </View>
                  </TouchableOpacity>
                </View>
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

            {/* CONTEÚDO SOBRE FUNDO BRANCO */}
            <View className="px-5 pt-6 pb-[80px] max-w-[900px] mx-auto w-full gap-4">
              {tools.map((item) => (
                <TouchableOpacity
                  key={item.slug}
                  activeOpacity={0.86}
                  onPress={() => router.push(item.route as any)}
                  style={[
                    {
                      backgroundColor: item.bgColor,
                      borderWidth: 1,
                      borderColor: 'rgba(0,0,0,0.03)',
                      padding: 24,
                      shadowColor: '#000',
                      shadowOffset: { width: 0, height: 6 },
                      shadowOpacity: 0.05,
                      shadowRadius: 16,
                      elevation: 2,
                    },
                    item.borderRadiusStyle,
                  ]}
                >
                  <View className="flex-row items-center justify-between mb-3.5">
                    <View
                      className="w-12 h-12 rounded-[16px] bg-white items-center justify-center"
                      style={{
                        shadowColor: '#000',
                        shadowOffset: { width: 0, height: 3 },
                        shadowOpacity: 0.05,
                        shadowRadius: 8,
                        elevation: 1,
                      }}
                    >
                      <Feather name={item.icon} size={22} color="#1B4332" />
                    </View>
                    <View className="bg-white/85 px-3 py-1 rounded-full">
                      <Text className="font-sans font-bold text-[#1B4332] text-[11.5px]">
                        {item.badge}
                      </Text>
                    </View>
                  </View>

                  <Text className="font-title text-[#1B4332] text-[21px] leading-[26px] mb-2">
                    {item.title}
                  </Text>
                  <Text className="font-sans text-[#4B5563] text-[14px] leading-[21px] mb-4">
                    {item.description}
                  </Text>

                  <View className="bg-[#1B4332] rounded-full px-4 py-3 flex-row items-center justify-between">
                    <Text className="font-sans font-bold text-white text-[13.5px]">{item.cta}</Text>
                    <Feather name="arrow-right" size={16} color="#FFEE8C" />
                  </View>
                </TouchableOpacity>
              ))}

              {/* CTA orgânico estilo FAQ */}
              <View
                className="bg-[#F8F3ED] p-7 items-center mt-4 border border-black/5"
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
                {activeTab === 'pacientes' ? (
                  <>
                    <Text className="font-title text-[22px] text-[#1B4332] mb-2 text-center">
                      Quer dar o próximo passo com acompanhamento?
                    </Text>
                    <Text className="font-sans text-[#555] mb-5 text-center leading-relaxed text-[14px]">
                      Em 1 minuto no Match Inteligente da Yelo você recebe até 3 psicólogos com CRP verificado alinhados ao seu momento.
                    </Text>
                    <TouchableOpacity
                      activeOpacity={0.85}
                      onPress={() => router.push('/questionario')}
                      className="bg-[#1B4332] py-3.5 px-7 rounded-full"
                    >
                      <Text className="font-black text-white text-[15px]">Fazer Match gratuito</Text>
                    </TouchableOpacity>
                  </>
                ) : (
                  <>
                    <Text className="font-title text-[22px] text-[#1B4332] mb-2 text-center">
                      Atue na Yelo sem comissão por sessão
                    </Text>
                    <Text className="font-sans text-[#555] mb-5 text-center leading-relaxed text-[14px]">
                      Tenha perfil verificado no CRP, gestão clínica, fórum exclusivo de colegas e pacientes pelo Match Inteligente.
                    </Text>
                    <TouchableOpacity
                      activeOpacity={0.85}
                      onPress={() => router.push('/profissionais')}
                      className="bg-[#1B4332] py-3.5 px-7 rounded-full"
                    >
                      <Text className="font-black text-white text-[15px]">Conhecer plano para psicólogos</Text>
                    </TouchableOpacity>
                  </>
                )}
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
