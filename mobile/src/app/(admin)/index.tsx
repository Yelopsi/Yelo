import React, { useState, useEffect, useCallback, useRef } from 'react';
import { 
  View, 
  Text, 
  ScrollView, 
  TouchableOpacity, 
  RefreshControl, 
  ActivityIndicator, 
  Modal, 
  Animated, 
  Easing 
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter, useFocusEffect } from 'expo-router';
import api from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';

const emptyStats = {
  mrr: 0,
  newPatients30d: 0,
  newPsis30d: 0,
  questToday: 0,
  patients: { total: 0, active: 0, deleted: 0 },
  psychologists: { 
    total: 0, 
    active: 0, 
    deleted: 0, 
    byPlan: { Essencial: 0, Clínico: 0, Sol: 0 },
    paying: 0,
    vip: 0,
    trials: 0
  },
  questionnaires: { total: 0, deleted: 0 },
  overallConversionRate: 0,
  totalMatches: 0,
  totalClicks: 0,
  waitingListCount: 0,
  pendingReviewsCount: 0,
  isNewRecord: false,
  netGrowth90d: 0
};

export default function AdminVisaoGeralScreen() {
  const router = useRouter();
  const { token, user } = useAuth();
  const [stats, setStats] = useState<any>(null);
  const [dreData, setDreData] = useState<any>(null);
  const [cnpjNfSummary, setCnpjNfSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);
  const [activeTooltip, setActiveTooltip] = useState<{ title: string; text: string } | null>(null);
  const inFlightRef = useRef(false);
  const lastFetchAtRef = useRef(0);
  const statsRef = useRef<any>(null);

  // Animação de rotação para o ícone de atualizar manual
  const spinAnim = useRef(new Animated.Value(0)).current;

  const startSpinAnimation = () => {
    spinAnim.setValue(0);
    Animated.timing(spinAnim, {
      toValue: 1,
      duration: 800,
      easing: Easing.linear,
      useNativeDriver: true,
    }).start();
  };

  const spinInterpolation = spinAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const fetchStats = useCallback(async (isManual = false) => {
    const nowMs = Date.now();
    if (!isManual) {
      if (inFlightRef.current) return;
      if (statsRef.current && nowMs - lastFetchAtRef.current < 15000) return;
    }

    inFlightRef.current = true;
    if (isManual) {
      startSpinAnimation();
    }

    const brtNow = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
    }).format(new Date());
    const [dreYear, dreMonth] = brtNow.split('-');

    // Dispara DRE em paralelo sem bloquear a renderização inicial dos KPIs
    api
      .get('/api/admin/dre', { params: { year: dreYear, month: dreMonth, regime: 'accrual' } })
      .then((dreRes) => {
        if (dreRes?.data) {
          setDreData(dreRes.data);
          if (dreRes.data.cnpjNf?.summary) {
            setCnpjNfSummary(dreRes.data.cnpjNf.summary);
          }
        }
      })
      .catch(() => null);

    try {
      setOfflineMode(false);
      const statsRes = await api.get('/api/admin/stats').catch(err => {
        console.warn('[Admin] Erro ao buscar /api/admin/stats:', err.message);
        return null;
      });

      if (statsRes?.data) {
        statsRef.current = statsRes.data;
        lastFetchAtRef.current = Date.now();
        setStats(statsRes.data);
        setOfflineMode(false);
      } else if (!statsRef.current) {
        setStats(emptyStats);
        setOfflineMode(true);
      }
    } catch (error) {
      console.error('[Admin] Erro geral ao atualizar dados:', error);
      setOfflineMode(true);
      if (!statsRef.current) setStats(emptyStats);
    } finally {
      inFlightRef.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (user?.type === 'admin' || user?.isAdmin) {
        fetchStats();
      }
    }, [fetchStats, token, user?.email, user?.type, user?.isAdmin])
  );

  useEffect(() => {
    if (user?.type !== 'admin' && !user?.isAdmin) return;
    // Auto-refresh a cada 60 segundos (igual à web)
    const interval = setInterval(() => {
      fetchStats(true);
    }, 60000);
    return () => clearInterval(interval);
  }, [fetchStats, token, user?.email, user?.type, user?.isAdmin]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchStats(true);
  }, [fetchStats]);

  // Formatador de Moeda (BRL)
  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL'
    }).format(value || 0);
  };

  // Formatador de Número
  const formatNumber = (value: number) => {
    return (value || 0).toLocaleString('pt-BR');
  };

  // Cálculo de Marcos Estratégicos (Breakeven alinhado com a DRE contábil como na Web, Saída MEI 70, Pró-labore 120)
  const currentPaying = parseInt(stats?.psychologists?.paying) || 0;
  let breakevenTarget = 10;
  if (dreData) {
    const sel = dreData.selectedMonthSummary || {};
    const prev = dreData.prevMonthSummary || {};
    const alerts = Array.isArray(dreData.alerts) ? dreData.alerts : [];
    const arpu =
      currentPaying > 0 && Number(stats?.mrr || 0) > 0
        ? Number(stats.mrr) / currentPaying
        : sel.paidCount > 0 && sel.grossRevenue > 0
          ? sel.grossRevenue / sel.paidCount
          : prev.paidCount > 0 && prev.grossRevenue > 0
            ? prev.grossRevenue / prev.paidCount
            : 99;
    const varTaxRate = Number(sel.taxConfig?.variableRate ?? prev.taxConfig?.variableRate ?? 0);
    const gatewayRate =
      Number(sel.grossRevenue || 0) > 0
        ? Number(sel.gatewayFees || 0) / Number(sel.grossRevenue)
        : Number(prev.grossRevenue || 0) > 0
          ? Number(prev.gatewayFees || 0) / Number(prev.grossRevenue)
          : 0.0265;
    const unitContribution = arpu * Math.max(0.1, 1 - varTaxRate - gatewayRate);

    const selFixedTax = Number(sel.taxConfig?.fixedMonthly ?? 0) + Number(sel.extraDeductionTaxes || 0);
    const prevFixedTax = Number(prev.taxConfig?.fixedMonthly ?? 0) + Number(prev.extraDeductionTaxes || 0);
    const fixedTaxMonthly = selFixedTax > 0 ? selFixedTax : prevFixedTax;
    const directCogsMonthly = Number(sel.directCogs || 0) > 0 ? Number(sel.directCogs) : Number(prev.directCogs || 0);
    const selFixedOpex = Number(sel.opexPersonnel || 0) + Number(sel.opexAdmin || 0);
    const prevFixedOpex = Number(prev.opexPersonnel || 0) + Number(prev.opexAdmin || 0);
    const fixedOpexMonthly = selFixedOpex > 0 ? selFixedOpex : prevFixedOpex;
    const selNetFin = Math.max(0, Number(sel.financialExpense || 0) - Number(sel.financialIncome || 0));
    const prevNetFin = Math.max(0, Number(prev.financialExpense || 0) - Number(prev.financialIncome || 0));
    const netFinMonthly = selNetFin > 0 ? selNetFin : prevNetFin;

    const brtParts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .format(new Date())
      .split('-')
      .map(Number);
    const daysInMonth = new Date(brtParts[0], brtParts[1], 0).getDate();
    const brtD = brtParts[2];
    const selMkt = Number(sel.opexMarketing || 0);
    const prevMkt = Number(prev.opexMarketing || 0);
    const hasSyncWarn = alerts.some((a: any) => a.code === 'SYNC_WARNING');
    let marketingMonthly = selMkt;
    if (selMkt > 0 && brtD < daysInMonth) {
      marketingMonthly = brtD <= 3 && prevMkt > 0 ? prevMkt : (selMkt / Math.max(1, brtD)) * daysInMonth;
    } else if (selMkt === 0 && prevMkt > 0 && (brtD <= 3 || hasSyncWarn)) {
      marketingMonthly = prevMkt;
    }

    const monthlyCommitments = fixedTaxMonthly + directCogsMonthly + fixedOpexMonthly + marketingMonthly + netFinMonthly;
    const computed = Math.ceil(monthlyCommitments / unitContribution);
    if (Number.isFinite(computed) && computed > 0) {
      breakevenTarget = computed;
    }
  }

  let netGrowthPerMonth = 0;
  if (stats?.netGrowth90d !== undefined && stats?.netGrowth90d !== null) {
    netGrowthPerMonth = stats.netGrowth90d / 3;
  } else {
    const rawNew30d = parseInt(stats?.newPsis30d) || 0;
    netGrowthPerMonth = rawNew30d > 0 ? (rawNew30d / 2) : 0;
  }

  const formatProjection = (target: number) => {
    const pct = target > 0 ? (currentPaying / target) * 100 : 0;
    const pctBadge = pct >= 100 ? '✓ 100%' : `${pct.toFixed(1).replace('.', ',')}% da meta`;

    if (currentPaying >= target) return { text: 'Atingido', badge: pctBadge, achieved: true };
    if (netGrowthPerMonth <= 0) return { text: 'Estagnado', badge: pctBadge, achieved: false };

    const monthsNeeded = (target - currentPaying) / netGrowthPerMonth;
    if (monthsNeeded > 60 || !isFinite(monthsNeeded)) return { text: 'Longo Prazo', badge: pctBadge, achieved: false };

    const projDate = new Date();
    projDate.setMonth(projDate.getMonth() + Math.ceil(monthsNeeded));
    const fMonth = projDate.toLocaleString('pt-BR', { month: 'short' });
    const fYear = projDate.getFullYear();
    const dateStr = `${fMonth}/${fYear}`.replace('.', '');

    return { text: dateStr, badge: pctBadge, achieved: false };
  };

  const projBreakeven = formatProjection(breakevenTarget);
  const proj70 = formatProjection(70);
  const proj120 = formatProjection(120);

  const MAX_SCALE = Math.max(120, currentPaying, breakevenTarget);
  const progressPercent = Math.min(100, Math.max(0, (currentPaying / MAX_SCALE) * 100));

  if (loading && !stats) {
    return (
      <View className="flex-1 justify-center items-center bg-[#f8f9fa]">
        <ActivityIndicator size="large" color="#1B4332" />
        <Text className="mt-4 font-sans text-[#666] text-[13px]">Buscando dados em tempo real...</Text>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-[#f8f9fa]">
      <ScrollView 
        className="flex-1 px-4 pt-4" 
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 130 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#1B4332" />
        }
      >
        {/* Banner de Modo Offline se a API estiver fora do ar */}
        {offlineMode && (
          <View className="bg-[#fef3c7] p-3 rounded-[14px] mb-4 border border-[#fde68a] flex-row items-center">
            <Feather name="wifi-off" size={16} color="#d97706" style={{ marginRight: 8 }} />
            <Text className="font-sans text-[#b45309] text-[12px] flex-1">
              Modo Offline. Conectando aos serviços da Yelo...
            </Text>
          </View>
        )}

        {/* Easter Egg: Recorde Histórico de Assinantes */}
        {stats?.isNewRecord && (
          <View className="bg-[#fffbeb] border border-[#fde68a] rounded-[16px] p-3.5 mb-4 flex-row items-center gap-3 shadow-sm">
            <Text className="text-[24px]">👑</Text>
            <View className="flex-1">
              <Text className="font-title font-bold text-[#b45309] text-[14px]">Novo Recorde Histórico!</Text>
              <Text className="font-sans text-[#92400e] text-[11px] mt-0.5">
                A plataforma alcançou o maior volume de psicólogos pagantes de sua história.
              </Text>
            </View>
          </View>
        )}

        {/* 1. HERO BLOCK (modern-hero-card) — Espelho exato da Web */}
        <LinearGradient
          colors={['#1B4332', '#2A5A40']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{
            borderRadius: 24,
            padding: 22,
            marginBottom: 20,
            shadowColor: '#1B4332',
            shadowOpacity: 0.12,
            shadowRadius: 35,
            shadowOffset: { width: 0, height: 12 },
            elevation: 5,
            position: 'relative',
            overflow: 'hidden'
          }}
        >
          {/* Efeito decorativo de fundo (radial subtle) */}
          <View className="absolute -top-[50px] -right-[50px] w-[200px] h-[200px] bg-white/5 rounded-full pointer-events-none" />

          {/* Header: Título + Atalho Copilot + Botão Atualizar */}
          <View className="flex-row justify-between items-start mb-6">
            <View className="flex-1 pr-3">
              <Text className="font-title text-white text-[24px] font-bold leading-tight mb-1">
                Visão Geral da Plataforma
              </Text>
              <Text className="font-sans text-white/85 text-[13px]">
                Acompanhe as métricas e o crescimento da Yelo.
              </Text>
            </View>
            <View className="items-end gap-2">
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => fetchStats(true)}
                className="bg-[#FFEE8C] px-3.5 py-2 rounded-full flex-row items-center gap-1.5 shadow-sm"
              >
                <Animated.View style={{ transform: [{ rotate: spinInterpolation }] }}>
                  <Feather name="refresh-cw" size={13} color="#1B4332" />
                </Animated.View>
                <Text className="font-sans font-bold text-[#1B4332] text-[12px]">
                  Atualizar
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => router.push('/(admin)/crm-modulo/copilot-wpp')}
                className="bg-white/15 border border-white/30 px-3 py-1.5 rounded-full flex-row items-center gap-1.5"
              >
                <Feather name="message-circle" size={12} color="#FFEE8C" />
                <Text className="font-sans font-bold text-[#FFEE8C] text-[11.5px]">
                  Copilot
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Grid dos 4 KPIs Principais Centralizados */}
          <View className="flex-row flex-wrap">
            {/* Receita Recorrente (MRR) */}
            <TouchableOpacity 
              activeOpacity={0.8}
              onPress={() => setActiveTooltip({
                title: 'Receita Recorrente (MRR)',
                text: 'Soma das mensalidades ativas (exclui isentos/VIPs e inadimplentes).'
              })}
              className="w-1/2 p-2 mb-4 items-center justify-center"
            >
              <Text className="font-title text-[#FFEE8C] text-[26px] font-bold leading-tight mb-1 text-center">
                {formatCurrency(stats?.mrr || 0)}
              </Text>
              <Text className="font-sans text-white/90 text-[10px] uppercase tracking-wider font-semibold text-center">
                Receita Recorrente (MRR)
              </Text>
            </TouchableOpacity>

            {/* Novos Pacientes (30d) */}
            <TouchableOpacity 
              activeOpacity={0.8}
              onPress={() => setActiveTooltip({
                title: 'Novos Pacientes (30d)',
                text: 'Pacientes que se cadastraram nos últimos 30 dias.'
              })}
              className="w-1/2 p-2 mb-4 items-center justify-center"
            >
              <Text className="font-title text-[#FFEE8C] text-[26px] font-bold leading-tight mb-1 text-center">
                {stats?.newPatients30d ?? 0}
              </Text>
              <Text className="font-sans text-white/90 text-[10px] uppercase tracking-wider font-semibold text-center">
                Novos Pacientes (30d)
              </Text>
            </TouchableOpacity>

            {/* Novos Psicólogos (30d) */}
            <TouchableOpacity 
              activeOpacity={0.8}
              onPress={() => setActiveTooltip({
                title: 'Novos Psicólogos (30d)',
                text: 'Psicólogos que tiveram suas contas aprovadas e ativadas nos últimos 30 dias.'
              })}
              className="w-1/2 p-2 items-center justify-center"
            >
              <Text className="font-title text-[#FFEE8C] text-[26px] font-bold leading-tight mb-1 text-center">
                {stats?.newPsis30d ?? 0}
              </Text>
              <Text className="font-sans text-white/90 text-[10px] uppercase tracking-wider font-semibold text-center">
                Novos Psicólogos (30d)
              </Text>
            </TouchableOpacity>

            {/* Questionários (Hoje) */}
            <TouchableOpacity 
              activeOpacity={0.8}
              onPress={() => setActiveTooltip({
                title: 'Questionários (Hoje)',
                text: 'Questionários iniciados e concluídos na data de hoje.'
              })}
              className="w-1/2 p-2 items-center justify-center"
            >
              <Text className="font-title text-[#FFEE8C] text-[26px] font-bold leading-tight mb-1 text-center">
                {stats?.questToday ?? 0}
              </Text>
              <Text className="font-sans text-white/90 text-[10px] uppercase tracking-wider font-semibold text-center">
                Questionários (Hoje)
              </Text>
            </TouchableOpacity>
          </View>
        </LinearGradient>

        {/* 2. RAIO-X DA BASE (modern-patients-card) — Espelho exato da Web */}
        <View className="bg-white rounded-[24px] p-5 mb-5 border border-[#e2e8f0] shadow-sm">
          <Text className="font-title text-[#1B4332] text-[20px] font-bold mb-4">
            Raio-X da Base
          </Text>

          {/* GRUPO 1: BASE DE PSICÓLOGOS */}
          <View className="bg-[#f8f9fa] rounded-[16px] p-4 mb-4 border border-[#f1f5f9]">
            <Text className="font-sans font-bold text-[#64748b] text-[10px] uppercase tracking-wider mb-2">
              Base de Psicólogos
            </Text>
            <View className="flex-row flex-wrap">
              {/* Total Cadastrados */}
              <View className="w-1/2 p-2 items-center">
                <Text className="font-title text-[#1B4332] text-[24px] font-bold mb-1 text-center">
                  {stats?.psychologists?.total ?? 0}
                </Text>
                <TouchableOpacity 
                  onPress={() => setActiveTooltip({
                    title: 'Total Cadastrados',
                    text: 'Todos os psicólogos já registrados na plataforma.'
                  })}
                  className="flex-row items-center justify-center gap-1"
                >
                  <Text className="font-sans text-[#64748b] text-[11px] uppercase tracking-wider text-center font-medium">
                    Total Cadastrados
                  </Text>
                  <View className="w-3.5 h-3.5 rounded-full bg-[#e2e8f0] items-center justify-center">
                    <Text className="text-[9px] font-bold text-[#64748b]">i</Text>
                  </View>
                </TouchableOpacity>
                <Text className="font-sans text-[11px] text-[#64748b] text-center mt-1">
                  Excluídos: <Text className="text-[#ef4444] font-bold">{stats?.psychologists?.deleted ?? 0}</Text>
                </Text>
              </View>

              {/* Psicólogos Ativos */}
              <View className="w-1/2 p-2 items-center">
                <Text className="font-title text-[#1B4332] text-[24px] font-bold mb-1 text-center">
                  {stats?.psychologists?.active ?? 0}
                </Text>
                <TouchableOpacity 
                  onPress={() => setActiveTooltip({
                    title: 'Psicólogos Ativos',
                    text: 'Psicólogos com assinaturas vigentes, isentos e perfil visível.'
                  })}
                  className="flex-row items-center justify-center gap-1"
                >
                  <Text className="font-sans text-[#64748b] text-[11px] uppercase tracking-wider text-center font-medium">
                    Psicólogos Ativos
                  </Text>
                  <View className="w-3.5 h-3.5 rounded-full bg-[#e2e8f0] items-center justify-center">
                    <Text className="text-[9px] font-bold text-[#64748b]">i</Text>
                  </View>
                </TouchableOpacity>
                <Text className="font-sans text-[10px] text-[#64748b] text-center mt-1">
                  Essencial: <Text className="font-semibold text-[#1e293b]">{stats?.psychologists?.byPlan?.['Essencial'] ?? 0}</Text> | Clínico: <Text className="font-semibold text-[#1e293b]">{stats?.psychologists?.byPlan?.['Clínico'] ?? 0}</Text> | Ref: <Text className="font-semibold text-[#1e293b]">{stats?.psychologists?.byPlan?.['Sol'] ?? 0}</Text>
                </Text>
              </View>

              {/* Psicólogos Pagantes */}
              <View className="w-1/2 p-2 items-center mt-2">
                <Text className="font-title text-[#1B4332] text-[24px] font-bold mb-1 text-center">
                  {stats?.psychologists?.paying ?? 0}
                </Text>
                <TouchableOpacity 
                  onPress={() => setActiveTooltip({
                    title: 'Psicólogos Pagantes',
                    text: 'Psicólogos com assinaturas vigentes (sem isenção).'
                  })}
                  className="flex-row items-center justify-center gap-1"
                >
                  <Text className="font-sans text-[#64748b] text-[11px] uppercase tracking-wider text-center font-medium">
                    Psicólogos Pagantes
                  </Text>
                  <View className="w-3.5 h-3.5 rounded-full bg-[#e2e8f0] items-center justify-center">
                    <Text className="text-[9px] font-bold text-[#64748b]">i</Text>
                  </View>
                </TouchableOpacity>
              </View>

              {/* Em período de teste */}
              <View className="w-1/2 p-2 items-center mt-2">
                <Text className="font-title text-[#1B4332] text-[24px] font-bold mb-1 text-center">
                  {stats?.psychologists?.trials ?? 0}
                </Text>
                <TouchableOpacity 
                  onPress={() => setActiveTooltip({
                    title: 'Em período de teste',
                    text: 'Psicólogos ativos utilizando o período de trial gratuito.'
                  })}
                  className="flex-row items-center justify-center gap-1"
                >
                  <Text className="font-sans text-[#64748b] text-[11px] uppercase tracking-wider text-center font-medium">
                    Em período de teste
                  </Text>
                  <View className="w-3.5 h-3.5 rounded-full bg-[#e2e8f0] items-center justify-center">
                    <Text className="text-[9px] font-bold text-[#64748b]">i</Text>
                  </View>
                </TouchableOpacity>
              </View>
            </View>
          </View>

          {/* GRUPO 2: FUNIL E DEMANDA */}
          <View className="bg-[#f8f9fa] rounded-[16px] p-4 mb-5 border border-[#f1f5f9]">
            <Text className="font-sans font-bold text-[#64748b] text-[10px] uppercase tracking-wider mb-2">
              Funil e Demanda
            </Text>
            <View className="flex-row flex-wrap">
              {/* Taxa Conversão Geral */}
              <View className="w-1/2 p-2 items-center">
                <Text className="font-title text-[#1B4332] text-[24px] font-bold mb-1 text-center">
                  {stats?.overallConversionRate ?? 0}%
                </Text>
                <TouchableOpacity 
                  onPress={() => setActiveTooltip({
                    title: 'Taxa Conversão Geral',
                    text: 'Porcentagem de questionários que resultaram em um clique de contato no WhatsApp.'
                  })}
                  className="flex-row items-center justify-center gap-1"
                >
                  <Text className="font-sans text-[#64748b] text-[11px] uppercase tracking-wider text-center font-medium">
                    Taxa Conversão Geral
                  </Text>
                  <View className="w-3.5 h-3.5 rounded-full bg-[#e2e8f0] items-center justify-center">
                    <Text className="text-[9px] font-bold text-[#64748b]">i</Text>
                  </View>
                </TouchableOpacity>
              </View>

              {/* Total Aparições (Match) */}
              <View className="w-1/2 p-2 items-center">
                <Text className="font-title text-[#1B4332] text-[24px] font-bold mb-1 text-center">
                  {formatNumber(stats?.totalMatches)}
                </Text>
                <TouchableOpacity 
                  onPress={() => setActiveTooltip({
                    title: 'Total Aparições (Match)',
                    text: 'Volume total de questionários que geraram sugestões de psicólogos para os pacientes.'
                  })}
                  className="flex-row items-center justify-center gap-1"
                >
                  <Text className="font-sans text-[#64748b] text-[11px] uppercase tracking-wider text-center font-medium">
                    Aparições (Match)
                  </Text>
                  <View className="w-3.5 h-3.5 rounded-full bg-[#e2e8f0] items-center justify-center">
                    <Text className="text-[9px] font-bold text-[#64748b]">i</Text>
                  </View>
                </TouchableOpacity>
              </View>

              {/* Total Cliques (Contato) */}
              <View className="w-1/2 p-2 items-center mt-2">
                <Text className="font-title text-[#1B4332] text-[24px] font-bold mb-1 text-center">
                  {formatNumber(stats?.totalClicks)}
                </Text>
                <TouchableOpacity 
                  onPress={() => setActiveTooltip({
                    title: 'Total Cliques (Contato)',
                    text: 'Total de contatos efetivos realizados (cliques para abrir o WhatsApp dos psicólogos).'
                  })}
                  className="flex-row items-center justify-center gap-1"
                >
                  <Text className="font-sans text-[#64748b] text-[11px] uppercase tracking-wider text-center font-medium">
                    Cliques (Contato)
                  </Text>
                  <View className="w-3.5 h-3.5 rounded-full bg-[#e2e8f0] items-center justify-center">
                    <Text className="text-[9px] font-bold text-[#64748b]">i</Text>
                  </View>
                </TouchableOpacity>
              </View>

              {/* Fila de Espera */}
              <View className="w-1/2 p-2 items-center mt-2">
                <Text className="font-title text-[#1B4332] text-[24px] font-bold mb-1 text-center">
                  {stats?.waitingListCount ?? 0}
                </Text>
                <TouchableOpacity 
                  onPress={() => setActiveTooltip({
                    title: 'Fila de Espera',
                    text: 'Psicólogos aguardando convite ou conclusão de cadastro na lista de espera.'
                  })}
                  className="flex-row items-center justify-center gap-1"
                >
                  <Text className="font-sans text-[#64748b] text-[11px] uppercase tracking-wider text-center font-medium">
                    Fila de Espera
                  </Text>
                  <View className="w-3.5 h-3.5 rounded-full bg-[#e2e8f0] items-center justify-center">
                    <Text className="text-[9px] font-bold text-[#64748b]">i</Text>
                  </View>
                </TouchableOpacity>
              </View>
            </View>
          </View>

          {/* MARCOS ESTRATÉGICOS (PAGANTES) — Single Bar com Marcos */}
          <View style={{ borderTopWidth: 1, borderTopColor: '#e2e8f0', paddingTop: 16 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <Text className="font-title text-[#1e293b] text-[15px] font-bold">
                Marcos Estratégicos (Pagantes)
              </Text>
              <View className="bg-[#e8f5e9] px-2.5 py-0.5 rounded-full">
                <Text className="font-sans text-[11px] font-bold text-[#1B4332]">
                  Atual: <Text className="text-[#1B4332] font-extrabold">{currentPaying}</Text>
                </Text>
              </View>
            </View>

            {/* Single Progress Bar com altura fixa em pixels */}
            <View style={{ height: 16, backgroundColor: '#e2e8f0', borderRadius: 999, overflow: 'hidden', marginBottom: 14, width: '100%' }}>
              <LinearGradient
                colors={['#1B4332', '#10b981']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={{ width: `${Math.max(2, Math.min(100, progressPercent))}%`, height: 16, borderRadius: 999 }}
              />
            </View>

            {/* Marcadores Estratégicos */}
            <View style={{ flexDirection: 'row', gap: 8, width: '100%' }}>
              {/* Breakeven */}
              <View style={{ flex: 1, backgroundColor: '#eff6ff', borderWidth: 1, borderColor: '#bfdbfe', borderRadius: 14, paddingVertical: 10, paddingHorizontal: 6, alignItems: 'center' }}>
                <Text className="font-sans font-bold text-[#1d4ed8] text-[11px]">Breakeven</Text>
                <Text className="font-title font-bold text-[#1e293b] text-[17px] my-0.5">{breakevenTarget}</Text>
                <View style={{ backgroundColor: 'rgba(255,255,255,0.9)', paddingHorizontal: 5, paddingVertical: 2, borderRadius: 6, flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 4, borderWidth: 1, borderColor: '#e2e8f0' }}>
                  <Text className="font-sans font-semibold text-[#64748b] text-[9px]">{projBreakeven.text}</Text>
                  <Text className="font-sans font-bold text-[#10b981] text-[9px]">{projBreakeven.badge}</Text>
                </View>
              </View>

              {/* Saída MEI */}
              <View style={{ flex: 1, backgroundColor: '#ecfdf5', borderWidth: 1, borderColor: '#a7f3d0', borderRadius: 14, paddingVertical: 10, paddingHorizontal: 6, alignItems: 'center' }}>
                <Text className="font-sans font-bold text-[#047857] text-[11px]">Saída MEI</Text>
                <Text className="font-title font-bold text-[#1e293b] text-[17px] my-0.5">70</Text>
                <View style={{ backgroundColor: 'rgba(255,255,255,0.9)', paddingHorizontal: 5, paddingVertical: 2, borderRadius: 6, flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 4, borderWidth: 1, borderColor: '#e2e8f0' }}>
                  <Text className="font-sans font-semibold text-[#64748b] text-[9px]">{proj70.text}</Text>
                  <Text className="font-sans font-bold text-[#10b981] text-[9px]">{proj70.badge}</Text>
                </View>
              </View>

              {/* Pró-labore */}
              <View style={{ flex: 1, backgroundColor: '#fdf2f8', borderWidth: 1, borderColor: '#fbcfe8', borderRadius: 14, paddingVertical: 10, paddingHorizontal: 6, alignItems: 'center' }}>
                <Text className="font-sans font-bold text-[#be185d] text-[11px]">Pró-labore</Text>
                <Text className="font-title font-bold text-[#1e293b] text-[17px] my-0.5">120</Text>
                <View style={{ backgroundColor: 'rgba(255,255,255,0.9)', paddingHorizontal: 5, paddingVertical: 2, borderRadius: 6, flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 4, borderWidth: 1, borderColor: '#e2e8f0' }}>
                  <Text className="font-sans font-semibold text-[#64748b] text-[9px]">{proj120.text}</Text>
                  <Text className="font-sans font-bold text-[#10b981] text-[9px]">{proj120.badge}</Text>
                </View>
              </View>
            </View>

            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => router.push('/(admin)/crm-modulo/dre')}
              style={{ marginTop: 12, alignItems: 'center', paddingVertical: 4 }}
            >
              <Text className="font-sans font-bold text-[#1B4332] text-[12px]">
                Abrir DRE Contábil →
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* 3. ALERTAS E AÇÕES RÁPIDAS (modern-notifications-card) */}
        <View className="bg-white rounded-[24px] p-5 mb-5 border border-[#e2e8f0] shadow-sm">
          <Text className="font-title text-[#1B4332] text-[18px] font-bold mb-3.5">
            Alertas e Ações Rápidas
          </Text>

          {/* Aviso NFS-e Manual MEI (Pagamentos CNPJ pós-7 dias) */}
          {cnpjNfSummary && ((cnpjNfSummary.readyCount || 0) > 0 || (cnpjNfSummary.waitingCount || 0) > 0) && (() => {
            const hasReady = (cnpjNfSummary.readyCount || 0) > 0;
            const nextBr = cnpjNfSummary.nextReadyDate
              ? String(cnpjNfSummary.nextReadyDate).split('-').reverse().join('/')
              : '--';
            return (
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => router.push({ pathname: '/(admin)/crm-modulo/dre' as any, params: { tab: 'fiscal' } })}
                className={`flex-row items-center border rounded-[16px] p-3.5 mb-3 ${
                  hasReady ? 'bg-[#fffbeb] border-[#fde68a]' : 'bg-[#eff6ff] border-[#bfdbfe]'
                }`}
              >
                <Text className="text-[22px] mr-3">{hasReady ? '🧾' : '🕒'}</Text>
                <View className="flex-1">
                  {hasReady ? (
                    <Text className="font-sans text-[#1e293b] text-[13px]">
                      <Text className="font-bold text-[#b45309]">⚠️ Emitir NFS-e (MEI):</Text>{' '}
                      {cnpjNfSummary.readyCount} pgto(s) CNPJ passou dos 7 dias (R$ {Number(cnpjNfSummary.readyAmount || 0).toFixed(2).replace('.', ',')}).
                    </Text>
                  ) : (
                    <Text className="font-sans text-[#1e293b] text-[13px]">
                      <Text className="font-bold text-[#1e40af]">NFS-e CNPJ (em garantia 7d):</Text>{' '}
                      {cnpjNfSummary.waitingCount} pgto(s) • Próxima liberação: {nextBr}.
                    </Text>
                  )}
                  <Text className="font-sans font-bold text-[11px] mt-0.5" style={{ color: hasReady ? '#b45309' : '#2563eb' }}>
                    Ver CNPJs na DRE →
                  </Text>
                </View>
                <Feather name="chevron-right" size={16} color={hasReady ? '#b45309' : '#2563eb'} />
              </TouchableOpacity>
            );
          })()}

          {/* Atalho Rápido: Copilot WhatsApp AI */}
          <TouchableOpacity 
            activeOpacity={0.8}
            onPress={() => router.push('/(admin)/crm-modulo/copilot-wpp')}
            className="flex-row items-center bg-[#f0fdf4] border border-[#bbf7d0] rounded-[16px] p-3.5 mb-3"
          >
            <Text className="text-[22px] mr-3">💬</Text>
            <View className="flex-1">
              <Text className="font-sans text-[#1e293b] text-[13px]">
                <Text className="font-bold text-[#1B4332]">Copilot WhatsApp AI</Text> com dossiê 360º e banco em tempo real.
              </Text>
              <Text className="font-sans font-bold text-[#166534] text-[11px] mt-0.5">
                Abrir Copilot agora →
              </Text>
            </View>
            <Feather name="chevron-right" size={16} color="#166534" />
          </TouchableOpacity>

          {/* Alerta Programado: Reavaliação Estratégica (07/01) */}
          {(() => {
            const target = new Date('2027-01-07T00:00:00-03:00');
            const diffDays = Math.ceil((target.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
            const isDue = diffDays <= 0;
            const isTomorrow = diffDays === 1;
            const bgClass = isDue ? 'bg-[#fef2f2] border-[#fecaca]' : isTomorrow ? 'bg-[#fffbeb] border-[#fde68a]' : 'bg-[#eff6ff] border-[#bfdbfe]';
            const accentColor = isDue ? '#dc2626' : isTomorrow ? '#d97706' : '#2563eb';
            return (
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => router.push('/(admin)/crm-modulo/cmo-metrics')}
                className={`flex-row items-center border rounded-[16px] p-3.5 mb-3 ${bgClass}`}
              >
                <Text className="text-[22px] mr-3">🎯</Text>
                <View className="flex-1">
                  {isDue ? (
                    <Text className="font-sans text-[#1e293b] text-[13px]">
                      <Text className="font-bold text-[#dc2626]">
                        {diffDays === 0 ? '🚨 Hoje é o dia da Reavaliação Estratégica!' : `⚠️ Reavaliação Estratégica Pendente (${Math.abs(diffDays)}d atrás):`}
                      </Text>{' '}
                      Avalie retomada pós-festas: Especialidades Match (LGBTQIAPN+ vs TDAH/Ansiedade), Busca SP R$ 90/dia, Meta Ads (Dor exposição), trials e Retenção/Churn.
                    </Text>
                  ) : (
                    <Text className="font-sans text-[#1e293b] text-[13px]">
                      <Text className="font-bold text-[#1e3a8a]">Reavaliação Estratégica:</Text> Tráfego, Especialidades &amp; Pós-Virada em{' '}
                      <Text className="font-bold" style={{ color: accentColor }}>
                        {isTomorrow ? 'Amanhã (07/01)!' : `Faltam ${diffDays} dias (07/01)`}
                      </Text>.
                    </Text>
                  )}
                  <Text className="font-sans font-bold text-[11px] mt-0.5" style={{ color: accentColor }}>
                    {isDue ? 'Reavaliar agora no CMO →' : isTomorrow ? 'Preparar análise no CMO →' : 'Ver métricas do CMO →'}
                  </Text>
                </View>
                <Feather name="chevron-right" size={16} color={accentColor} />
              </TouchableOpacity>
            );
          })()}

          {/* Alerta Programado: Revisão SEO, GSC & Decisão Onda 3 (14/01) */}
          {(() => {
            const target = new Date('2027-01-14T00:00:00-03:00');
            const diffDays = Math.ceil((target.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
            const isDue = diffDays <= 0;
            const isTomorrow = diffDays === 1;
            const bgClass = isDue ? 'bg-[#fef2f2] border-[#fecaca]' : isTomorrow ? 'bg-[#fffbeb] border-[#fde68a]' : 'bg-[#f0fdf4] border-[#bbf7d0]';
            const accentColor = isDue ? '#dc2626' : isTomorrow ? '#d97706' : '#15803d';
            return (
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => router.push('/(admin)/crm-modulo/cmo-metrics')}
                className={`flex-row items-center border rounded-[16px] p-3.5 mb-3 ${bgClass}`}
              >
                <Text className="text-[22px] mr-3">🔎</Text>
                <View className="flex-1">
                  {isDue ? (
                    <Text className="font-sans text-[#1e293b] text-[13px]">
                      <Text className="font-bold text-[#dc2626]">
                        {diffDays === 0 ? '🚨 Hoje é o dia da Revisão SEO (14/01)!' : `⚠️ Revisão de SEO Pendente (${Math.abs(diffDays)}d atrás):`}
                      </Text>{' '}
                      Puxe o Search Console, avalie o ranqueamento das 13 LPs após a linkagem interna no Blog/Perguntas, CTR e decida a Onda 3.
                    </Text>
                  ) : (
                    <Text className="font-sans text-[#1e293b] text-[13px]">
                      <Text className="font-bold text-[#14532d]">Revisão SEO, GSC & Onda 3:</Text> Avaliar ranqueamento das 13 LPs após linkagem interna e CTR em{' '}
                      <Text className="font-bold" style={{ color: accentColor }}>
                        {isTomorrow ? 'Amanhã (14/01)!' : `Faltam ${diffDays} dias (14/01)`}
                      </Text>.
                    </Text>
                  )}
                  <Text className="font-sans font-bold text-[11px] mt-0.5" style={{ color: accentColor }}>
                    {isDue ? 'Revisar GSC & Onda 3 agora →' : isTomorrow ? 'Preparar revisão SEO e Onda 3 no GSC →' : 'Acompanhar SEO no CMO →'}
                  </Text>
                </View>
                <Feather name="chevron-right" size={16} color={accentColor} />
              </TouchableOpacity>
            );
          })()}

          {/* Alerta Programado: Validação Virada Jan/2027 (02/01 a 08/01) */}
          {(() => {
            const target = new Date('2027-01-02T00:00:00-03:00');
            const diffDays = Math.ceil((target.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
            const isDue = diffDays <= 0;
            const isTomorrow = diffDays === 1;
            const bgClass = isDue ? 'bg-[#fef2f2] border-[#fecaca]' : isTomorrow ? 'bg-[#fffbeb] border-[#fde68a]' : 'bg-[#f5f3ff] border-[#ddd6fe]';
            const accentColor = isDue ? '#dc2626' : isTomorrow ? '#d97706' : '#6d28d9';
            return (
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => router.push('/(admin)/crm-modulo/dre')}
                className={`flex-row items-center border rounded-[16px] p-3.5 mb-3 ${bgClass}`}
              >
                <Text className="text-[22px] mr-3">🛡️</Text>
                <View className="flex-1">
                  {isDue ? (
                    <Text className="font-sans text-[#1e293b] text-[13px]">
                      <Text className="font-bold text-[#dc2626]">
                        {diffDays === 0 ? '🚨 Validar Virada Jan/2027 hoje!' : `⚠️ Validação Virada Jan/2027 (${Math.abs(diffDays)}d após 02/01):`}
                      </Text>{' '}
                      Conferir no Asaas/DRE novos cadastros em Comunidade, 1x/parcelado e primeira conversão D+7 do cron (~08/01).
                    </Text>
                  ) : (
                    <Text className="font-sans text-[#1e293b] text-[13px]">
                      <Text className="font-bold text-[#4c1d95]">Validação Virada Jan/2027:</Text> Conferir Comunidade, 1x/parcelado e D+7 em{' '}
                      <Text className="font-bold" style={{ color: accentColor }}>
                        {isTomorrow ? 'Amanhã (02/01)!' : `Faltam ${diffDays} dias (02/01)`}
                      </Text>.
                    </Text>
                  )}
                  <Text className="font-sans font-bold text-[11px] mt-0.5" style={{ color: accentColor }}>
                    {isDue ? 'Validar Asaas & DRE agora →' : isTomorrow ? 'Preparar conferência da virada →' : 'Acompanhar pagamentos na DRE →'}
                  </Text>
                </View>
                <Feather name="chevron-right" size={16} color={accentColor} />
              </TouchableOpacity>
            );
          })()}

          {/* Implementações Futuras & Reavaliações */}
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => router.push('/(admin)/roadmap-reavaliacoes')}
            className="flex-row items-center bg-[#fffbeb] border border-[#fde68a] rounded-[16px] p-3.5 mb-3"
          >
            <Text className="text-[22px] mr-3">📋</Text>
            <View className="flex-1">
              <Text className="font-sans text-[#1e293b] text-[13px]">
                <Text className="font-bold text-[#92400e]">Checklist &amp; Reavaliações:</Text> Lançamento de janeiro, avaliações agendadas e roadmap.
              </Text>
              <Text className="font-sans font-bold text-[#b45309] text-[11px] mt-0.5">
                Abrir painel estratégico →
              </Text>
            </View>
            <Feather name="chevron-right" size={16} color="#b45309" />
          </TouchableOpacity>

          {/* Candidatos na Lista de Espera */}
          <TouchableOpacity 
            activeOpacity={0.8}
            onPress={() => router.push('/(admin)/crm-modulo/espera')}
            className="flex-row items-center bg-[#fef3c7] border border-[#fde68a] rounded-[16px] p-3.5 mb-3"
          >
            <Text className="text-[22px] mr-3">⏳</Text>
            <View className="flex-1">
              <Text className="font-sans text-[#333] text-[13px]">
                <Text className="font-bold text-[#b45309]">{stats?.waitingListCount || 0} Candidatos</Text> na Lista de Espera.
              </Text>
              <Text className="font-sans font-bold text-[#b45309] text-[11px] mt-0.5">
                Gerenciar agora →
              </Text>
            </View>
            <Feather name="chevron-right" size={16} color="#b45309" />
          </TouchableOpacity>

          {/* Avaliações para Moderação */}
          <TouchableOpacity 
            activeOpacity={0.8}
            onPress={() => router.push('/(admin)/gestao-conteudo')}
            className="flex-row items-center bg-[#e8f5e9] border border-[#c8e6c9] rounded-[16px] p-3.5"
          >
            <Text className="text-[22px] mr-3">⭐</Text>
            <View className="flex-1">
              <Text className="font-sans text-[#333] text-[13px]">
                <Text className="font-bold text-[#1B4332]">{stats?.pendingReviewsCount || 0} Avaliações</Text> para Moderação.
              </Text>
              <Text className="font-sans font-bold text-[#1B4332] text-[11px] mt-0.5">
                Revisar agora →
              </Text>
            </View>
            <Feather name="chevron-right" size={16} color="#1B4332" />
          </TouchableOpacity>
        </View>

        {/* 4. ATIVIDADE RECENTE (modern-community-card) */}
        <View className="bg-white rounded-[24px] p-5 mb-5 border border-[#e2e8f0] shadow-sm">
          <Text className="font-title text-[#1B4332] text-[18px] font-bold mb-3">
            Atividade Recente
          </Text>
          <View className="items-center justify-center py-6">
            <Text className="text-[32px] mb-2">📡</Text>
            <Text className="font-sans text-[#64748b] text-[13px] text-center">
              Em breve você verá as atividades em tempo real aqui.
            </Text>
          </View>
        </View>
      </ScrollView>

      {/* MODAL DE TOOLTIP / EXPLICAÇÃO DE MÉTRICA */}
      <Modal
        visible={!!activeTooltip}
        transparent
        animationType="fade"
        onRequestClose={() => setActiveTooltip(null)}
      >
        <TouchableOpacity 
          activeOpacity={1} 
          onPress={() => setActiveTooltip(null)}
          className="flex-1 bg-black/50 justify-center items-center px-6"
        >
          <View 
            className="bg-white rounded-[24px] p-6 w-full max-w-sm border border-[#e2e8f0] shadow-xl"
            onStartShouldSetResponder={() => true}
          >
            <View className="flex-row items-center gap-2 mb-3">
              <View className="w-8 h-8 rounded-full bg-[#e8f5e9] items-center justify-center">
                <Feather name="info" size={16} color="#1B4332" />
              </View>
              <Text className="font-title font-bold text-[#1B4332] text-[17px] flex-1">
                {activeTooltip?.title}
              </Text>
            </View>
            <Text className="font-sans text-[#475569] text-[14px] leading-5 mb-5">
              {activeTooltip?.text}
            </Text>
            <TouchableOpacity 
              onPress={() => setActiveTooltip(null)}
              className="bg-[#1B4332] py-2.5 rounded-full items-center justify-center"
            >
              <Text className="font-sans font-bold text-white text-[13px]">Entendi</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}
