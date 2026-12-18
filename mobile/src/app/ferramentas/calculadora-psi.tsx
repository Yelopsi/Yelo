import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  Dimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import Slider from '@react-native-community/slider';
import Svg, { Path } from 'react-native-svg';
import YeloScrollView from '../../components/YeloScrollView';
import PublicHeader from '../../components/PublicHeader';
import Footer from '../../components/Footer';
import PublicBottomNav from '../../components/PublicBottomNav';
import { goBackOrHome } from '../../utils/navigation';

const { width } = Dimensions.get('window');

export default function CalculadoraPsi() {
  const router = useRouter();
  const [isScrolled, setIsScrolled] = useState(false);

  const [renda, setRenda] = useState('5000');
  const [custos, setCustos] = useState('800');
  const [horas, setHoras] = useState(20);
  const [ocupacao, setOcupacao] = useState(75);
  const [ferias, setFerias] = useState(4);

  const formatCurrency = (val: number) =>
    val.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  const { sessoesPorMes, faturamentoMeta, valorSessao, summaryText } = useMemo(() => {
    const numRenda = Math.max(0, parseFloat(renda) || 0);
    const numCustos = Math.max(0, parseFloat(custos) || 0);

    const semanasUteisMes = Math.max(1, (52 - ferias) / 12);
    const sessoes = Math.max(1, Math.floor(horas * semanasUteisMes * (ocupacao / 100)));
    const bruto = numRenda + numCustos;
    const valor = bruto / sessoes;

    const mediaMercado = 150;
    let summary = '';
    if (valor > mediaMercado * 1.3) {
      summary = `O valor ideal (${formatCurrency(valor)}) está acima da média de referência (${formatCurrency(mediaMercado)}). É viável, especialmente com nicho bem definido, prova social e posicionamento claro.`;
    } else if (valor < mediaMercado * 0.7) {
      summary = `O valor calculado (${formatCurrency(valor)}) está abaixo da média de mercado (${formatCurrency(mediaMercado)}). Você alcança sua meta com menos atrito, e pode avaliar um ajuste gradual para valorizar sua hora clínica.`;
    } else {
      summary = `Excelente equilíbrio: ${formatCurrency(valor)} está alinhado com a faixa mais buscada na Yelo (em torno de ${formatCurrency(mediaMercado)}), mantendo sua meta realista e sustentável.`;
    }

    return {
      sessoesPorMes: sessoes,
      faturamentoMeta: bruto,
      valorSessao: valor,
      summaryText: summary,
    };
  }, [renda, custos, horas, ocupacao, ferias]);

  return (
    <View style={{ flex: 1, backgroundColor: '#1B4332' }}>
      <SafeAreaView style={{ flex: 1, backgroundColor: isScrolled ? '#ffffff' : '#1B4332' }} edges={['top']}>
        <PublicHeader isScrolled={isScrolled} />

        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1">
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
                    Calculadora de Honorários
                  </Text>
                  <Text className="font-sans text-[15.5px] text-white/90 text-center px-2 leading-relaxed max-w-[330px]">
                    Descubra o valor realista por sessão considerando sua meta líquida, despesas do consultório, ocupação e férias anuais.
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
              <View className="px-5 pt-4 pb-[80px] max-w-[900px] mx-auto w-full gap-5">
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
                  <Text className="font-title text-[#1B4332] text-[20px] mb-1">
                    Seus objetivos e estrutura
                  </Text>
                  <Text className="font-sans text-[#6B7280] text-[12.5px] mb-5">
                    Os valores atualizam em tempo real conforme você ajusta os parâmetros.
                  </Text>

                  <View className="mb-4">
                    <Text className="font-sans font-semibold text-[#1F2937] text-[13.5px] mb-2">
                      Renda líquida desejada / mês
                    </Text>
                    <View className="flex-row items-center bg-[#FDFAF6] border border-[#E2E8F0] rounded-[14px] overflow-hidden">
                      <View className="bg-[#F3EDE4] px-4 py-3.5 border-r border-[#E2E8F0]">
                        <Text className="font-sans font-bold text-[#1B4332] text-[14px]">R$</Text>
                      </View>
                      <TextInput
                        className="flex-1 px-4 py-3 font-sans font-semibold text-[16px] text-[#111827]"
                        keyboardType="numeric"
                        value={renda}
                        onChangeText={setRenda}
                      />
                    </View>
                  </View>

                  <View className="mb-5">
                    <Text className="font-sans font-semibold text-[#1F2937] text-[13.5px] mb-2">
                      Custos mensais do consultório
                    </Text>
                    <View className="flex-row items-center bg-[#FDFAF6] border border-[#E2E8F0] rounded-[14px] overflow-hidden">
                      <View className="bg-[#F3EDE4] px-4 py-3.5 border-r border-[#E2E8F0]">
                        <Text className="font-sans font-bold text-[#1B4332] text-[14px]">R$</Text>
                      </View>
                      <TextInput
                        className="flex-1 px-4 py-3 font-sans font-semibold text-[16px] text-[#111827]"
                        keyboardType="numeric"
                        placeholder="Aluguel, supervisão..."
                        placeholderTextColor="#9CA3AF"
                        value={custos}
                        onChangeText={setCustos}
                      />
                    </View>
                    <Text className="font-sans text-[11.5px] text-[#6B7280] mt-1.5">
                      Sublocação, supervisão, CRP, contabilidade e internet.
                    </Text>
                  </View>

                  <View className="mb-4">
                    <View className="flex-row justify-between items-center mb-1">
                      <Text className="font-sans font-semibold text-[#1F2937] text-[13.5px]">
                        Horas clínicas por semana
                      </Text>
                      <View className="bg-[#FFEE8C] px-3 py-1 rounded-full">
                        <Text className="font-sans font-bold text-[#1B4332] text-[13px]">{horas}h</Text>
                      </View>
                    </View>
                    <Slider
                      style={{ width: '100%', height: 36 }}
                      minimumValue={5}
                      maximumValue={40}
                      step={1}
                      value={horas}
                      onValueChange={(v) => setHoras(Math.round(v))}
                      minimumTrackTintColor="#1B4332"
                      maximumTrackTintColor="#E5E7EB"
                      thumbTintColor="#FFEE8C"
                    />
                  </View>

                  <View className="bg-[#F8F3ED] border border-[#1B4332]/10 rounded-[18px] p-4 gap-3 mb-5">
                    <View>
                      <View className="flex-row justify-between items-center mb-1">
                        <Text className="font-sans font-semibold text-[#1F2937] text-[13px]">
                          Taxa de ocupação
                        </Text>
                        <View className="bg-[#FFEE8C] px-2.5 py-0.5 rounded-full">
                          <Text className="font-sans font-bold text-[#1B4332] text-[12px]">{ocupacao}%</Text>
                        </View>
                      </View>
                      <Slider
                        style={{ width: '100%', height: 34 }}
                        minimumValue={50}
                        maximumValue={100}
                        step={5}
                        value={ocupacao}
                        onValueChange={(v) => setOcupacao(Math.round(v))}
                        minimumTrackTintColor="#1B4332"
                        maximumTrackTintColor="#E5E7EB"
                        thumbTintColor="#FFEE8C"
                      />
                    </View>

                    <View>
                      <View className="flex-row justify-between items-center mb-1">
                        <Text className="font-sans font-semibold text-[#1F2937] text-[13px]">
                          Férias no ano
                        </Text>
                        <View className="bg-[#FFEE8C] px-2.5 py-0.5 rounded-full">
                          <Text className="font-sans font-bold text-[#1B4332] text-[12px]">{ferias} sem</Text>
                        </View>
                      </View>
                      <Slider
                        style={{ width: '100%', height: 34 }}
                        minimumValue={0}
                        maximumValue={8}
                        step={1}
                        value={ferias}
                        onValueChange={(v) => setFerias(Math.round(v))}
                        minimumTrackTintColor="#1B4332"
                        maximumTrackTintColor="#E5E7EB"
                        thumbTintColor="#FFEE8C"
                      />
                    </View>
                  </View>

                  {/* Mini-KPIs */}
                  <View className="flex-row gap-2.5 mb-4">
                    <View className="flex-1 bg-[#FDFAF6] border border-[#1B4332]/10 rounded-[16px] p-3.5">
                      <Text className="font-sans font-bold text-[#6B7280] text-[10.5px] uppercase mb-1">
                        Sessões / mês
                      </Text>
                      <Text className="font-title text-[#1B4332] text-[20px]">{sessoesPorMes}</Text>
                      <Text className="font-sans text-[#6B7280] text-[11px] mt-0.5">{ocupacao}% ocupação</Text>
                    </View>

                    <View className="flex-1 bg-[#FDFAF6] border border-[#1B4332]/10 rounded-[16px] p-3.5">
                      <Text className="font-sans font-bold text-[#6B7280] text-[10.5px] uppercase mb-1">
                        Meta bruta
                      </Text>
                      <Text className="font-title text-[#1B4332] text-[20px]">{formatCurrency(faturamentoMeta)}</Text>
                      <Text className="font-sans text-[#6B7280] text-[11px] mt-0.5">Renda + custos</Text>
                    </View>
                  </View>

                  {/* Card Resultado Inline */}
                  <View className="bg-[#1B4332] rounded-[22px] p-5 mb-4">
                    <Text className="font-sans font-bold text-white/75 text-[11px] uppercase tracking-wider">
                      Valor sugerido por sessão
                    </Text>
                    <Text className="font-title text-[#FFEE8C] text-[30px] leading-[36px] mt-1 mb-4">
                      {formatCurrency(valorSessao)}
                    </Text>
                    <TouchableOpacity
                      activeOpacity={0.85}
                      onPress={() => router.push('/psi_questionario')}
                      className="bg-[#FFEE8C] py-3.5 px-5 rounded-full flex-row items-center justify-center gap-2"
                    >
                      <Text className="font-sans font-bold text-[#1B4332] text-[14px]">
                        Captar pacientes agora
                      </Text>
                      <Feather name="arrow-right" size={15} color="#1B4332" />
                    </TouchableOpacity>
                  </View>

                  {/* Análise */}
                  <View className="bg-[#F8F3ED] border border-[#1B4332]/10 border-l-[5px] border-l-[#FFEE8C] rounded-[18px] p-4">
                    <Text className="font-title text-[#1B4332] text-[17px] mb-1.5">
                      Análise da sua Meta
                    </Text>
                    <Text className="font-sans text-[#374151] text-[13.5px] leading-[20px]">
                      {summaryText}
                    </Text>
                    {horas >= 35 && (
                      <View className="bg-[#FEF2F2] rounded-[12px] p-3 mt-3">
                        <Text className="font-sans font-semibold text-[#991B1B] text-[12px] leading-[17px]">
                          Atenção: carga clínica igual ou superior a 35h/semana exige reserva de agenda para evoluções, supervisão e descanso.
                        </Text>
                      </View>
                    )}
                  </View>
                </View>

                {/* CTA orgânico estilo FAQ */}
                <View
                  className="bg-[#F8F3ED] p-7 items-center border border-black/5"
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
                    Preencha sua agenda sem pagar comissão
                  </Text>
                  <Text className="font-sans text-[#555] mb-5 text-center leading-relaxed text-[14px]">
                    Na Yelo você define seus honorários com autonomia e recebe pacientes qualificados direto no seu WhatsApp.
                  </Text>
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={() => router.push('/profissionais')}
                    className="bg-[#1B4332] py-3.5 px-7 rounded-full"
                  >
                    <Text className="font-black text-white text-[15px]">Conhecer plano para psicólogos</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* RODAPÉ GLOBAL */}
              <Footer />
            </View>
          </YeloScrollView>
        </KeyboardAvoidingView>

        <PublicBottomNav />
      </SafeAreaView>
    </View>
  );
}
