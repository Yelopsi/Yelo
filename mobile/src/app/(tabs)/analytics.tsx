import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  LayoutChangeEvent,
} from 'react-native';
import YeloScrollView from '../../components/YeloScrollView';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import api from '../../services/api';
import ComunidadeLockedCard from '../../components/ComunidadeLockedCard';
import YeloMetricTipModal, { MetricTipData, YeloMetricTipButton } from '../../components/YeloMetricTipModal';

interface PriceComparisonData {
  myPrice?: number;
  cityAverage?: number;
  platformAverage?: number;
  isMensal?: boolean;
}

interface TopicData {
  topic?: string;
  name?: string;
  tema?: string;
  count?: number;
}

interface VisibilityData {
  labels: string[];
  appearances: number[];
  currentWeekTotal?: number;
  previousWeekTotal?: number;
  deltaAbs?: number;
  deltaPercent?: number | null;
}

interface WeeklyFunnelData {
  matchAppearances: number;
  profileViews: number;
  profileViewsFromMatch?: number;
  whatsappClicks: number;
  whatsappClicksFromMatch?: number;
  matchToProfileRate: number;
  profileToClickRate: number;
}

interface WeeklyBenchmarkData {
  myAppearances7d: number;
  peerAverage7d: number;
  peerCount?: number;
  scope?: string;
}

interface MatchedThemeItem {
  label: string;
  count: number;
  sharePercent?: number;
}

interface MatchedThemesData {
  windowDays: number;
  totalTaggedMatches?: number;
  items: MatchedThemeItem[];
}

interface ProfileStrengthData {
  categories?: string[];
  myScores: number[];
  averageScores: number[];
}

interface AnalyticsResponse {
  restricted?: boolean;
  isComunidadeRestricted?: boolean;
  trialEligible?: boolean;
  peerOpportunityStats?: any;
  priceComparison?: PriceComparisonData;
  topTopics?: TopicData[];
  visibility?: VisibilityData;
  weeklyFunnel?: WeeklyFunnelData | null;
  weeklyBenchmark?: WeeklyBenchmarkData | null;
  matchedThemes?: MatchedThemesData | null;
  profileStrength?: ProfileStrengthData;
  betterThanPercentage?: number;
}

const STRENGTH_CATEGORIES = [
  'Completude do Perfil',
  'Avaliações de Pacientes',
  'Engajamento & Comunidade',
  'Publicação de Artigos',
  'Atração & Conversão',
];

const STRENGTH_CATEGORY_TIPS: Record<string, string> = {
  'Completude do Perfil':
    'Mede quantos campos essenciais do seu perfil estão preenchidos: foto, bio, CRP, valor da sessão, especialidades, abordagens, localização e disponibilidade.',
  'Avaliações de Pacientes':
    'Combina a média das suas avaliações na Yelo com as do Google Meu Negócio. A nota máxima é atingida com boas avaliações e pelo menos 5 relatos de pacientes.',
  'Engajamento & Comunidade':
    'Soma a sua pontuação (XP) acumulada na plataforma com a sua participação respondendo dúvidas de pacientes na Comunidade.',
  'Publicação de Artigos':
    'Considera a quantidade de artigos publicados no blog da Yelo. Você atinge a nota máxima (10/10) a partir de 5 artigos publicados.',
  'Atração & Conversão':
    'Avalia recursos que ajudam pacientes a escolherem você: Vídeo de Apresentação (+4), Agenda Pública com horários ativos (+4), redes sociais (+1) e 1ª sessão grátis (+1).',
};

const FALLBACK_CATEGORY_TIPS = [
  STRENGTH_CATEGORY_TIPS['Completude do Perfil'],
  STRENGTH_CATEGORY_TIPS['Avaliações de Pacientes'],
  STRENGTH_CATEGORY_TIPS['Engajamento & Comunidade'],
  STRENGTH_CATEGORY_TIPS['Publicação de Artigos'],
  STRENGTH_CATEGORY_TIPS['Atração & Conversão'],
];

