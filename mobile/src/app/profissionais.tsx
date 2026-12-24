import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, TouchableOpacity, ScrollView, Image, Dimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import Svg, { Path, Circle, Rect, Line, Polyline } from 'react-native-svg';
import YeloScrollView from '../components/YeloScrollView';
import Footer from '../components/Footer';
import PublicHeader from '../components/PublicHeader';
import api from '../services/api';
import { fetchPublicNewPricingStatus, isMobileNewPricingActive } from '../utils/pricingLaunch';

const { width } = Dimensions.get('window');
const HORIZONTAL_CARD_WIDTH = Math.max(280, Math.round(width * 0.85));

const FaqItem = ({
  question,
  answer,
  isEven,
}: {
  question: string;
  answer: string;
  isEven?: boolean;
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const cornerRadius = isEven
    ? 'rounded-tl-[40px] rounded-tr-[24px] rounded-bl-[24px] rounded-br-[40px]'
    : 'rounded-tl-[24px] rounded-tr-[40px] rounded-bl-[40px] rounded-br-[24px]';

  return (
    <View
      className={`bg-white ${cornerRadius} border-[1.5px] border-[#EAE3D9] overflow-hidden shadow-sm shadow-black/5`}
    >
      <TouchableOpacity
        className="flex-row justify-between items-center px-[22px] py-[20px]"
        activeOpacity={0.7}
        onPress={() => setIsOpen(!isOpen)}
      >
        <Text className="font-title text-[#1B4332] text-[17px] leading-[23px] flex-1 mr-[14px]">
          {question}
        </Text>
        <Feather name={isOpen ? 'x' : 'plus'} size={22} color="#1B4332" />
      </TouchableOpacity>
      {isOpen && (
        <View className="px-[22px] pb-[20px]">
          <Text className="font-sans text-[#555] text-[15px] leading-[24px]">{answer}</Text>
        </View>
      )}
    </View>
  );
};

const COLLAGE_PRANCHETA = require('../../assets/images/yelo_psi_prancheta.jpg');
const COLLAGE_ATENDIMENTO = require('../../assets/images/yelo_psi_atendimento.jpg');
const COLLAGE_DESENHO_GESTAO = require('../../assets/images/yelo_desenho_gestao.png');
const COLLAGE_SESSAO = require('../../assets/images/yelo_psi_sessao.jpg');
const COLLAGE_CONSULTA = require('../../assets/images/yelo_psi_consulta.jpg');
const COLLAGE_DESENHO_MATCH = require('../../assets/images/yelo_desenho_match.png');

type DepoimentoPsi = {
  comment?: string;
  rating: number;
  nome: string;
  fotoUrl?: string | null;
  abordagem: string;
};

const DEFAULT_DEPOIMENTOS_PSI: DepoimentoPsi[] = [
  {
    comment:
      'O suporte é, sem dúvida, um diferencial gigantesco. Recebi orientações super atenciosas de como ajustar a minha biografia para focar na dor do paciente e gerar mais conexão.',
    nome: 'Marina S.',
    fotoUrl: null,
    abordagem: 'TCC',
    rating: 5,
  },
  {
    comment:
      'A plataforma é linda e super intuitiva. Dá pra ver que foi desenhada pra facilitar a nossa vida, sem aquela poluição visual pesada.',
    nome: 'Camila E.',
    fotoUrl: null,
    abordagem: 'Humanista',
    rating: 5,
  },
  {
    comment:
      'Estou começando na clínica agora e as ferramentas de gestão ajudam demais. Ter os 7 dias para testar sem compromisso tira qualquer peso.',
    nome: 'Felipe L.',
    fotoUrl: null,
    abordagem: 'Psicanálise',
    rating: 5,
  },
  {
    comment: 'Não cobrarem comissão por sessão faz toda a diferença. Adoro!',
    nome: 'Juliana P.',
    fotoUrl: null,
    abordagem: 'Sistêmica',
    rating: 5,
  },
];

const formatRatingTotal = (val: string | number) => {
  if (typeof val === 'number') return val.toLocaleString('pt-BR');
  const parsed = Number(val);
  return !Number.isNaN(parsed) && /^\d+$/.test(String(val))
    ? parsed.toLocaleString('pt-BR')
    : String(val);
};

export default function ProfissionaisScreen() {
  const insets = useSafeAreaInsets();
  const [isScrolled, setIsScrolled] = useState(false);
  const [isNewPricing, setIsNewPricing] = useState<boolean>(() => isMobileNewPricingActive());
  const [heroStats, setHeroStats] = useState<{
    pacientesImpactados: number;
    totalPsisCadastrados: number;
    taxaConversao: number;
    mediaAvaliacao: string;
    totalAvaliacoesPlataforma: string | number;
    depoimentosPsi: DepoimentoPsi[];
  }>({
    pacientesImpactados: 2120,
    totalPsisCadastrados: 523,
    taxaConversao: 64,
    mediaAvaliacao: '4.9',
    totalAvaliacoesPlataforma: 2120,
    depoimentosPsi: DEFAULT_DEPOIMENTOS_PSI,
  });

  const loadProfissionaisData = useCallback(async () => {
    try {
      const [pricingVal, statsRes] = await Promise.all([
        fetchPublicNewPricingStatus().catch(() => null),
        api.get('/api/public/profissionais-stats').catch(() => null),
      ]);
      if (pricingVal !== null) setIsNewPricing(pricingVal);
      if (statsRes?.data) {
        setHeroStats((prev) => ({
          pacientesImpactados:
            Number(statsRes.data.pacientesImpactados) > 0
              ? Number(statsRes.data.pacientesImpactados)
              : prev.pacientesImpactados,
          totalPsisCadastrados:
            Number(statsRes.data.totalPsisCadastrados) > 0
              ? Number(statsRes.data.totalPsisCadastrados)
              : prev.totalPsisCadastrados,
          taxaConversao:
            Number(statsRes.data.taxaConversao) > 0
              ? Number(statsRes.data.taxaConversao)
              : prev.taxaConversao,
          mediaAvaliacao: statsRes.data.mediaAvaliacao || prev.mediaAvaliacao,
          totalAvaliacoesPlataforma:
            statsRes.data.totalAvaliacoesPlataforma ?? prev.totalAvaliacoesPlataforma,
          depoimentosPsi:
            Array.isArray(statsRes.data.depoimentosPsi) && statsRes.data.depoimentosPsi.length > 0
              ? statsRes.data.depoimentosPsi
              : prev.depoimentosPsi,
        }));
      }
    } catch (_) {}
  }, []);

  useEffect(() => {
    loadProfissionaisData();
  }, [loadProfissionaisData]);

  const sortedDepoimentos = heroStats.depoimentosPsi.slice().sort((a, b) => {
    const hasTextA = a.comment && a.comment.trim() !== '' ? 1 : 0;
    const hasTextB = b.comment && b.comment.trim() !== '' ? 1 : 0;
    return hasTextB - hasTextA;
  });

  const avaliacoesDisplay = formatRatingTotal(
    heroStats.totalAvaliacoesPlataforma || heroStats.depoimentosPsi.length + 2116
  );

  return (
    <View style={{ flex: 1, backgroundColor: '#1B4332' }}>
      <SafeAreaView
        style={{ flex: 1, backgroundColor: isScrolled ? '#ffffff' : '#1B4332' }}
        edges={['top']}
      >
        <PublicHeader isScrolled={isScrolled} />
        <YeloScrollView
          refreshColor="#1B4332"
          contentContainerStyle={{ flexGrow: 1, backgroundColor: '#fdfaf6' }}
          onScroll={(e) => setIsScrolled(e.nativeEvent.contentOffset.y > 20)}
          scrollEventThrottle={16}
          onRefreshAction={loadProfissionaisData}
        >
          {/* ================= 1. HERO SECTION (1:1 com views/profissionais.ejs) ================= */}
          <View className="bg-[#1B4332] pt-[46px] px-[20px] pb-[72px] items-center relative overflow-hidden">
            {/* Doodles sutis de fundo */}
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: '8%',
                left: -60,
                opacity: 0.15,
                transform: [{ rotate: '15deg' }],
              }}
            >
              <Svg width={220} height={220} viewBox="0 0 200 200">
                <Path
                  fill="#ffffff"
                  d="M45.7,-76.3C58.9,-69.3,69.1,-55.6,76.3,-41.2C83.5,-26.8,87.7,-11.7,85.6,2.6C83.5,16.9,75.1,30.4,65.6,42.2C56.1,54,45.5,64.1,33.3,70.3C21.1,76.5,7.3,78.8,-5.3,76.9C-17.9,75,-34.7,68.9,-48.6,59.6C-62.5,50.3,-73.5,37.8,-79.6,23.3C-85.7,8.8,-86.9,-7.7,-80.7,-21.8C-74.5,-35.9,-60.9,-47.6,-46.8,-54.3C-32.7,-61,-18.1,-62.7,-2.9,-62.2C12.3,-61.7,24.6,-59,32.5,-83.3L45.7,-76.3Z"
                  transform="translate(100 100)"
                />
              </Svg>
            </View>
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                bottom: '18%',
                right: -50,
                opacity: 0.15,
                transform: [{ rotate: '-15deg' }],
              }}
            >
              <Svg width={200} height={200} viewBox="0 0 200 200">
                <Path
                  fill="#ffffff"
                  d="M38.1,-63.8C49.3,-54.6,58.3,-43.3,65.5,-30.8C72.7,-18.3,78.1,-4.6,76.3,8.3C74.5,21.2,65.5,33.3,55.3,43.4C45.1,53.5,33.7,61.6,21.1,66.1C8.5,70.6,-5.3,71.5,-18.4,67.8C-31.5,64.1,-43.9,55.8,-53.4,45.2C-62.9,34.6,-69.5,21.7,-70.8,8.2C-72.1,-5.3,-68.1,-19.4,-59.6,-31.1C-51.1,-42.8,-38.1,-52.1,-25.3,-60.1C-12.5,-68.1,0.1,-74.8,12.7,-74.8C25.3,-74.8,38.1,-68.1,38.1,-63.8Z"
                  transform="translate(100 100)"
                />
              </Svg>
            </View>

            <Text className="text-white font-title text-[38px] text-center leading-[42px] mb-[18px] max-w-[600px]">
              Viva da Psicologia com autonomia e segurança
            </Text>
            <Text className="text-white/90 font-sans text-[17px] text-center mb-[34px] max-w-[600px] leading-[27px]">
              A Yelo conecta você a pacientes que buscam exatamente a sua abordagem. Simplifique a gestão da sua agenda, fortaleça sua presença digital e foque no que mais importa: o atendimento e o cuidado.
            </Text>

            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => router.push('/psi_questionario')}
              className="bg-[#FFEE8C] rounded-full py-[15px] px-[28px] items-center shadow-lg shadow-black/20"
            >
              <Text className="text-[#1B4332] font-bold font-sans text-[16px]">
                Criar meu perfil (7 dias grátis)
              </Text>
            </TouchableOpacity>
            <Text className="text-white/90 font-sans text-[14px] font-medium text-center mt-[14px]">
              {isNewPricing
                ? 'Depois, a partir de R$99/mês.'
                : 'Sem cartão de crédito. Depois, apenas R$99/mês.'}
            </Text>

            {/* Stats dentro do Hero (idêntico à Web Mobile .stats-grid dentro da .hero-psi) */}
            <View className="w-full max-w-[520px] mt-[46px] items-center gap-[26px]">
              <View className="items-center">
                <Text className="font-title text-[#FFEE8C] text-[44px] leading-[48px] mb-[6px]">
                  {heroStats.pacientesImpactados.toLocaleString('pt-BR')}+
                </Text>
                <Text className="font-sans text-white/90 text-[16px] text-center font-medium leading-[22px]">
                  Pacientes impactados
                </Text>
              </View>
              <View className="items-center">
                <Text className="font-title text-[#FFEE8C] text-[44px] leading-[48px] mb-[6px]">
                  {heroStats.totalPsisCadastrados.toLocaleString('pt-BR')}+
                </Text>
                <Text className="font-sans text-white/90 text-[16px] text-center font-medium leading-[22px]">
                  Profissionais que já escolheram a Yelo
                </Text>
              </View>
              <View className="items-center">
                <Text className="font-title text-[#FFEE8C] text-[44px] leading-[48px] mb-[6px]">
                  {heroStats.taxaConversao.toLocaleString('pt-BR', {
                    minimumFractionDigits: Number.isInteger(heroStats.taxaConversao) ? 0 : 1,
                    maximumFractionDigits: 1,
                  })}
                  %
                </Text>
                <Text className="font-sans text-white/90 text-[16px] text-center font-medium leading-[22px]">
                  Taxa Média de conversão de contatos em pacientes
                </Text>
              </View>
            </View>
          </View>

          {/* WAVE 1: Hero (#1B4332) -> Depoimentos (#fdfaf6) */}
          <View className="w-full -mt-[1px] bg-[#fdfaf6]">
            <Svg
              viewBox="0 0 1440 320"
              width="100%"
              height={width * (120 / 1440)}
              preserveAspectRatio="none"
              style={{ backgroundColor: '#1B4332' }}
            >
              <Path
                fill="#fdfaf6"
                fillOpacity="1"
                d="M0,224L48,213.3C96,203,192,181,288,181.3C384,181,480,203,576,224C672,245,768,267,864,261.3C960,256,1056,224,1152,213.3C1248,203,1344,213,1392,218.7L1440,224L1440,320L1392,320C1344,320,1248,320,1152,320C1056,320,960,320,864,320C768,320,672,320,576,320C480,320,384,320,288,320C192,320,96,320,48,320L0,320Z"
              />
            </Svg>
          </View>

          {/* ================= 2. DEPOIMENTOS (PROVA SOCIAL) ================= */}
          <View className="bg-[#fdfaf6] pt-[24px] pb-[48px] items-center">
            <Text className="font-title text-[#1B4332] text-[30px] leading-[36px] text-center mb-[14px] px-[20px]">
              O que dizem nossos parceiros
            </Text>

            {/* .psi-rating-pill */}
            <View className="bg-white border-[1.5px] border-[#EAE3D9] rounded-full px-[22px] py-[10px] flex-row items-center gap-[14px] mb-[28px] shadow-sm shadow-black/5">
              <View className="flex-row">
                <View className="w-[32px] h-[32px] rounded-full bg-[#FFF8E1] border-2 border-[#fdfaf6] items-center justify-center -mr-[10px] z-30">
                  <Text className="font-sans font-bold text-[#1B4332] text-[13px]">M</Text>
                </View>
                <View className="w-[32px] h-[32px] rounded-full bg-[#E6F4F1] border-2 border-[#fdfaf6] items-center justify-center -mr-[10px] z-20">
                  <Text className="font-sans font-bold text-[#1B4332] text-[13px]">C</Text>
                </View>
                <View className="w-[32px] h-[32px] rounded-full bg-[#F8F3ED] border-2 border-[#fdfaf6] items-center justify-center z-10">
                  <Text className="font-sans font-bold text-[#1B4332] text-[13px]">F</Text>
                </View>
              </View>
              <View className="items-start">
                <Text className="text-[#FFC107] text-[15px] tracking-[1px] leading-[16px]">
                  ★★★★★
                </Text>
                <Text className="font-sans text-[#374151] text-[13px] font-semibold mt-[2px]">
                  <Text className="font-bold text-[#1B4332]">{heroStats.mediaAvaliacao}/5</Text> ({avaliacoesDisplay} avaliações)
                </Text>
              </View>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              snapToInterval={HORIZONTAL_CARD_WIDTH + 16}
              decelerationRate="fast"
              contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 8 }}
            >
              {sortedDepoimentos.map((dep, idx) => {
                const hasComment = Boolean(dep.comment && dep.comment.trim().length > 0);
                const organicCorner =
                  idx % 2 === 0
                    ? 'rounded-tl-[24px] rounded-tr-[60px] rounded-bl-[60px] rounded-br-[24px]'
                    : 'rounded-tl-[60px] rounded-tr-[24px] rounded-bl-[24px] rounded-br-[60px]';
                const stars = '★'.repeat(Math.max(1, Math.min(5, dep.rating || 5)));
                const initial = dep.nome ? dep.nome.trim().charAt(0).toUpperCase() : 'P';

                return (
                  <View
                    key={`${dep.nome}-${idx}`}
                    style={{ width: HORIZONTAL_CARD_WIDTH }}
                    className={`bg-white ${organicCorner} px-[24px] py-[28px] mr-[16px] border border-black/5 shadow-sm shadow-black/5 justify-between relative overflow-hidden ${
                      !hasComment ? 'items-center justify-center' : ''
                    }`}
                  >
                    {hasComment && (
                      <Text
                        pointerEvents="none"
                        style={{
                          position: 'absolute',
                          top: -12,
                          left: 18,
                          fontSize: 72,
                          lineHeight: 76,
                          color: '#FFEE8C',
                          opacity: 0.6,
                          fontFamily: 'Fraunces_700Bold',
                        }}
                      >
                        “
                      </Text>
                    )}

                    <View className={!hasComment ? 'items-center' : ''} style={{ zIndex: 1 }}>
                      <Text
                        className={`text-[#f59e0b] ${
                          hasComment ? 'text-[17px] mb-[10px]' : 'text-[23px] mb-[14px]'
                        }`}
                      >
                        {stars}
                      </Text>
                      {hasComment && (
                        <Text className="font-sans text-[#555] text-[15px] italic leading-[24px] mb-[18px]">
                          "{dep.comment!.trim()}"
                        </Text>
                      )}
                    </View>

                    <View
                      className={
                        hasComment ? 'flex-row items-center gap-[12px]' : 'items-center gap-[8px]'
                      }
                    >
                      <View
                        className={`rounded-full bg-[#e8f5e9] overflow-hidden items-center justify-center border-2 border-[#fdfaf6] ${
                          hasComment ? 'w-[48px] h-[48px]' : 'w-[70px] h-[70px]'
                        }`}
                      >
                        {dep.fotoUrl ? (
                          <Image
                            source={{ uri: dep.fotoUrl }}
                            className="w-full h-full"
                            resizeMode="cover"
                          />
                        ) : (
                          <Text
                            className={`text-[#1B4332] font-bold ${
                              hasComment ? 'text-[17px]' : 'text-[22px]'
                            }`}
                          >
                            {initial}
                          </Text>
                        )}
                      </View>
                      <View className={!hasComment ? 'items-center' : 'flex-1'}>
                        <Text
                          className="font-bold text-[#1B4332] text-[15px]"
                          numberOfLines={1}
                        >
                          {dep.nome}
                        </Text>
                        <Text className="font-sans text-[#888] text-[13px]" numberOfLines={1}>
                          {dep.abordagem}
                        </Text>
                      </View>
                    </View>
                  </View>
                );
              })}
            </ScrollView>
          </View>

          {/* WAVE 2: Depoimentos (#fdfaf6) -> Jornada (#ffffff) */}
          <View className="w-full -mt-[1px] bg-[#ffffff]">
            <Svg
              viewBox="0 0 1440 320"
              width="100%"
              height={width * (120 / 1440)}
              preserveAspectRatio="none"
              style={{ backgroundColor: '#fdfaf6' }}
            >
              <Path
                fill="#ffffff"
                fillOpacity="1"
                d="M0,224L48,213.3C96,203,192,181,288,181.3C384,181,480,203,576,224C672,245,768,267,864,261.3C960,256,1056,224,1152,213.3C1248,203,1344,213,1392,218.7L1440,224L1440,320L1392,320C1344,320,1248,320,1152,320C1056,320,960,320,864,320C768,320,672,320,576,320C480,320,384,320,288,320C192,320,96,320,48,320L0,320Z"
              />
            </Svg>
          </View>

          {/* ================= 3. JORNADA DO PROFISSIONAL (Storytelling) ================= */}
          <View className="bg-white px-[20px] pt-[24px] pb-[56px] items-center">
            <View className="w-full max-w-[800px] items-center">
              <View className="bg-[#E6F4F1] rounded-full px-[16px] py-[6px] mb-[14px]">
                <Text className="font-sans font-bold text-[#1B4332] text-[12px] uppercase tracking-[0.9px]">
                  Nossa Proposta
                </Text>
              </View>

              <Text className="font-title text-[#1B4332] text-[28px] leading-[34px] text-center mb-[26px]">
                Do consultório vazio à gestão de alta performance
              </Text>

              {/* .texto-leitura com lead + segundo parágrafo + 3 pills dentro */}
              <View className="w-full bg-[#F8F3ED] px-[24px] py-[28px] rounded-tl-[28px] rounded-tr-[60px] rounded-br-[28px] rounded-bl-[60px] border-[1.5px] border-[#EAE3D9] shadow-sm shadow-black/5 mb-[28px] relative overflow-hidden">
                <Text
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    top: -6,
                    right: 20,
                    fontSize: 96,
                    lineHeight: 96,
                    color: 'rgba(27, 67, 50, 0.08)',
                    fontFamily: 'Fraunces_700Bold',
                  }}
                >
                  “
                </Text>

                <Text className="font-sans text-[#1B4332] font-medium text-[17px] leading-[28px] mb-[16px]">
                  Sabemos que a faculdade nos prepara para a clínica, mas não para o mercado. Muitos psicólogos iniciam sua jornada divididos entre o desejo de ajudar e a burocracia de captar pacientes, cobrar sessões e gerir faltas.{' '}
                  <Text className="font-bold">A Yelo nasce para eliminar esse ruído.</Text>
                </Text>

                <Text className="font-sans text-[#2f4338] text-[16px] leading-[27px]">
                  Imagine não precisar mais enviar mensagens de cobrança constrangedoras ou passar horas tentando configurar anúncios no Google. Nós cuidamos da infraestrutura digital para que sua única preocupação seja o acolhimento e o manejo clínico.
                </Text>

                <View className="flex-row flex-wrap gap-[10px] mt-[22px]">
                  {[
                    '0% de comissão por sessão',
                    'Autonomia total de honorários',
                    'Agenda e financeiro integrados',
                  ].map((pill) => (
                    <View
                      key={pill}
                      className="bg-white border border-[#EAE3D9] rounded-full px-[14px] py-[8px] flex-row items-center gap-[8px]"
                    >
                      <View className="w-[20px] h-[20px] rounded-full bg-[#E6F4F1] items-center justify-center">
                        <Text className="text-[#1B4332] font-bold text-[11px]">✓</Text>
                      </View>
                      <Text className="font-sans font-semibold text-[#1B4332] text-[13px]">
                        {pill}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>

              {/* Colagem 1 (.yelo-collage.is-gestao aspectRatio 4/3) */}
              <View
                className="w-full max-w-[420px] relative"
                style={{ aspectRatio: 4 / 3 }}
              >
                {/* Blob orgânico topo-direito */}
                <View
                  pointerEvents="none"
                  style={{ position: 'absolute', top: '-4%', right: '-2%', width: '48%', height: '48%' }}
                >
                  <Svg viewBox="0 0 220 200" width="100%" height="100%">
                    <Path
                      d="M120 12C168 20 208 62 204 114C200 166 146 196 92 186C38 176 4 128 14 78C24 28 72 4 120 12Z"
                      fill="#FFEE8C"
                    />
                    <Path
                      d="M118 46C158 50 190 82 184 122C178 162 134 182 96 172C58 162 40 128 52 90C64 52 78 42 118 46Z"
                      fill="#1B4332"
                    />
                  </Svg>
                </View>

                {/* Mint blob */}
                <View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    bottom: '2%',
                    left: '10%',
                    width: '34%',
                    height: '16%',
                    backgroundColor: '#4ADE80',
                    borderRadius: 999,
                    opacity: 0.85,
                    transform: [{ rotate: '-6deg' }],
                  }}
                />

                {/* Bolinhas decorativas */}
                <View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    top: '10%',
                    left: '58%',
                    width: 12,
                    height: 12,
                    borderRadius: 6,
                    backgroundColor: '#4ADE80',
                    zIndex: 4,
                  }}
                />
                <View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    bottom: '16%',
                    right: '60%',
                    width: 9,
                    height: 9,
                    borderRadius: 5,
                    backgroundColor: '#FFEE8C',
                    zIndex: 4,
                  }}
                />
                <View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    top: '68%',
                    right: '0%',
                    width: 15,
                    height: 15,
                    borderRadius: 8,
                    backgroundColor: '#1B4332',
                    zIndex: 4,
                  }}
                />

                {/* Foto A */}
                <View
                  style={{
                    position: 'absolute',
                    top: '4%',
                    left: 0,
                    width: '54%',
                    height: '62%',
                    borderTopLeftRadius: 28,
                    borderTopRightRadius: 64,
                    borderBottomLeftRadius: 28,
                    borderBottomRightRadius: 28,
                    borderWidth: 5,
                    borderColor: '#ffffff',
                    overflow: 'hidden',
                    zIndex: 2,
                  }}
                  className="shadow-md"
                >
                  <Image source={COLLAGE_PRANCHETA} className="w-full h-full" resizeMode="cover" />
                </View>

                {/* Foto B */}
                <View
                  style={{
                    position: 'absolute',
                    bottom: '4%',
                    right: 0,
                    width: '56%',
                    height: '58%',
                    borderTopLeftRadius: 56,
                    borderTopRightRadius: 22,
                    borderBottomLeftRadius: 22,
                    borderBottomRightRadius: 56,
                    borderWidth: 5,
                    borderColor: '#ffffff',
                    overflow: 'hidden',
                    zIndex: 2,
                  }}
                  className="shadow-md"
                >
                  <Image source={COLLAGE_ATENDIMENTO} className="w-full h-full" resizeMode="cover" />
                </View>

                {/* Card ilustrado de gestão */}
                <Image
                  source={COLLAGE_DESENHO_GESTAO}
                  style={{
                    position: 'absolute',
                    bottom: '2%',
                    left: '2%',
                    width: '44%',
                    height: '44%',
                    zIndex: 3,
                  }}
                  resizeMode="contain"
                />
              </View>
            </View>
          </View>

          {/* WAVE 3: Jornada (#ffffff) -> Benefícios (#fdfaf6) */}
          <View className="w-full -mt-[1px] bg-[#fdfaf6]">
            <Svg
              viewBox="0 0 1440 320"
              width="100%"
              height={width * (120 / 1440)}
              preserveAspectRatio="none"
              style={{ backgroundColor: '#ffffff' }}
            >
              <Path
                fill="#fdfaf6"
                fillOpacity="1"
                d="M0,224L48,213.3C96,203,192,181,288,181.3C384,181,480,203,576,224C672,245,768,267,864,261.3C960,256,1056,224,1152,213.3C1248,203,1344,213,1392,218.7L1440,224L1440,320L1392,320C1344,320,1248,320,1152,320C1056,320,960,320,864,320C768,320,672,320,576,320C480,320,384,320,288,320C192,320,96,320,48,320L0,320Z"
              />
            </Svg>
          </View>

          {/* ================= 4. BENEFÍCIOS (Carrossel horizontal como Web Mobile) ================= */}
          <View className="bg-[#fdfaf6] pt-[24px] pb-[56px]">
            <View className="px-[20px] items-center mb-[30px]">
              <Text className="font-title text-[#1B4332] text-[30px] leading-[36px] text-center mb-[12px]">
                Por que escolher a <Text className="text-[#1B4332]">yelo</Text>?
              </Text>
              <Text className="font-sans text-[#555] text-[16px] text-center max-w-[600px] leading-[25px]">
                Não somos apenas um marketplace. Somos um ecossistema pensado para sustentar e alavancar sua carreira clínica.
              </Text>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              snapToInterval={HORIZONTAL_CARD_WIDTH + 15}
              decelerationRate="fast"
              contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 6 }}
            >
              {/* Card 1 */}
              <View
                style={{ width: HORIZONTAL_CARD_WIDTH }}
                className="bg-[#F8F3ED] px-[26px] py-[34px] rounded-tl-[24px] rounded-tr-[60px] rounded-bl-[60px] rounded-br-[24px] border-[1.5px] border-[#1B4332]/5 mr-[15px] items-center shadow-sm shadow-black/5"
              >
                <View className="w-[74px] h-[74px] bg-white rounded-full items-center justify-center mb-[20px] shadow-sm shadow-black/5">
                  <Svg width={32} height={32} viewBox="0 0 24 24" fill="none">
                    <Circle cx="12" cy="12" r="9" stroke="#1B4332" strokeWidth={1.8} />
                    <Circle cx="12" cy="12" r="5" stroke="#1B4332" strokeWidth={1.8} />
                    <Circle cx="12" cy="12" r="1.5" fill="#1B4332" />
                  </Svg>
                </View>
                <Text className="font-title text-[#1B4332] text-[22px] text-center mb-[12px]">
                  Match Inteligente
                </Text>
                <Text className="font-sans text-[#3d4f46] text-[15px] text-center leading-[24px]">
                  Nosso algoritmo conecta você a pacientes que realmente se beneficiam da sua abordagem, aumentando a adesão e reduzindo desistências.
                </Text>
              </View>

              {/* Card 2 */}
              <View
                style={{ width: HORIZONTAL_CARD_WIDTH }}
                className="bg-[#E6F4F1] px-[26px] py-[34px] rounded-tl-[60px] rounded-tr-[24px] rounded-bl-[24px] rounded-br-[60px] border-[1.5px] border-[#1B4332]/5 mr-[15px] items-center shadow-sm shadow-black/5"
              >
                <View className="w-[74px] h-[74px] bg-white rounded-full items-center justify-center mb-[20px] shadow-sm shadow-black/5">
                  <Svg width={32} height={32} viewBox="0 0 24 24" fill="none">
                    <Path d="M3 3v18h18" stroke="#1B4332" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
                    <Rect x="7" y="10" width="3" height="7" rx="1" stroke="#1B4332" strokeWidth={1.8} />
                    <Rect x="12" y="6" width="3" height="11" rx="1" stroke="#1B4332" strokeWidth={1.8} />
                    <Rect x="17" y="13" width="3" height="4" rx="1" stroke="#1B4332" strokeWidth={1.8} />
                  </Svg>
                </View>
                <Text className="font-title text-[#1B4332] text-[22px] text-center mb-[12px]">
                  Gestão Financeira
                </Text>
                <Text className="font-sans text-[#3d4f46] text-[15px] text-center leading-[24px]">
                  Painel completo de faturamento. Visualize receitas, emita recibos automáticos e acompanhe seus ganhos com previsibilidade e zero intermediação.
                </Text>
              </View>

              {/* Card 3 */}
              <View
                style={{ width: HORIZONTAL_CARD_WIDTH }}
                className="bg-[#FFF8E1] px-[26px] py-[34px] rounded-tl-[24px] rounded-tr-[60px] rounded-bl-[60px] rounded-br-[24px] border-[1.5px] border-[#1B4332]/5 items-center shadow-sm shadow-black/5"
              >
                <View className="w-[74px] h-[74px] bg-white rounded-full items-center justify-center mb-[20px] shadow-sm shadow-black/5">
                  <Svg width={32} height={32} viewBox="0 0 24 24" fill="none">
                    <Path d="M21 12a9 9 0 0 0-15.5-6.3L3 8" stroke="#1B4332" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
                    <Path d="M3 3v5h5" stroke="#1B4332" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
                    <Path d="M3 12a9 9 0 0 0 15.5 6.3L21 16" stroke="#1B4332" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
                    <Path d="M16 16h5v5" stroke="#1B4332" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
                  </Svg>
                </View>
                <Text className="font-title text-[#1B4332] text-[22px] text-center mb-[12px]">
                  Retenção e Fidelização
                </Text>
                <Text className="font-sans text-[#3d4f46] text-[15px] text-center leading-[24px]">
                  Sistema de lembretes automáticos via WhatsApp e reagendamento simplificado para reduzir faltas e manter a continuidade do tratamento.
                </Text>
              </View>
            </ScrollView>
          </View>

          {/* WAVE 4: Benefícios (#fdfaf6) -> Diferenciais (#ffffff) */}
          <View className="w-full -mt-[1px] bg-[#ffffff]">
            <Svg
              viewBox="0 0 1440 320"
              width="100%"
              height={width * (120 / 1440)}
              preserveAspectRatio="none"
              style={{ backgroundColor: '#fdfaf6' }}
            >
              <Path
                fill="#ffffff"
                fillOpacity="1"
                d="M0,224L48,213.3C96,203,192,181,288,181.3C384,181,480,203,576,224C672,245,768,267,864,261.3C960,256,1056,224,1152,213.3C1248,203,1344,213,1392,218.7L1440,224L1440,320L1392,320C1344,320,1248,320,1152,320C1056,320,960,320,864,320C768,320,672,320,576,320C480,320,384,320,288,320C192,320,96,320,48,320L0,320Z"
              />
            </Svg>
          </View>

          {/* ================= 5. DIFERENCIAIS TÉCNICOS ================= */}
          <View className="bg-white pt-[24px] pb-[56px]">
            <View className="items-center px-[20px] mb-[32px]">
              <View className="bg-[#E6F4F1] rounded-full px-[16px] py-[6px] mb-[14px]">
                <Text className="font-sans font-bold text-[#1B4332] text-[12px] uppercase tracking-[0.9px]">
                  Infraestrutura Clínica
                </Text>
              </View>
              <Text className="font-title text-[#1B4332] text-[28px] text-center leading-[34px]">
                Tecnologia de ponta com ética e segurança
              </Text>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              snapToInterval={HORIZONTAL_CARD_WIDTH + 15}
              decelerationRate="fast"
              contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 6 }}
            >
              {/* Card 1 */}
              <View
                style={{ width: HORIZONTAL_CARD_WIDTH }}
                className="bg-[#F8F3ED] px-[26px] py-[30px] rounded-tl-[24px] rounded-tr-[56px] rounded-bl-[56px] rounded-br-[24px] mr-[15px] border-[1.5px] border-[#1B4332]/5 shadow-sm shadow-black/5"
              >
                <View className="w-[56px] h-[56px] rounded-full bg-white items-center justify-center mb-[18px] shadow-sm shadow-black/5">
                  <Feather name="shield" size={24} color="#1B4332" />
                </View>
                <Text className="font-title text-[#1B4332] text-[20px] leading-[25px] mb-[12px]">
                  Segurança de Dados (LGPD)
                </Text>
                <Text className="font-sans text-[#3d4f46] text-[15px] leading-[24px]">
                  Seus dados e os de seus pacientes são protegidos por criptografia de ponta a ponta. Seguimos rigorosamente as normas do CFP e a Lei Geral de Proteção de Dados.
                </Text>
              </View>

              {/* Card 2 */}
              <View
                style={{ width: HORIZONTAL_CARD_WIDTH }}
                className="bg-[#E6F4F1] px-[26px] py-[30px] rounded-tl-[56px] rounded-tr-[24px] rounded-bl-[24px] rounded-br-[56px] mr-[15px] border-[1.5px] border-[#1B4332]/5 shadow-sm shadow-black/5"
              >
                <View className="w-[56px] h-[56px] rounded-full bg-white items-center justify-center mb-[18px] shadow-sm shadow-black/5">
                  <Feather name="zoom-in" size={24} color="#1B4332" />
                </View>
                <Text className="font-title text-[#1B4332] text-[20px] leading-[25px] mb-[12px]">
                  Visibilidade Regional e Nichada
                </Text>
                <Text className="font-sans text-[#3d4f46] text-[15px] leading-[24px]">
                  Seja encontrado por quem busca sua especialidade. Seja ansiedade, depressão, luto ou terapia de casal, nosso algoritmo direciona o público certo.
                </Text>
              </View>

              {/* Card 3 */}
              <View
                style={{ width: HORIZONTAL_CARD_WIDTH }}
                className="bg-[#FFF8E1] px-[26px] py-[30px] rounded-tl-[24px] rounded-tr-[56px] rounded-bl-[56px] rounded-br-[24px] mr-[15px] border-[1.5px] border-[#1B4332]/5 shadow-sm shadow-black/5"
              >
                <View className="w-[56px] h-[56px] rounded-full bg-white items-center justify-center mb-[18px] shadow-sm shadow-black/5">
                  <Feather name="calendar" size={24} color="#1B4332" />
                </View>
                <Text className="font-title text-[#1B4332] text-[20px] leading-[25px] mb-[12px]">
                  Autonomia Total de Agenda
                </Text>
                <Text className="font-sans text-[#3d4f46] text-[15px] leading-[24px]">
                  Você define seus horários, valores e disponibilidade. A plataforma trabalha para você, não o contrário. Sincronize sua vida pessoal com a profissional.
                </Text>
              </View>

              {/* Card 4 */}
              <View
                style={{ width: HORIZONTAL_CARD_WIDTH }}
                className="bg-[#F2F7F4] px-[26px] py-[30px] rounded-tl-[56px] rounded-tr-[24px] rounded-bl-[24px] rounded-br-[56px] border-[1.5px] border-[#1B4332]/5 shadow-sm shadow-black/5"
              >
                <View className="w-[56px] h-[56px] rounded-full bg-white items-center justify-center mb-[18px] shadow-sm shadow-black/5">
                  <Feather name="trending-up" size={24} color="#1B4332" />
                </View>
                <Text className="font-title text-[#1B4332] text-[20px] leading-[25px] mb-[12px]">
                  Relatórios de Desempenho
                </Text>
                <Text className="font-sans text-[#3d4f46] text-[15px] leading-[24px]">
                  Entenda de onde vêm seus pacientes e qual sua taxa de conversão. Dados reais para você tomar decisões estratégicas sobre sua carreira.
                </Text>
              </View>
            </ScrollView>
          </View>

          {/* WAVE 5: Diferenciais (#ffffff) -> Match Science (#fdfaf6) */}
          <View className="w-full -mt-[1px] bg-[#fdfaf6]">
            <Svg
              viewBox="0 0 1440 320"
              width="100%"
              height={width * (120 / 1440)}
              preserveAspectRatio="none"
              style={{ backgroundColor: '#ffffff' }}
            >
              <Path
                fill="#fdfaf6"
                fillOpacity="1"
                d="M0,96L48,112C96,128,192,160,288,160C384,160,480,128,576,112C672,96,768,96,864,112C960,128,1056,160,1152,165.3C1248,171,1344,149,1392,138.7L1440,128L1440,320L1392,320C1344,320,1248,320,1152,320C1056,320,960,320,864,320C768,320,672,320,576,320C480,320,384,320,288,320C192,320,96,320,48,320L0,320Z"
              />
            </Svg>
          </View>

          {/* ================= 6. MATCH SCIENCE ================= */}
          <View className="bg-[#fdfaf6] px-[20px] pt-[24px] pb-[60px] items-center">
            <View className="w-full max-w-[800px] items-center">
              <View className="bg-[#E6F4F1] rounded-full px-[16px] py-[6px] mb-[14px]">
                <Text className="font-sans font-bold text-[#1B4332] text-[12px] uppercase tracking-[0.9px]">
                  Match Inteligente
                </Text>
              </View>

              <Text className="font-title text-[#1B4332] text-[28px] leading-[34px] text-center mb-[20px]">
                Chega de ser apenas mais um em catálogos infinitos.
              </Text>
              <Text className="font-sans text-[#3d4f46] text-[16px] leading-[27px] text-center mb-[16px]">
                Em outras plataformas, seu perfil fica perdido numa vitrine interminável. O paciente se sente sobrecarregado com tantas opções, compara apenas preços e frequentemente desiste sem agendar.{' '}
                <Text className="font-bold text-[#1B4332]">Nós invertemos esse jogo.</Text>
              </Text>
              <Text className="font-sans text-[#3d4f46] text-[16px] leading-[27px] text-center mb-[22px]">
                Através do nosso{' '}
                <Text className="font-bold text-[#1B4332]">Questionário de Match Inteligente</Text>, mapeamos a dor exata, as preferências e o perfil clínico de quem busca ajuda. Em vez de uma lista solta de nomes, entregamos recomendações cirúrgicas. Quando seu perfil aparece, o paciente já sente que você é a escolha certa.
              </Text>

              <View className="w-full bg-[#FFF8E1] border-[1.5px] border-[#FDE68A] rounded-tl-[20px] rounded-tr-[44px] rounded-bl-[44px] rounded-br-[20px] px-[22px] py-[18px] mb-[32px] shadow-sm shadow-black/5">
                <Text className="font-sans text-[#1B4332] font-medium text-[15px] leading-[24px]">
                  <Text className="font-bold">O resultado?</Text> Pacientes pré-qualificados, muito mais engajados e prontos para criar vínculo. Menos abandono após a primeira sessão e uma taxa de conversão imbatível para o seu consultório.
                </Text>
              </View>

              {/* Colagem 2 (.yelo-collage.is-match aspectRatio 4/3) */}
              <View
                className="w-full max-w-[420px] relative"
                style={{ aspectRatio: 4 / 3 }}
              >
                {/* Blob orgânico inferior-esquerdo */}
                <View
                  pointerEvents="none"
                  style={{ position: 'absolute', bottom: '-4%', left: '-2%', width: '44%', height: '44%' }}
                >
                  <Svg viewBox="0 0 220 200" width="100%" height="100%">
                    <Path
                      d="M40 34C92 10 174 28 196 84C218 140 166 192 98 188C30 184 2 142 8 92C14 54 18 44 40 34Z"
                      fill="#FFEE8C"
                    />
                    <Path
                      d="M58 64C102 44 162 62 174 106C186 150 138 178 90 170C42 162 28 124 38 92C44 74 48 68 58 64Z"
                      fill="#1B4332"
                    />
                  </Svg>
                </View>

                {/* Formas decorativas */}
                <View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    top: '6%',
                    right: '18%',
                    width: 14,
                    height: 14,
                    borderRadius: 7,
                    backgroundColor: '#4ADE80',
                    zIndex: 4,
                  }}
                />
                <View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    top: '2%',
                    right: '6%',
                    width: 18,
                    height: 18,
                    borderRadius: 5,
                    backgroundColor: '#1B4332',
                    transform: [{ rotate: '18deg' }],
                    zIndex: 4,
                  }}
                />
                <View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    bottom: '6%',
                    right: '4%',
                    width: 15,
                    height: 15,
                    borderRadius: 8,
                    backgroundColor: '#FFEE8C',
                    zIndex: 4,
                  }}
                />

                {/* Foto principal */}
                <View
                  style={{
                    position: 'absolute',
                    top: '10%',
                    right: 0,
                    width: '68%',
                    height: '76%',
                    borderTopLeftRadius: 96,
                    borderTopRightRadius: 28,
                    borderBottomLeftRadius: 28,
                    borderBottomRightRadius: 96,
                    borderWidth: 5,
                    borderColor: '#ffffff',
                    overflow: 'hidden',
                    zIndex: 2,
                  }}
                  className="shadow-md"
                >
                  <Image source={COLLAGE_SESSAO} className="w-full h-full" resizeMode="cover" />
                </View>

                {/* Foto destaque */}
                <View
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: '4%',
                    width: '42%',
                    height: '46%',
                    borderTopLeftRadius: 70,
                    borderTopRightRadius: 70,
                    borderBottomLeftRadius: 70,
                    borderBottomRightRadius: 24,
                    borderWidth: 5,
                    borderColor: '#ffffff',
                    overflow: 'hidden',
                    zIndex: 2,
                  }}
                  className="shadow-md"
                >
                  <Image source={COLLAGE_CONSULTA} className="w-full h-full" resizeMode="cover" />
                </View>

                {/* Tablet ilustrado de compatibilidade */}
                <Image
                  source={COLLAGE_DESENHO_MATCH}
                  style={{
                    position: 'absolute',
                    bottom: '4%',
                    left: '3%',
                    width: '48%',
                    height: '46%',
                    zIndex: 3,
                  }}
                  resizeMode="contain"
                />
              </View>
            </View>
          </View>

          {/* WAVE 6: Match Science (#fdfaf6) -> FAQ (#ffffff) */}
          <View className="w-full -mt-[1px] bg-[#ffffff]">
            <Svg
              viewBox="0 0 1440 320"
              width="100%"
              height={width * (120 / 1440)}
              preserveAspectRatio="none"
              style={{ backgroundColor: '#fdfaf6' }}
            >
              <Path
                fill="#ffffff"
                fillOpacity="1"
                d="M0,96L48,112C96,128,192,160,288,160C384,160,480,128,576,112C672,96,768,96,864,112C960,128,1056,160,1152,165.3C1248,171,1344,149,1392,138.7L1440,128L1440,320L1392,320C1344,320,1248,320,1152,320C1056,320,960,320,864,320C768,320,672,320,576,320C480,320,384,320,288,320C192,320,96,320,48,320L0,320Z"
              />
            </Svg>
          </View>

          {/* ================= 7. FAQ (3 itens exatos como views/profissionais.ejs) ================= */}
          <View className="bg-white px-[20px] pt-[24px] pb-[56px] items-center">
            <Text className="font-title text-[#1B4332] text-[30px] text-center mb-[32px]">
              Perguntas Frequentes
            </Text>

            <View className="w-full max-w-[800px] gap-[16px]">
              <FaqItem
                question="Como recebo pelos meus atendimentos?"
                answer="O pagamento é feito diretamente a você pelo paciente, da forma que vocês acharem melhor combinar. A Yelo não faz intermediação nem cobra nenhuma taxa, garantindo que você receba 100% do valor pelo seu trabalho!"
              />
              <FaqItem
                isEven
                question="Posso usar a Yelo mesmo já tendo meu consultório físico?"
                answer="Com certeza. A Yelo funciona como um braço digital de divulgação e gestão, ideal tanto para quem atende exclusivamente online quanto para quem deseja aumentar o fluxo do consultório presencial."
              />
              <FaqItem
                question="Existe período de carência ou fidelidade?"
                answer="Não. Acreditamos na parceria pela qualidade. Você pode alterar seu plano ou cancelar a qualquer momento, sem letras miúdas."
              />
            </View>

            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => router.push('/faq')}
              className="mt-[28px] py-[6px]"
            >
              <Text className="font-sans font-bold text-[#1B4332] text-[15px] underline">
                Ver todas as perguntas frequentes
              </Text>
            </TouchableOpacity>
          </View>

          {/* WAVE 7: FAQ (#ffffff) -> CTA Final (#fdfaf6) */}
          <View className="w-full -mt-[1px] bg-[#fdfaf6]">
            <Svg
              viewBox="0 0 1440 320"
              width="100%"
              height={width * (120 / 1440)}
              preserveAspectRatio="none"
              style={{ backgroundColor: '#ffffff' }}
            >
              <Path
                fill="#fdfaf6"
                fillOpacity="1"
                d="M0,224L48,213.3C96,203,192,181,288,181.3C384,181,480,203,576,224C672,245,768,267,864,261.3C960,256,1056,224,1152,213.3C1248,203,1344,213,1392,218.7L1440,224L1440,320L1392,320C1344,320,1248,320,1152,320C1056,320,960,320,864,320C768,320,672,320,576,320C480,320,384,320,288,320C192,320,96,320,48,320L0,320Z"
              />
            </Svg>
          </View>

          {/* ================= 8. CTA FINAL ================= */}
          <View className="bg-[#fdfaf6] px-[20px] pt-[28px] pb-[56px] items-center">
            <Text className="font-title text-[#1B4332] text-[30px] leading-[36px] text-center mb-[18px] max-w-[600px]">
              Pronto para transformar sua carreira?
            </Text>
            <Text className="font-sans text-[#666] text-[17px] text-center mb-[34px] max-w-[500px] leading-[26px]">
              Junte-se aos psicólogos que estão construindo o futuro da saúde mental no Brasil.
            </Text>

            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => router.push('/psi_questionario')}
              className="bg-[#FFEE8C] rounded-full py-[15px] px-[28px] items-center shadow-lg shadow-black/15"
            >
              <Text className="text-[#1B4332] font-bold font-sans text-[16px]">
                Criar meu perfil (7 dias grátis)
              </Text>
            </TouchableOpacity>
            <Text className="text-[#666] font-sans text-[14px] font-medium text-center mt-[14px]">
              {isNewPricing
                ? 'Depois, a partir de R$99/mês.'
                : 'Sem cartão de crédito. Depois, R$99/mês.'}
            </Text>
          </View>

          <Footer topBgColor="#fdfaf6" />
        </YeloScrollView>

        {/* Sticky CTA Mobile flutuante (espelho de .sticky-cta-mobile em views/profissionais.ejs) */}
        <View
          pointerEvents="box-none"
          style={{
            position: 'absolute',
            bottom: Math.max(16, insets.bottom + 12),
            left: 0,
            right: 0,
            alignItems: 'center',
            zIndex: 99,
          }}
        >
          <TouchableOpacity
            activeOpacity={0.9}
            onPress={() => router.push('/psi_questionario')}
            style={{
              width: '90%',
              maxWidth: 400,
              backgroundColor: '#FFEE8C',
              borderRadius: 50,
              paddingVertical: 15,
              paddingHorizontal: 20,
              alignItems: 'center',
              shadowColor: '#000',
              shadowOffset: { width: 0, height: 5 },
              shadowOpacity: 0.25,
              shadowRadius: 12,
              elevation: 8,
            }}
          >
            <Text className="text-[#1B4332] font-bold font-sans text-[16px]">
              Criar meu perfil (7 dias grátis)
            </Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </View>
  );
}
