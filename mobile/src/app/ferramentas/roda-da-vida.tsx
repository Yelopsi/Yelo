import React, { useState } from 'react';
import { View, Text, TouchableOpacity, Dimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import Slider from '@react-native-community/slider';
import Svg, { Path, Polygon, Line, Circle, Text as SvgText } from 'react-native-svg';
import YeloScrollView from '../../components/YeloScrollView';
import PublicHeader from '../../components/PublicHeader';
import Footer from '../../components/Footer';
import PublicBottomNav from '../../components/PublicBottomNav';
import { goBackOrHome } from '../../utils/navigation';

const { width } = Dimensions.get('window');

const PILLARS = [
  { label: 'Saúde Física e Disposição', short: 'Física', summaryName: 'Saúde Física', icon: 'activity' as const },
  { label: 'Saúde Mental e Emocional', short: 'Mental', summaryName: 'Saúde Mental', icon: 'heart' as const },
  { label: 'Relacionamentos e Família', short: 'Relações', summaryName: 'Relacionamentos', icon: 'users' as const },
  { label: 'Carreira e Estudos', short: 'Carreira', summaryName: 'Carreira', icon: 'briefcase' as const },
  { label: 'Finanças', short: 'Finanças', summaryName: 'Finanças', icon: 'dollar-sign' as const },
  { label: 'Lazer e Hobbies', short: 'Lazer', summaryName: 'Lazer', icon: 'sun' as const },
];

function getScorePillColors(score: number) {
  if (score <= 4) return { bg: '#FEF3C7', text: '#92400E' };
  if (score <= 7) return { bg: '#FFEE8C', text: '#1B4332' };
  return { bg: '#D8F3DC', text: '#1B4332' };
}

export default function RodaDaVida() {
  const router = useRouter();
  const [isScrolled, setIsScrolled] = useState(false);
  const [values, setValues] = useState([5, 5, 5, 5, 5, 5]);

  const updateValue = (index: number, val: number) => {
    const next = [...values];
    next[index] = Math.round(val);
    setValues(next);
  };

  const resetValues = () => setValues([5, 5, 5, 5, 5, 5]);

  const size = Math.min(320, width - 64);
  const center = size / 2;
  const maxRadius = center - 48;

  const getCoords = (value: number, index: number) => {
    const angle = (Math.PI * 2 * index) / 6 - Math.PI / 2;
    const radius = (value / 10) * maxRadius;
    return {
      x: center + radius * Math.cos(angle),
      y: center + radius * Math.sin(angle),
    };
  };

  const polygonPoints = values
    .map((val, i) => {
      const { x, y } = getCoords(val, i);
      return `${x},${y}`;
    })
    .join(' ');

  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  const minAreas = PILLARS.filter((_, i) => values[i] === minVal).map((p) => p.summaryName);
  const maxAreas = PILLARS.filter((_, i) => values[i] === maxVal).map((p) => p.summaryName);

  let summaryMessage = '';
  if (maxVal === minVal) {
    if (avg >= 8) {
      summaryMessage = `Sua média geral é ${avg.toFixed(1)}. Você mantém um nível alto e equilibrado em todos os pilares avaliados.`;
    } else if (avg >= 5) {
      summaryMessage = `Sua média geral é ${avg.toFixed(1)}. Há estabilidade entre as áreas, com espaço para escolher 1 pilar prioritário e ganhar fôlego.`;
    } else {
      summaryMessage = `Sua média geral é ${avg.toFixed(1)}. Várias áreas estão sobrecarregadas ao mesmo tempo — vale olhar com carinho e buscar apoio para reorganizar prioridades.`;
    }
  } else {
    summaryMessage = `Sua média geral é ${avg.toFixed(1)}. Você está indo bem em ${maxAreas.join(' e ')} (${maxVal}/10), enquanto ${minAreas.join(' e ')} (${minVal}/10) ${minAreas.length > 1 ? 'estão pedindo' : 'está pedindo'} mais atenção no momento.`;
  }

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
                  Sua Roda da Vida
                </Text>
                <Text className="font-sans text-[15.5px] text-white/90 text-center px-2 leading-relaxed max-w-[330px]">
                  Dê uma nota de 1 a 10 para cada pilar e visualize onde sua energia está equilibrada ou pedindo cuidado.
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

            {/* CONTEÚDO SOBRE FUNDO BRANCO */}
            <View className="px-5 pt-4 pb-[80px] max-w-[900px] mx-auto w-full gap-5">
              {/* Sliders */}
              <View
                className="bg-white rounded-[24px] p-5 border border-[#1B4332]/10"
                style={{
                  shadowColor: '#000',
                  shadowOffset: { width: 0, height: 6 },
                  shadowOpacity: 0.05,
                  shadowRadius: 16,
                  elevation: 2,
                }}
              >
                <View className="flex-row items-center justify-between mb-4">
                  <View className="flex-1 pr-2">
                    <Text className="font-title text-[#1B4332] text-[20px]">Avalie seu momento</Text>
                    <Text className="font-sans text-[#6B7280] text-[12.5px] mt-0.5">
                      Ajuste cada área conforme sua percepção atual.
                    </Text>
                  </View>
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={resetValues}
                    className="bg-[#F8F3ED] border border-[#1B4332]/15 px-3 py-1.5 rounded-full"
                  >
                    <Text className="font-sans font-bold text-[#1B4332] text-[11.5px]">Resetar (5)</Text>
                  </TouchableOpacity>
                </View>

                {PILLARS.map((pillar, idx) => {
                  const score = values[idx];
                  const pill = getScorePillColors(score);
                  return (
                    <View key={pillar.short} className="mb-3.5">
                      <View className="flex-row justify-between items-center mb-1">
                        <View className="flex-row items-center gap-2 flex-1 pr-2">
                          <Feather name={pillar.icon} size={15} color="#1B4332" />
                          <Text className="font-sans font-semibold text-[#1F2937] text-[13.5px]">
                            {pillar.label}
                          </Text>
                        </View>
                        <View style={{ backgroundColor: pill.bg }} className="px-2.5 py-0.5 rounded-full min-w-[34px] items-center">
                          <Text style={{ color: pill.text }} className="font-sans font-bold text-[12.5px]">
                            {score}
                          </Text>
                        </View>
                      </View>
                      <Slider
                        style={{ width: '100%', height: 34 }}
                        minimumValue={1}
                        maximumValue={10}
                        step={1}
                        value={score}
                        onValueChange={(val) => updateValue(idx, val)}
                        minimumTrackTintColor="#1B4332"
                        maximumTrackTintColor="#E5E7EB"
                        thumbTintColor="#FFEE8C"
                      />
                    </View>
                  );
                })}
              </View>

              {/* Radar Chart */}
              <View
                className="bg-white rounded-[24px] p-5 border border-[#1B4332]/10 items-center"
                style={{
                  shadowColor: '#000',
                  shadowOffset: { width: 0, height: 6 },
                  shadowOpacity: 0.05,
                  shadowRadius: 16,
                  elevation: 2,
                }}
              >
                <View className="w-full flex-row items-center justify-between flex-wrap gap-2 pb-4 mb-3 border-b border-[#1B4332]/10">
                  <View>
                    <Text className="font-sans font-bold text-[#6B7280] text-[11px] uppercase tracking-wider">
                      Média geral
                    </Text>
                    <Text className="font-title text-[#1B4332] text-[26px] leading-[30px]">
                      {avg.toFixed(1)} / 10
                    </Text>
                  </View>

                  <View className="flex-row flex-wrap gap-1.5 justify-end flex-1">
                    <View className="bg-[#E6F4F1] px-2.5 py-1 rounded-full">
                      <Text className="font-sans font-bold text-[#1B4332] text-[11px]">
                        {maxVal === minVal
                          ? `Todas em ${avg.toFixed(0)}/10`
                          : `Forte: ${maxAreas[0]} (${maxVal})`}
                      </Text>
                    </View>
                    {maxVal !== minVal && (
                      <View className="bg-[#FFF8E1] px-2.5 py-1 rounded-full">
                        <Text className="font-sans font-bold text-[#92400E] text-[11px]">
                          Atenção: {minAreas[0]} ({minVal})
                        </Text>
                      </View>
                    )}
                  </View>
                </View>

                <Svg width={size} height={size}>
                  {[2, 4, 6, 8, 10].map((level) => {
                    const r = (level / 10) * maxRadius;
                    const pts = Array.from({ length: 6 })
                      .map((_, i) => {
                        const angle = (Math.PI * 2 * i) / 6 - Math.PI / 2;
                        return `${center + r * Math.cos(angle)},${center + r * Math.sin(angle)}`;
                      })
                      .join(' ');
                    return <Polygon key={level} points={pts} stroke="rgba(27,67,50,0.1)" strokeWidth="1" fill="none" />;
                  })}

                  {Array.from({ length: 6 }).map((_, i) => {
                    const { x, y } = getCoords(10, i);
                    return <Line key={i} x1={center} y1={center} x2={x} y2={y} stroke="rgba(27,67,50,0.1)" strokeWidth="1" />;
                  })}

                  <Polygon points={polygonPoints} fill="rgba(27, 67, 50, 0.2)" stroke="#1B4332" strokeWidth="2.5" />

                  {values.map((val, i) => {
                    const { x, y } = getCoords(val, i);
                    return <Circle key={i} cx={x} cy={y} r="5" fill="#FFEE8C" stroke="#1B4332" strokeWidth="2" />;
                  })}

                  {PILLARS.map((pillar, i) => {
                    const angle = (Math.PI * 2 * i) / 6 - Math.PI / 2;
                    const r = maxRadius + 22;
                    const x = center + r * Math.cos(angle);
                    const y = center + r * Math.sin(angle);
                    let textAnchor: 'start' | 'middle' | 'end' = 'middle';
                    if (Math.abs(Math.cos(angle)) > 0.15) {
                      textAnchor = Math.cos(angle) > 0 ? 'start' : 'end';
                    }
                    return (
                      <SvgText key={pillar.short} x={x} y={y + 4} fontSize="11" fontWeight="700" fill="#1B4332" textAnchor={textAnchor}>
                        {pillar.short}
                      </SvgText>
                    );
                  })}
                </Svg>
              </View>

              {/* Análise do momento */}
              <View className="bg-[#F8F3ED] rounded-[22px] p-5 border border-[#1B4332]/10 border-l-[5px] border-l-[#FFEE8C]">
                <Text className="font-title text-[#1B4332] text-[19px] mb-2">
                  Análise do seu momento
                </Text>
                <Text className="font-sans text-[#374151] text-[14px] leading-[21px]">
                  {summaryMessage}
                </Text>
                {minVal <= 4 && maxVal > minVal && (
                  <View className="bg-white rounded-[14px] p-3.5 mt-3">
                    <Text className="font-sans text-[#4B5563] text-[12.5px] leading-[18px]">
                      Dica clínica: uma área muito baixa costuma drenar energia das outras. Pequenos ajustes práticos justamente no ponto mais frágil tendem a destravar o restante.
                    </Text>
                  </View>
                )}
              </View>

              {/* CTA orgânico estilo FAQ */}
              <View
                className="bg-[#E6F4F1] p-7 items-center mt-2 border border-black/5"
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
                  Quer cuidar das áreas que puxaram sua nota para baixo?
                </Text>
                <Text className="font-sans text-[#555] mb-5 text-center leading-relaxed text-[14px]">
                  No Match Inteligente da Yelo você encontra até 3 psicólogos com CRP ativo alinhados às suas prioridades e orçamento.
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
