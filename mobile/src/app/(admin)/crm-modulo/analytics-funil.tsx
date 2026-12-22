import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  TextInput,
  Share,
  Alert,
  Image,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import api from '../../../services/api';
import YeloToast from '../../../components/YeloToast';
import NativeSelectMenu from '../../../components/NativeSelectMenu';

type FunilTab = 'funil' | 'conversoes' | 'ranking' | 'auditoria' | 'v6';

export default function AdminAnalyticsFunilScreen() {
  const insets = useSafeAreaInsets();

  const [activeTab, setActiveTab] = useState<FunilTab>('funil');
  const [periodPreset, setPeriodPreset] = useState<'7' | '14' | '30' | 'mtd' | '90'>('30');
  const periodDays = useMemo(() => {
    if (periodPreset === 'mtd') {
      return Math.max(1, new Date().getDate());
    }
    return Number(periodPreset);
  }, [periodPreset]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Dados das APIs
  const [funnelData, setFunnelData] = useState<any>(null);
  const [wppData, setWppData] = useState<any[]>([]);
  const [patientWppData, setPatientWppData] = useState<any[]>([]);
  const [discardedProClicks, setDiscardedProClicks] = useState<any[]>([]);
  const [discardedProSummary, setDiscardedProSummary] = useState<any>({ total: 0, logados: 0, naoLogados: 0, psis: 0, admins: 0 });
  const [prevDiscardedProCount, setPrevDiscardedProCount] = useState<number | null>(null);
  const [prevWppData, setPrevWppData] = useState<any[]>([]);
  const [wppDays, setWppDays] = useState<number>(30);
  const [wppDaysExact, setWppDaysExact] = useState<number | null>(null);
  const [rankingData, setRankingData] = useState<any[]>([]);
  const [auditoriaData, setAuditoriaData] = useState<any[]>([]);
  const [isAuditoriaLoading, setIsAuditoriaLoading] = useState(false);
  const [v6Data, setV6Data] = useState<any>(null);

  // Filtros da aba de conversões
  const [wppSearch, setWppSearch] = useState<string>('');
  const [wppStatusFilter, setWppStatusFilter] = useState<string>('todos');
  const [wppPage, setWppPage] = useState<number>(1);
  const itemsPerPage = 10;

  // Toast
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastType, setToastType] = useState<'success' | 'error' | 'info'>('success');

  // Mapeamento das perguntas do questionário
  const stepNames: Record<string, { label: string; question: string; isLegacy?: boolean }> = {
    idade: { label: 'Faixa Etária', question: 'Para começarmos, qual a sua faixa etária?' },
    responsavel_menor: { label: 'Responsável Legal', question: 'Você é o responsável legal por este paciente?' },
    pref_genero_prof: { label: 'Preferência de Gênero', question: 'Você tem preferência pelo gênero do(a) profissional?' },
    temas: { label: 'Motivo da Busca (Temas)', question: 'O que te motivou a procurar terapia agora?' },
    abordagem_ideal: { label: 'Estilo de Terapia (Abordagem)', question: 'Como o terapeuta poderia te ajudar melhor?' },
    caracteristicas_prof: { label: 'Características do Profissional', question: 'Existem características importantes para você?' },
    faixa_valor: { label: 'Faixa de Investimento / Preço', question: 'Qual a faixa de valor que você pode investir por sessão?' },
    modalidade_atendimento: { label: 'Modalidade de Atendimento', question: 'Como você prefere ser atendido(a)? (Online/Presencial)' },
    cep: { label: 'Localização (CEP)', question: 'Qual o seu CEP?' },
    final: { label: 'Geração de Resultados (Final)', question: 'Tudo pronto! Analisando respostas e gerando recomendações' },
    nome: { label: 'Preenchimento do Nome', question: 'Qual é o seu nome? (Etapa legada)', isLegacy: true },
    contato: { label: 'Preenchimento do Contato', question: 'Contato final (Etapa legada)', isLegacy: true },
    intro: { label: 'Página Inicial (Introdução)', question: 'Introdução do questionário (Etapa legada)', isLegacy: true },
    motivo: { label: 'Motivo da Busca', question: 'O que te traz aqui? (Etapa legada)', isLegacy: true },
    abordagem: { label: 'Estilo de Terapia', question: 'Abordagem clínica (Etapa legada)', isLegacy: true },
    publico: { label: 'Perfil / Público Alvo', question: 'Perfil do paciente (Etapa legada)', isLegacy: true },
    valor: { label: 'Faixa de Preço', question: 'Faixa de valor (Etapa legada)', isLegacy: true },
    identidade: { label: 'Preferência de Profissional', question: 'Identidade (Etapa legada)', isLegacy: true },
  };

  const getStepInfo = (stepId: string) => {
    if (stepNames[stepId]) return stepNames[stepId];
    const formatted = stepId ? (stepId.charAt(0).toUpperCase() + stepId.slice(1)).replace(/_/g, ' ') : 'Saída Imediata';
    return { label: formatted, question: formatted, isLegacy: false };
  };

  const getPeriodRangeStrings = useCallback(() => {
    const end = new Date();
    const start = new Date(end.getFullYear(), end.getMonth(), end.getDate());
    if (periodPreset === 'mtd') {
      start.setDate(1);
    } else {
      start.setDate(end.getDate() - Math.max(0, Number(periodPreset) - 1));
    }
    const fmt = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return { dStart: fmt(start), dEnd: fmt(end) };
  }, [periodPreset]);

  // Carregar dados principais
  const fetchData = async () => {
    try {
      const { dStart, dEnd } = getPeriodRangeStrings();

      const [funnelRes, wppRes, rankingRes, v6Res] = await Promise.all([
        api.get(`/api/admin/analytics/funnel?startDate=${dStart}&endDate=${dEnd}`),
        api.get(`/api/admin/whatsapp-feedbacks?startDate=${dStart}&endDate=${dEnd}&includeComparison=true`),
        api.get(`/api/admin/analytics/ranking?startDate=${dStart}&endDate=${dEnd}`).catch(() => ({ data: null })),
        api.get('/api/cmo/v6-impact').catch(() => ({ data: null })),
      ]);

      if (funnelRes.data) {
        setFunnelData(funnelRes.data);
      }

      if (wppRes.data) {
        const raw = wppRes.data;
        if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
          const rawPatients = Array.isArray(raw.feedbacks) ? raw.feedbacks : [];
          const rawDiscarded = Array.isArray(raw.discardedProClicks) ? raw.discardedProClicks : [];
          setPatientWppData(rawPatients);
          setDiscardedProClicks(rawDiscarded);
          setWppData([...rawPatients, ...rawDiscarded]);
          setPrevWppData(raw.prevFeedbacks || []);
          setDiscardedProSummary(raw.discardedProSummary || {
            total: rawDiscarded.length,
            logados: rawDiscarded.filter((c: any) => String(c.actorType || '').endsWith('_logged')).length,
            naoLogados: rawDiscarded.filter((c: any) => !String(c.actorType || '').endsWith('_logged')).length,
            psis: rawDiscarded.filter((c: any) => String(c.actorType || '').startsWith('psychologist')).length,
            admins: rawDiscarded.filter((c: any) => String(c.actorType || '').startsWith('admin')).length,
          });
          setPrevDiscardedProCount(typeof raw.prevDiscardedProCount === 'number' ? raw.prevDiscardedProCount : null);
          setWppDays(raw.days || periodDays);
          setWppDaysExact(raw.daysExact ? Number(raw.daysExact) : null);
        } else if (Array.isArray(raw)) {
          const rawPatients = raw.filter((f: any) => !f.isDiscardedProClick);
          const rawDiscarded = raw.filter((f: any) => Boolean(f.isDiscardedProClick));
          setPatientWppData(rawPatients);
          setDiscardedProClicks(rawDiscarded);
          setWppData(raw);
          setDiscardedProSummary({
            total: rawDiscarded.length,
            logados: rawDiscarded.filter((c: any) => String(c.actorType || '').endsWith('_logged')).length,
            naoLogados: rawDiscarded.filter((c: any) => !String(c.actorType || '').endsWith('_logged')).length,
            psis: rawDiscarded.filter((c: any) => String(c.actorType || '').startsWith('psychologist')).length,
            admins: rawDiscarded.filter((c: any) => String(c.actorType || '').startsWith('admin')).length,
          });
          setPrevDiscardedProCount(null);
        }
      }

      if (rankingRes?.data) {
        const rawR = rankingRes.data;
        const list = Array.isArray(rawR) ? rawR : rawR.ranking || [];
        setRankingData(list);
      }

      if (v6Res?.data && v6Res.data.success) {
        setV6Data(v6Res.data);
      }
    } catch (err: any) {
      console.error('Erro ao carregar Analytics de Funil:', err);
      setToastMessage('Falha ao carregar métricas de funil.');
      setToastType('error');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [periodPreset]);

  const onRefresh = useCallback(() => {
    setIsRefreshing(true);
    fetchData();
  }, [periodPreset]);

  // Carregar auditoria de leads sob demanda
  const fetchAuditoriaLeads = async () => {
    setIsAuditoriaLoading(true);
    try {
      const { dStart, dEnd } = getPeriodRangeStrings();

      const res = await api.get(`/api/admin/leads-recentes?startDate=${dStart}&endDate=${dEnd}`);
      if (res.data) {
        setAuditoriaData(Array.isArray(res.data) ? res.data : []);
        setToastMessage(`Auditoria atualizada: ${res.data.length} registros encontrados.`);
        setToastType('success');
      }
    } catch (err: any) {
      console.error('Erro ao buscar auditoria de leads:', err);
      setToastMessage('Falha ao carregar auditoria de leads.');
      setToastType('error');
    } finally {
      setIsAuditoriaLoading(false);
    }
  };

  // Formatter helpers
  const formatNumber = (val: any) => {
    if (val === undefined || val === null || isNaN(Number(val))) return '0';
    return Number(val).toLocaleString('pt-BR');
  };

  const formatIsoShortBR = (iso?: string) => {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleDateString('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        day: '2-digit',
        month: '2-digit',
      });
    } catch {
      return '';
    }
  };

  // Trend Badge Helper (suporta modo normal, invertido, 'neutral' e pontos percentuais p.p.)
  const renderTrendBadge = (
    curr: number | null | undefined,
    prev: number | null | undefined,
    inverseGood: boolean | 'neutral' = false,
    isRate: boolean = false
  ) => {
    if (prev === null || prev === undefined || curr === null || curr === undefined || isNaN(prev) || isNaN(curr)) {
      return (
        <View style={{ backgroundColor: '#f1f5f9', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999 }}>
          <Text style={{ color: '#64748b', fontSize: 10, fontWeight: '700' }}>—</Text>
        </View>
      );
    }

    const isNeutral = inverseGood === 'neutral';

    if (isRate) {
      const diffPp = curr - prev;
      if (Math.abs(diffPp) < 0.05) {
        return (
          <View style={{ backgroundColor: '#f1f5f9', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999 }}>
            <Text style={{ color: '#64748b', fontSize: 10, fontWeight: '700' }}>0,0 p.p.</Text>
          </View>
        );
      }
      const isUp = diffPp > 0;
      const isGood = inverseGood === true ? !isUp : isUp;
      const color = isNeutral ? (isUp ? '#2563eb' : '#64748b') : (isGood ? '#10b981' : '#ef4444');
      const arrow = isUp ? '↑' : '↓';
      return (
        <View style={{ backgroundColor: color + '1a', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999 }}>
          <Text style={{ color, fontSize: 10, fontWeight: '700' }}>
            {arrow} {isUp ? '+' : '-'}{Math.abs(diffPp).toFixed(1)} p.p.
          </Text>
        </View>
      );
    }

    if (prev === 0 && curr > 0) {
      const color = isNeutral ? '#2563eb' : (inverseGood === true ? '#ef4444' : '#10b981');
      return (
        <View style={{ backgroundColor: color + '1a', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999 }}>
          <Text style={{ color, fontSize: 10, fontWeight: '700' }}>Novo</Text>
        </View>
      );
    }
    if (prev === 0 && curr === 0) {
      return (
        <View style={{ backgroundColor: '#f1f5f9', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999 }}>
          <Text style={{ color: '#64748b', fontSize: 10, fontWeight: '700' }}>0%</Text>
        </View>
      );
    }

    const pct = ((curr - prev) / prev) * 100;
    if (Math.abs(pct) < 0.1) {
      return (
        <View style={{ backgroundColor: '#f1f5f9', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999 }}>
          <Text style={{ color: '#64748b', fontSize: 10, fontWeight: '700' }}>0%</Text>
        </View>
      );
    }

    const isUp = pct > 0;
    const isGood = inverseGood === true ? !isUp : isUp;
    const color = isNeutral ? (isUp ? '#2563eb' : '#64748b') : (isGood ? '#10b981' : '#ef4444');
    const arrow = isUp ? '↑' : '↓';
    const smallBaseMark = prev > 0 && prev < 5 ? '*' : '';

    return (
      <View style={{ backgroundColor: color + '1a', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999 }}>
        <Text style={{ color, fontSize: 10, fontWeight: '700' }}>
          {arrow} {Math.abs(pct).toFixed(1)}%{smallBaseMark}
        </Text>
      </View>
    );
  };

  // Exportar CSV
  const handleExportCSV = async () => {
    try {
      if (!funnelData) {
        Alert.alert('Aviso', 'Aguarde os dados carregarem para exportar.');
        return;
      }

      let csv = `\uFEFFRelatorio de Funil e Conversao (${periodDays} dias) - Yelo\n`;
      csv += `Gerado em: ${new Date().toLocaleString()}\n\n`;

      csv += `--- JORNADA DO PACIENTE (FUNIL) ---\n`;
      csv += `1. Visitantes Totais;${funnelData.visitas || 0}\n`;
      csv += `2. Iniciaram Questionario;${funnelData.iniciaram || 0}\n`;
      csv += `3. Completaram Matches;${funnelData.completaram || 0}\n`;
      csv += `4. Perfis Visualizados;${funnelData.profileViews || 0}\n`;
      csv += `5. Pacientes Conquistados (Unicos);${funnelData.whatsappUnique || 0}\n`;
      csv += `Leads Distribuidos (Total Cliques);${funnelData.whatsappClicks || 0}\n`;
      csv += `Desqualificados (Menores/Regras);${funnelData.desqualificados || 0}\n`;
      csv += `Questionarios Concluidos por Psicologos (Excluidos de Pacientes);${funnelData.psicologosCompletaram || 0}\n`;
      csv += `Questionarios Iniciados por Psicologos (Excluidos de Pacientes);${funnelData.psicologosIniciaram || 0}\n`;
      const descCsv = funnelData.descartadosProfissionais || {};
      if (descCsv.totalEventos) {
        csv += `Total Eventos Descartados (Pros);${descCsv.totalEventos.total || 0} (Logados: ${descCsv.totalEventos.logados || 0} | Nao Logados: ${descCsv.totalEventos.naoLogados || 0})\n`;
      }
      csv += `\n`;

      if (funnelData.abandonos && funnelData.abandonos.length > 0) {
        csv += `--- ONDE ELES DESISTEM (ABANDONOS) ---\n`;
        csv += `Etapa;Perdas\n`;
        funnelData.abandonos.forEach((a: any) => {
          const s = getStepInfo(a.step);
          csv += `${s.label};${a.count}\n`;
        });
        csv += `\n`;
      }

      if (rankingData && rankingData.length > 0) {
        csv += `--- RANKING DE PSICOLOGOS ---\n`;
        csv += `Posicao;Nome;Busca;Visitas Diretas;Cliques WPP;Fechamentos\n`;
        rankingData.forEach((item: any, idx: number) => {
          csv += `${idx + 1};${item.nome || 'N/A'};${item.aparicoesBusca || 0};${item.visitasDiretas || 0};${item.cliquesWpp || 0};${item.fechamentos || 0}\n`;
        });
      }

      await Share.share({
        title: `Funil_Report_${periodDays}d_Yelo.csv`,
        message: csv,
      });
    } catch (err: any) {
      Alert.alert('Erro ao exportar', err.message);
    }
  };

  // Cobrança de feedback WhatsApp
  const handleRemindPsi = async (psiId: string, psiName: string) => {
    try {
      const res = await api.post(`/api/admin/whatsapp-feedbacks/remind/${psiId}`);
      if (res.data?.success) {
        setToastMessage(`Lembrete enviado para ${psiName}!`);
        setToastType('success');
        fetchData();
      } else {
        setToastMessage(res.data?.error || 'Não foi possível enviar o lembrete.');
        setToastType('error');
      }
    } catch (err: any) {
      setToastMessage('Erro ao enviar lembrete via WhatsApp.');
      setToastType('error');
    }
  };

  // Filtragem dos feedbacks de WhatsApp
  const filteredWpp = useMemo(() => {
    return wppData.filter((f: any) => {
      if (wppSearch.trim()) {
        const term = wppSearch.toLowerCase();
        const psiName = f.psychologist?.nome?.toLowerCase() || '';
        const guestName = f.guestName?.toLowerCase() || '';
        const actorPsi = f.actorPsiNome?.toLowerCase() || '';
        if (!psiName.includes(term) && !guestName.includes(term) && !actorPsi.includes(term)) return false;
      }
      if (wppStatusFilter === 'todos') return true;
      if (wppStatusFilter === 'somente_pacientes') return !f.isDiscardedProClick;
      if (wppStatusFilter === 'cliques_psis') return Boolean(f.isDiscardedProClick);

      // Cliques de teste de psicólogos nunca entram em filtros de feedback/cobrança
      if (f.isDiscardedProClick) return false;

      if (wppStatusFilter === 'cobrar_agora') {
        if (f.feedbackGiven) return false;
        const ageHours = (Date.now() - new Date(f.createdAt).getTime()) / (1000 * 60 * 60);
        return ageHours > 24;
      }
      if (wppStatusFilter === 'pendente') return !f.feedbackGiven;
      if (wppStatusFilter === 'respondido') return f.feedbackGiven;
      if (wppStatusFilter === 'fechou') return f.feedbackGiven && (f.dealClosed === 'yes' || f.dealClosed === 'started');
      if (wppStatusFilter === 'nao_recebeu') return f.feedbackGiven && f.contactReceived === false;
      return true;
    });
  }, [wppData, wppSearch, wppStatusFilter]);

  const totalWppPages = Math.max(1, Math.ceil(filteredWpp.length / itemsPerPage));
  const paginatedWpp = filteredWpp.slice((wppPage - 1) * itemsPerPage, wppPage * itemsPerPage);

  if (isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: '#f8fafc', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <ActivityIndicator size="large" color="#1B4332" />
        <Text style={{ fontFamily: 'Inter_600SemiBold', color: '#1B4332', fontSize: 16, marginTop: 14 }}>
          Carregando Analytics de Funil...
        </Text>
        <Text style={{ fontFamily: 'Inter_400Regular', color: '#64748b', fontSize: 13, marginTop: 4, textAlign: 'center' }}>
          Calculando conversões, retenção do questionário e jornada dos pacientes.
        </Text>
      </View>
    );
  }

  // Cálculos de KPIs do Funil
  const visitas = Number(funnelData?.visitas || 0);
  const prevVisitas = Number(funnelData?.prevVisitas || 0);
  const iniciaram = Number(funnelData?.iniciaram || 0);
  const prevIniciaram = Number(funnelData?.prevIniciaram || 0);
  const completaram = Number(funnelData?.completaram || 0);
  const prevCompletaram = Number(funnelData?.prevCompletaram || 0);
  const profileViews = Number(funnelData?.profileViews || 0);
  const prevProfileViews = Number(funnelData?.prevProfileViews || 0);
  const whatsappUnique = Number(funnelData?.whatsappUnique || 0);
  const prevWhatsappUnique = Number(funnelData?.prevWhatsappUnique || 0);
  const whatsappClicks = Number(funnelData?.whatsappClicks || 0);
  const desqualificados = Number(funnelData?.desqualificados || 0);
  const prevDesqualificados = Number(funnelData?.prevDesqualificados || 0);
  const descMap = funnelData?.descartadosProfissionais || {};
  const stageDiscarded = (key: string) => {
    const raw = descMap[key] || {};
    const logados = Number(raw.logados || 0);
    const naoLogados = Number(raw.naoLogados || 0);
    const total = Number(raw.total ?? logados + naoLogados);
    const prevTotal = Number(raw.prevTotal || 0);
    return { total, logados, naoLogados, prevTotal };
  };
  const totalDesc = stageDiscarded('totalEventos');
  const discardedStageRows = [
    { key: 'visitas', label: '1. Acessaram o Site', valid: visitas },
    { key: 'iniciaram', label: '2. Iniciaram Questionário', valid: iniciaram },
    { key: 'completaram', label: '3. Resultados', valid: completaram },
    { key: 'profileViews', label: '4. Perfis Visualizados', valid: profileViews },
    { key: 'whatsapp', label: '5. Cliques no WhatsApp', valid: whatsappClicks },
  ];

  const taxaInicio = visitas > 0 ? ((iniciaram / visitas) * 100).toFixed(1) : '0';
  const taxaCompletaram = iniciaram > 0 ? ((completaram / iniciaram) * 100).toFixed(1) : '0';
  const taxaGlobal = visitas > 0 ? ((whatsappUnique / visitas) * 100).toFixed(2) : '0';

  const abandonosCount = Math.max(0, iniciaram - completaram - desqualificados);
  const taxaDesistencia = iniciaram > 0 ? ((abandonosCount / iniciaram) * 100).toFixed(1) : '0';
  const prevAbandonosCount = Math.max(0, prevIniciaram - prevCompletaram - prevDesqualificados);
  const prevTaxaDesistencia = prevIniciaram > 0 ? ((prevAbandonosCount / prevIniciaram) * 100).toFixed(1) : null;

  // --- DADOS ATUAIS (CONVERSÕES PLG - APENAS PACIENTES REAIS, EXCLUINDO DÚVIDAS DE COLEGAS) ---
  const patientKpiWppData = patientWppData.filter((f) => f.dealClosed !== 'colleague_inquiry');
  const totalWppClicks = patientKpiWppData.length;
  const effectiveWppDays = wppDaysExact && wppDaysExact > 0 ? wppDaysExact : wppDays;
  const wppMediaDia = effectiveWppDays > 0 ? (totalWppClicks / effectiveWppDays).toFixed(1) : '0.0';

  const feedbacksRespondidos = patientKpiWppData.filter((f) => f.feedbackGiven);
  const totalRespondidos = feedbacksRespondidos.length;
  const taxaRespostaPsi = totalWppClicks > 0 ? ((totalRespondidos / totalWppClicks) * 100).toFixed(1) : '0.0';
  const taxaNaoResposta = totalWppClicks > 0 ? (100 - parseFloat(taxaRespostaPsi)).toFixed(1) : '0.0';

  const cutoff48h = Date.now() - 48 * 60 * 60 * 1000;
  const matureWpp = patientKpiWppData.filter((f) => f.createdAt && new Date(f.createdAt).getTime() <= cutoff48h);
  const pendingRecent48h = patientKpiWppData.filter((f) => !f.feedbackGiven && f.createdAt && new Date(f.createdAt).getTime() > cutoff48h).length;
  const matureRespPct = matureWpp.length > 0 ? ((matureWpp.filter((f) => f.feedbackGiven).length / matureWpp.length) * 100).toFixed(1) : null;

  const contatosRealizados = feedbacksRespondidos.filter((f) => f.contactReceived === true).length;
  const fantasmas = feedbacksRespondidos.filter((f) => f.contactReceived === false).length;
  const totalValidados = contatosRealizados + fantasmas;

  const fechados = feedbacksRespondidos.filter(
    (f) => f.contactReceived && (f.dealClosed === 'yes' || f.dealClosed === 'started')
  ).length;
  const emNegociacao = feedbacksRespondidos.filter(
    (f) => f.contactReceived && f.dealClosed === 'talking'
  ).length;
  const perdidos = feedbacksRespondidos.filter(
    (f) =>
      f.contactReceived &&
      (f.dealClosed === 'ghosted' ||
        f.dealClosed === 'not_started' ||
        f.dealClosed === 'not_started_price' ||
        f.dealClosed === 'not_started_schedule' ||
        f.dealClosed === 'not_started_other' ||
        f.dealClosed === 'no')
  ).length;

  const taxaTrocaMensagens = totalValidados > 0 ? ((contatosRealizados / totalValidados) * 100).toFixed(1) : '0.0';
  const taxaFechamento = contatosRealizados > 0 ? ((fechados / contatosRealizados) * 100).toFixed(1) : '0.0';
  const taxaNaoFechamento = contatosRealizados > 0 ? ((perdidos / contatosRealizados) * 100).toFixed(1) : '0.0';

  // --- DADOS ANTERIORES (COMPARAÇÃO PLG - APENAS PACIENTES REAIS) ---
  const hasPrevWpp = Array.isArray(prevWppData);
  const prevPatientFeedbacks = hasPrevWpp
    ? prevWppData.filter((f: any) => !f.isDiscardedProClick && f.dealClosed !== 'colleague_inquiry')
    : [];
  const prevTotalWppClicks = hasPrevWpp ? prevPatientFeedbacks.length : null;
  const prevWppMediaDia = (hasPrevWpp && effectiveWppDays > 0) ? (prevPatientFeedbacks.length / effectiveWppDays).toFixed(1) : null;

  const prevFeedbacksRespondidos = hasPrevWpp ? prevPatientFeedbacks.filter((f) => f.feedbackGiven) : [];
  const prevTotalRespondidos = prevFeedbacksRespondidos.length;
  const prevTaxaRespostaPsi = (hasPrevWpp && prevPatientFeedbacks.length > 0) ? ((prevTotalRespondidos / prevPatientFeedbacks.length) * 100).toFixed(1) : null;
  const prevTaxaNaoResposta = prevTaxaRespostaPsi !== null ? (100 - parseFloat(prevTaxaRespostaPsi)).toFixed(1) : null;

  const prevContatosRealizados = hasPrevWpp ? prevFeedbacksRespondidos.filter((f) => f.contactReceived === true).length : null;
  const prevFantasmas = hasPrevWpp ? prevFeedbacksRespondidos.filter((f) => f.contactReceived === false).length : null;
  const prevTotalValidados = (prevContatosRealizados || 0) + (prevFantasmas || 0);

  const prevFechados = hasPrevWpp
    ? prevFeedbacksRespondidos.filter((f) => f.contactReceived && (f.dealClosed === 'yes' || f.dealClosed === 'started')).length
    : null;
  const prevEmNegociacao = hasPrevWpp
    ? prevFeedbacksRespondidos.filter((f) => f.contactReceived && f.dealClosed === 'talking').length
    : null;
  const prevPerdidos = hasPrevWpp
    ? prevFeedbacksRespondidos.filter(
      (f) =>
        f.contactReceived &&
        (f.dealClosed === 'ghosted' ||
          f.dealClosed === 'not_started' ||
          f.dealClosed === 'not_started_price' ||
          f.dealClosed === 'not_started_schedule' ||
          f.dealClosed === 'not_started_other' ||
          f.dealClosed === 'no')
    ).length
    : null;

  const prevTaxaTrocaMensagens = (hasPrevWpp && prevTotalValidados > 0) ? ((prevContatosRealizados! / prevTotalValidados) * 100).toFixed(1) : null;
  const prevTaxaFechamento = (hasPrevWpp && (prevContatosRealizados || 0) > 0) ? ((prevFechados! / prevContatosRealizados!) * 100).toFixed(1) : null;
  const prevTaxaNaoFechamento = (hasPrevWpp && (prevContatosRealizados || 0) > 0) ? ((prevPerdidos! / prevContatosRealizados!) * 100).toFixed(1) : null;

  // Origens de Tráfego Agrupadas (mapeamento estrito espelhando a Web)
  const canaisOrigem = (() => {
    const counts: Record<string, number> = { 'Google Ads': 0, 'Meta/Insta Ads': 0, 'Orgânico/Direto': 0, 'Outros': 0 };
    const prevCounts: Record<string, number> = { 'Google Ads': 0, 'Meta/Insta Ads': 0, 'Orgânico/Direto': 0, 'Outros': 0 };
    const classifySource = (raw: string) => {
      const src = (raw || '').toLowerCase();
      if (src === 'google' || src === 'google_ads' || src === 'gads' || src === 'google ads') return 'Google Ads';
      if (src === 'fb' || src === 'facebook' || src === 'ig' || src === 'instagram' || src === 'meta' || src === 'fb_ads' || src === 'meta_ads') return 'Meta/Insta Ads';
      if (src === 'direto' || src === 'organico' || src === 'organic' || src === '') return 'Orgânico/Direto';
      return 'Outros';
    };
    let total = 0;
    (funnelData?.origens || []).forEach((o: any) => {
      const c = Number(o.count || 0);
      total += c;
      counts[classifySource(o.source)] += c;
    });
    const hasPrevOrigens = Array.isArray(funnelData?.prevOrigens);
    (funnelData?.prevOrigens || []).forEach((o: any) => {
      prevCounts[classifySource(o.source)] += Number(o.count || 0);
    });
    return { counts, prevCounts, hasPrevOrigens, total };
  })();

  return (
    <View style={{ flex: 1, backgroundColor: '#f8fafc' }}>
      <StatusBar style="dark" />

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingTop: insets.top + 8,
          paddingHorizontal: 16,
          paddingBottom: 130, // respiro premium para a bottom nav fixa
        }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
            tintColor="#1B4332"
            colors={['#1B4332']}
          />
        }
      >
        {/* ========================================================= */}
        {/* TOP BAR: BOTÃO VOLTAR CRM HUB + BADGE ADMIN FUNIL         */}
        {/* ========================================================= */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <TouchableOpacity
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/(admin)/crm'))}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: '#ffffff',
              paddingHorizontal: 14,
              paddingVertical: 8,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: '#e2e8f0',
              shadowColor: '#000',
              shadowOpacity: 0.03,
              shadowRadius: 4,
              shadowOffset: { width: 0, height: 1 },
              elevation: 1,
            }}
            activeOpacity={0.7}
          >
            <Feather name="arrow-left" size={16} color="#1B4332" />
            <Text style={{ fontFamily: 'Inter_600SemiBold', color: '#1B4332', fontSize: 12, marginLeft: 6 }}>
              CRM Hub
            </Text>
          </TouchableOpacity>

          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: '#ecfdf5',
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: '#a7f3d0',
              gap: 4,
            }}
          >
            <Text style={{ fontSize: 11 }}>🛡️</Text>
            <Text style={{ fontFamily: 'Inter_700Bold', color: '#166534', fontSize: 11 }}>Admin Funil</Text>
          </View>
        </View>

        {/* ========================================================= */}
        {/* HERO CARD VERDE COM GRADIENTE E BORDAS ARREDONDADAS       */}
        {/* ========================================================= */}
        <LinearGradient
          colors={['#1B4332', '#0f2b20']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{
            borderRadius: 24,
            padding: 22,
            marginBottom: 16,
            shadowColor: '#1B4332',
            shadowOpacity: 0.18,
            shadowRadius: 25,
            shadowOffset: { width: 0, height: 8 },
            elevation: 5,
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          {/* Efeito decorativo */}
          <View
            style={{
              position: 'absolute',
              top: -40,
              right: -40,
              width: 180,
              height: 180,
              borderRadius: 90,
              backgroundColor: 'rgba(255,255,255,0.05)',
            }}
            pointerEvents="none"
          />

          <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 12 }}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text
                style={{
                  fontFamily: 'Fraunces_700Bold',
                  fontSize: 22,
                  lineHeight: 28,
                  color: '#ffffff',
                }}
              >
                Comportamento e Funil 🎯
              </Text>
              <Text
                style={{
                  fontFamily: 'Inter_400Regular',
                  fontSize: 12,
                  color: 'rgba(255,255,255,0.85)',
                  marginTop: 4,
                  lineHeight: 17,
                }}
              >
                Rastreamento End-to-End: De onde vêm, onde desistem e como otimizar.
              </Text>
            </View>

            <View style={{ flexDirection: 'row', gap: 6 }}>
              <TouchableOpacity
                onPress={fetchData}
                style={{
                  backgroundColor: 'rgba(255,255,255,0.15)',
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 999,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 4,
                  borderWidth: 1,
                  borderColor: 'rgba(255,255,255,0.25)',
                }}
                activeOpacity={0.8}
              >
                <Feather name="refresh-cw" size={11} color="#ffffff" />
                <Text style={{ fontFamily: 'Inter_600SemiBold', color: '#ffffff', fontSize: 11 }}>Atualizar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleExportCSV}
                style={{
                  backgroundColor: 'rgba(255,255,255,0.15)',
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 999,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 4,
                  borderWidth: 1,
                  borderColor: 'rgba(255,255,255,0.25)',
                }}
                activeOpacity={0.8}
              >
                <Feather name="download" size={11} color="#ffffff" />
                <Text style={{ fontFamily: 'Inter_600SemiBold', color: '#ffffff', fontSize: 11 }}>CSV</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Seletor de Período em Pílulas */}
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
            {[
              { key: '7' as const, label: '7 dias' },
              { key: '14' as const, label: '14 dias' },
              { key: '30' as const, label: '30 dias' },
              { key: 'mtd' as const, label: 'Este mês' },
              { key: '90' as const, label: '3 meses' },
            ].map((p) => {
              const isSelected = periodPreset === p.key;
              return (
                <TouchableOpacity
                  key={p.key}
                  onPress={() => setPeriodPreset(p.key)}
                  style={{
                    flex: 1,
                    paddingVertical: 6,
                    borderRadius: 999,
                    backgroundColor: isSelected ? '#ffffff' : 'rgba(255,255,255,0.12)',
                    borderWidth: 1,
                    borderColor: isSelected ? '#ffffff' : 'rgba(255,255,255,0.2)',
                    alignItems: 'center',
                  }}
                  activeOpacity={0.8}
                >
                  <Text
                    style={{
                      fontFamily: isSelected ? 'Inter_700Bold' : 'Inter_500Medium',
                      fontSize: 10.5,
                      color: isSelected ? '#1B4332' : '#ffffff',
                    }}
                    numberOfLines={1}
                  >
                    {p.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {funnelData?.comparisonPeriod ? (
            <View
              style={{
                marginTop: 8,
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 10,
                backgroundColor: 'rgba(255,255,255,0.1)',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Feather name="git-commit" size={12} color="#FFEE8C" />
              <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 10.5, color: 'rgba(255,255,255,0.9)', flex: 1 }}>
                {`Comparando ${formatIsoShortBR(funnelData.comparisonPeriod.start)}–${formatIsoShortBR(funnelData.comparisonPeriod.end)} vs ${formatIsoShortBR(funnelData.comparisonPeriod.prevStart)}–${formatIsoShortBR(funnelData.comparisonPeriod.prevEnd)} (${funnelData.comparisonPeriod.days}d)`}
              </Text>
            </View>
          ) : null}
        </LinearGradient>

        {/* ========================================================= */}
        {/* NAVEGAÇÃO POR SEÇÃO (SELETOR DROPDOWN NATIVO)             */}
        {/* ========================================================= */}
        <View style={{ marginBottom: 16 }}>
          <NativeSelectMenu
            title="Selecionar Seção do Funil"
            options={[
              { label: '🎯 Funil End-to-End', value: 'funil' },
              { label: '🤝 Conversões (PLG)', value: 'conversoes' },
              { label: '🏆 Ranking de Psis', value: 'ranking' },
              { label: '🔎 Auditoria (Período)', value: 'auditoria' },
              { label: '⚖️ Monitor de Justiça V6', value: 'v6' },
            ]}
            selectedValue={activeTab}
            onSelect={(val) => setActiveTab(val as FunilTab)}
            style={{ width: '100%' }}
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: '#ffffff',
                borderWidth: 1,
                borderColor: '#e2e8f0',
                borderRadius: 999,
                paddingHorizontal: 16,
                paddingVertical: 11,
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 1 },
                shadowOpacity: 0.04,
                shadowRadius: 3,
                elevation: 1,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                <Feather name="layers" size={15} color="#1B4332" />
                <Text style={{ fontFamily: 'Inter_500Medium', color: '#64748b', fontSize: 12 }}>
                  Seção Ativa:
                </Text>
                <Text
                  style={{
                    fontFamily: 'Inter_700Bold',
                    color: '#1B4332',
                    fontSize: 13,
                    flex: 1,
                  }}
                  numberOfLines={1}
                >
                  {activeTab === 'funil'
                    ? '🎯 Funil End-to-End'
                    : activeTab === 'conversoes'
                      ? '🤝 Conversões (PLG)'
                      : activeTab === 'ranking'
                        ? '🏆 Ranking de Psis'
                        : activeTab === 'auditoria'
                          ? '🔎 Auditoria (Período)'
                          : '⚖️ Monitor de Justiça V6'}
                </Text>
              </View>
              <Feather name="chevron-down" size={16} color="#1B4332" />
            </View>
          </NativeSelectMenu>
        </View>

        {/* ========================================================= */}
        {/* ABA 1: FUNIL END-TO-END                                   */}
        {/* ========================================================= */}
        {activeTab === 'funil' && (
          <View>
            {/* 6 KPIs GERAIS */}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
              {/* Visitantes */}
              <View style={{ width: '48.5%', backgroundColor: '#ffffff', borderRadius: 16, borderWidth: 1, borderColor: '#e2e8f0', padding: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 10, color: '#64748b', textTransform: 'uppercase' }}>Visitantes</Text>
                  {renderTrendBadge(visitas, prevVisitas, false)}
                </View>
                <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 20, color: '#1e293b' }}>{formatNumber(visitas)}</Text>
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 9.5, color: '#94a3b8', marginTop: 2 }}>Acessos no site</Text>
              </View>

              {/* Iniciaram Questionário */}
              <View style={{ width: '48.5%', backgroundColor: '#ffffff', borderRadius: 16, borderWidth: 1, borderColor: '#e2e8f0', padding: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 10, color: '#64748b', textTransform: 'uppercase' }}>Iniciaram</Text>
                  {renderTrendBadge(iniciaram, prevIniciaram, false)}
                </View>
                <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 20, color: '#1B4332' }}>{formatNumber(iniciaram)}</Text>
                <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 9.5, color: '#1B4332', marginTop: 2 }}>{taxaInicio}% das visitas (Meta: 15%)</Text>
              </View>

              {/* Concluíram Matches */}
              <View style={{ width: '48.5%', backgroundColor: '#ffffff', borderRadius: 16, borderWidth: 1, borderColor: '#e2e8f0', padding: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 10, color: '#64748b', textTransform: 'uppercase' }}>Resultados</Text>
                  {renderTrendBadge(completaram, prevCompletaram, false)}
                </View>
                <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 20, color: '#d97706' }}>{formatNumber(completaram)}</Text>
                <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 9.5, color: '#d97706', marginTop: 2 }}>{taxaCompletaram}% concluíram (Meta: 65%)</Text>
              </View>

              {/* Pacientes Conquistados */}
              <View style={{ width: '48.5%', backgroundColor: '#ffffff', borderRadius: 16, borderWidth: 1, borderColor: '#e2e8f0', padding: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 10, color: '#64748b', textTransform: 'uppercase' }}>Conquistados</Text>
                  {renderTrendBadge(whatsappUnique, prevWhatsappUnique, false)}
                </View>
                <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 20, color: '#16a34a' }}>{formatNumber(whatsappUnique)}</Text>
                <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 9.5, color: '#16a34a', marginTop: 2 }}>
                  {taxaGlobal}% do tráfego (Meta: 3%) · {whatsappClicks} cliques
                </Text>
              </View>

              {/* Desistência */}
              <View style={{ width: '48.5%', backgroundColor: '#ffffff', borderRadius: 16, borderWidth: 1, borderColor: '#e2e8f0', padding: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 10, color: '#64748b', textTransform: 'uppercase' }}>Desistência</Text>
                  {renderTrendBadge(Number(taxaDesistencia), prevTaxaDesistencia !== null ? Number(prevTaxaDesistencia) : null, true, true)}
                </View>
                <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 20, color: Number(taxaDesistencia) > 30 ? '#ef4444' : '#10b981' }}>
                  {taxaDesistencia}%
                </Text>
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 9.5, color: '#94a3b8', marginTop: 2 }}>
                  {prevTaxaDesistencia !== null ? `Ant: ${prevTaxaDesistencia}% · Meta: < 30%` : 'Meta: < 30%'}
                </Text>
              </View>

              {/* Desqualificados */}
              <View style={{ width: '48.5%', backgroundColor: '#ffffff', borderRadius: 16, borderWidth: 1, borderColor: '#e2e8f0', padding: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 10, color: '#64748b', textTransform: 'uppercase' }}>Desqualificados</Text>
                  {renderTrendBadge(desqualificados, prevDesqualificados, true)}
                </View>
                <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 20, color: '#ef4444' }}>{formatNumber(desqualificados)}</Text>
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 9.5, color: '#94a3b8', marginTop: 2 }}>Menores de idade</Text>
              </View>

              {/* Descartados por Profissionais */}
              <View style={{ width: '100%', backgroundColor: '#ffffff', borderRadius: 16, borderWidth: 1, borderColor: '#e2e8f0', borderTopWidth: 3, borderTopColor: '#6366f1', padding: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 10, color: '#64748b', textTransform: 'uppercase' }}>Descartados (Pros)</Text>
                  {renderTrendBadge(totalDesc.total, totalDesc.prevTotal, 'neutral')}
                </View>
                <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 20, color: '#6366f1' }}>{formatNumber(totalDesc.total)}</Text>
                <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 10, color: '#64748b', marginTop: 2 }}>
                  {formatNumber(totalDesc.logados)} logados | {formatNumber(totalDesc.naoLogados)} não logados — excluídos do funil
                </Text>
              </View>
            </View>

            {/* BREAKDOWN POR ETAPA DE EVENTOS DESCARTADOS POR PROFISSIONAIS */}
            <View
              style={{
                backgroundColor: '#ffffff',
                borderRadius: 20,
                borderWidth: 1,
                borderColor: '#e2e8f0',
                borderLeftWidth: 4,
                borderLeftColor: '#6366f1',
                padding: 16,
                marginBottom: 16,
              }}
            >
              <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 15, color: '#1e293b', marginBottom: 2 }}>
                🛡️ Indicadores Descartados (Logados vs. Não Logados)
              </Text>
              <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 11, color: '#64748b', marginBottom: 12 }}>
                Eventos separados dos pacientes reais em cada etapa do funil.
              </Text>

              <View style={{ gap: 8 }}>
                {discardedStageRows.map((row) => {
                  const st = stageDiscarded(row.key);
                  const gross = row.valid + st.total;
                  const pctGross = gross > 0 ? ((st.total / gross) * 100).toFixed(1) : '0.0';
                  return (
                    <View
                      key={row.key}
                      style={{
                        backgroundColor: '#f8fafc',
                        borderRadius: 12,
                        borderWidth: 1,
                        borderColor: '#e2e8f0',
                        padding: 10,
                      }}
                    >
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                        <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 12, color: '#1e293b' }}>{row.label}</Text>
                        <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 12, color: '#4338ca' }}>
                          {formatNumber(st.total)} ({pctGross}% bruto)
                        </Text>
                      </View>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 10.5, color: '#64748b' }}>
                          Pacientes: {formatNumber(row.valid)}
                        </Text>
                        <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 10.5, color: '#15803d' }}>
                          Logados: {formatNumber(st.logados)} · Não log.: <Text style={{ color: '#c2410c' }}>{formatNumber(st.naoLogados)}</Text>
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>

            {/* FUNIL VISUAL END-TO-END */}
            <View
              style={{
                backgroundColor: '#ffffff',
                borderRadius: 20,
                borderWidth: 1,
                borderColor: '#e2e8f0',
                padding: 16,
                marginBottom: 16,
              }}
            >
              <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 16, color: '#1e293b', marginBottom: 2 }}>
                Jornada do Paciente (Funil End-to-End)
              </Text>
              <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 11.5, color: '#64748b', marginBottom: 14 }}>
                Retenção passo a passo e perda de tráfego.
              </Text>

              <View style={{ gap: 10 }}>
                {[
                  { discKey: 'visitas', icon: '👁️', bg: '#e0f2fe', color: '#0284c7', label: '1. Acessaram o Site', val: visitas, prevVal: prevVisitas, parent: visitas, desc: 'Visualizações no Período' },
                  { discKey: 'iniciaram', icon: '🚀', bg: '#e8f5e9', color: '#1B4332', label: '2. Iniciaram Questionário', val: iniciaram, prevVal: prevIniciaram, parent: visitas, desc: 'Clicaram em Começar' },
                  { discKey: 'completaram', icon: '📋', bg: '#fef3c7', color: '#d97706', label: '3. Finalizaram Matches', val: completaram, prevVal: prevCompletaram, parent: iniciaram, desc: 'Chegaram aos Resultados' },
                  { discKey: 'profileViews', icon: '👤', bg: '#e8f5e9', color: '#166534', label: '4. Visualizações de Perfis', val: profileViews, prevVal: prevProfileViews, parent: completaram, desc: 'Acessos detalhados' },
                  { discKey: 'whatsapp', icon: '💬', bg: '#dcfce7', color: '#15803d', label: '5. Clicaram no WhatsApp', val: whatsappUnique, prevVal: prevWhatsappUnique, parent: profileViews, desc: `${whatsappClicks} cliques totais` },
                ].map((step, idx) => {
                  const rateNum = step.parent > 0 ? Math.min(100, (step.val / step.parent) * 100) : 0;
                  const rate = rateNum.toFixed(1);
                  const rateBg = rateNum >= 70 ? '#dcfce7' : (rateNum >= 40 ? '#fef3c7' : '#fee2e2');
                  const rateColor = rateNum >= 70 ? '#15803d' : (rateNum >= 40 ? '#b45309' : '#b91c1c');
                  const maxVal = visitas > 0 ? visitas : 1;
                  const fillPct = Math.min(100, Math.max(5, (step.val / maxVal) * 100));
                  const stDisc = stageDiscarded(step.discKey);

                  return (
                    <View
                      key={step.label}
                      style={{
                        backgroundColor: '#f8fafc',
                        borderRadius: 14,
                        borderWidth: 1,
                        borderColor: '#e2e8f0',
                        padding: 12,
                        position: 'relative',
                        overflow: 'hidden',
                      }}
                    >
                      {/* Fundo proporcional da barra de retenção */}
                      <View
                        style={{
                          position: 'absolute',
                          left: 0,
                          top: 0,
                          bottom: 0,
                          width: `${fillPct}%`,
                          backgroundColor: 'rgba(27, 67, 50, 0.06)',
                        }}
                      />

                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', zIndex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                          <View style={{ width: 34, height: 34, borderRadius: 999, backgroundColor: step.bg, alignItems: 'center', justifyContent: 'center' }}>
                            <Text style={{ fontSize: 15 }}>{step.icon}</Text>
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 13, color: '#1e293b' }}>{step.label}</Text>
                            <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 11, color: '#64748b' }}>
                              {step.desc}
                              {stDisc.total > 0 ? ` · 🛡️ ${formatNumber(stDisc.total)} desc. (${formatNumber(stDisc.logados)} log. / ${formatNumber(stDisc.naoLogados)} não log.)` : ''}
                            </Text>
                          </View>
                        </View>

                        <View style={{ alignItems: 'flex-end' }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                            <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 17, color: '#1B4332' }}>{formatNumber(step.val)}</Text>
                            {renderTrendBadge(step.val, step.prevVal, false)}
                          </View>
                          {idx > 0 && (
                            <View style={{ backgroundColor: rateBg, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999, marginTop: 2 }}>
                              <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 9.5, color: rateColor }}>
                                {rate}% da etapa anterior
                              </Text>
                            </View>
                          )}
                        </View>
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>

            {/* DIAGNÓSTICO E INSIGHTS RECOMENDADOS */}
            <View
              style={{
                backgroundColor: '#fffbeb',
                borderRadius: 20,
                borderWidth: 1,
                borderColor: '#fde68a',
                padding: 16,
                marginBottom: 16,
                overflow: 'hidden',
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                <Text style={{ fontSize: 16 }}>💡</Text>
                <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 15, color: '#92400e' }}>
                  Diagnóstico e Otimizações Recomendadas
                </Text>
              </View>

              <View style={{ gap: 10 }}>
                {/* Insight Topo */}
                <View style={{ borderBottomWidth: 1, borderBottomColor: '#fcd34d', paddingBottom: 8 }}>
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 12, color: '#92400e', marginBottom: 2 }}>
                    {Number(taxaInicio) >= 15 ? '🔥 Landing Page Saudável' : '⚠️ Baixa Adesão na Landing Page'} ({taxaInicio}%)
                  </Text>
                  <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 11.5, color: '#b45309', lineHeight: 16 }}>
                    {Number(taxaInicio) >= 15
                      ? 'O engajamento inicial superou a meta de 15%. A quebra de objeções está funcionando perfeitamente.'
                      : 'A taxa de início está abaixo de 15%. Teste chamadas para ação (CTAs) mais evidentes na primeira dobra.'}
                  </Text>
                </View>

                {/* Insight Meio */}
                <View style={{ borderBottomWidth: 1, borderBottomColor: '#fcd34d', paddingBottom: 8 }}>
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 12, color: '#92400e', marginBottom: 2 }}>
                    {Number(taxaCompletaram) >= 65 ? '✅ Questionário Eficiente' : '📉 Atrito no Questionário'} ({taxaCompletaram}%)
                  </Text>
                  <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 11.5, color: '#b45309', lineHeight: 16 }}>
                    {Number(taxaCompletaram) >= 65
                      ? 'Mais de 65% dos usuários que começam chegam ao final e visualizam os psicólogos recomendados.'
                      : 'Muitas pessoas abandonam o questionário. Verifique o ranking de desistências abaixo para simplificar etapas.'}
                  </Text>
                </View>

                {/* Insight Fundo / Conversão Final */}
                <View>
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 12, color: '#92400e', marginBottom: 2 }}>
                    {completaram > 0 && (whatsappUnique / completaram) >= 0.35
                      ? '💸 Excelente Conversão Final!'
                      : '👀 Falta de Conexão Final'} ({completaram > 0 ? ((whatsappUnique / completaram) * 100).toFixed(1) : '0'}%)
                  </Text>
                  <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 11.5, color: '#b45309', lineHeight: 16 }}>
                    {completaram > 0 && (whatsappUnique / completaram) >= 0.35
                      ? 'Meta de 35% atingida! O algoritmo de recomendação está conectando com precisão os pacientes com seus psicólogos ideais.'
                      : 'Sua meta é 35% a 40%. Pacientes veem os resultados mas não chamam no WhatsApp. Incentive profissionais a melhorarem fotos e bios.'}
                  </Text>
                </View>
              </View>
            </View>

            {/* ONDE ELES DESISTEM? (ABANDONOS) */}
            <View
              style={{
                backgroundColor: '#ffffff',
                borderRadius: 20,
                borderWidth: 1,
                borderColor: '#e2e8f0',
                padding: 16,
                marginBottom: 16,
              }}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 4 }}>
                <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 16, color: '#1e293b' }}>
                  Onde eles desistem? 🚪
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 }}>
                  <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 10, color: '#64748b' }}>Taxa de Desistência:</Text>
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 11, color: Number(taxaDesistencia) <= 30 ? '#10b981' : '#dc2626' }}>
                    {iniciaram > 0 ? `${taxaDesistencia}%` : '--%'}
                  </Text>
                  {iniciaram > 0 && renderTrendBadge(Number(taxaDesistencia), prevTaxaDesistencia !== null ? Number(prevTaxaDesistencia) : null, true, true)}
                </View>
              </View>
              <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 11.5, color: '#64748b', marginBottom: 12 }}>
                Perguntas do questionário onde os visitantes fecham a aba.
              </Text>

              {funnelData?.abandonos && funnelData.abandonos.length > 0 ? (
                <View style={{ gap: 10 }}>
                  {(() => {
                    const totalPerdas = funnelData.abandonos.reduce((acc: number, a: any) => acc + Number(a.count || 0), 0);
                    const maxAbandono = Math.max(1, ...funnelData.abandonos.map((a: any) => Number(a.count || 0)));
                    const prevAbandonosMap: Record<string, number> = {};
                    if (Array.isArray(funnelData?.prevAbandonos)) {
                      funnelData.prevAbandonos.forEach((p: any) => {
                        prevAbandonosMap[p.step] = Number(p.count || 0);
                      });
                    }
                    const hasPrevAbandonos = Array.isArray(funnelData?.prevAbandonos);

                    return funnelData.abandonos.map((item: any) => {
                      const count = Number(item.count || 0);
                      const pct = totalPerdas > 0 ? ((count / totalPerdas) * 100).toFixed(1) : '0';
                      const barWidthPct = Math.min(100, (count / maxAbandono) * 100);
                      const s = getStepInfo(item.step);
                      const prevCount = hasPrevAbandonos
                        ? (prevAbandonosMap[item.step] !== undefined ? prevAbandonosMap[item.step] : null)
                        : null;

                      let barColor = '#10b981';
                      let badgeBg = '#dcfce7';
                      let badgeText = '#15803d';
                      let badgeLabel = '🟢 Normal';

                      if (s.isLegacy) {
                        barColor = '#94a3b8';
                        badgeBg = '#f1f5f9';
                        badgeText = '#64748b';
                        badgeLabel = '⚪ Etapa Antiga (Resolvido)';
                      } else if (Number(pct) >= 20) {
                        barColor = '#ef4444';
                        badgeBg = '#fee2e2';
                        badgeText = '#b91c1c';
                        badgeLabel = '🔴 Gargalo Alto';
                      } else if (Number(pct) >= 12) {
                        barColor = '#f59e0b';
                        badgeBg = '#fef3c7';
                        badgeText = '#b45309';
                        badgeLabel = '🟡 Atenção';
                      }

                      return (
                        <View
                          key={item.step}
                          style={{
                            backgroundColor: '#f8fafc',
                            borderRadius: 12,
                            borderWidth: 1,
                            borderColor: '#e2e8f0',
                            padding: 10,
                          }}
                        >
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4, gap: 8 }}>
                            <View style={{ flex: 1, paddingRight: 6 }}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 12, color: '#1e293b' }}>{s.label}</Text>
                                <View style={{ backgroundColor: badgeBg, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999 }}>
                                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 9, color: badgeText }}>{badgeLabel}</Text>
                                </View>
                              </View>
                              <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 10.5, color: '#64748b', fontStyle: 'italic', marginTop: 2 }}>
                                "{s.question}"
                              </Text>
                            </View>
                            <View style={{ alignItems: 'flex-end' }}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                                <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 12, color: '#1e293b' }}>
                                  {count} perdas ({pct}%)
                                </Text>
                                {prevCount !== null && renderTrendBadge(count, prevCount, true)}
                              </View>
                            </View>
                          </View>
                          <View style={{ height: 6, backgroundColor: '#e2e8f0', borderRadius: 999, overflow: 'hidden', marginTop: 4 }}>
                            <View style={{ width: `${barWidthPct}%`, height: '100%', backgroundColor: barColor, borderRadius: 999 }} />
                          </View>
                        </View>
                      );
                    });
                  })()}
                </View>
              ) : (
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 12, color: '#94a3b8', textAlign: 'center', paddingVertical: 10 }}>
                  Sem perdas registradas no período.
                </Text>
              )}
            </View>

            {/* CANAIS DE AQUISIÇÃO (UTMs) */}
            <View
              style={{
                backgroundColor: '#ffffff',
                borderRadius: 20,
                borderWidth: 1,
                borderColor: '#e2e8f0',
                padding: 16,
                marginBottom: 20,
              }}
            >
              <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 16, color: '#1e293b', marginBottom: 2 }}>
                Canais de Aquisição (Origens)
              </Text>
              <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 11.5, color: '#64748b', marginBottom: 12 }}>
                Distribuição de visitantes por fonte de tráfego.
              </Text>

              {canaisOrigem.total > 0 || (funnelData?.prevOrigens && funnelData.prevOrigens.length > 0) ? (
                <View style={{ gap: 8 }}>
                  {Object.entries(canaisOrigem.counts)
                    .sort((a, b) => b[1] - a[1])
                    .map(([nome, count]) => {
                      const prevCount = canaisOrigem.hasPrevOrigens ? (canaisOrigem.prevCounts[nome] ?? 0) : null;
                      if (count === 0 && (!prevCount || prevCount === 0)) return null;
                      const pct = canaisOrigem.total > 0 ? ((count / canaisOrigem.total) * 100).toFixed(1) : '0';
                      return (
                        <View
                          key={nome}
                          style={{
                            flexDirection: 'row',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            backgroundColor: '#f8fafc',
                            padding: 10,
                            borderRadius: 12,
                            borderWidth: 1,
                            borderColor: '#e2e8f0',
                          }}
                        >
                          <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 12, color: '#334155' }}>{nome}</Text>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 14, color: '#1B4332' }}>{count}</Text>
                            {prevCount !== null && renderTrendBadge(count, prevCount, false)}
                            <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 11, color: '#64748b' }}>({pct}%)</Text>
                          </View>
                        </View>
                      );
                    })}
                </View>
              ) : (
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 12, color: '#94a3b8', textAlign: 'center', paddingVertical: 10 }}>
                  Sem rastreamento UTM mapeado.
                </Text>
              )}
            </View>
          </View>
        )}

        {/* ========================================================= */}
        {/* ABA 2: CONVERSÕES (PLG)                                   */}
        {/* ========================================================= */}
        {activeTab === 'conversoes' && (
          <View>
            {/* LINHA 1: TOPO DE FUNIL & QUALIDADE DOS DADOS */}
            <View style={{ marginBottom: 10 }}>
              <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 16, color: '#1e293b' }}>
                Topo de Funil & Qualidade dos Dados
              </Text>
              <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 11.5, color: '#64748b', marginTop: 2 }}>
                Métricas de cliques, engajamento e taxa de resposta dos psicólogos.
              </Text>
            </View>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 18 }}>
              {/* 1. Cliques no WhatsApp */}
              <View style={{ width: '48.5%', backgroundColor: '#ffffff', borderRadius: 16, borderWidth: 1, borderColor: '#e2e8f0', padding: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 10, color: '#64748b', textTransform: 'uppercase', flex: 1, paddingRight: 4 }} numberOfLines={1}>
                    Cliques no WhatsApp
                  </Text>
                  {renderTrendBadge(totalWppClicks, prevTotalWppClicks, false)}
                </View>
                <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 20, color: '#2563eb', marginTop: 2 }}>{formatNumber(totalWppClicks)}</Text>
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 9.5, color: '#64748b', marginTop: 2 }}>Total bruto de cliques</Text>
              </View>

              {/* 2. Média de Cliques / Dia */}
              <View style={{ width: '48.5%', backgroundColor: '#ffffff', borderRadius: 16, borderWidth: 1, borderColor: '#e2e8f0', padding: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 10, color: '#64748b', textTransform: 'uppercase', flex: 1, paddingRight: 4 }} numberOfLines={1}>
                    Média Cliques / Dia
                  </Text>
                  {renderTrendBadge(Number(wppMediaDia), prevWppMediaDia !== null ? Number(prevWppMediaDia) : null, false)}
                </View>
                <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 20, color: '#0284c7', marginTop: 2 }}>{wppMediaDia}</Text>
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 9.5, color: '#64748b', marginTop: 2 }}>Em {wppDays} dias analisados</Text>
              </View>

              {/* 3. Falhas de Conexão */}
              <View style={{ width: '48.5%', backgroundColor: '#ffffff', borderRadius: 16, borderWidth: 1, borderColor: '#e2e8f0', padding: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 10, color: '#64748b', textTransform: 'uppercase', flex: 1, paddingRight: 4 }} numberOfLines={1}>
                    Falhas de Conexão
                  </Text>
                  {renderTrendBadge(fantasmas, prevFantasmas, true)}
                </View>
                <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 20, color: '#ef4444', marginTop: 2 }}>{formatNumber(fantasmas)}</Text>
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 9.5, color: '#64748b', marginTop: 2 }}>Fantasmas (sem mensagem)</Text>
              </View>

              {/* 4. Contatos Realizados */}
              <View style={{ width: '48.5%', backgroundColor: '#ffffff', borderRadius: 16, borderWidth: 1, borderColor: '#e2e8f0', padding: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 10, color: '#64748b', textTransform: 'uppercase', flex: 1, paddingRight: 4 }} numberOfLines={1}>
                    Contatos Realizados
                  </Text>
                  {renderTrendBadge(contatosRealizados, prevContatosRealizados, false)}
                </View>
                <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 20, color: '#10b981', marginTop: 2 }}>{formatNumber(contatosRealizados)}</Text>
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 9.5, color: '#64748b', marginTop: 2 }}>Confirmados pelo psi</Text>
              </View>

              {/* 5. Taxa de Resposta (Psi) */}
              <View style={{ width: '48.5%', backgroundColor: '#ffffff', borderRadius: 16, borderWidth: 1, borderColor: '#e2e8f0', padding: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 10, color: '#64748b', textTransform: 'uppercase', flex: 1, paddingRight: 4 }} numberOfLines={1}>
                    Taxa Resposta (Psi)
                  </Text>
                  {renderTrendBadge(Number(taxaRespostaPsi), prevTaxaRespostaPsi !== null ? Number(prevTaxaRespostaPsi) : null, false, true)}
                </View>
                <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 20, color: '#f59e0b', marginTop: 2 }}>{taxaRespostaPsi}%</Text>
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 9.5, color: '#64748b', marginTop: 2 }}>
                  {totalRespondidos} de {totalWppClicks} feedbacks
                  {pendingRecent48h > 0 && matureRespPct !== null ? ` · >48h: ${matureRespPct}%` : ''}
                </Text>
              </View>

              {/* 6. Taxa de Não Resposta */}
              <View style={{ width: '48.5%', backgroundColor: '#ffffff', borderRadius: 16, borderWidth: 1, borderColor: '#e2e8f0', padding: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 10, color: '#64748b', textTransform: 'uppercase', flex: 1, paddingRight: 4 }} numberOfLines={1}>
                    Taxa Não Resposta
                  </Text>
                  {renderTrendBadge(Number(taxaNaoResposta), prevTaxaNaoResposta !== null ? Number(prevTaxaNaoResposta) : null, true, true)}
                </View>
                <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 20, color: '#64748b', marginTop: 2 }}>{taxaNaoResposta}%</Text>
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 9.5, color: '#64748b', marginTop: 2 }}>
                  {pendingRecent48h > 0 ? `${pendingRecent48h} ainda <48h em aberto` : 'Ignoraram ou fecharam'}
                </Text>
              </View>

              {/* 7. Cliques de Psicólogos (Descartados) */}
              <View
                style={{
                  width: '100%',
                  backgroundColor: '#f5f7ff',
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: '#c7d2fe',
                  padding: 12,
                }}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                  <Text
                    style={{
                      fontFamily: 'Inter_700Bold',
                      fontSize: 10,
                      color: '#4338ca',
                      textTransform: 'uppercase',
                      flex: 1,
                      paddingRight: 4,
                    }}
                    numberOfLines={1}
                  >
                    🧪 Cliques de Psicólogos (Descartados)
                  </Text>
                  {renderTrendBadge(discardedProSummary.total, prevDiscardedProCount, 'neutral')}
                </View>
                <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 20, color: '#4338ca', marginTop: 2 }}>
                  {formatNumber(discardedProSummary.total)}
                </Text>
                <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 9.5, color: '#6366f1', marginTop: 2 }}>
                  {discardedProSummary.logados || 0} logado · {discardedProSummary.naoLogados || 0} não logado — descartados
                </Text>
              </View>
            </View>

            {/* LINHA 2: PERFORMANCE DE VENDAS */}
            <View style={{ marginBottom: 10 }}>
              <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 16, color: '#1e293b' }}>
                Performance de Vendas
              </Text>
              <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 11.5, color: '#64748b', marginTop: 2 }}>
                Conversão em pacientes pagantes, negociações e perdas comerciais.
              </Text>
            </View>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 18 }}>
              {/* 7. Em Negociação */}
              <View style={{ width: '48.5%', backgroundColor: '#ffffff', borderRadius: 16, borderWidth: 1, borderColor: '#e2e8f0', padding: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 10, color: '#64748b', textTransform: 'uppercase', flex: 1, paddingRight: 4 }} numberOfLines={1}>
                    Em Negociação
                  </Text>
                  {renderTrendBadge(emNegociacao, prevEmNegociacao, 'neutral')}
                </View>
                <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 20, color: '#f59e0b', marginTop: 2 }}>{formatNumber(emNegociacao)}</Text>
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 9.5, color: '#64748b', marginTop: 2 }}>Em conversa ativa</Text>
              </View>

              {/* 8. Negócios Fechados */}
              <View style={{ width: '48.5%', backgroundColor: '#ffffff', borderRadius: 16, borderWidth: 1, borderColor: '#e2e8f0', padding: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 10, color: '#64748b', textTransform: 'uppercase', flex: 1, paddingRight: 4 }} numberOfLines={1}>
                    Negócios Fechados
                  </Text>
                  {renderTrendBadge(fechados, prevFechados, false)}
                </View>
                <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 20, color: '#10b981', marginTop: 2 }}>{formatNumber(fechados)}</Text>
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 9.5, color: '#64748b', marginTop: 2 }}>Pacientes pagantes reais</Text>
              </View>

              {/* 9. Negócios Perdidos */}
              <View style={{ width: '48.5%', backgroundColor: '#ffffff', borderRadius: 16, borderWidth: 1, borderColor: '#e2e8f0', padding: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 10, color: '#64748b', textTransform: 'uppercase', flex: 1, paddingRight: 4 }} numberOfLines={1}>
                    Negócios Perdidos
                  </Text>
                  {renderTrendBadge(perdidos, prevPerdidos, true)}
                </View>
                <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 20, color: '#ef4444', marginTop: 2 }}>{formatNumber(perdidos)}</Text>
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 9.5, color: '#64748b', marginTop: 2 }}>Desistiram ou sem acordo</Text>
              </View>

              {/* 10. Troca de Mensagens */}
              <View style={{ width: '48.5%', backgroundColor: '#ffffff', borderRadius: 16, borderWidth: 1, borderColor: '#e2e8f0', padding: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 10, color: '#64748b', textTransform: 'uppercase', flex: 1, paddingRight: 4 }} numberOfLines={1}>
                    Troca Mensagens
                  </Text>
                  {renderTrendBadge(Number(taxaTrocaMensagens), prevTaxaTrocaMensagens !== null ? Number(prevTaxaTrocaMensagens) : null, false, true)}
                </View>
                <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 20, color: '#2563eb', marginTop: 2 }}>{taxaTrocaMensagens}%</Text>
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 9.5, color: '#64748b', marginTop: 2 }}>Dos respondidos, contato real</Text>
              </View>

              {/* 11. Iniciou Terapia */}
              <View style={{ width: '48.5%', backgroundColor: '#ffffff', borderRadius: 16, borderWidth: 1, borderColor: '#e2e8f0', padding: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 10, color: '#64748b', textTransform: 'uppercase', flex: 1, paddingRight: 4 }} numberOfLines={1}>
                    Iniciou Terapia
                  </Text>
                  {renderTrendBadge(Number(taxaFechamento), prevTaxaFechamento !== null ? Number(prevTaxaFechamento) : null, false, true)}
                </View>
                <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 20, color: '#10b981', marginTop: 2 }}>{taxaFechamento}%</Text>
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 9.5, color: '#64748b', marginTop: 2 }}>Taxa fechamento dos contatos</Text>
              </View>

              {/* 12. Taxa de Não Fechamento */}
              <View style={{ width: '48.5%', backgroundColor: '#ffffff', borderRadius: 16, borderWidth: 1, borderColor: '#e2e8f0', padding: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 10, color: '#64748b', textTransform: 'uppercase', flex: 1, paddingRight: 4 }} numberOfLines={1}>
                    Não Fechamento
                  </Text>
                  {renderTrendBadge(Number(taxaNaoFechamento), prevTaxaNaoFechamento !== null ? Number(prevTaxaNaoFechamento) : null, true, true)}
                </View>
                <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 20, color: '#ef4444', marginTop: 2 }}>{taxaNaoFechamento}%</Text>
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 9.5, color: '#64748b', marginTop: 2 }}>Contatados que não fecharam</Text>
              </View>
            </View>

            {/* AUDITORIA DE CONTATOS (SEARCH & LIST) */}
            <View
              style={{
                backgroundColor: '#ffffff',
                borderRadius: 20,
                borderWidth: 1,
                borderColor: '#e2e8f0',
                padding: 16,
                marginBottom: 20,
              }}
            >
              <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 16, color: '#1e293b', marginBottom: 10 }}>
                Auditoria de Contatos (Pacientes ➔ Psicólogos)
              </Text>

              {/* Barra de Busca e Filtro */}
              <View style={{ gap: 8, marginBottom: 12 }}>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    backgroundColor: '#f8fafc',
                    borderRadius: 999,
                    borderWidth: 1,
                    borderColor: '#cbd5e1',
                    paddingHorizontal: 12,
                    height: 40,
                  }}
                >
                  <Feather name="search" size={15} color="#94a3b8" />
                  <TextInput
                    placeholder="Pesquisar por psicólogo ou lead..."
                    placeholderTextColor="#94a3b8"
                    value={wppSearch}
                    onChangeText={(t) => {
                      setWppSearch(t);
                      setWppPage(1);
                    }}
                    style={{ flex: 1, marginLeft: 8, fontSize: 12.5, color: '#1e293b', fontFamily: 'Inter_400Regular' }}
                  />
                </View>

                {/* Filtro de Status via Dropdown */}
                <NativeSelectMenu
                  title="Filtrar por Status de Cobrança"
                  options={[
                    { label: 'Todos os Feedbacks', value: 'todos' },
                    { label: '👤 Somente Pacientes Reais', value: 'somente_pacientes' },
                    { label: '🧪 Cliques de Psicólogos (Testes)', value: 'cliques_psis' },
                    { label: 'Cobrar Agora (Atrasados)', value: 'cobrar_agora' },
                    { label: 'Pendente', value: 'pendente' },
                    { label: 'Respondido', value: 'respondido' },
                    { label: 'Fechou Terapia', value: 'fechou' },
                    { label: 'Não Recebeu Contato', value: 'nao_recebeu' },
                  ]}
                  selectedValue={wppStatusFilter}
                  onSelect={(val) => {
                    setWppStatusFilter(val);
                    setWppPage(1);
                  }}
                  style={{ width: '100%' }}
                >
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      backgroundColor: '#f8fafc',
                      borderWidth: 1,
                      borderColor: '#e2e8f0',
                      borderRadius: 999,
                      paddingHorizontal: 14,
                      paddingVertical: 8,
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                      <Feather name="filter" size={13} color="#1B4332" />
                      <Text style={{ fontFamily: 'Inter_500Medium', color: '#64748b', fontSize: 11.5 }}>
                        Status:
                      </Text>
                      <Text
                        style={{
                          fontFamily: 'Inter_700Bold',
                          color: '#1B4332',
                          fontSize: 12,
                          flex: 1,
                        }}
                        numberOfLines={1}
                      >
                        {wppStatusFilter === 'todos'
                          ? 'Todos'
                          : wppStatusFilter === 'somente_pacientes'
                            ? 'Somente Pacientes'
                            : wppStatusFilter === 'cliques_psis'
                              ? 'Cliques de Psis (Testes)'
                              : wppStatusFilter === 'cobrar_agora'
                                ? 'Cobrar Agora'
                                : wppStatusFilter === 'pendente'
                                  ? 'Pendente'
                                  : wppStatusFilter === 'respondido'
                                    ? 'Respondido'
                                    : wppStatusFilter === 'fechou'
                                      ? 'Fechou'
                                      : 'Não Recebeu'}
                      </Text>
                    </View>
                    <Feather name="chevron-down" size={14} color="#1B4332" />
                  </View>
                </NativeSelectMenu>
              </View>

              {/* Lista de Cards de Feedback */}
              {paginatedWpp.length > 0 ? (
                <View style={{ gap: 10 }}>
                  {paginatedWpp.map((item: any) => {
                    const isDiscarded = Boolean(item.isDiscardedProClick);
                    const psiName = item.psychologist?.nome || 'Psicólogo';
                    const leadName = item.guestName || 'Paciente Anônimo';
                    const dataStr = new Date(item.createdAt).toLocaleDateString('pt-BR');
                    const isColleague = item.dealClosed === 'colleague_inquiry';
                    const fechou = !isColleague && (item.dealClosed === 'yes' || item.dealClosed === 'started');
                    const negociando = !isColleague && item.dealClosed === 'talking';
                    const naoFechou = !isColleague && item.dealClosed && item.dealClosed !== 'pending' && !fechou && !negociando;

                    return (
                      <View
                        key={item.id}
                        style={{
                          backgroundColor: isDiscarded ? '#f5f3ff' : '#f8fafc',
                          borderRadius: 14,
                          borderWidth: isDiscarded ? 1.5 : 1,
                          borderColor: isDiscarded ? '#c7d2fe' : '#e2e8f0',
                          padding: 12,
                        }}
                      >
                        {isDiscarded && (
                          <View
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 6,
                              backgroundColor: '#e0e7ff',
                              paddingHorizontal: 9,
                              paddingVertical: 3,
                              borderRadius: 999,
                              alignSelf: 'flex-start',
                              marginBottom: 8,
                              borderWidth: 1,
                              borderColor: '#c7d2fe',
                            }}
                          >
                            <Feather name="shield" size={11} color="#4338ca" />
                            <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 9.5, color: '#4338ca' }}>
                              CLIQUE DESCARTADO (TESTE DE PROFISSIONAL)
                            </Text>
                          </View>
                        )}

                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                            <View style={{ width: 34, height: 34, borderRadius: 999, overflow: 'hidden', borderWidth: 1, borderColor: '#e2e8f0', backgroundColor: '#f0fdf4', alignItems: 'center', justifyContent: 'center' }}>
                              {item.psychologist?.fotoUrl ? (
                                <Image
                                  source={{ uri: item.psychologist.fotoUrl }}
                                  style={{ width: '100%', height: '100%', borderRadius: 999 }}
                                  resizeMode="cover"
                                />
                              ) : (
                                <Text style={{ fontSize: 13, fontFamily: 'Inter_700Bold', color: '#166534' }}>
                                  {psiName.charAt(0).toUpperCase()}
                                </Text>
                              )}
                            </View>
                            <TouchableOpacity
                              disabled={!(item.psychologistId || item.psychologist?.id)}
                              activeOpacity={0.7}
                              onPress={() => {
                                const psiId = item.psychologistId || item.psychologist?.id;
                                if (psiId) {
                                  router.navigate({
                                    pathname: '/(admin)/crm-modulo/psicologos',
                                    params: { openId: String(psiId) },
                                  });
                                }
                              }}
                              style={{ flex: 1 }}
                            >
                              <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 13, color: '#1B4332' }} numberOfLines={1}>
                                {psiName}
                              </Text>
                              {item.psychologist?.email ? (
                                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 10, color: '#64748b' }} numberOfLines={1}>
                                  {item.psychologist.email}
                                </Text>
                              ) : null}
                            </TouchableOpacity>
                          </View>
                          <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 10, color: '#94a3b8' }}>{dataStr}</Text>
                        </View>

                        {isDiscarded ? (
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 3 }}>
                            <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 11, color: '#64748b' }}>Autor do Clique:</Text>
                            <View style={{ alignItems: 'flex-end' }}>
                              <View style={{ backgroundColor: '#e0e7ff', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, borderWidth: 1, borderColor: '#c7d2fe' }}>
                                <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 10, color: '#4338ca' }}>
                                  {item.actorType === 'psychologist_logged'
                                    ? '🧪 Psicólogo (Logado)'
                                    : item.actorType === 'psychologist_unlogged'
                                      ? '🧪 Psicólogo (Não logado)'
                                      : item.actorType === 'admin_logged'
                                        ? '🛡️ Admin (Logado)'
                                        : '🛡️ Admin (Não logado)'}
                                </Text>
                              </View>
                              {item.actorPsiNome ? (
                                <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 10.5, color: '#4338ca', marginTop: 2 }}>
                                  {item.actorPsiNome}
                                </Text>
                              ) : null}
                            </View>
                          </View>
                        ) : (
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 }}>
                            <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 11, color: '#64748b' }}>Paciente:</Text>
                            <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 11, color: '#1e293b' }}>{leadName}</Text>
                          </View>
                        )}

                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 }}>
                          <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 11, color: '#64748b' }}>Origem UTM:</Text>
                          <View style={{ backgroundColor: '#e2e8f0', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999 }}>
                            <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 9.5, color: '#475569' }}>
                              {item.utmSource || 'DIRETO'}
                            </Text>
                          </View>
                        </View>

                        {isColleague ? (
                          <View
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 6,
                              backgroundColor: '#eef2ff',
                              paddingHorizontal: 9,
                              paddingVertical: 3,
                              borderRadius: 999,
                              alignSelf: 'flex-start',
                              marginBottom: 8,
                              borderWidth: 1,
                              borderColor: '#c7d2fe',
                            }}
                          >
                            <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 9.5, color: '#4338ca' }}>
                              🩺 OUTRO PSICÓLOGO (DÚVIDA SOBRE A YELO)
                            </Text>
                          </View>
                        ) : null}

                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 }}>
                          <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 11, color: '#64748b' }}>Recebeu Mensagem?</Text>
                          {isDiscarded ? (
                            <View style={{ backgroundColor: '#e0e7ff', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, borderWidth: 1, borderColor: '#c7d2fe' }}>
                              <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 10, color: '#4338ca' }}>
                                🧪 Teste (Descartado)
                              </Text>
                            </View>
                          ) : isColleague ? (
                            <View style={{ backgroundColor: '#eef2ff', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, borderWidth: 1, borderColor: '#c7d2fe' }}>
                              <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 10, color: '#4338ca' }}>
                                🩺 Outro Psi
                              </Text>
                            </View>
                          ) : (
                            <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 11, color: item.contactReceived === true ? '#16a34a' : (item.contactReceived === false ? '#ef4444' : '#64748b') }}>
                              {item.contactReceived === true ? 'Sim' : (item.contactReceived === false ? 'Não' : 'Pendente')}
                            </Text>
                          )}
                        </View>

                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 }}>
                          <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 11, color: '#64748b' }}>Fechou Negócio?</Text>
                          {isDiscarded || isColleague ? (
                            <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 11, color: '#6366f1' }}>
                              {isColleague ? 'Dúvida sobre a Yelo' : 'Não contabilizado'}
                            </Text>
                          ) : (
                            <View style={{
                              backgroundColor: fechou ? '#dcfce7' : (negociando ? '#fef3c7' : (naoFechou ? '#fee2e2' : '#f1f5f9')),
                              paddingHorizontal: 8,
                              paddingVertical: 2,
                              borderRadius: 999,
                            }}>
                              <Text style={{
                                fontFamily: 'Inter_700Bold',
                                fontSize: 10,
                                color: fechou ? '#15803d' : (negociando ? '#b45309' : (naoFechou ? '#b91c1c' : '#475569')),
                              }}>
                                {fechou ? 'Fechado' : (negociando ? 'Negociando' : (naoFechou ? 'Não Fechou' : 'Pendente'))}
                              </Text>
                            </View>
                          )}
                        </View>

                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3, borderBottomWidth: 1, borderBottomColor: isDiscarded ? '#e0e7ff' : '#f1f5f9', paddingBottom: 6 }}>
                          <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 11, color: '#64748b' }}>Status da Resposta:</Text>
                          {isDiscarded ? (
                            <View style={{
                              backgroundColor: '#eef2ff',
                              paddingHorizontal: 8,
                              paddingVertical: 2,
                              borderRadius: 999,
                              borderWidth: 1,
                              borderColor: '#c7d2fe',
                            }}>
                              <Text style={{
                                fontFamily: 'Inter_700Bold',
                                fontSize: 10,
                                color: '#4338ca',
                              }}>
                                🛡️ Descartado (Sem feedback)
                              </Text>
                            </View>
                          ) : (
                            <View style={{
                              backgroundColor: item.feedbackGiven ? '#e0f2fe' : (item.adminWppReminderSentAt ? '#fef9c3' : '#f1f5f9'),
                              paddingHorizontal: 8,
                              paddingVertical: 2,
                              borderRadius: 999,
                            }}>
                              <Text style={{
                                fontFamily: 'Inter_700Bold',
                                fontSize: 10,
                                color: item.feedbackGiven ? '#0369a1' : (item.adminWppReminderSentAt ? '#854d0e' : '#64748b'),
                              }}>
                                {item.feedbackGiven ? 'Respondido' : (item.adminWppReminderSentAt ? 'Cobrado' : 'Pendente')}
                              </Text>
                            </View>
                          )}
                        </View>

                        {/* Ação de Cobrança se Pendente (Apenas para pacientes reais) */}
                        {!isDiscarded && !item.feedbackGiven && item.psychologist?.telefone && (
                          <TouchableOpacity
                            onPress={() => handleRemindPsi(item.psychologistId, psiName)}
                            style={{
                              backgroundColor: '#25D366',
                              borderRadius: 999,
                              paddingVertical: 6,
                              paddingHorizontal: 12,
                              alignItems: 'center',
                              flexDirection: 'row',
                              justifyContent: 'center',
                              gap: 6,
                              marginTop: 8,
                            }}
                            activeOpacity={0.8}
                          >
                            <Feather name="send" size={12} color="#ffffff" />
                            <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 11, color: '#ffffff' }}>
                              Cobrar Feedback via WhatsApp
                            </Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    );
                  })}

                  {/* Paginação */}
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
                    <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 11, color: '#64748b' }}>
                      Página {wppPage} de {totalWppPages} ({filteredWpp.length} contatos)
                    </Text>
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      <TouchableOpacity
                        disabled={wppPage <= 1}
                        onPress={() => setWppPage((p) => Math.max(1, p - 1))}
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 4,
                          borderRadius: 999,
                          backgroundColor: wppPage <= 1 ? '#f1f5f9' : '#ffffff',
                          borderWidth: 1,
                          borderColor: '#cbd5e1',
                          opacity: wppPage <= 1 ? 0.5 : 1,
                        }}
                      >
                        <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 11, color: '#1e293b' }}>← Ant</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        disabled={wppPage >= totalWppPages}
                        onPress={() => setWppPage((p) => Math.min(totalWppPages, p + 1))}
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 4,
                          borderRadius: 999,
                          backgroundColor: wppPage >= totalWppPages ? '#f1f5f9' : '#ffffff',
                          borderWidth: 1,
                          borderColor: '#cbd5e1',
                          opacity: wppPage >= totalWppPages ? 0.5 : 1,
                        }}
                      >
                        <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 11, color: '#1e293b' }}>Próx →</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              ) : (
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 12, color: '#94a3b8', textAlign: 'center', paddingVertical: 14 }}>
                  Nenhum contato encontrado com os filtros selecionados.
                </Text>
              )}
            </View>
          </View>
        )}

        {/* ========================================================= */}
        {/* ABA 3: RANKING DE PSIS                                    */}
        {/* ========================================================= */}
        {activeTab === 'ranking' && (
          <View>
            {/* 4 KPIs DO RANKING */}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
              <View style={{ width: '48.5%', backgroundColor: '#ffffff', borderRadius: 16, borderWidth: 1, borderColor: '#e2e8f0', padding: 12 }}>
                <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 10, color: '#64748b', textTransform: 'uppercase' }}>Listados</Text>
                <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 20, color: '#1B4332', marginTop: 2 }}>{rankingData.length}</Text>
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 9.5, color: '#64748b' }}>Profissionais ativos</Text>
              </View>

              <View style={{ width: '48.5%', backgroundColor: '#ffffff', borderRadius: 16, borderWidth: 1, borderColor: '#e2e8f0', padding: 12 }}>
                <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 10, color: '#64748b', textTransform: 'uppercase' }}>Busca (Matches)</Text>
                <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 20, color: '#d97706', marginTop: 2 }}>
                  {formatNumber(rankingData.reduce((acc, c) => acc + Number(c.aparicoesBusca || 0), 0))}
                </Text>
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 9.5, color: '#64748b' }}>Aparições no Top 3</Text>
              </View>

              <View style={{ width: '48.5%', backgroundColor: '#ffffff', borderRadius: 16, borderWidth: 1, borderColor: '#e2e8f0', padding: 12 }}>
                <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 10, color: '#64748b', textTransform: 'uppercase' }}>Visitas Diretas</Text>
                <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 20, color: '#0284c7', marginTop: 2 }}>
                  {formatNumber(rankingData.reduce((acc, c) => acc + Number(c.visitasDiretas || 0), 0))}
                </Text>
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 9.5, color: '#64748b' }}>Acessos ao perfil</Text>
              </View>

              <View style={{ width: '48.5%', backgroundColor: '#ffffff', borderRadius: 16, borderWidth: 1, borderColor: '#e2e8f0', padding: 12 }}>
                <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 10, color: '#64748b', textTransform: 'uppercase' }}>Conversões WPP</Text>
                <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 20, color: '#16a34a', marginTop: 2 }}>
                  {formatNumber(rankingData.reduce((acc, c) => acc + Number(c.cliquesWpp || 0), 0))}
                </Text>
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 9.5, color: '#64748b' }}>Cliques dos listados</Text>
              </View>
            </View>

            {/* LISTA DO RANKING */}
            <View
              style={{
                backgroundColor: '#ffffff',
                borderRadius: 20,
                borderWidth: 1,
                borderColor: '#e2e8f0',
                padding: 16,
                marginBottom: 20,
              }}
            >
              <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 16, color: '#1e293b', marginBottom: 2 }}>
                Ranking de Performance dos Psicólogos 🏆
              </Text>
              <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 11.5, color: '#64748b', marginBottom: 14 }}>
                Profissionais com mais engajamento e conversão de pacientes.
              </Text>

              {rankingData.length > 0 ? (
                <View style={{ gap: 10 }}>
                  {rankingData.map((item: any, idx: number) => {
                    const pos = idx + 1;
                    const visitasTotais = Number(item.aparicoesBusca || 0) + Number(item.visitasDiretas || 0);
                    const convPerfil = visitasTotais > 0 ? ((Number(item.cliquesWpp || 0) / visitasTotais) * 100).toFixed(1) : '0';
                    const convFechamento = Number(item.cliquesWpp || 0) > 0 ? ((Number(item.fechamentos || 0) / Number(item.cliquesWpp)) * 100).toFixed(1) : '0';

                    let badgeColor = '#64748b';
                    let badgeBg = '#f1f5f9';
                    if (pos === 1) {
                      badgeColor = '#b45309';
                      badgeBg = '#fef3c7';
                    } else if (pos === 2) {
                      badgeColor = '#475569';
                      badgeBg = '#e2e8f0';
                    } else if (pos === 3) {
                      badgeColor = '#c2410c';
                      badgeBg = '#ffedd5';
                    }

                    return (
                      <View
                        key={item.id || idx}
                        style={{
                          backgroundColor: '#f8fafc',
                          borderRadius: 14,
                          borderWidth: 1,
                          borderColor: '#e2e8f0',
                          padding: 12,
                        }}
                      >
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                          <TouchableOpacity
                            disabled={!item.id}
                            activeOpacity={0.7}
                            onPress={() =>
                              item.id &&
                              router.navigate({
                                pathname: '/(admin)/crm-modulo/psicologos',
                                params: { openId: String(item.id) },
                              })
                            }
                            style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}
                          >
                            <View style={{ width: 24, height: 24, borderRadius: 999, backgroundColor: badgeBg, alignItems: 'center', justifyContent: 'center' }}>
                              <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 11, color: badgeColor }}>#{pos}</Text>
                            </View>
                            <View style={{ width: 32, height: 32, borderRadius: 999, overflow: 'hidden', borderWidth: 1, borderColor: '#e2e8f0', backgroundColor: '#f0fdf4', alignItems: 'center', justifyContent: 'center' }}>
                              {item.fotoUrl ? (
                                <Image
                                  source={{ uri: item.fotoUrl }}
                                  style={{ width: '100%', height: '100%', borderRadius: 999 }}
                                  resizeMode="cover"
                                />
                              ) : (
                                <Text style={{ fontSize: 12, fontFamily: 'Inter_700Bold', color: '#166534' }}>
                                  {(item.nome || 'P').charAt(0).toUpperCase()}
                                </Text>
                              )}
                            </View>
                            <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 13, color: item.id ? '#1B4332' : '#1e293b', flex: 1 }} numberOfLines={1}>
                              {item.nome}
                            </Text>
                          </TouchableOpacity>
                          <View style={{ backgroundColor: '#dcfce7', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 }}>
                            <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 11, color: '#15803d' }}>
                              {item.cliquesWpp || 0} wpp
                            </Text>
                          </View>
                        </View>

                        <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
                          <View style={{ flex: 1, backgroundColor: '#ffffff', borderRadius: 10, padding: 8, borderWidth: 1, borderColor: '#e2e8f0' }}>
                            <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 9.5, color: '#64748b' }}>Busca</Text>
                            <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 14, color: '#1e293b', marginTop: 1 }}>{item.aparicoesBusca || 0}</Text>
                          </View>

                          <View style={{ flex: 1, backgroundColor: '#ffffff', borderRadius: 10, padding: 8, borderWidth: 1, borderColor: '#e2e8f0' }}>
                            <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 9.5, color: '#64748b' }}>Diretas</Text>
                            <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 14, color: '#1e293b', marginTop: 1 }}>{item.visitasDiretas || 0}</Text>
                          </View>

                          <View style={{ flex: 1, backgroundColor: '#ffffff', borderRadius: 10, padding: 8, borderWidth: 1, borderColor: '#e2e8f0' }}>
                            <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 9.5, color: '#64748b' }}>Conv. WPP</Text>
                            <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 14, color: '#16a34a', marginTop: 1 }}>{convPerfil}%</Text>
                          </View>

                          <View style={{ flex: 1, backgroundColor: '#ffffff', borderRadius: 10, padding: 8, borderWidth: 1, borderColor: '#e2e8f0' }}>
                            <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 9.5, color: '#64748b' }}>Fechamento</Text>
                            <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 14, color: '#1B4332', marginTop: 1 }}>{convFechamento}%</Text>
                          </View>
                        </View>
                      </View>
                    );
                  })}
                </View>
              ) : (
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 12, color: '#94a3b8', textAlign: 'center', paddingVertical: 14 }}>
                  Nenhum dado de ranking para o período selecionado.
                </Text>
              )}
            </View>
          </View>
        )}

        {/* ========================================================= */}
        {/* ABA 4: AUDITORIA (PERÍODO)                                */}
        {/* ========================================================= */}
        {activeTab === 'auditoria' && (
          <View>
            <View
              style={{
                backgroundColor: '#ffffff',
                borderRadius: 20,
                borderWidth: 1,
                borderColor: '#e2e8f0',
                padding: 16,
                marginBottom: 20,
              }}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 16, color: '#1e293b' }}>
                  🔎 Auditoria de Leads Recentes
                </Text>
                <TouchableOpacity
                  onPress={fetchAuditoriaLeads}
                  disabled={isAuditoriaLoading}
                  style={{
                    backgroundColor: '#1B4332',
                    paddingHorizontal: 12,
                    paddingVertical: 6,
                    borderRadius: 999,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                  }}
                  activeOpacity={0.8}
                >
                  {isAuditoriaLoading ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : (
                    <Feather name="search" size={12} color="#ffffff" />
                  )}
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 11, color: '#ffffff' }}>
                    {isAuditoriaLoading ? 'Buscando...' : 'Buscar'}
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 11.5, color: '#64748b', marginBottom: 14 }}>
                Confira exatamente quem recebeu pacientes no período selecionado no topo para identificar favoritos ou falhas de distribuição.
              </Text>

              {auditoriaData.length > 0 ? (
                <View style={{ gap: 8 }}>
                  {auditoriaData.map((item: any, idx: number) => {
                    let badgeBg = '#ecfdf5';
                    let badgeColor = '#10b981';
                    let badgeText = 'Ativo';

                    if (item.status === 'pending') {
                      badgeBg = '#fefce8';
                      badgeColor = '#ca8a04';
                      badgeText = 'Pendente';
                    } else if (item.status === 'inactive') {
                      badgeBg = '#fef2f2';
                      badgeColor = '#ef4444';
                      badgeText = 'Inativo';
                    }

                    return (
                      <View
                        key={item.id || idx}
                        style={{
                          flexDirection: 'row',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          backgroundColor: '#f8fafc',
                          padding: 12,
                          borderRadius: 12,
                          borderWidth: 1,
                          borderColor: '#e2e8f0',
                        }}
                      >
                        <View style={{ flex: 1, paddingRight: 8 }}>
                          <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 13, color: '#1e293b' }}>{item.nome}</Text>
                          <View style={{ backgroundColor: badgeBg, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999, alignSelf: 'flex-start', marginTop: 4 }}>
                            <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 9.5, color: badgeColor }}>{badgeText}</Text>
                          </View>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 18, color: '#1B4332' }}>
                            {item.leads_recentes}
                          </Text>
                          <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 9.5, color: '#64748b' }}>leads recebidos</Text>
                        </View>
                      </View>
                    );
                  })}
                </View>
              ) : (
                <View style={{ alignItems: 'center', paddingVertical: 20 }}>
                  <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 12, color: '#94a3b8', textAlign: 'center' }}>
                    Clique no botão "Buscar" acima para carregar a auditoria dos psicólogos.
                  </Text>
                </View>
              )}
            </View>
          </View>
        )}

        {/* ========================================================= */}
        {/* ABA 5: MONITOR DE JUSTIÇA V6                              */}
        {/* ========================================================= */}
        {activeTab === 'v6' && (
          <View>
            <View
              style={{
                backgroundColor: '#ffffff',
                borderRadius: 20,
                borderWidth: 1,
                borderColor: '#e2e8f0',
                padding: 16,
                marginBottom: 20,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                <Feather name="shield" size={16} color="#0ea5e9" />
                <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 16, color: '#1e293b' }}>
                  Monitor de Justiça (Efeito V6 Match)
                </Text>
              </View>
              <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 11.5, color: '#64748b', marginBottom: 14 }}>
                {v6Data?.days ? `Comparando últimos ${v6Data.days} dias vs ${v6Data.days} dias antes do deploy.` : 'Auditoria do algoritmo de recomendação.'}
              </Text>

              {/* 3 KPIs V6 */}
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
                <View style={{ flex: 1, backgroundColor: '#f0f9ff', borderRadius: 14, borderWidth: 1, borderColor: '#bae6fd', padding: 10 }}>
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 9.5, color: '#0369a1', textTransform: 'uppercase' }}>Leads</Text>
                  <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 18, color: '#0c4a6e', marginTop: 2 }}>
                    {v6Data?.stats?.totalLeadsAfter ?? '-'}
                  </Text>
                  <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 9, color: '#0369a1' }}>
                    Antes: {v6Data?.stats?.totalLeadsBefore ?? '-'}
                  </Text>
                </View>

                <View style={{ flex: 1, backgroundColor: '#fff1f2', borderRadius: 14, borderWidth: 1, borderColor: '#fecdd3', padding: 10 }}>
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 9.5, color: '#be123c', textTransform: 'uppercase' }}>Zerados</Text>
                  <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 18, color: '#881337', marginTop: 2 }}>
                    {v6Data?.stats?.starvingAfter ?? '-'}
                  </Text>
                  <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 9, color: '#be123c' }}>
                    Antes: {v6Data?.stats?.starvingBefore ?? '-'}
                  </Text>
                </View>

                <View style={{ flex: 1, backgroundColor: '#f0fdf4', borderRadius: 14, borderWidth: 1, borderColor: '#bbf7d0', padding: 10 }}>
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 9.5, color: '#15803d', textTransform: 'uppercase' }}>Top 5 %</Text>
                  <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 18, color: '#14532d', marginTop: 2 }}>
                    {v6Data?.stats?.concentrationAfter ? `${v6Data.stats.concentrationAfter}%` : '-'}
                  </Text>
                  <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 9, color: '#15803d' }}>
                    Antes: {v6Data?.stats?.concentrationBefore ? `${v6Data.stats.concentrationBefore}%` : '-'}
                  </Text>
                </View>
              </View>

              {/* Tabela de Profissionais V6 */}
              {v6Data?.tableData && v6Data.tableData.length > 0 ? (
                <View style={{ gap: 8 }}>
                  {v6Data.tableData.map((row: any, idx: number) => {
                    const isPositive = Number(row.variation || 0) > 0;
                    const isNegative = Number(row.variation || 0) < 0;
                    const varColor = isPositive ? '#10b981' : (isNegative ? '#ef4444' : '#64748b');
                    const varText = isPositive ? `+${row.variation}` : String(row.variation || 0);

                    return (
                      <View
                        key={idx}
                        style={{
                          flexDirection: 'row',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          backgroundColor: '#f8fafc',
                          padding: 10,
                          borderRadius: 12,
                          borderWidth: 1,
                          borderColor: '#e2e8f0',
                        }}
                      >
                        <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 12, color: '#1e293b', flex: 1 }} numberOfLines={1}>
                          {row.nome}
                        </Text>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                          <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 11, color: '#94a3b8' }}>
                            Antes: {row.leadsBefore}
                          </Text>
                          <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 12, color: '#0f172a' }}>
                            Depois: {row.leadsAfter}
                          </Text>
                          <View style={{ backgroundColor: varColor + '1a', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999 }}>
                            <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 10, color: varColor }}>
                              {varText}
                            </Text>
                          </View>
                        </View>
                      </View>
                    );
                  })}
                </View>
              ) : (
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 12, color: '#94a3b8', textAlign: 'center', paddingVertical: 14 }}>
                  Nenhum dado comparativo disponível para o Motor V6.
                </Text>
              )}
            </View>
          </View>
        )}
      </ScrollView>

      <YeloToast
        message={toastMessage}
        onDismiss={() => setToastMessage(null)}
        type={toastType}
      />
    </View>
  );
}