export default function AnalyticsScreen() {
  const router = useRouter();

  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [activeTip, setActiveTip] = useState<MetricTipData | null>(null);

  // Largura do termômetro para posicionamento milimétrico
  const [thermometerWidth, setThermometerWidth] = useState(0);

  const fetchAnalytics = useCallback(async (isPullRefresh = false) => {
    if (!isPullRefresh) setIsLoading(true);
    try {
      const res = await api.get('/api/psychologists/me/analytics');
      setData(res.data);
    } catch (e: any) {
      console.warn('Erro ao buscar dados de analytics:', e?.response?.data || e.message);
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchAnalytics(true);
  }, [fetchAnalytics]);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.navigate('/(tabs)/clinica');
    }
  };

  const formatCurrency = (val: number = 0) => {
    try {
      return val.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    } catch {
      return `R$ ${val.toFixed(2).replace('.', ',')}`;
    }
  };

  // --- DADOS DO CARD 1: PREÇO ---
  const priceData = data?.priceComparison;
  const myPrice = priceData?.myPrice ?? 0;
  const cityAvg = priceData?.cityAverage ?? 0;
  const platAvg = priceData?.platformAverage ?? 0;
  const isMensal = Boolean(priceData?.isMensal);

  const pricePositions = useMemo(() => {
    const maxPrice = Math.max(platAvg * 2, myPrice * 1.5, 300);
    const calcPercent = (val: number) => {
      if (maxPrice <= 0) return 50;
      return Math.min(Math.max((val / maxPrice) * 100, 10), 90);
    };

    return {
      myPos: calcPercent(myPrice),
      platPos: calcPercent(platAvg),
      cityPos: cityAvg > 0 ? calcPercent(cityAvg) : calcPercent(platAvg),
    };
  }, [myPrice, cityAvg, platAvg]);

  // Cor do badge dinâmico (terçolho do termômetro)
  const myBadgeBg = useMemo(() => {
    if (pricePositions.myPos <= 35) return '#10b981';
    if (pricePositions.myPos <= 65) return '#059669';
    return '#047857';
  }, [pricePositions.myPos]);

  // --- DADOS DO CARD 2: TEMAS EM ALTA ---
  const top3Topics = useMemo(() => {
    const list = data?.topTopics || [];
    return list.slice(0, 3).map((item) => ({
      title: item.topic || item.name || item.tema || 'Tema em Alta',
    }));
  }, [data?.topTopics]);

  // --- DADOS DO CARD 3: VISIBILIDADE ---
  const visibilityData = data?.visibility;
  const totalAppearances = useMemo(() => {
    if (visibilityData?.currentWeekTotal !== undefined) {
      return Number(visibilityData.currentWeekTotal || 0);
    }
    const apps = visibilityData?.appearances || [];
    return apps.reduce((acc, curr) => acc + (Number(curr) || 0), 0);
  }, [visibilityData?.appearances, visibilityData?.currentWeekTotal]);

  const previousWeekAppearances = Number(visibilityData?.previousWeekTotal ?? 0);
  const visibilityDeltaPercent =
    visibilityData?.deltaPercent !== undefined && visibilityData?.deltaPercent !== null
      ? Number(visibilityData.deltaPercent)
      : previousWeekAppearances > 0
      ? Math.round(((totalAppearances - previousWeekAppearances) / previousWeekAppearances) * 100)
      : null;

  const maxAppearance = useMemo(() => {
    const apps = visibilityData?.appearances || [];
    return Math.max(...apps, 1);
  }, [visibilityData?.appearances]);

  // --- DADOS DOS CARDS 4 & 5: FUNIL + BENCHMARK + MOTIVOS DOS MATCHES ---
  const weeklyFunnel = data?.weeklyFunnel;
  const weeklyBenchmark = data?.weeklyBenchmark;
  const matchedThemes = data?.matchedThemes;

  const funnelMatchAppearances = Number(weeklyFunnel?.matchAppearances ?? totalAppearances);
  const funnelProfileViews = Number(weeklyFunnel?.profileViews ?? 0);
  const funnelWhatsappClicks = Number(weeklyFunnel?.whatsappClicks ?? 0);
  const matchToProfileRate = Number(weeklyFunnel?.matchToProfileRate ?? 0);
  const profileToClickRate = Number(weeklyFunnel?.profileToClickRate ?? 0);

  const myWeeklyAvg = Number(weeklyBenchmark?.myAppearances7d ?? funnelMatchAppearances);
  const peerWeeklyAvg = Number(weeklyBenchmark?.peerAverage7d ?? 0);
  const peerAvgFormatted = peerWeeklyAvg.toLocaleString('pt-BR', {
    minimumFractionDigits: peerWeeklyAvg % 1 === 0 ? 0 : 1,
    maximumFractionDigits: 1,
  });
  const benchmarkCohortLabel =
    weeklyBenchmark?.scope === 'similar_profiles' ? 'perfis como o seu' : 'perfis ativos na Yelo';
  const maxBenchmarkVal = Math.max(myWeeklyAvg, peerWeeklyAvg, 1);
  const myBenchWidthPct = myWeeklyAvg > 0 ? Math.max(8, Math.round((myWeeklyAvg / maxBenchmarkVal) * 100)) : 0;
  const peerBenchWidthPct = peerWeeklyAvg > 0 ? Math.max(8, Math.round((peerWeeklyAvg / maxBenchmarkVal) * 100)) : 0;

  const matchedThemeItems = matchedThemes?.items || [];
  const matchedThemesWindow = Number(matchedThemes?.windowDays || 7);
  const maxMatchedThemeCount = Math.max(...matchedThemeItems.map((i) => Number(i.count || 0)), 1);

  // --- DADOS DO CARD 4: FORÇA DO PERFIL ---
  const strengthData = data?.profileStrength;
  const { profilePercentage, myScoreTotal, avgScoreTotal, profileColor } = useMemo(() => {
    const myScores = strengthData?.myScores || [7, 7, 5, 4, 7];
    const avgScores = strengthData?.averageScores || [7, 7, 5, 4, 7];

    const mySum = myScores.reduce((a, b) => a + b, 0);
    const avgSum = avgScores.reduce((a, b) => a + b, 0);
    const maxPossible = STRENGTH_CATEGORIES.length * 10;
    const pct = Math.min(100, Math.max(0, Math.round((mySum / maxPossible) * 100)));

    let color = '#ef4444';
    if (pct >= 80) color = '#10b981';
    else if (pct >= 50) color = '#f59e0b';

    return {
      profilePercentage: pct,
      myScoreTotal: mySum,
      avgScoreTotal: avgSum,
      profileColor: color,
    };
  }, [strengthData]);

  if (isLoading && !refreshing) {
    return (
      <View className="flex-1 bg-[#f9fafb] items-center justify-center p-6">
        <ActivityIndicator size="large" color="#1B4332" />
        <Text className="font-sans text-[#666] mt-4">Carregando métricas e inteligência de mercado...</Text>
      </View>
    );
  }

  const isRestrictedComunidade = Boolean(data?.restricted || data?.isComunidadeRestricted);

  return (
    <View className="flex-1 bg-[#f9fafb]">
      <YeloScrollView
        className="flex-1"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 120 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="#1B4332"
            colors={['#1B4332']}
          />
        }
      >
        {/* ============================================================ */}
        {/* CABEÇALHO VERDE (MAIN HEADER) */}
        {/* ============================================================ */}
        <View className="mx-6 mt-6 mb-6 bg-[#1B4332] p-[22px] rounded-[16px] shadow-[0_4px_20px_rgba(0,0,0,0.05)]">
          <View className="flex-row items-center mb-2">
            <TouchableOpacity
              onPress={handleBack}
              className="w-10 h-10 bg-white/20 rounded-full items-center justify-center mr-4"
            >
              <Feather name="arrow-left" size={20} color="white" />
            </TouchableOpacity>
            <Text className="font-title text-[26px] text-white leading-tight">
              Métricas & Mercado
            </Text>
          </View>
          <Text className="font-sans text-[15px] text-white/85">
            Descubra como seu perfil está se saindo e o que os pacientes mais procuram na Yelo.
          </Text>
        </View>

        {isRestrictedComunidade ? (
          <View className="mx-6 mb-6 bg-white p-[22px] rounded-[20px] shadow-sm border border-[#e5e7eb]">
            <ComunidadeLockedCard
              title="Indicadores pessoais e de mercado são restritos ao Plano Essencial"
              trialEligible={data?.trialEligible !== false}
              peerStats={data?.peerOpportunityStats}
            />
          </View>
        ) : (
          <>
        {/* ============================================================ */}
        {/* CARD 1: ANÁLISE DE PREÇOS (TERMÔMETRO HORIZONTAL GRADIENTE) */}
        {/* ============================================================ */}
        <View className="mx-6 mb-6 bg-white p-[25px] rounded-[20px] shadow-sm border border-[#e5e7eb]">
          <View className="flex-row items-center mb-2">
            <View className="w-[45px] h-[45px] bg-[#e8f5e9] rounded-[12px] items-center justify-center mr-3">
              <Text className="text-[22px]">💳</Text>
            </View>
            <Text className="font-title text-[20px] text-[#1B4332]">
              {isMensal ? 'Valor Mensal' : 'Valor da Sessão'}
            </Text>
          </View>
          <Text className="font-sans text-[14px] text-[#666] mb-6 leading-relaxed">
            Veja como o valor da sua consulta se compara à média de outros psicólogos na sua região.
          </Text>

          {/* ÁREA DO TERMÔMETRO */}
          <View
            className="w-full relative my-4"
            style={{ height: 130 }}
            onLayout={(e: LayoutChangeEvent) => setThermometerWidth(e.nativeEvent.layout.width)}
          >
            {/* Marcador Superior: Média da Plataforma */}
            {platAvg > 0 && thermometerWidth > 0 && (
              <View
                style={{
                  position: 'absolute',
                  top: 0,
                  left: (pricePositions.platPos / 100) * thermometerWidth,
                  transform: [{ translateX: -40 }],
                  alignItems: 'center',
                  width: 80,
                }}
              >
                <Text className="font-sans font-black text-[#64748b] text-[12px] text-center">
                  {formatCurrency(platAvg)}
                </Text>
                <Text className="font-sans font-bold text-[#64748b] text-[10px] text-center mb-1">
                  Média Yelo
                </Text>
                <View className="w-[2px] h-[12px] bg-[#94a3b8]" />
              </View>
            )}

            {/* Barra Gradiente Contínua (Altura 10px) */}
            <View
              style={{
                position: 'absolute',
                top: 55,
                left: 0,
                right: 0,
                height: 10,
                borderRadius: 5,
                overflow: 'hidden',
              }}
            >
              <LinearGradient
                colors={['#d1fae5', '#10b981', '#047857']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={{ flex: 1 }}
              />
            </View>

            {/* Marcador do Usuário (Tooltip + Ponto na Barra) */}
            {myPrice > 0 && thermometerWidth > 0 && (
              <View
                style={{
                  position: 'absolute',
                  top: 25,
                  left: (pricePositions.myPos / 100) * thermometerWidth,
                  transform: [{ translateX: -50 }],
                  alignItems: 'center',
                  width: 100,
                  zIndex: 20,
                }}
              >
                {/* Tooltip Você */}
                <View
                  style={{
                    backgroundColor: myBadgeBg,
                    paddingHorizontal: 8,
                    paddingVertical: 3,
                    borderRadius: 8,
                    shadowColor: '#000',
                    shadowOpacity: 0.15,
                    shadowRadius: 4,
                    shadowOffset: { width: 0, height: 2 },
                  }}
                >
                  <Text className="text-white font-bold text-[11px] font-sans text-center">
                    Você: {formatCurrency(myPrice)}
                  </Text>
                </View>
                {/* Triângulo da Tooltip */}
                <View
                  style={{
                    width: 0,
                    height: 0,
                    borderLeftWidth: 5,
                    borderRightWidth: 5,
                    borderTopWidth: 5,
                    borderLeftColor: 'transparent',
                    borderRightColor: 'transparent',
                    borderTopColor: myBadgeBg,
                    marginBottom: 2,
                  }}
                />
                {/* Ponto Marcador */}
                <View
                  style={{
                    width: 18,
                    height: 18,
                    borderRadius: 9,
                    backgroundColor: '#ffffff',
                    borderWidth: 4,
                    borderColor: myBadgeBg,
                    shadowColor: '#000',
                    shadowOpacity: 0.2,
                    shadowRadius: 3,
                    shadowOffset: { width: 0, height: 1 },
                  }}
                />
              </View>
            )}

            {/* Marcador Inferior: Média da Região */}
            {cityAvg > 0 && thermometerWidth > 0 && (
              <View
                style={{
                  position: 'absolute',
                  top: 68,
                  left: (pricePositions.cityPos / 100) * thermometerWidth,
                  transform: [{ translateX: -40 }],
                  alignItems: 'center',
                  width: 80,
                }}
              >
                <View className="w-[2px] h-[12px] bg-[#f59e0b] mb-1" />
                <Text className="font-sans font-bold text-[#d97706] text-[10px] text-center">
                  Sua Região
                </Text>
                <Text className="font-sans font-black text-[#d97706] text-[12px] text-center">
                  {formatCurrency(cityAvg)}
                </Text>
              </View>
            )}
          </View>

          {/* Legenda dos Extremos */}
          <View className="flex-row justify-between items-center mt-2 mb-4">
            <View className="flex-row items-center bg-[#f8fafc] px-2.5 py-1 rounded-[6px] border border-[#f1f5f9]">
              <Text className="text-[12px] mr-1">🤝</Text>
              <Text className="font-sans font-bold text-[#64748b] text-[10px] tracking-wide uppercase">
                Social
              </Text>
            </View>
            <View className="flex-row items-center bg-[#f8fafc] px-2.5 py-1 rounded-[6px] border border-[#f1f5f9]">
              <Text className="font-sans font-bold text-[#64748b] text-[10px] tracking-wide uppercase mr-1">
                Particular
              </Text>
              <Text className="text-[12px]">⭐</Text>
            </View>
          </View>

          {/* Box de Análise de Preço */}
          <View className="bg-[#f8f9fa] border-l-4 border-[#1B4332] p-4 rounded-r-[8px]">
            <Text className="font-sans text-[13px] text-[#444] leading-relaxed">
              {myPrice <= 0 ? (
                'Configure o valor da sua consulta no Meu Perfil para visualizar o comparativo detalhado da sua região.'
              ) : myPrice < (cityAvg || platAvg) * 0.9 ? (
                `💡 O seu valor (${formatCurrency(myPrice)}) está mais acessível que a média da sua região (${formatCurrency(cityAvg || platAvg)}). Isso é um excelente atrativo para captar novos pacientes!`
              ) : myPrice > platAvg * 1.2 ? (
                `⚠️ O seu valor (${formatCurrency(myPrice)}) está acima da média geral (${formatCurrency(platAvg)}). Certifique-se de destacar sua experiência, especializações e diferenciais na sua biografia para justificar o investimento.`
              ) : (
                `✅ Excelente! O seu valor (${formatCurrency(myPrice)}) está perfeitamente competitivo com a média do mercado (${formatCurrency(platAvg)}).`
              )}
            </Text>
          </View>
        </View>

        {/* ============================================================ */}
        {/* CARD 2: O QUE OS PACIENTES BUSCAM? (TEMAS EM ALTA COM PÓDIO) */}
        {/* ============================================================ */}
        <View className="mx-6 mb-6 bg-white p-[25px] rounded-[20px] shadow-sm border border-[#e5e7eb]">
          <View className="flex-row items-center mb-2">
            <View className="w-[45px] h-[45px] bg-[#fff3e0] rounded-[12px] items-center justify-center mr-3">
              <Text className="text-[22px]">🔥</Text>
            </View>
            <Text className="font-title text-[20px] text-[#1B4332]">
              O que os pacientes buscam?
            </Text>
          </View>
          <Text className="font-sans text-[14px] text-[#666] mb-5 leading-relaxed">
            Os 3 temas mais procurados na plataforma nos últimos 30 dias. Ótimo para inspirar seus artigos!
          </Text>

          {/* Lista de Pódio dos 3 Temas */}
          {top3Topics.length === 0 ? (
            <View className="p-4 items-center justify-center">
              <Text className="font-sans text-[#888] italic text-[13px]">
                Ainda não há dados suficientes de temas em alta na plataforma.
              </Text>
            </View>
          ) : (
            <View className="mb-4">
              {top3Topics.map((item, index) => {
                const medals = ['🥇', '🥈', '🥉'];
                return (
                  <View
                    key={item.title + index}
                    className="flex-row items-center bg-white border border-[#f1f5f9] p-3.5 rounded-[12px] mb-2.5 shadow-sm"
                  >
                    <Text className="text-[20px] mr-3">{medals[index] || '🔹'}</Text>
                    <Text className="font-sans font-semibold text-[#334155] text-[15px] flex-1">
                      {item.title}
                    </Text>
                  </View>
                );
              })}
            </View>
          )}

          {/* Box de Análise de Temas */}
          <View className="bg-[#f8f9fa] border-l-4 border-[#f59e0b] p-4 rounded-r-[8px]">
            <Text className="font-sans text-[13px] text-[#444] leading-relaxed">
              {top3Topics[0]?.title ? (
                <>
                  💡 <Text className="font-bold">{top3Topics[0].title}</Text> é a demanda número 1 dos pacientes atualmente. Adicionar esta especialidade ao seu perfil (se for sua área de atuação) ou publicar artigos sobre o tema atrairá mais pacientes para sua página!
                </>
              ) : (
                '💡 Mantenha seus temas de atuação atualizados no perfil para receber recomendações alinhadas à busca dos pacientes.'
              )}
            </Text>
          </View>
        </View>

        {/* ============================================================ */}
        {/* CARD 3: VISIBILIDADE NA BUSCA (NÚMERO GIGANTE + SPARKLINE) */}
        {/* ============================================================ */}
        <View className="mx-6 mb-6 bg-white p-[25px] rounded-[20px] shadow-sm border border-[#e5e7eb]">
          <View className="flex-row items-center mb-2">
            <View className="w-[45px] h-[45px] bg-[#e0f2fe] rounded-[12px] items-center justify-center mr-3">
              <Text className="text-[22px]">👁️</Text>
            </View>
            <View className="flex-row items-center flex-1">
              <Text className="font-title text-[20px] text-[#1B4332]">
                Visibilidade na Busca
              </Text>
              <YeloMetricTipButton
                accessibilityLabel="Como funciona Visibilidade na Busca?"
                onPress={() =>
                  setActiveTip({
                    title: 'Visibilidade na Busca',
                    body: 'Conta quantas vezes o seu perfil foi exibido nos resultados do Match nos últimos 7 dias e compara com os 7 dias imediatamente anteriores.',
                  })
                }
              />
            </View>
          </View>
          <Text className="font-sans text-[14px] text-[#666] mb-5 leading-relaxed">
            Quantas vezes seu perfil apareceu nos resultados de busca dos pacientes nesta última semana.
          </Text>

          {/* Destaque Central */}
          <View className="items-center py-2 mb-4">
            <Text className="font-sans font-bold text-[#64748b] text-[12px] uppercase tracking-widest mb-1">
              Últimos 7 dias
            </Text>
            <Text className="font-black text-[54px] text-[#0f172a] leading-none mb-1">
              {totalAppearances}
            </Text>
            <Text className="font-sans text-[14px] text-[#64748b] font-medium">
              aparições nas buscas
            </Text>

            {/* Comparativo com semana anterior (Opção 1) */}
            {previousWeekAppearances > 0 && visibilityDeltaPercent !== null ? (
              <View
                className="mt-2.5 px-3 py-1.5 rounded-full"
                style={{
                  backgroundColor:
                    visibilityDeltaPercent > 0
                      ? '#dcfce7'
                      : visibilityDeltaPercent < 0
                      ? '#fef2f2'
                      : '#f1f5f9',
                }}
              >
                <Text
                  className="font-sans font-bold text-[12px]"
                  style={{
                    color:
                      visibilityDeltaPercent > 0
                        ? '#15803d'
                        : visibilityDeltaPercent < 0
                        ? '#b91c1c'
                        : '#475569',
                  }}
                >
                  {visibilityDeltaPercent > 0
                    ? `▲ +${visibilityDeltaPercent}% vs semana anterior (${previousWeekAppearances})`
                    : visibilityDeltaPercent < 0
                    ? `▼ ${visibilityDeltaPercent}% vs semana anterior (${previousWeekAppearances})`
                    : `• Estável vs semana anterior (${previousWeekAppearances})`}
                </Text>
              </View>
            ) : totalAppearances > 0 ? (
              <View className="mt-2.5 px-3 py-1.5 rounded-full bg-[#dcfce7]">
                <Text className="font-sans font-bold text-[12px] text-[#15803d]">
                  ✨ {totalAppearances} nesta semana (0 na anterior)
                </Text>
              </View>
            ) : (
              <View className="mt-2.5 px-3 py-1.5 rounded-full bg-[#f1f5f9]">
                <Text className="font-sans font-bold text-[12px] text-[#64748b]">
                  • Sem aparições nas últimas 2 semanas
                </Text>
              </View>
            )}

            {/* Sparkline de 7 Barras */}
            {visibilityData?.appearances && visibilityData.appearances.length > 0 ? (
              <View className="flex-row items-end justify-center mt-6 space-x-2">
                {visibilityData.appearances.map((val, idx) => {
                  const barHeight = Math.max((val / maxAppearance) * 50, 6);
                  const label = visibilityData.labels[idx]?.split('/')[0] || String(idx + 1);

                  return (
                    <View key={`spark_${idx}`} className="items-center mx-1">
                      <View className="w-[18px] h-[55px] justify-end items-center">
                        <View
                          style={{
                            width: 14,
                            height: barHeight,
                            backgroundColor: val > 0 ? '#0ea5e9' : '#e2e8f0',
                            borderRadius: 4,
                          }}
                        />
                      </View>
                      <Text className="text-[10px] text-[#94a3b8] font-sans mt-1">
                        {label}
                      </Text>
                    </View>
                  );
                })}
              </View>
            ) : null}
          </View>

          {/* Box de Análise de Visibilidade */}
          <View className="bg-[#f8f9fa] border-l-4 border-[#0284c7] p-4 rounded-r-[8px]">
            <Text className="font-sans text-[13px] text-[#444] leading-relaxed">
              {totalAppearances === 0
                ? previousWeekAppearances > 0
                  ? `⚠️ Seu perfil caiu de ${previousWeekAppearances} para 0 aparições nesta semana. Revise suas especialidades e disponibilidade no Meu Perfil para voltar a pontuar bem no Match.`
                  : '⚠️ Seu perfil não apareceu nos resultados nesta semana. Ter um perfil 100% completo com especialidades bem definidas é a melhor forma de reverter isso.'
                : previousWeekAppearances > 0 && visibilityDeltaPercent !== null
                ? visibilityDeltaPercent > 0
                  ? `🔥 Sua visibilidade cresceu +${visibilityDeltaPercent}% em relação à semana anterior (${totalAppearances} vs ${previousWeekAppearances}). Continue respondendo dúvidas na Comunidade e publicando artigos para manter o ritmo!`
                  : visibilityDeltaPercent < 0
                  ? `💡 Suas aparições variaram ${visibilityDeltaPercent}% em relação à semana anterior (${totalAppearances} vs ${previousWeekAppearances}). Interagir na Comunidade e manter seus temas de atuação atualizados ajuda a recuperar alcance.`
                  : `✅ Sua visibilidade manteve o mesmo ritmo da semana anterior (${totalAppearances} aparições).`
                : totalAppearances < 10
                ? `💡 Seu perfil apareceu ${totalAppearances} vezes na última semana. Para impulsionar esse número, experimente interagir mais respondendo dúvidas na Comunidade!`
                : `🔥 Excelente! Seu perfil foi exibido ${totalAppearances} vezes nas buscas recentes. Sua visibilidade está em alta!`}
            </Text>
          </View>
        </View>

        {/* ============================================================ */}
        {/* CARD 4: CONVERSÃO & BENCHMARK SEMANAL (OPÇÕES 3 + 4) */}
        {/* ============================================================ */}
        <View className="mx-6 mb-6 bg-white p-[25px] rounded-[20px] shadow-sm border border-[#e5e7eb]">
          <View className="flex-row items-center mb-2">
            <View className="w-[45px] h-[45px] bg-[#ecfdf5] rounded-[12px] items-center justify-center mr-3">
              <Text className="text-[22px]">🎯</Text>
            </View>
            <View className="flex-row items-center flex-1">
              <Text className="font-title text-[20px] text-[#1B4332] flex-shrink">
                Conversão &amp; Benchmark Semanal
              </Text>
              <YeloMetricTipButton
                accessibilityLabel="Como funciona Conversão & Benchmark Semanal?"
                onPress={() =>
                  setActiveTip({
                    title: 'Conversão & Benchmark Semanal',
                    body: 'Mostra o caminho completo dos últimos 7 dias (aparições no Match, visitas ao seu perfil e cliques no WhatsApp) e compara suas aparições com a média de psicólogos com atuação parecida.',
                  })
                }
              />
            </View>
          </View>
          <Text className="font-sans text-[14px] text-[#666] mb-5 leading-relaxed">
            Acompanhe seu funil dos últimos 7 dias e compare suas aparições com a média de perfis parecidos.
          </Text>

          {/* Mini-Funil (7 dias) */}
          <Text className="font-sans font-bold text-[#64748b] text-[11px] uppercase tracking-wider mb-2.5">
            Funil dos últimos 7 dias
          </Text>
          <View className="flex-row items-center justify-between mb-3">
            <View className="flex-1 bg-[#f8fafc] border border-[#e2e8f0] rounded-[12px] py-3 px-1.5 items-center">
              <Text className="font-black text-[22px] text-[#0f172a] leading-tight">{funnelMatchAppearances}</Text>
              <Text className="font-sans font-semibold text-[#475569] text-[10.5px] text-center mt-1">
                Aparições no Match
              </Text>
            </View>
            <Text className="font-sans font-bold text-[#94a3b8] text-[14px] mx-1.5">→</Text>
            <View className="flex-1 bg-[#f8fafc] border border-[#e2e8f0] rounded-[12px] py-3 px-1.5 items-center">
              <Text className="font-black text-[22px] text-[#0f172a] leading-tight">{funnelProfileViews}</Text>
              <Text className="font-sans font-semibold text-[#475569] text-[10.5px] text-center mt-1">
                Visitas no Perfil
              </Text>
            </View>
            <Text className="font-sans font-bold text-[#94a3b8] text-[14px] mx-1.5">→</Text>
            <View className="flex-1 bg-[#ecfdf5] border border-[#a7f3d0] rounded-[12px] py-3 px-1.5 items-center">
              <Text className="font-black text-[22px] text-[#047857] leading-tight">{funnelWhatsappClicks}</Text>
              <Text className="font-sans font-bold text-[#065f46] text-[10.5px] text-center mt-1">
                Cliques WhatsApp
              </Text>
            </View>
          </View>

          <View className="flex-row flex-wrap gap-2 mb-4">
            <View className="bg-[#f0fdf4] border border-[#bbf7d0] px-2.5 py-1 rounded-full">
              <Text className="font-sans font-bold text-[#166534] text-[11px]">
                Match → Perfil: {matchToProfileRate}%
              </Text>
            </View>
            <View className="bg-[#f0fdf4] border border-[#bbf7d0] px-2.5 py-1 rounded-full">
              <Text className="font-sans font-bold text-[#166534] text-[11px]">
                Perfil → WhatsApp: {profileToClickRate}%
              </Text>
            </View>
          </View>

          {/* Benchmark Semanal */}
          <View className="border-t border-[#f1f5f9] pt-3.5 mb-5">
            <Text className="font-sans font-bold text-[#64748b] text-[11px] uppercase tracking-wider mb-2.5">
              Benchmark semanal ({benchmarkCohortLabel})
            </Text>

            <View className="mb-3">
              <View className="flex-row justify-between mb-1">
                <Text className="font-sans font-bold text-[#0f172a] text-[12.5px]">Você (últimos 7 dias)</Text>
                <Text className="font-sans font-extrabold text-[#059669] text-[12.5px]">{myWeeklyAvg} aparições</Text>
              </View>
              <View className="w-full h-[10px] bg-[#e2e8f0] rounded-full overflow-hidden">
                <View
                  style={{
                    width: `${myBenchWidthPct}%`,
                    height: '100%',
                    backgroundColor: '#10b981',
                    borderRadius: 999,
                  }}
                />
              </View>
            </View>

            <View>
              <View className="flex-row justify-between mb-1">
                <Text className="font-sans font-semibold text-[#475569] text-[12.5px]">
                  Média de {benchmarkCohortLabel}
                </Text>
                <Text className="font-sans font-bold text-[#64748b] text-[12.5px]">{peerAvgFormatted} aparições</Text>
              </View>
              <View className="w-full h-[10px] bg-[#e2e8f0] rounded-full overflow-hidden">
                <View
                  style={{
                    width: `${peerBenchWidthPct}%`,
                    height: '100%',
                    backgroundColor: '#94a3b8',
                    borderRadius: 999,
                  }}
                />
              </View>
            </View>
          </View>

          {/* Box de Análise */}
          <View className="bg-[#f8f9fa] border-l-4 border-[#059669] p-4 rounded-r-[8px]">
            <Text className="font-sans text-[13px] text-[#444] leading-relaxed">
              {funnelWhatsappClicks > 0
                ? `✅ Você já converteu ${funnelWhatsappClicks} ${funnelWhatsappClicks === 1 ? 'clique' : 'cliques'} no WhatsApp esta semana. ${myWeeklyAvg >= peerWeeklyAvg && peerWeeklyAvg > 0 ? `Além disso, seu alcance semanal (${myWeeklyAvg}) está acima da média de ${benchmarkCohortLabel} (${peerAvgFormatted}).` : 'Mantenha sua agenda pública e foto atualizadas para continuar convertendo visitas em contatos.'}`
                : funnelMatchAppearances >= 5 && funnelProfileViews === 0
                ? `💡 Seu perfil apareceu ${funnelMatchAppearances} vezes no Match esta semana, mas ainda não recebeu cliques para abrir a página. Melhorar a foto de capa e as 2 primeiras linhas da bio aumenta a curiosidade do paciente.`
                : funnelProfileViews >= 3 && funnelWhatsappClicks === 0
                ? `🎯 Pacientes visitaram seu perfil (${funnelProfileViews} visitas na semana), mas ainda não clicaram no WhatsApp. Destacar sua primeira sessão, abordagem e valores costuma destravar o contato.`
                : peerWeeklyAvg > 0 && myWeeklyAvg >= peerWeeklyAvg
                ? `🔥 Suas ${myWeeklyAvg} aparições na semana superam a média de ${benchmarkCohortLabel} (${peerAvgFormatted}).`
                : '📊 Acompanhe semanalmente quantas aparições no Match se transformam em visitas e contatos reais para saber exatamente qual etapa do seu perfil otimizar.'}
            </Text>
          </View>
        </View>

        {/* ============================================================ */}
        {/* CARD 5: MOTIVOS DOS SEUS MATCHES (OPÇÃO 2) */}
        {/* ============================================================ */}
        <View className="mx-6 mb-6 bg-white p-[25px] rounded-[20px] shadow-sm border border-[#e5e7eb]">
          <View className="flex-row items-center mb-2">
            <View className="w-[45px] h-[45px] bg-[#eef2ff] rounded-[12px] items-center justify-center mr-3">
              <Text className="text-[22px]">🏷️</Text>
            </View>
            <View className="flex-row items-center flex-1">
              <Text className="font-title text-[20px] text-[#1B4332] flex-shrink">
                Motivos dos seus Matches
              </Text>
              <YeloMetricTipButton
                accessibilityLabel="Como funciona Motivos dos seus Matches?"
                onPress={() =>
                  setActiveTip({
                    title: 'Motivos dos seus Matches',
                    body: 'Lista os temas e especialidades do seu perfil que mais combinaram com as respostas dos pacientes nos últimos 7 dias (ou 30 dias, quando o volume semanal ainda estiver baixo).',
                  })
                }
              />
            </View>
          </View>
          <Text className="font-sans text-[14px] text-[#666] mb-4 leading-relaxed">
            Os temas e especialidades que mais fizeram o algoritmo recomendar seu perfil aos pacientes.
          </Text>

          {matchedThemeItems.length === 0 ? (
            <View className="p-4 items-center justify-center mb-4">
              <Text className="font-sans text-[#888] italic text-[13px] text-center">
                Ainda não há temas de Match registrados no período recente.
              </Text>
            </View>
          ) : (
            <View className="mb-4">
              <View className="items-end mb-2.5">
                <View className="bg-[#eef2ff] px-2.5 py-1 rounded-full">
                  <Text className="font-sans font-bold text-[#4f46e5] text-[10.5px] uppercase tracking-wide">
                    Últimos {matchedThemesWindow} dias
                  </Text>
                </View>
              </View>
              {matchedThemeItems.map((item, idx) => {
                const count = Number(item.count || 0);
                const widthPct = Math.max(10, Math.round((count / maxMatchedThemeCount) * 100));
                const barColor = idx === 0 ? '#4f46e5' : '#6366f1';
                return (
                  <View
                    key={`${item.label}-${idx}`}
                    className="bg-[#f8fafc] border border-[#e2e8f0] rounded-[12px] p-3 mb-2.5"
                  >
                    <View className="flex-row justify-between items-center mb-1.5">
                      <Text
                        className="font-sans font-bold text-[#1e293b] text-[13.5px] flex-1 mr-2"
                        numberOfLines={1}
                      >
                        {idx + 1}. {item.label}
                      </Text>
                      <View className="bg-[#eef2ff] px-2 py-0.5 rounded-full">
                        <Text className="font-sans font-extrabold text-[11px]" style={{ color: barColor }}>
                          {count} {count === 1 ? 'match' : 'matches'}
                        </Text>
                      </View>
                    </View>
                    <View className="w-full h-[7px] bg-[#e2e8f0] rounded-full overflow-hidden">
                      <View
                        style={{
                          width: `${widthPct}%`,
                          height: '100%',
                          backgroundColor: barColor,
                          borderRadius: 999,
                        }}
                      />
                    </View>
                  </View>
                );
              })}
            </View>
          )}

          {/* Box de Análise */}
          <View className="bg-[#f8f9fa] border-l-4 border-[#4f46e5] p-4 rounded-r-[8px]">
            <Text className="font-sans text-[13px] text-[#444] leading-relaxed">
              {matchedThemeItems.length > 0
                ? `🏷️ ${matchedThemeItems[0].label} foi o principal motivo de recomendação do seu perfil nos últimos ${matchedThemesWindow} dias. Vale reforçar esse tema logo no início da sua biografia e em posts no blog.`
                : '💡 Mantenha seus temas de atuação atualizados em Meu Perfil para que o algoritmo consiga conectar sua página às buscas exatas dos pacientes.'}
            </Text>
          </View>
        </View>

        {/* ============================================================ */}
        {/* CARD 4: FORÇA DO SEU PERFIL (ÍNDICE + 5 CRITÉRIOS DETALHADOS) */}
        {/* ============================================================ */}
        <View className="mx-6 mb-6 bg-white p-[25px] rounded-[20px] shadow-sm border border-[#e5e7eb]">
          <View className="flex-row items-center mb-2">
            <View className="w-[45px] h-[45px] bg-[#f3e8ff] rounded-[12px] items-center justify-center mr-3">
              <Text className="text-[22px]">💪</Text>
            </View>
            <View className="flex-row items-center flex-1">
              <Text className="font-title text-[20px] text-[#1B4332]">
                Força do seu Perfil
              </Text>
              <YeloMetricTipButton
                accessibilityLabel="Como funciona a Força do Perfil?"
                onPress={() =>
                  setActiveTip({
                    title: 'Como funciona a Força do Perfil?',
                    body: 'Seu índice vai de 0% a 100% e soma 5 critérios (até 10 pontos cada, totalizando 50 pontos). Essa pontuação também define a sua posição no comparativo com os demais psicólogos da Yelo.',
                  })
                }
              />
            </View>
          </View>
          <Text className="font-sans text-[14px] text-[#666] mb-5 leading-relaxed">
            Veja como o seu perfil pontua nos 5 critérios que formam o seu índice e o seu comparativo na Yelo.
          </Text>

          {/* Barra de Progresso do Índice de Força */}
          <View className="mb-5">
            <View className="flex-row justify-between items-end mb-2">
              <Text className="font-sans font-bold text-[#334155] text-[16px]">
                Índice de Força
              </Text>
              <Text
                className="font-black text-[26px]"
                style={{ color: profileColor }}
              >
                {profilePercentage}%
              </Text>
            </View>

            <View className="w-full h-[14px] bg-[#e2e8f0] rounded-full overflow-hidden mb-5">
              <View
                style={{
                  width: `${profilePercentage}%`,
                  backgroundColor: profileColor,
                  height: '100%',
                  borderRadius: 7,
                }}
              />
            </View>

            {/* As 5 Categorias Detalhadas */}
            <View>
              {(strengthData?.categories?.length ? strengthData.categories : STRENGTH_CATEGORIES).map((cat, idx) => {
                const score = strengthData?.myScores?.[idx] ?? 7;
                const avg = strengthData?.averageScores?.[idx] ?? 7;
                const isGood = score >= avg || score >= 7;
                const tipBody = STRENGTH_CATEGORY_TIPS[cat] || FALLBACK_CATEGORY_TIPS[idx] || '';

                return (
                  <TouchableOpacity
                    key={cat}
                    activeOpacity={0.75}
                    onPress={() => {
                      if (tipBody) setActiveTip({ title: cat, body: tipBody });
                    }}
                    className="flex-row items-center justify-between bg-[#f8fafc] px-3.5 py-2.5 rounded-[10px] mb-2"
                  >
                    <View className="flex-row items-center flex-1 mr-2">
                      <Text className="text-[14px] mr-2.5">
                        {isGood ? '✅' : '⚠️'}
                      </Text>
                      <Text
                        className={`font-sans text-[13px] flex-shrink ${
                          isGood ? 'text-[#475569] font-medium' : 'text-[#ef4444] font-semibold'
                        }`}
                        numberOfLines={1}
                      >
                        {cat}
                      </Text>
                      {!!tipBody && (
                        <YeloMetricTipButton
                          accessibilityLabel={`Como funciona ${cat}?`}
                          onPress={() => setActiveTip({ title: cat, body: tipBody })}
                        />
                      )}
                    </View>
                    <Text className="font-sans font-bold text-[12px] text-[#64748b]">
                      {Math.round(score)}/10
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Box de Análise da Força do Perfil */}
          <View className="bg-[#f8f9fa] border-l-4 border-[#7e22ce] p-4 rounded-r-[8px]">
            <Text className="font-sans text-[13px] text-[#444] leading-relaxed">
              {myScoreTotal >= avgScoreTotal ? (
                '✅ Parabéns! A força do seu perfil está acima da média da plataforma. Mantenha avaliações, publicações, vídeo e agenda atualizados para continuar no topo!'
              ) : (
                '💪 Seu perfil tem bastante espaço para crescer em relação à concorrência. Foque nos itens marcados com alerta acima (como avaliações, vídeo Reels, agenda pública ou artigos) para melhorar seu posicionamento.'
              )}
            </Text>
          </View>
        </View>
          </>
        )}

      </YeloScrollView>

      <YeloMetricTipModal
        tip={activeTip}
        onClose={() => setActiveTip(null)}
      />
    </View>
  );
}
