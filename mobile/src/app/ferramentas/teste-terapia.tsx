import React, { useState } from 'react';
import { View, Text, TouchableOpacity, Dimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import Svg, { Path } from 'react-native-svg';
import Animated, { useAnimatedStyle, withTiming, FadeInRight, FadeInUp } from 'react-native-reanimated';
import YeloScrollView from '../../components/YeloScrollView';
import PublicHeader from '../../components/PublicHeader';
import Footer from '../../components/Footer';
import PublicBottomNav from '../../components/PublicBottomNav';
import { goBackOrHome } from '../../utils/navigation';

const { width } = Dimensions.get('window');

type ApproachKey = 'tcc' | 'psi' | 'hum';

const LETTERS = ['A', 'B', 'C'];

const QUESTIONS: { q: string; options: { t: string; type: ApproachKey }[] }[] = [
  {
    q: 'Quando você enfrenta um problema, qual é a sua reação natural?',
    options: [
      { t: 'Gosto de focar em soluções práticas e agir.', type: 'tcc' },
      { t: 'Prefiro refletir sobre como cheguei a essa situação.', type: 'psi' },
      { t: 'Foco em como aquilo me faz sentir no momento.', type: 'hum' },
    ],
  },
  {
    q: 'O que você espera do seu psicólogo?',
    options: [
      { t: 'Que seja um parceiro ativo, passando exercícios e tarefas.', type: 'tcc' },
      { t: 'Que escute bastante e me ajude a interpretar o que digo.', type: 'psi' },
      { t: 'Que seja extremamente acolhedor e me aceite como sou.', type: 'hum' },
    ],
  },
  {
    q: 'Em qual destes focos você prefere trabalhar?',
    options: [
      { t: 'Mudar hábitos e comportamentos do meu dia a dia.', type: 'tcc' },
      { t: 'Entender traumas da infância e meu inconsciente.', type: 'psi' },
      { t: 'Desenvolver meu potencial e tomar minhas próprias decisões.', type: 'hum' },
    ],
  },
  {
    q: 'Sobre a sua relação com o tempo nas sessões, o que faz mais sentido?',
    options: [
      { t: 'Quero focar em como melhorar meu hoje e o meu amanhã.', type: 'tcc' },
      { t: 'Preciso investigar meu passado e minha infância para entender o presente.', type: 'psi' },
      { t: 'Quero explorar meus sentimentos atuais e quem eu sou neste exato momento.', type: 'hum' },
    ],
  },
  {
    q: 'Como você prefere que a dinâmica das sessões funcione?',
    options: [
      { t: 'Gosto de conversas estruturadas, objetivas e focadas em metas.', type: 'tcc' },
      { t: 'Prefiro um espaço livre, onde falo o que vem à mente e o terapeuta faz pontuações.', type: 'psi' },
      { t: 'Gosto de um diálogo fluido, focado na empatia e na minha autoaceitação.', type: 'hum' },
    ],
  },
  {
    q: 'Qual sua opinião sobre atividades entre as sessões?',
    options: [
      { t: 'Adoro! Quero ter exercícios práticos para aplicar na semana.', type: 'tcc' },
      { t: 'Prefiro que o trabalho aconteça pela fala e reflexão livre em sessão.', type: 'psi' },
      { t: 'Prefiro apenas observar minhas emoções no meu próprio ritmo.', type: 'hum' },
    ],
  },
  {
    q: 'Qual é o seu objetivo principal ao buscar ajuda agora?',
    options: [
      { t: 'Aliviar sintomas específicos (ansiedade, fobias, rotina) de forma prática.', type: 'tcc' },
      { t: 'Descobrir a origem de padrões e ciclos que se repetem na minha vida.', type: 'psi' },
      { t: 'Encontrar um sentido maior para a minha vida e me desenvolver como pessoa.', type: 'hum' },
    ],
  },
];

const RESULTS_DATA: Record<
  ApproachKey,
  {
    label: string;
    title: string;
    desc: string;
    bullets: string[];
    specialtyRoute: string;
    specialtyLabel: string;
  }
> = {
  tcc: {
    label: 'TCC',
    title: 'TCC (Cognitivo-Comportamental)',
    desc: 'A TCC combina muito com você: é estruturada, focada no presente e trabalha para identificar pensamentos automáticos e construir novos hábitos.',
    bullets: [
      'Sessões com objetivos claros e acompanhamento progressivo.',
      'Estratégias práticas para aplicar entre uma sessão e outra.',
      'Muito procurada para ansiedade, fobias e mudança de rotina.',
    ],
    specialtyRoute: '/psicologo-tcc-online',
    specialtyLabel: 'Explorar Match em TCC Online',
  },
  psi: {
    label: 'Psicanálise',
    title: 'Psicanálise',
    desc: 'A Psicanálise se alinha ao seu perfil: valoriza a escuta profunda, a associação livre e a compreensão de padrões emocionais ligados à sua história.',
    bullets: [
      'Espaço aberto para falar livremente sem roteiros engessados.',
      'Investigação de conflitos inconscientes e repetições afetivas.',
      'Favorece autoconhecimento profundo e mudanças duradouras.',
    ],
    specialtyRoute: '/psicanalise-online',
    specialtyLabel: 'Explorar Match em Psicanálise Online',
  },
  hum: {
    label: 'Humanista',
    title: 'Abordagem Humanista',
    desc: 'Abordagens Humanistas (como ACP e Gestalt) combinam com o seu momento: colocam empatia, presença e autenticidade no centro do processo.',
    bullets: [
      'Vínculo terapêutico acolhedor e sem julgamentos.',
      'Foco em como você vivencia suas emoções no aqui e agora.',
      'Fortalece autonomia, autoestima e clareza sobre suas escolhas.',
    ],
    specialtyRoute: '/terapia-autoestima',
    specialtyLabel: 'Explorar Match em Autoestima',
  },
};

export default function TesteTerapia() {
  const router = useRouter();
  const [isScrolled, setIsScrolled] = useState(false);
  const [currentQ, setCurrentQ] = useState(0);
  const [answers, setAnswers] = useState<ApproachKey[]>([]);
  const [finished, setFinished] = useState(false);

  const progressStyle = useAnimatedStyle(() => ({
    width: withTiming(`${((finished ? QUESTIONS.length : currentQ) / QUESTIONS.length) * 100}%`, {
      duration: 350,
    }),
  }));

  const handleAnswer = (type: ApproachKey) => {
    const nextAnswers = [...answers];
    nextAnswers[currentQ] = type;
    setAnswers(nextAnswers);

    if (currentQ < QUESTIONS.length - 1) {
      setCurrentQ(currentQ + 1);
    } else {
      setFinished(true);
    }
  };

  const handleBackQuestion = () => {
    if (currentQ > 0) setCurrentQ(currentQ - 1);
  };

  const restartQuiz = () => {
    setAnswers([]);
    setCurrentQ(0);
    setFinished(false);
  };

  const counts: Record<ApproachKey, number> = { tcc: 0, psi: 0, hum: 0 };
  answers.forEach((a) => {
    counts[a] += 1;
  });
  const ordered = (['tcc', 'psi', 'hum'] as ApproachKey[]).sort((a, b) => counts[b] - counts[a]);
  const topKey = ordered[0];
  const result = RESULTS_DATA[topKey];
  const totalAnswers = Math.max(1, answers.length);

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
                  Teste de Abordagem Ideal
                </Text>
                <Text className="font-sans text-[15.5px] text-white/90 text-center px-2 leading-relaxed max-w-[330px]">
                  Responda a 7 perguntas rápidas e descubra se TCC, Psicanálise ou Humanista faz mais sentido para o seu momento.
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
              {!finished ? (
                <View className="bg-[#1B4332] rounded-[28px] p-6 shadow-md">
                  <View className="h-[6px] w-full bg-white/15 rounded-full overflow-hidden mb-5">
                    <Animated.View style={[{ height: '100%', backgroundColor: '#FFEE8C' }, progressStyle]} />
                  </View>

                  <Animated.View key={currentQ} entering={FadeInRight.duration(300)}>
                    <View className="flex-row items-center justify-between mb-4">
                      <View className="bg-[#FFEE8C]/15 border border-[#FFEE8C]/40 px-3.5 py-1 rounded-full">
                        <Text className="font-sans font-bold text-[#FFEE8C] text-[12px]">
                          Pergunta {currentQ + 1} de {QUESTIONS.length}
                        </Text>
                      </View>

                      {currentQ > 0 && (
                        <TouchableOpacity
                          activeOpacity={0.8}
                          onPress={handleBackQuestion}
                          className="flex-row items-center gap-1 border border-white/25 px-3 py-1 rounded-full"
                        >
                          <Feather name="arrow-left" size={12} color="#ffffff" />
                          <Text className="font-sans font-semibold text-white text-[12px]">Anterior</Text>
                        </TouchableOpacity>
                      )}
                    </View>

                    <Text className="font-title text-white text-[22px] leading-[29px] mb-5">
                      {QUESTIONS[currentQ].q}
                    </Text>

                    {QUESTIONS[currentQ].options.map((opt, idx) => {
                      const isSelected = answers[currentQ] === opt.type;
                      return (
                        <TouchableOpacity
                          key={idx}
                          activeOpacity={0.85}
                          onPress={() => handleAnswer(opt.type)}
                          className={`w-full flex-row items-center gap-3.5 p-4 rounded-[18px] mb-3 border ${
                            isSelected ? 'bg-[#FFEE8C]/20 border-[#FFEE8C]' : 'bg-white/10 border-white/20'
                          }`}
                        >
                          <View className="w-7 h-7 rounded-full bg-[#FFEE8C]/20 items-center justify-center">
                            <Text className="font-sans font-bold text-[#FFEE8C] text-[12px]">
                              {LETTERS[idx]}
                            </Text>
                          </View>
                          <Text className="flex-1 font-sans text-white text-[15px] font-medium leading-[22px]">
                            {opt.t}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </Animated.View>
                </View>
              ) : (
                <Animated.View entering={FadeInUp.duration(400)}>
                  <View
                    className="bg-white p-6 rounded-[26px] border border-[#1B4332]/10"
                    style={{
                      shadowColor: '#000',
                      shadowOffset: { width: 0, height: 8 },
                      shadowOpacity: 0.06,
                      shadowRadius: 20,
                      elevation: 3,
                    }}
                  >
                    <View className="self-start bg-[#E6F4F1] px-3.5 py-1.5 rounded-full mb-3">
                      <Text className="text-[#1B4332] font-sans font-bold text-[12px]">
                        Afinidade principal encontrada
                      </Text>
                    </View>

                    <Text className="font-title text-[#1B4332] text-[24px] leading-[29px] mb-2.5">
                      {result.title}
                    </Text>

                    <Text className="font-sans text-[#4B5563] text-[14.5px] leading-[22px] mb-4">
                      {result.desc}
                    </Text>

                    <View className="bg-[#F8F3ED] border border-[#1B4332]/10 rounded-[18px] p-4 mb-5">
                      <Text className="font-sans font-bold text-[#1B4332] text-[12px] uppercase tracking-wider mb-2">
                        Como funciona na prática
                      </Text>
                      {result.bullets.map((bullet, bIdx) => (
                        <View key={bIdx} className="flex-row items-start gap-2 mb-1.5">
                          <Feather name="check" size={14} color="#1B4332" style={{ marginTop: 3 }} />
                          <Text className="flex-1 font-sans text-[#374151] text-[13.5px] leading-[19px]">
                            {bullet}
                          </Text>
                        </View>
                      ))}
                    </View>

                    <View className="gap-2.5 mb-6">
                      {ordered.map((key, idx) => {
                        const pct = Math.round((counts[key] / totalAnswers) * 100);
                        return (
                          <View key={key}>
                            <View className="flex-row justify-between mb-1">
                              <Text className="font-sans font-semibold text-[#1f2937] text-[12.5px]">
                                {RESULTS_DATA[key].label}
                              </Text>
                              <Text className="font-sans font-bold text-[#1B4332] text-[12.5px]">
                                {pct}%
                              </Text>
                            </View>
                            <View className="h-2 bg-[#E5E7EB] rounded-full overflow-hidden">
                              <View
                                style={{
                                  width: `${Math.max(pct, 6)}%`,
                                  backgroundColor: idx === 0 ? '#1B4332' : '#94A3B8',
                                  height: '100%',
                                  borderRadius: 999,
                                }}
                              />
                            </View>
                          </View>
                        );
                      })}
                    </View>

                    <TouchableOpacity
                      activeOpacity={0.85}
                      onPress={() => router.push('/questionario')}
                      className="bg-[#1B4332] w-full py-4 rounded-full items-center mb-2.5"
                    >
                      <Text className="font-sans font-bold text-white text-[15px]">
                        Encontrar meu psicólogo →
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      activeOpacity={0.85}
                      onPress={() => router.push(result.specialtyRoute as any)}
                      className="bg-white border border-[#1B4332]/20 w-full py-3.5 rounded-full items-center mb-4"
                    >
                      <Text className="font-sans font-bold text-[#1B4332] text-[14px]">
                        {result.specialtyLabel}
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity onPress={restartQuiz} className="items-center py-1">
                      <Text className="font-sans text-[#6B7280] font-semibold text-[13.5px] underline">
                        Refazer teste
                      </Text>
                    </TouchableOpacity>
                  </View>
                </Animated.View>
              )}

              {/* CTA orgânico */}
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
                  Ainda em dúvida sobre qual abordagem escolher?
                </Text>
                <Text className="font-sans text-[#555] mb-5 text-center leading-relaxed text-[14px]">
                  No Match Inteligente da Yelo você também pode marcar "Indiferente" e receber psicólogos compatíveis com a sua queixa.
                </Text>
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={() => router.push('/questionario')}
                  className="bg-[#1B4332] py-3.5 px-7 rounded-full"
                >
                  <Text className="font-black text-white text-[15px]">Fazer Match agora</Text>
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
