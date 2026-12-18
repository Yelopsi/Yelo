import React, { useState } from 'react';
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
import * as Clipboard from 'expo-clipboard';
import Svg, { Path } from 'react-native-svg';
import YeloScrollView from '../../components/YeloScrollView';
import PublicHeader from '../../components/PublicHeader';
import Footer from '../../components/Footer';
import PublicBottomNav from '../../components/PublicBottomNav';
import { goBackOrHome } from '../../utils/navigation';
import { showGlobalToast } from '../../contexts/ToastContext';

const { width } = Dimensions.get('window');

interface BioVariant {
  id: string;
  label: string;
  borderColor: string;
  text: string;
  isInstagram?: boolean;
}

export default function GeradorBio() {
  const router = useRouter();
  const [isScrolled, setIsScrolled] = useState(false);

  const [nome, setNome] = useState('');
  const [crp, setCrp] = useState('');
  const [publico, setPublico] = useState('');
  const [abordagem, setAbordagem] = useState('');
  const [beneficio, setBeneficio] = useState('');
  const [bios, setBios] = useState<BioVariant[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const gerarBios = () => {
    const n = nome.trim() || 'Psicólogo(a)';
    const c = crp.trim();
    const p = publico.trim() || 'adultos e jovens';
    const a = abordagem.trim() || 'psicoterapia clínica';
    const b = beneficio.trim() || 'cuidar da sua saúde emocional com mais clareza';

    const crpSuffix = c ? ` (${c})` : '';
    const crpLine = c ? ` | ${c}` : '';

    const txt1 = `Olá! Sou ${n}${crpSuffix}. Meu trabalho é oferecer um espaço de escuta ética, segura e sem julgamentos para acompanhar ${p}. A partir da ${a}, caminhamos juntos para ${b}. Se fizer sentido para você, será um prazer conversarmos na primeira sessão.`;
    const txt2 = `${n}${crpLine}\nAtendimento psicológico para ${p} com base em ${a}.\nFoco clínico em ajudar você a ${b}.\nHorários e dúvidas diretamente por aqui.`;
    const txt3 = `Psicologia${crpLine}\nPara ${p} • ${a}\nAjudando você a ${b}\nAgende sua sessão no link abaixo`;

    setBios([
      {
        id: 'bio-1',
        label: 'Opção 1 • Acolhedora (Perfil Yelo / Site)',
        borderColor: '#FFEE8C',
        text: txt1,
      },
      {
        id: 'bio-2',
        label: 'Opção 2 • Direta (WhatsApp Business)',
        borderColor: '#2D6A4F',
        text: txt2,
      },
      {
        id: 'bio-3',
        label: 'Opção 3 • Enxuta (Bio Instagram)',
        borderColor: '#1B4332',
        text: txt3,
        isInstagram: true,
      },
    ]);

    showGlobalToast('3 opções de biografia geradas logo abaixo!', 'success');
  };

  const copiarBio = async (item: BioVariant) => {
    await Clipboard.setStringAsync(item.text);
    setCopiedId(item.id);
    showGlobalToast('Biografia copiada para a área de transferência!', 'success');
    setTimeout(() => {
      setCopiedId((prev) => (prev === item.id ? null : prev));
    }, 1800);
  };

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
                    Gerador de Biografia
                  </Text>
                  <Text className="font-sans text-[15.5px] text-white/90 text-center px-2 leading-relaxed max-w-[330px]">
                    Monte em segundos 3 versões de apresentação acolhedoras e éticas para seu perfil na Yelo, WhatsApp e Instagram.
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
                    Conte sobre sua atuação
                  </Text>
                  <Text className="font-sans text-[#6B7280] text-[12.5px] mb-5">
                    Preencha os campos principais e gere 3 formatos prontos para copiar.
                  </Text>

                  <View className="mb-3.5">
                    <Text className="font-sans font-semibold text-[#1F2937] text-[13.5px] mb-1.5">
                      Nome ou como prefere ser chamado(a)
                    </Text>
                    <TextInput
                      className="bg-[#FDFAF6] border border-[#E2E8F0] rounded-[14px] px-4 py-3 font-sans text-[14.5px] text-[#111827]"
                      placeholder="Ex: Maria Silva ou Psi João Santos"
                      placeholderTextColor="#9CA3AF"
                      autoCapitalize="words"
                      value={nome}
                      onChangeText={setNome}
                    />
                  </View>

                  <View className="mb-3.5">
                    <Text className="font-sans font-semibold text-[#1F2937] text-[13.5px] mb-1.5">
                      CRP (opcional)
                    </Text>
                    <TextInput
                      className="bg-[#FDFAF6] border border-[#E2E8F0] rounded-[14px] px-4 py-3 font-sans text-[14.5px] text-[#111827]"
                      placeholder="Ex: CRP 06/123456"
                      placeholderTextColor="#9CA3AF"
                      autoCapitalize="characters"
                      value={crp}
                      onChangeText={setCrp}
                    />
                  </View>

                  <View className="mb-3.5">
                    <Text className="font-sans font-semibold text-[#1F2937] text-[13.5px] mb-1.5">
                      Público que você atende
                    </Text>
                    <TextInput
                      className="bg-[#FDFAF6] border border-[#E2E8F0] rounded-[14px] px-4 py-3 font-sans text-[14.5px] text-[#111827]"
                      placeholder="Ex: adultos com ansiedade, casais, adolescentes"
                      placeholderTextColor="#9CA3AF"
                      autoCapitalize="sentences"
                      value={publico}
                      onChangeText={setPublico}
                    />
                  </View>

                  <View className="mb-3.5">
                    <Text className="font-sans font-semibold text-[#1F2937] text-[13.5px] mb-1.5">
                      Principal abordagem ou foco
                    </Text>
                    <TextInput
                      className="bg-[#FDFAF6] border border-[#E2E8F0] rounded-[14px] px-4 py-3 font-sans text-[14.5px] text-[#111827]"
                      placeholder="Ex: TCC, Psicanálise, Gestalt-terapia"
                      placeholderTextColor="#9CA3AF"
                      autoCapitalize="sentences"
                      value={abordagem}
                      onChangeText={setAbordagem}
                    />
                  </View>

                  <View className="mb-5">
                    <Text className="font-sans font-semibold text-[#1F2937] text-[13.5px] mb-1.5">
                      O que você ajuda o paciente a construir
                    </Text>
                    <TextInput
                      className="bg-[#FDFAF6] border border-[#E2E8F0] rounded-[14px] px-4 py-3 font-sans text-[14.5px] text-[#111827]"
                      placeholder="Ex: lidar melhor com a ansiedade e fortalecer limites"
                      placeholderTextColor="#9CA3AF"
                      autoCapitalize="sentences"
                      value={beneficio}
                      onChangeText={setBeneficio}
                    />
                  </View>

                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={gerarBios}
                    className="w-full bg-[#1B4332] py-4 rounded-full flex-row items-center justify-center gap-2"
                  >
                    <Text className="font-sans font-bold text-white text-[15px]">
                      Gerar 3 opções de biografia
                    </Text>
                    <Feather name="arrow-right" size={16} color="#FFEE8C" />
                  </TouchableOpacity>
                </View>

                {bios.length > 0 && (
                  <View
                    className="bg-white rounded-[24px] p-5 border border-[#1B4332]/10 gap-4"
                    style={{
                      shadowColor: '#000',
                      shadowOffset: { width: 0, height: 6 },
                      shadowOpacity: 0.05,
                      shadowRadius: 16,
                      elevation: 2,
                    }}
                  >
                    {bios.map((item) => {
                      const isCopied = copiedId === item.id;
                      const igOver = item.isInstagram && item.text.length > 150;
                      return (
                        <View
                          key={item.id}
                          style={{ borderLeftWidth: 5, borderLeftColor: item.borderColor }}
                          className="bg-[#FDFAF6] border border-[#1B4332]/10 rounded-[18px] p-4"
                        >
                          <View className="flex-row items-center justify-between flex-wrap gap-2 mb-2.5">
                            <Text className="font-sans font-bold text-[#1B4332] text-[12px] uppercase tracking-wider flex-1">
                              {item.label}
                            </Text>
                            {item.isInstagram && (
                              <View className={`px-2.5 py-0.5 rounded-full ${igOver ? 'bg-[#FEF3C7]' : 'bg-[#E6F4F1]'}`}>
                                <Text className={`font-sans font-bold text-[11px] ${igOver ? 'text-[#92400E]' : 'text-[#1B4332]'}`}>
                                  {item.text.length} / 150
                                </Text>
                              </View>
                            )}
                          </View>

                          <Text className="font-sans text-[#374151] text-[14px] leading-[21px] mb-3.5">
                            {item.text}
                          </Text>

                          <TouchableOpacity
                            activeOpacity={0.85}
                            onPress={() => copiarBio(item)}
                            className={`self-start flex-row items-center gap-2 px-4 py-2 rounded-full border ${
                              isCopied ? 'bg-[#1B4332] border-[#1B4332]' : 'bg-white border-[#1B4332]/20'
                            }`}
                          >
                            <Feather name={isCopied ? 'check' : 'copy'} size={14} color={isCopied ? '#ffffff' : '#1B4332'} />
                            <Text className={`font-sans font-bold text-[12.5px] ${isCopied ? 'text-white' : 'text-[#1B4332]'}`}>
                              {isCopied ? 'Copiado!' : 'Copiar texto'}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      );
                    })}
                  </View>
                )}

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
                    Pronto para publicar no seu perfil Yelo?
                  </Text>
                  <Text className="font-sans text-[#555] mb-5 text-center leading-relaxed text-[14px]">
                    Cadastre seu CRP em poucos minutos e apareça no Match Inteligente para pacientes compatíveis.
                  </Text>
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={() => router.push('/psi_questionario')}
                    className="bg-[#1B4332] py-3.5 px-7 rounded-full"
                  >
                    <Text className="font-black text-white text-[15px]">Criar meu perfil na Yelo</Text>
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
