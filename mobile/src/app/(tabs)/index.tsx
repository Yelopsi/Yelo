import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, Image, Share, Platform, Modal, ScrollView } from 'react-native';
import YeloScrollView from '../../components/YeloScrollView';
import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import * as SecureStore from 'expo-secure-store';
import YeloToast from '../../components/YeloToast';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../services/api';
import { isMobileNewPricingActive, isMobileTrialEligible } from '../../utils/pricingLaunch';
import ComunidadeLockedCard from '../../components/ComunidadeLockedCard';
import YeloMetricTipModal, { MetricTipData, YeloMetricTipButton } from '../../components/YeloMetricTipModal';

export default function HomeScreen() {
  const { user, updateUser, refreshUser } = useAuth();
  const [stats, setStats] = useState<any>(null);
  const [hojeSessoes, setHojeSessoes] = useState<any[]>([]);
  const [faturamento, setFaturamento] = useState<number>(0);
  const [psiData, setPsiData] = useState<any>(null);
  const [aiTips, setAiTips] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isOffline, setIsOffline] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [copiedReview, setCopiedReview] = useState(false);
  const [showPricingNotice, setShowPricingNotice] = useState(false);
  const [savingPricingNotice, setSavingPricingNotice] = useState(false);
  const [dismissedLegacyBanner, setDismissedLegacyBanner] = useState(false);
  const [activeMetricTip, setActiveMetricTip] = useState<MetricTipData | null>(null);

  const getLocalPricingAck = async (psiId: number | string) => {
    const key = `yelo_pricing_notice_jan27_ack_${psiId}`;
    try {
      if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
        return localStorage.getItem(key) === 'true';
      }
      return (await SecureStore.getItemAsync(key)) === 'true';
    } catch {
      return false;
    }
  };

  const setLocalPricingAck = async (psiId: number | string) => {
    const key = `yelo_pricing_notice_jan27_ack_${psiId}`;
    try {
      if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
        localStorage.setItem(key, 'true');
        return;
      }
      await SecureStore.setItemAsync(key, 'true');
    } catch {}
  };

  const handlePricingNoticeAction = async (action: 'acknowledged' | 'later') => {
    if (savingPricingNotice) return;
    setSavingPricingNotice(true);
    try {
      let res: any = null;
      let lastErr: any = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          res = await api.post('/api/psychologists/me/pricing-notice-status', { action });
          if (res?.data?.pricing_notice_jan27_status === action) break;
        } catch (e) {
          lastErr = e;
        }
      }

      if (!res?.data || res.data.pricing_notice_jan27_status !== action) {
        throw lastErr || new Error('Falha ao salvar preferência do comunicado');
      }

      if (action === 'acknowledged' && psiData?.id) {
        await setLocalPricingAck(psiData.id);
      }

      setPsiData((prev: any) =>
        prev
          ? {
              ...prev,
              pricing_notice_jan27_status: action,
              pricing_notice_jan27_snooze_until:
                res.data.pricing_notice_jan27_snooze_until ||
                (action === 'later' ? new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString() : null),
            }
          : prev
      );
      setShowPricingNotice(false);
      setToastMessage(
        action === 'acknowledged'
          ? 'Ok! Esse comunicado não aparecerá novamente.'
          : 'Tudo bem! Vamos te lembrar novamente mais tarde.'
      );
    } catch (err) {
      if (action === 'later') {
        setShowPricingNotice(false);
      } else {
        setToastMessage('Não foi possível confirmar no servidor. Tente novamente.');
      }
    } finally {
      setSavingPricingNotice(false);
    }
  };

  const fetchData = useCallback(async () => {
    try {
      const [statsRes, apptsRes, finRes, meRes, aiRes] = await Promise.all([
        api.get('/api/psychologists/me/stats?period=all_time').catch(() => ({ data: null })),
        api.get('/api/appointments').catch(() => ({ data: [] })),
        api.get('/api/financials/dashboard?period=current').catch(() => ({ data: { appointments: [] } })),
        api.get('/api/psychologists/me').catch(() => ({ data: null })),
        api.post('/api/psychologists/me/ai-insights', {}).catch(() => ({ data: null })),
      ]);

        if (meRes.data) {
          setPsiData(meRes.data);
          if (meRes.data.fotoUrl && meRes.data.fotoUrl !== user?.fotoUrl) {
            updateUser({ fotoUrl: meRes.data.fotoUrl, nome: meRes.data.nome });
          }
          const windowStart = new Date('2026-12-01T00:00:00-03:00').getTime();
          const windowEnd = new Date('2026-12-31T23:59:59.999-03:00').getTime();
          const nowMs = meRes.data.serverNow ? new Date(meRes.data.serverNow).getTime() : Date.now();
          const noticeStatus = meRes.data.pricing_notice_jan27_status;
          const snoozeMs = meRes.data.pricing_notice_jan27_snooze_until
            ? new Date(meRes.data.pricing_notice_jan27_snooze_until).getTime()
            : 0;
          const localAck = meRes.data.id ? await getLocalPricingAck(meRes.data.id) : false;

          if (noticeStatus === 'acknowledged' && meRes.data.id && !localAck) {
            setLocalPricingAck(meRes.data.id);
          } else if (localAck && noticeStatus !== 'acknowledged') {
            api.post('/api/psychologists/me/pricing-notice-status', { action: 'acknowledged' }).catch(() => {});
          }

          const isExemptMe =
            meRes.data.is_exempt === true ||
            String(meRes.data.is_exempt).toLowerCase() === 'true' ||
            meRes.data.is_exempt === 1;
          const hasSubMe = Boolean(meRes.data.subscriptionId || meRes.data.stripeSubscriptionId);
          const isPaidSubscriberMe =
            isExemptMe ||
            (meRes.data.status === 'active' &&
              hasSubMe &&
              String(meRes.data.plano || '').trim() !== 'Comunidade');
          if (
            isPaidSubscriberMe &&
            nowMs >= windowStart &&
            nowMs <= windowEnd &&
            noticeStatus !== 'acknowledged' &&
            !localAck &&
            !(noticeStatus === 'later' && snoozeMs > nowMs)
          ) {
            setShowPricingNotice(true);
          }
        } else {
          setIsOffline(true);
          return;
        }

        if (statsRes.data) {
          setStats(statsRes.data);
        }

        if (aiRes?.data) {
          setAiTips(aiRes.data);
        }

        // Sessões de hoje
        const localTzDate = new Date(new Date().getTime() - new Date().getTimezoneOffset() * 60000).toISOString().split('T')[0];
        const todayList = (apptsRes.data || []).filter((a: any) =>
          a.start && a.start.startsWith(localTzDate) &&
          (a.status === 'confirmed' || a.status === 'done')
        );
        setHojeSessoes(todayList);

        // Faturamento do mês
        const income = (finRes.data?.appointments || [])
          .filter((e: any) => e.status === 'done')
          .reduce((acc: number, curr: any) => acc + (curr.value || 0), 0);
        setFaturamento(income);

      } catch (err: any) {
        setIsOffline(true);
      } finally {
        setIsLoading(false);
      }
    }, [user?.fotoUrl, updateUser]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  if (isLoading) {
    return (
      <View className="flex-1 bg-[#f9fafb] items-center justify-center">
        <ActivityIndicator size="large" color="#1B4332" />
        <Text className="font-sans text-[#555] mt-4">Carregando...</Text>
      </View>
    );
  }

  if (isOffline || !psiData) {
    return (
      <View className="flex-1 bg-[#f9fafb] items-center justify-center px-8">
        <Feather name="wifi-off" size={64} color="#9ca3af" />
        <Text className="font-title text-[28px] text-center mt-6 mb-3 text-[#333]">Sem conexão</Text>
        <Text className="font-sans text-[16px] text-center text-[#666] leading-relaxed">
          Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.
        </Text>
      </View>
    );
  }

  // --- LÓGICA DE BLOQUEIO (espelhando verificarBloqueioGeral da web) ---
  // A web só bloqueia quando status === 'inactive' E o usuário não é isento (is_exempt)
  const isExempt = psiData.is_exempt === true || String(psiData.is_exempt).toLowerCase() === 'true' || psiData.is_exempt === 1;
  const estaInativo = psiData.status === 'inactive' && !isExempt;
  const isRestrictedComunidade = Boolean(
    stats?.isComunidadeRestricted ||
      (isMobileNewPricingActive(psiData) && !isExempt && String(psiData?.plano || '').trim() === 'Comunidade')
  );
  const isTrialEligible =
    typeof stats?.trialEligible === 'boolean' ? stats.trialEligible : isMobileTrialEligible(psiData);

  // --- DADOS REAIS DA API (sem nenhum fallback inventado) ---
  const primeiroNome = psiData.nome ? psiData.nome.split(' ')[0] : '';
  const fotoUrl = psiData.fotoUrl || null;

  // Stats gerais (all_time) — iguais à web (psi_visao_geral.js)
  const whatsappClicks = isRestrictedComunidade ? 0 : (stats?.whatsappClicks ?? 0);
  const profileViews = isRestrictedComunidade ? 0 : (stats?.profileViews ?? 0);
  const matchImpressions = isRestrictedComunidade ? 0 : (stats?.matchImpressions ?? 0);
  const contatosConvertidos = isRestrictedComunidade ? 0 : (stats?.contatosConvertidos ?? 0);
  const betterThan = isRestrictedComunidade
    ? null
    : (stats?.betterThanPercentage !== undefined ? Math.min(stats.betterThanPercentage, 99) : null);

  // KPIs do card Pacientes (Últimos 30 dias reais, alinhado com psi_visao_geral.js)
  const stats30d = stats?.last30DaysStats || null;
  const contatosTotal = isRestrictedComunidade ? null : (stats30d?.whatsappClicks ?? 0);
  const matchImpressions30d = isRestrictedComunidade ? null : (stats30d?.matchImpressions ?? 0);
  const viewsMatch = isRestrictedComunidade ? null : (stats30d?.profileViewsMatch ?? 0);
  const viewsDirect = isRestrictedComunidade ? null : (stats30d?.profileViewsDirect ?? 0);
  const matchToViewRate = stats30d?.funnelRates?.matchToProfileViewRate ?? 0;
  const directToWppRate = stats30d?.funnelRates?.directViewToWhatsappRate ?? 0;

  // Dados reais do card Oportunidades na Yelo (sem ruído artificial)
  const peerOpp = stats?.peerOpportunityStats || null;
  const hasPeerOppNumbers =
    peerOpp?.rawMatches30d !== undefined || peerOpp?.rawClicks30d !== undefined;
  const displayMatches = hasPeerOppNumbers
    ? Number(peerOpp?.rawMatches30d || 0)
    : Number(psiData?.globalStats?.matches30d || 0);
  const displayClicks = hasPeerOppNumbers
    ? Number(peerOpp?.rawClicks30d || 0)
    : Number(psiData?.globalStats?.clicks30d || 0);
  const opportunityCohortLabel =
    peerOpp?.scope === 'similar_profiles' ? 'perfis como o seu' : 'perfis ativos na Yelo';

  // Comunidade (alinhado com psi_visao_geral.js: forumActivityCount já inclui posts + comentários)
  const artigos = stats?.blogPostCount ?? null;
  const interacoesForum = stats ? ((stats.forumActivityCount ?? 0) + (stats.answerCount ?? 0)) : null;

  // Gestão resumida
  const sessoeHoje = hojeSessoes.length;
  const fatMes = faturamento;

  // Lembrete de interação (igual à web)
  const totalInteractions = (stats?.blogPostCount || 0) + (stats?.forumActivityCount || 0) + (stats?.answerCount || 0);
  const lastInteractionDates = [
    stats?.lastInteractions?.blog ? new Date(stats.lastInteractions.blog) : null,
    stats?.lastInteractions?.forum ? new Date(stats.lastInteractions.forum) : null,
    stats?.lastInteractions?.comment ? new Date(stats.lastInteractions.comment) : null,
    stats?.lastInteractions?.answer ? new Date(stats.lastInteractions.answer) : null,
    stats?.lastInteractions?.vote ? new Date(stats.lastInteractions.vote) : null,
  ].filter((d): d is Date => d !== null && !isNaN(d.getTime()));
  const lastInteraction = lastInteractionDates.length > 0 ? new Date(Math.max(...lastInteractionDates.map(d => d.getTime()))) : null;
  const diffDays = lastInteraction ? Math.max(0, Math.floor((Date.now() - lastInteraction.getTime()) / (1000 * 60 * 60 * 24))) : null;
  const showReminder = totalInteractions === 0 || (diffDays !== null && diffDays >= 7);
  const reminderContext = totalInteractions === 0 ? 'ainda não interagiu' : `não interage há ${diffDays} dias`;

  // Checklist (Fase 1/2/3 — espelho idêntico de psi_visao_geral.js)
  const hasPhoto = !!(psiData.fotoUrl && !psiData.fotoUrl.includes('placehold.co'));
  const hasBio = !!(psiData.bio && psiData.bio.length > 150);
  const hasCpf = !!(psiData.cpf && psiData.cpf.replace(/\D/g, '').length >= 11);
  const hasSpecialties = !!(psiData.temas_atuacao && psiData.temas_atuacao.length > 0);
  const hasForumActivity = ((stats?.forumActivityCount || 0) + (stats?.answerCount || 0)) > 0;
  const hasArticle = (stats?.blogPostCount || 0) > 0;

  const phase1Steps = [
    { title: hasPhoto ? 'Foto profissional adicionada' : 'Adicionar uma foto profissional', impact: 'Obrigatório', completed: hasPhoto, url: 'psi_meu_perfil.html' },
    { title: hasBio ? 'Biografia otimizada' : 'Escrever biografia (mín. 150 caracteres)', impact: 'Obrigatório', completed: hasBio, url: 'psi_meu_perfil.html' },
    { title: hasCpf ? 'Documento validado' : 'Preencher CPF/CNPJ', impact: 'Obrigatório', completed: hasCpf, url: 'psi_meu_perfil.html' },
    { title: hasSpecialties ? 'Especialidades definidas' : 'Definir temas de atuação', impact: 'Obrigatório', completed: hasSpecialties, url: 'psi_meu_perfil.html' }
  ];

  const phase2Steps = [
    { title: hasForumActivity ? 'Primeira participação no fórum' : 'Responder a uma dúvida na comunidade', impact: 'Maior Visibilidade', completed: hasForumActivity, url: 'psi_forum.html' },
    { title: hasArticle ? 'Primeiro post publicado' : 'Publicar seu primeiro post', impact: 'Autoridade', completed: hasArticle, url: 'psi_blog.html' }
  ];

  const isPhase1Completed = phase1Steps.every(s => s.completed);
  const isPhase2Completed = phase2Steps.every(s => s.completed);

  let stepsToRender: any[] = [];
  let headerTitle = '';
  let isAdvancedPhase = false;

  if (!isPhase1Completed) {
    headerTitle = '🎯 Fase 1: Primeiros passos para os matches';
    stepsToRender = [...phase1Steps].sort((a, b) => (a.completed === b.completed ? 0 : a.completed ? 1 : -1));
  } else if (!isPhase2Completed) {
    headerTitle = '🚀 Fase 2: Próximos passos para crescer';
    stepsToRender = [...phase2Steps].sort((a, b) => (a.completed === b.completed ? 0 : a.completed ? 1 : -1));
  } else {
    isAdvancedPhase = true;
    headerTitle = '🔄 Fase 3: Manutenção de Autoridade';
    const BLOG_MAINTENANCE_WINDOW_DAYS = 30;
    const FORUM_MAINTENANCE_WINDOW_DAYS = 7;

    const getValidDate = (value?: string | null): Date | null => {
      if (!value) return null;
      const d = new Date(value);
      return isNaN(d.getTime()) ? null : d;
    };
    const calcDaysAgo = (dateObj: Date | null): number | null =>
      dateObj ? Math.max(0, Math.floor((Date.now() - dateObj.getTime()) / (1000 * 60 * 60 * 24))) : null;

    const lastBlogDate = getValidDate(stats?.lastInteractions?.blog);
    const interacoesForum = [
      getValidDate(stats?.lastInteractions?.forum),
      getValidDate(stats?.lastInteractions?.comment),
      getValidDate(stats?.lastInteractions?.answer),
      getValidDate(stats?.lastInteractions?.vote),
    ].filter((d): d is Date => d !== null);

    const lastForumDate = interacoesForum.length > 0 ? new Date(Math.max(...interacoesForum.map(d => d.getTime()))) : null;

    let diasSemArtigo = calcDaysAgo(lastBlogDate);
    if (!Number.isFinite(diasSemArtigo) && typeof stats?.diasDesdeUltimoArtigo === 'number' && Number.isFinite(stats.diasDesdeUltimoArtigo)) {
      diasSemArtigo = stats.diasDesdeUltimoArtigo;
    }

    let diasSemForum = calcDaysAgo(lastForumDate);
    if (!Number.isFinite(diasSemForum) && typeof stats?.diasDesdeUltimaInteracao === 'number' && Number.isFinite(stats.diasDesdeUltimaInteracao)) {
      diasSemForum = stats.diasDesdeUltimaInteracao;
    }

    const hasRecentArticle = diasSemArtigo !== null && Number.isFinite(diasSemArtigo) && diasSemArtigo <= BLOG_MAINTENANCE_WINDOW_DAYS;
    const hasRecentForum = diasSemForum !== null && Number.isFinite(diasSemForum) && diasSemForum <= FORUM_MAINTENANCE_WINDOW_DAYS;

    const aiMarketingTip = aiTips?.marketingTip;
    const aiContentIdea = aiTips?.contentIdea;

    // 1. INTEGRAÇÃO DA IA COM TAREFAS RECORRENTES (Blog/Fórum)
    const isForumIdea = aiContentIdea && aiContentIdea.url && aiContentIdea.url.includes('forum');
    const forumPendingTitle = isForumIdea ? aiContentIdea.title : 'Já deu uma passada no fórum essa semana?';
    stepsToRender.push({
      title: hasRecentForum ? 'Você marcou presença no fórum essa semana!' : forumPendingTitle,
      impact: hasRecentForum ? 'Em dia!' : 'Comunidade',
      completed: hasRecentForum,
      url: 'psi_forum.html',
      isRecurring: true
    });

    const isBlogIdea = aiContentIdea && aiContentIdea.url && aiContentIdea.url.includes('blog');
    const blogPendingTitle = isBlogIdea ? aiContentIdea.title : 'Alguma ideia em mente? Que tal fazer um post no blog';
    stepsToRender.push({
      title: hasRecentArticle ? 'Seu último post no blog está em dia!' : blogPendingTitle,
      impact: hasRecentArticle ? 'Em dia!' : 'Autoridade',
      completed: hasRecentArticle,
      url: 'psi_blog.html',
      isRecurring: true
    });

    // 2. DICAS DE MARKETING / CONVERSÃO (Sempre exibidas como Lâmpada 💡)
    const reviewCount = (typeof psiData?.reviewCount === 'number')
      ? psiData.reviewCount
      : ((typeof stats?.reviewCount === 'number') ? stats.reviewCount : 0);
    const psiSlug = psiData?.slug || psiData?.customSlug || psiData?.id || '';
    const reviewShareUrl = psiSlug ? `https://www.yelopsi.com.br/${psiSlug}/?review=true` : `https://www.yelopsi.com.br/?review=true`;

    const impressions = stats?.matchImpressions || 0;
    const views = stats?.profileViews || 0;
    const clicks = stats?.whatsappClicks || 0;
    const viewToClickRate = views > 0 ? (clicks / views) : 0;
    const myPrice = Number(psiData?.valor_sessao_numero || psiData?.preco_consulta || 0);

    if (reviewCount === 0) {
      stepsToRender.push({
        title: 'Você ainda não tem avaliações! Peça para pacientes antigos deixarem um depoimento no seu perfil público.',
        impact: 'Prova Social',
        completed: false,
        url: '#',
        shareUrl: reviewShareUrl,
        isTip: true,
        isReviewRequest: true
      });
    } else if (reviewCount < 5) {
      stepsToRender.push({
        title: `Você já tem ${reviewCount} ${reviewCount === 1 ? 'avaliação' : 'avaliações'}! Peça para mais pacientes deixarem um depoimento no seu perfil público.`,
        impact: 'Prova Social',
        completed: false,
        url: '#',
        shareUrl: reviewShareUrl,
        isTip: true,
        isReviewRequest: true
      });
    } else if (aiMarketingTip) {
      stepsToRender.push({
        title: aiMarketingTip.title?.startsWith('✨') ? aiMarketingTip.title : `✨ ${aiMarketingTip.title}`,
        impact: aiMarketingTip.impact || 'Dica IA',
        completed: false,
        url: aiMarketingTip.url || 'psi_meu_perfil.html',
        isTip: true,
        isMarketingAI: true
      });
    } else if (!isRestrictedComunidade) {
      if (impressions >= 10 && (views / impressions) < 0.15) {
        stepsToRender.push({ title: 'Ajustar o início do seu texto de bio para melhorar a taxa de clique no seu perfil', impact: 'Maior Conversão', completed: false, url: 'psi_meu_perfil.html', isTip: true });
      } else if (views >= 10 && viewToClickRate >= 0.25 && myPrice > 0 && myPrice < 130) {
        stepsToRender.push({ title: 'Sua conversão está excelente! Considere reajustar o valor da sessão para valorizar sua hora clínica', impact: 'Mais Faturamento', completed: false, url: 'psi_meu_perfil.html', isTip: true });
      } else if (views >= 10 && viewToClickRate < 0.10 && myPrice > 160) {
        stepsToRender.push({ title: 'Muitas visitas, mas poucos contatos. Considere reduzir o valor da sessão temporariamente para atrair pacientes', impact: 'Mais Contatos', completed: false, url: 'psi_meu_perfil.html', isTip: true });
      } else if (views >= 5 && viewToClickRate < 0.15) {
        stepsToRender.push({ title: 'Ajustar sua página pública e foto para passar mais confiança e receber mais chamadas', impact: 'Mais Contatos', completed: false, url: 'psi_meu_perfil.html', isTip: true });
      }
    }

    stepsToRender.push({ title: 'Gestão financeira e agenda revisadas', impact: 'Organização', completed: true, url: 'psi_financeiro.html', isRecurring: true });

    stepsToRender.sort((a, b) => {
      if (a.isTip !== b.isTip) return a.isTip ? 1 : -1;
      return a.completed === b.completed ? 0 : a.completed ? 1 : -1;
    });
  }

  const validTasks = stepsToRender.filter(s => !s.isTip && s.title !== 'Gestão financeira e agenda revisadas');
  const totalTasks = validTasks.length;
  const completedForProgress = validTasks.filter(s => s.completed).length;
  const progressPercent = totalTasks > 0 ? (completedForProgress / totalTasks) * 100 : 100;

  const handleStepPress = async (step: any) => {
    if (step.isReviewRequest) {
      const psiSlug = psiData?.slug || psiData?.customSlug || psiData?.id || '';
      const publicLink = step.shareUrl || (psiSlug ? `https://www.yelopsi.com.br/${psiSlug}/?review=true` : `https://www.yelopsi.com.br/?review=true`);
      try {
        await Clipboard.setStringAsync(publicLink);
        setCopiedReview(true);
        setToastMessage('Link de avaliação copiado para a área de transferência!');
        setTimeout(() => setCopiedReview(false), 3000);
        await Share.share({
          title: 'Avalie meu atendimento',
          message: `Avalie meu atendimento na Yelo: ${publicLink}`,
          url: publicLink,
        });
      } catch (e) {
        // Ignora cancelamento da folha de compartilhamento
      }
      return;
    }

    const rawUrl = String(step.url || '').trim().split('?')[0].replace(/\/+$/, '').toLowerCase();
    const cleanUrl = rawUrl.replace(/^\/psi\//, '');

    if (cleanUrl === 'psi_forum.html' || cleanUrl === 'forum') {
      router.navigate('/forum');
    } else if (cleanUrl === 'psi_blog.html' || cleanUrl === 'blog') {
      router.navigate('/blog');
    } else if (cleanUrl === 'psi_meu_perfil.html' || cleanUrl === 'meu-perfil' || cleanUrl === 'meu_perfil') {
      router.navigate('/meu_perfil');
    } else if (cleanUrl === 'psi_financeiro.html' || cleanUrl === 'financeiro') {
      router.navigate('/financeiro');
    } else if (cleanUrl === 'psi_assinatura.html' || cleanUrl === 'assinatura') {
      router.navigate('/assinatura');
    } else if (cleanUrl === 'psi_comunidade.html' || cleanUrl === 'comunidade') {
      router.navigate('/comunidade');
    } else if (cleanUrl === 'psi_analytics.html' || cleanUrl === 'analytics') {
      router.navigate('/analytics');
    } else if (cleanUrl === 'psi_pacientes.html' || cleanUrl === 'pacientes') {
      router.navigate('/pacientes');
    } else if (cleanUrl === 'psi_jornada.html' || cleanUrl === 'jornada') {
      router.navigate('/jornada');
    } else if (cleanUrl === 'psi_avisos.html' || cleanUrl === 'avisos') {
      router.navigate('/avisos');
    }
  };

  return (
    <View className="flex-1 bg-[#f9fafb]">
      <StatusBar style="dark" />

      <YeloScrollView
        className="flex-1 px-5 pt-6"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 130 }}
        onRefreshAction={async () => {
          await Promise.all([fetchData(), refreshUser()]);
        }}
      >
        {/* HERO CARD — "Seu impacto na Yelo" (espelho exato da web) */}
        <LinearGradient
          colors={['#1B4332', '#2A5A40']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{
            borderRadius: 24,
            padding: 22,
            marginBottom: 24,
            shadowColor: '#1B4332',
            shadowOpacity: 0.12,
            shadowRadius: 35,
            shadowOffset: { width: 0, height: 12 },
            elevation: 5,
          }}
        >
          {/* Header: Nome + Botão */}
          <View className="flex-row justify-between items-start mb-6">
            <View className="flex-1 pr-3">
              <Text className="font-title text-white text-[28px] mb-1">
                Olá, {primeiroNome || 'Psicólogo'}!
              </Text>
              <Text className="font-sans text-white/85 text-[15px]">
                {isRestrictedComunidade
                  ? isTrialEligible
                    ? 'Plano Comunidade (Grátis) - perfil oculto'
                    : 'Teste encerrado - perfil oculto no Comunidade'
                  : whatsappClicks === 0 && profileViews === 0
                    ? 'Fase de construção 🌱'
                    : 'Seu histórico na Yelo:'}
              </Text>
            </View>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => router.navigate('/meu_perfil')}
              className="bg-[#FFEE8C] px-4 py-2.5 rounded-full self-start shadow-sm"
            >
              <Text className="font-sans font-bold text-[#1B4332] text-[13px]">
                Melhorar meu perfil
              </Text>
            </TouchableOpacity>
          </View>

          {isRestrictedComunidade ? (
            <>
              <View className="flex-row flex-wrap mb-2">
                <View style={{ width: '50%' }} className="pr-2 mb-3">
                  <Text className="font-sans font-bold text-white/95 text-[16px] leading-tight mb-1">
                    🔒 Oculto
                  </Text>
                  <Text className="font-sans text-white/85 text-[11px] uppercase tracking-wider font-medium">
                    Visibilidade nas buscas
                  </Text>
                </View>
                <View style={{ width: '50%' }} className="pl-2 mb-3">
                  <Text className="font-sans font-bold text-[#FFEE8C] text-[16px] leading-tight mb-1">
                    0 cliques
                  </Text>
                  <Text className="font-sans text-white/85 text-[11px] uppercase tracking-wider font-medium">
                    Cliques no WhatsApp
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => router.navigate('/assinatura')}
                className="bg-white/15 self-start px-3.5 py-1.5 rounded-full mt-1"
              >
                <Text className="font-sans text-[#FFEE8C] text-[12px] font-semibold">
                  {isTrialEligible
                    ? '🔒 Plano Comunidade ativo - Ver detalhes do plano →'
                    : '🔒 Perfil oculto nas buscas - Ver status do plano →'}
                </Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              {/* Grid de Métricas: 2 colunas com flex-wrap (espelho exato da web) */}
              <View className="flex-row flex-wrap mb-2">
                {/* Aparições no Match */}
                {matchImpressions > 0 && (
                  <View style={{ width: '50%' }} className="pr-2 mb-4">
                    <Text className="font-title text-[#FFEE8C] text-[36px] leading-tight mb-1">
                      +{matchImpressions}
                    </Text>
                    <Text className="font-sans text-white/90 text-[11px] uppercase tracking-wider font-medium">
                      Aparições no Match
                    </Text>
                  </View>
                )}

                {/* Visualizações de Perfil */}
                <View style={{ width: '50%' }} className="pl-2 mb-4">
                  <Text className="font-title text-[#FFEE8C] text-[36px] leading-tight mb-1">
                    +{profileViews}
                  </Text>
                  <Text className="font-sans text-white/90 text-[11px] uppercase tracking-wider font-medium">
                    Visualizações de Perfil
                  </Text>
                </View>

                {/* Contatos Recebidos */}
                <View style={{ width: '50%' }} className="pr-2 mb-3">
                  <Text className="font-title text-[#FFEE8C] text-[36px] leading-tight mb-1">
                    +{whatsappClicks}
                  </Text>
                  <Text className="font-sans text-white/90 text-[11px] uppercase tracking-wider font-medium">
                    Contatos Recebidos
                  </Text>
                </View>

                {/* Contatos Convertidos (se houver) */}
                {contatosConvertidos > 0 && (
                  <View style={{ width: '50%' }} className="pl-2 mb-3">
                    <Text className="font-title text-[#FFEE8C] text-[36px] leading-tight mb-1">
                      +{contatosConvertidos}
                    </Text>
                    <Text className="font-sans text-white/90 text-[11px] uppercase tracking-wider font-medium">
                      Contatos Convertidos
                    </Text>
                  </View>
                )}
              </View>

              {/* Benchmark — espelho da web */}
              {betterThan !== null && (
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={() =>
                    setActiveMetricTip({
                      title: 'Como calculamos esse comparativo?',
                      body: 'Comparamos a sua Força do Perfil com a de todos os outros psicólogos ativos na Yelo. Ela considera 5 pontos: perfil completo, avaliações (Yelo e Google), engajamento na Comunidade, artigos no blog e recursos de atração (vídeo de apresentação, agenda pública, redes sociais e 1ª sessão grátis).',
                      footer: 'Veja o detalhamento nota a nota em Analytics → Força do seu Perfil.',
                      actionLabel: 'Ver em Analytics',
                      onAction: () => router.navigate('/analytics'),
                    })
                  }
                  className="bg-white/15 self-start px-3.5 py-1.5 rounded-full mt-1 flex-row items-center"
                >
                  <Text className="font-sans text-[#d1fae5] text-[12px] font-semibold flex-shrink">
                    🔥 Seu perfil tem um histórico melhor que <Text className="font-bold">{betterThan}%</Text> dos psicólogos
                  </Text>
                  <YeloMetricTipButton
                    variant="hero"
                    accessibilityLabel="Como calculamos esse comparativo?"
                    onPress={() =>
                      setActiveMetricTip({
                        title: 'Como calculamos esse comparativo?',
                        body: 'Comparamos a sua Força do Perfil com a de todos os outros psicólogos ativos na Yelo. Ela considera 5 pontos: perfil completo, avaliações (Yelo e Google), engajamento na Comunidade, artigos no blog e recursos de atração (vídeo de apresentação, agenda pública, redes sociais e 1ª sessão grátis).',
                        footer: 'Veja o detalhamento nota a nota em Analytics → Força do seu Perfil.',
                        actionLabel: 'Ver em Analytics',
                        onAction: () => router.navigate('/analytics'),
                      })
                    }
                  />
                </TouchableOpacity>
              )}
            </>
          )}
        </LinearGradient>

        {/* BANNER INFORMATIVO COMUNIDADE / LEGADO (LIBERADO EM 01/01/2027) */}
        {isRestrictedComunidade && (
          <View
            style={{
              backgroundColor: '#FFF4E5',
              borderWidth: 1,
              borderColor: '#FFB020',
              borderRadius: 18,
              padding: 15,
              marginBottom: 18,
            }}
          >
            <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 13.5, color: '#9A3412', marginBottom: 4 }}>
              {isTrialEligible
                ? '👁️ Plano Comunidade (Grátis) - perfil oculto nas buscas'
                : '🔒 Período de teste encerrado - Seu perfil não recebe cliques'}
            </Text>
            <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 12.5, color: '#78350F', lineHeight: 18, marginBottom: 10 }}>
              {isTrialEligible
                ? 'Suas ferramentas internas seguem gratuitas, mas seu perfil não aparece nas buscas de pacientes. Os recursos de exibição ficam disponíveis automaticamente quando a conta está no Plano Essencial.'
                : 'Seu acesso atual está no Plano Comunidade (Gratuito). Suas ferramentas internas continuam livres, enquanto a exibição pública nas buscas fica pausada.'}
            </Text>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => router.navigate('/assinatura')}
              style={{ backgroundColor: '#1B4332', alignSelf: 'flex-start', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 }}
            >
              <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 12, color: '#ffffff' }}>
                Ver status do plano →
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {isMobileNewPricingActive(psiData) && psiData.isLegacySubscriber && !dismissedLegacyBanner && (
          <View
            style={{
              backgroundColor: '#f0fdf4',
              borderWidth: 1,
              borderColor: '#bbf7d0',
              borderLeftWidth: 5,
              borderLeftColor: '#1B4332',
              borderRadius: 18,
              padding: 15,
              marginBottom: 18,
            }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
              <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 13.5, color: '#1B4332', flex: 1 }}>
                Atualização nos planos Yelo: sua assinatura permanece igual
              </Text>
              <TouchableOpacity onPress={() => setDismissedLegacyBanner(true)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Feather name="x" size={16} color="#64748b" />
              </TouchableOpacity>
            </View>
            <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 12.5, color: '#334155', lineHeight: 18, marginTop: 4, marginBottom: 10 }}>
              Lançamos novos planos apenas para novos cadastros. Seu valor e condições atuais continuam garantidos enquanto a assinatura permanecer ativa.
            </Text>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => router.navigate('/assinatura')}
              style={{ backgroundColor: '#1B4332', alignSelf: 'flex-start', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 }}
            >
              <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 12, color: '#ffffff' }}>
                Ver assinatura
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* LEMBRETE DE INTERAÇÃO — id="interaction-reminder-card" da web */}
        {showReminder && (
          <View className="bg-[#fffbeb] border-l-4 border-[#f59e0b] rounded-[16px] p-5 mb-6">
            <View className="flex-row items-center mb-2">
              <Text className="text-[18px] mr-2">🌱</Text>
              <Text className="font-sans font-bold text-[#b45309] text-[15px]">Fortaleça nossa comunidade!</Text>
            </View>
            <Text className="font-sans text-[#92400e] text-[13px] leading-[20px] mb-4">
              A Yelo é feita de trocas, mas notamos que você{' '}
              <Text className="font-bold">{reminderContext}</Text> por aqui. Compartilhe um insight no fórum ou escreva um artigo para ganhar XP e aumentar sua visibilidade.
            </Text>
            <View className="flex-row gap-3">
              <TouchableOpacity
                onPress={() => router.push('/(tabs)/forum')}
                className="bg-[#fef3c7] border border-[#f59e0b] px-4 py-2 rounded-full"
              >
                <Text className="font-sans font-bold text-[#b45309] text-[12px]">Ir para o Fórum</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => router.push('/(tabs)/blog')}
                className="border border-[#fca5a5] px-4 py-2 rounded-full"
              >
                <Text className="font-sans font-bold text-[#b91c1c] text-[12px]">Escrever Artigo</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* BLOCO 1: CHECKLIST — "Fase 1 / Fase 2 / Fase 3" (espelho exato da web mobile) */}
        <View className="bg-white rounded-[24px] p-[22px] border border-[#e5e7eb] mb-6 shadow-[0_4px_20px_rgba(0,0,0,0.03)]">
          <View className="flex-row justify-between items-center mb-6 gap-3">
            <Text className="font-title text-[#1B4332] text-[19px] flex-1 leading-snug">
              {headerTitle}
            </Text>
            <View className="bg-[#f0fdf4] px-[14px] py-[6px] rounded-[20px] border border-[#bbf7d0] self-center">
              <Text className="font-sans font-bold text-[#1B4332] text-[12px]">
                {completedForProgress}/{totalTasks} {isAdvancedPhase ? 'em dia' : 'concluídos'}
              </Text>
            </View>
          </View>

          <View className="h-[8px] bg-[#f1f3f5] rounded-[4px] overflow-hidden mb-6">
            <View
              className="h-full bg-[#1B4332] rounded-[4px]"
              style={{ width: `${progressPercent}%` }}
            />
          </View>

          <View className="gap-3">
            {stepsToRender.map((step, i) => {
              const isCompleted = step.completed;
              const isTip = !!step.isTip;
              const isReview = !!step.isReviewRequest;
              const showCopied = isReview && copiedReview;

              return (
                <TouchableOpacity
                  key={`${step.title}-${i}`}
                  activeOpacity={0.7}
                  onPress={() => handleStepPress(step)}
                  className={`flex-row items-center px-[14px] py-[12px] rounded-[16px] ${
                    isCompleted
                      ? 'bg-transparent border border-transparent opacity-60'
                      : 'bg-[#f8f9fa] border border-[#f1f3f5]'
                  }`}
                >
                  {isTip ? (
                    <View className="w-[18px] h-[18px] items-center justify-center mr-3">
                      <Text className="text-[17px] leading-none">💡</Text>
                    </View>
                  ) : (
                    <View
                      className={`w-[18px] h-[18px] rounded-full border-2 items-center justify-center mr-3 ${
                        isCompleted
                          ? 'bg-[#1B4332] border-[#1B4332]'
                          : 'border-[#adb5bd] bg-white'
                      }`}
                    >
                      {isCompleted && (
                        <Text className="text-white text-[10px] font-bold leading-none">✓</Text>
                      )}
                    </View>
                  )}

                  <View className="flex-1">
                    <Text
                      className={`font-sans font-semibold text-[14px] leading-snug mb-1 ${
                        showCopied
                          ? 'text-[#10b981]'
                          : isCompleted
                          ? isAdvancedPhase
                            ? 'text-[#888]'
                            : 'text-[#888] line-through'
                          : 'text-[#333]'
                      }`}
                    >
                      {showCopied
                        ? '✅ Link copiado com sucesso! Envie aos pacientes.'
                        : step.title}
                    </Text>

                    {!isCompleted || isTip ? (
                      <View className="self-start bg-[#d1fae5] px-2 py-0.5 rounded-[6px]">
                        <Text className="font-sans font-bold text-[#059669] text-[11px]">
                          {step.impact}
                        </Text>
                      </View>
                    ) : isAdvancedPhase ? (
                      <Text className="font-sans text-[12px] text-[#888]">
                        {step.impact}
                      </Text>
                    ) : null}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* BLOCO 2: PACIENTES — espelho de psi_visao_geral.html / psi_visao_geral.js */}
        <View className="bg-white rounded-[24px] p-[22px] border border-[#e5e7eb] mb-6">
          <View className="flex-row items-center justify-between mb-5">
            <Text className="font-title text-[#1B4332] text-[20px]">💬 Pacientes</Text>
            <Text className="font-sans text-[#666] text-[12px]">Últimos 30 dias</Text>
          </View>
          {isRestrictedComunidade ? (
            <View className="mb-5">
              <ComunidadeLockedCard
                compact
                trialEligible={isTrialEligible}
                peerStats={stats?.peerOpportunityStats}
                globalStats={psiData?.globalStats}
              />
            </View>
          ) : (
            <View className="mb-5">
              <View className="flex-row flex-wrap gap-3 mb-4">
                <View className="bg-[#f8f9fa] rounded-[14px] p-4 flex-1" style={{ minWidth: '44%' }}>
                  <Text className="font-title text-[#1B4332] text-[30px] leading-tight">
                    {contatosTotal !== null ? contatosTotal : 0}
                  </Text>
                  <View className="flex-row items-center mt-1">
                    <Text className="font-sans text-[#555] text-[11px] flex-shrink">Cliques no WhatsApp</Text>
                    <YeloMetricTipButton
                      accessibilityLabel="Como funciona Cliques no WhatsApp?"
                      onPress={() =>
                        setActiveMetricTip({
                          title: 'Cliques no WhatsApp',
                          body: 'Total de pacientes que clicaram para falar com você no WhatsApp nos últimos 30 dias.',
                        })
                      }
                    />
                  </View>
                </View>

                <View className="bg-[#f8f9fa] rounded-[14px] p-4 flex-1" style={{ minWidth: '44%' }}>
                  <Text className="font-title text-[#1B4332] text-[30px] leading-tight">
                    {matchImpressions30d !== null ? matchImpressions30d : 0}
                  </Text>
                  <View className="flex-row items-center mt-1">
                    <Text className="font-sans text-[#555] text-[11px] flex-shrink">Aparições no match</Text>
                    <YeloMetricTipButton
                      accessibilityLabel="Como funciona Aparições no match?"
                      onPress={() =>
                        setActiveMetricTip({
                          title: 'Aparições no match',
                          body: 'Vezes que seu perfil foi recomendado na tela de resultados após o questionário nos últimos 30 dias.',
                        })
                      }
                    />
                  </View>
                </View>

                <View className="bg-[#f8f9fa] rounded-[14px] p-4 flex-1" style={{ minWidth: '44%' }}>
                  <Text className="font-title text-[#1B4332] text-[30px] leading-tight">
                    {viewsMatch !== null ? viewsMatch : 0}
                  </Text>
                  <View className="flex-row items-center mt-1">
                    <Text className="font-sans text-[#555] text-[11px] flex-shrink">Visualizações pelo Match</Text>
                    <YeloMetricTipButton
                      accessibilityLabel="Como funciona Visualizações pelo Match?"
                      onPress={() =>
                        setActiveMetricTip({
                          title: 'Visualizações pelo Match',
                          body: 'Quantas vezes abriram seu perfil clicando na lista de resultados nos últimos 30 dias.',
                        })
                      }
                    />
                  </View>
                  <Text className="font-sans text-[#16a34a] font-bold text-[12px] mt-1">
                    Conversão: {matchToViewRate}%
                  </Text>
                </View>

                <View className="bg-[#f8f9fa] rounded-[14px] p-4 flex-1" style={{ minWidth: '44%' }}>
                  <Text className="font-title text-[#1B4332] text-[30px] leading-tight">
                    {viewsDirect !== null ? viewsDirect : 0}
                  </Text>
                  <View className="flex-row items-center mt-1">
                    <Text className="font-sans text-[#555] text-[11px] flex-shrink">Visualizações Diretas</Text>
                    <YeloMetricTipButton
                      accessibilityLabel="Como funciona Visualizações Diretas?"
                      onPress={() =>
                        setActiveMetricTip({
                          title: 'Visualizações Diretas',
                          body: 'Quantas vezes abriram seu perfil por outros meios nos últimos 30 dias (Busca Orgânica, Link Direto, Comunidade, Blog).',
                        })
                      }
                    />
                  </View>
                  <Text className="font-sans text-[#16a34a] font-bold text-[12px] mt-1">
                    Conversão p/ WhatsApp: {directToWppRate}%
                  </Text>
                </View>
              </View>

              {/* Card Oportunidades na Yelo */}
              {(displayMatches > 0 || displayClicks > 0) && (
                <View className="bg-[#f0fdf4] border border-[#bbf7d0] rounded-[12px] p-3.5 flex-row items-center gap-3">
                  <Text className="text-[26px]">🔥</Text>
                  <View className="flex-1">
                    <Text className="font-sans font-bold text-[#166534] text-[13px] mb-1">
                      Oportunidades na Yelo
                    </Text>
                    <Text className="font-sans text-[#14532d] text-[12.5px] leading-[18px]">
                      Nos últimos 30 dias, geramos <Text className="font-bold">{displayMatches} matches</Text> e{' '}
                      <Text className="font-bold">{displayClicks} cliques</Text> no WhatsApp para {opportunityCohortLabel}.
                    </Text>
                  </View>
                </View>
              )}
            </View>
          )}
          <TouchableOpacity 
            activeOpacity={0.8}
            onPress={() => router.navigate('/pacientes')}
            className="bg-[#1B4332] py-4 rounded-full items-center"
          >
            <Text className="font-sans font-bold text-white text-[15px]">Gerenciar</Text>
          </TouchableOpacity>
        </View>

        {/* BLOCO 3: AUTORIDADE / COMUNIDADE — id="kpi-artigos", id="kpi-interacoes" */}
        <View className="bg-white rounded-[24px] p-[22px] border border-[#e5e7eb] mb-6">
          <Text className="font-title text-[#1B4332] text-[20px] mb-5">🧠 Presença na comunidade</Text>
          <View className="flex-row gap-3 mb-5">
            <View className="flex-1 bg-[#f8f9fa] rounded-[14px] p-4 flex-row items-center">
              <Text className="text-[22px] mr-3">✍️</Text>
              <View>
                <Text className="font-title text-[#1B4332] text-[22px] leading-tight">
                  {artigos !== null ? artigos : '—'}
                </Text>
                <Text className="font-sans text-[#555] text-[11px]">Posts publicados</Text>
              </View>
            </View>
            <View className="flex-1 bg-[#f8f9fa] rounded-[14px] p-4 flex-row items-center">
              <Text className="text-[22px] mr-3">💬</Text>
              <View>
                <Text className="font-title text-[#1B4332] text-[22px] leading-tight">
                  {interacoesForum !== null ? interacoesForum : '—'}
                </Text>
                <Text className="font-sans text-[#555] text-[11px]">Interações no fórum</Text>
              </View>
            </View>
          </View>
          <View className="flex-row gap-3">
            <TouchableOpacity 
              onPress={() => router.navigate('/blog')}
              className="flex-1 border border-[#e5e7eb] py-3 rounded-full items-center"
            >
              <Text className="font-sans font-bold text-[#333] text-[12px]">Criar post</Text>
            </TouchableOpacity>
            <TouchableOpacity 
              onPress={() => router.navigate('/forum')}
              className="flex-1 border border-[#e5e7eb] py-3 rounded-full items-center"
            >
              <Text className="font-sans font-bold text-[#333] text-[12px]">Participar do fórum</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* BLOCO 4: GESTÃO RESUMIDA — id="agenda-hoje", id="faturamento-mes" */}
        <View className="bg-white rounded-[24px] p-[22px] border border-[#e5e7eb] mb-6">
          <View className="flex-row items-center mb-4">
            <Feather name="layers" size={16} color="#555" />
            <Text className="font-sans font-bold text-[#555] text-[15px] ml-2">Gestão Resumida</Text>
          </View>
          <TouchableOpacity 
            onPress={() => router.navigate('/clinica')}
            className="flex-row items-center py-4 border-b border-[#f0f0f0]"
          >
            <Text className="text-[18px] mr-3">📅</Text>
            <Text className="font-sans font-bold text-[#333] text-[14px] flex-1">Agenda Hoje</Text>
            <Text className="font-sans text-[#555] text-[13px]">{sessoeHoje} atends.</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            onPress={() => router.navigate('/financeiro')}
            className="flex-row items-center pt-4"
          >
            <Text className="text-[18px] mr-3">💰</Text>
            <Text className="font-sans font-bold text-[#333] text-[14px] flex-1">Financeiro</Text>
            <Text className="font-sans text-[#555] text-[13px]">
              R$ {fatMes.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
            </Text>
          </TouchableOpacity>
        </View>

        <View className="h-[20px]" />
      </YeloScrollView>

      {/* Modal Agendado (01 a 31/12/2026): Mudança de Valores em 01/01/2027 */}
      <Modal
        visible={showPricingNotice}
        transparent
        animationType="slide"
        onRequestClose={() => handlePricingNoticeAction('later')}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(0, 0, 0, 0.55)',
            justifyContent: 'flex-end',
          }}
        >
          <View
            style={{
              backgroundColor: '#FFFFFF',
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              paddingHorizontal: 20,
              paddingTop: 12,
              paddingBottom: 28,
              maxHeight: '88%',
            }}
          >
            <View
              style={{
                width: 40,
                height: 4,
                borderRadius: 99,
                backgroundColor: '#D1D5DB',
                alignSelf: 'center',
                marginBottom: 14,
              }}
            />

            <ScrollView showsVerticalScrollIndicator={false}>
              {(() => {
                const planoStr = String(psiData?.plano || '').trim();
                const hasSubId = Boolean(psiData?.stripeSubscriptionId || psiData?.subscriptionId);
                const isActivePaid = psiData?.status === 'active' && Boolean(planoStr) && planoStr.toLowerCase() !== 'comunidade';
                const isExempt = Boolean(psiData?.is_exempt);
                const isSubscriberAccount = Boolean((hasSubId && isActivePaid) || isExempt);

                return isSubscriberAccount ? (
                  <>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                      <View
                        style={{
                          backgroundColor: '#DCFCE7',
                          paddingHorizontal: 10,
                          paddingVertical: 5,
                          borderRadius: 999,
                        }}
                      >
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#166534', letterSpacing: 0.4 }}>
                          COMUNICADO IMPORTANTE
                        </Text>
                      </View>

                      <TouchableOpacity
                        onPress={() => handlePricingNoticeAction('later')}
                        disabled={savingPricingNotice}
                        style={{ padding: 6 }}
                      >
                        <Text style={{ fontSize: 18, color: '#6B7280', fontWeight: '600' }}>✕</Text>
                      </TouchableOpacity>
                    </View>

                    <Text style={{ fontSize: 20, fontWeight: '700', color: '#1B4332', marginBottom: 6 }}>
                      Comunicado importante sobre os planos da Yelo
                    </Text>
                    <Text style={{ fontSize: 13.5, color: '#4B5563', lineHeight: 20, marginBottom: 14 }}>
                      A Yelo está passando por algumas alterações de valores que entram em vigor a partir de 01/01/2027, acompanhando a evolução da plataforma. Mas queremos te tranquilizar logo de início: para quem já é assinante, nada muda.
                    </Text>

                    <View
                      style={{
                        backgroundColor: isExempt ? '#E0E7FF' : '#DCFCE7',
                        borderWidth: 1,
                        borderColor: isExempt ? '#C7D2FE' : '#86EFAC',
                        borderRadius: 12,
                        padding: 12,
                        marginBottom: 12,
                      }}
                    >
                      <Text style={{ fontSize: 12.5, color: isExempt ? '#3730A3' : '#166534', lineHeight: 18 }}>
                        {isExempt
                          ? '✨ Sua conta possui isenção ativa: nenhuma cobrança ou reajuste será aplicado em janeiro.'
                          : '✅ Sua conta já possui assinatura ativa: você segue com exatamente o mesmo valor e os mesmos benefícios.'}
                      </Text>
                    </View>

                    <View
                      style={{
                        backgroundColor: '#F0FDF4',
                        borderWidth: 1,
                        borderColor: '#BBF7D0',
                        borderRadius: 14,
                        padding: 14,
                        marginBottom: 10,
                      }}
                    >
                      <Text style={{ fontSize: 14, fontWeight: '700', color: '#166534', marginBottom: 4 }}>
                        Para você, nada muda em janeiro
                      </Text>
                      <Text style={{ fontSize: 13, color: '#1F2937', lineHeight: 19 }}>
                        Enquanto a sua assinatura atual permanecer <Text style={{ fontWeight: '700' }}>ativa e vigente</Text>, você continua pagando exatamente o mesmo valor contratado hoje, sem nenhum reajuste.
                      </Text>
                    </View>

                    <View
                      style={{
                        backgroundColor: '#F8FAFC',
                        borderWidth: 1,
                        borderColor: '#CBD5E1',
                        borderRadius: 14,
                        padding: 14,
                        marginBottom: 16,
                      }}
                    >
                      <Text style={{ fontSize: 14, fontWeight: '700', color: '#334155', marginBottom: 4 }}>
                        Quando os novos valores se aplicam
                      </Text>
                      <Text style={{ fontSize: 13, color: '#374151', lineHeight: 19 }}>
                        As novas regras valem apenas para novas contratações a partir de <Text style={{ fontWeight: '700' }}>01/01/2027</Text>, ou caso você cancele sua assinatura atual e decida assinar novamente após essa data.
                      </Text>
                    </View>
                  </>
                ) : (
                  <>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                      <View
                        style={{
                          backgroundColor: '#FEF3C7',
                          paddingHorizontal: 10,
                          paddingVertical: 5,
                          borderRadius: 999,
                        }}
                      >
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#92400E', letterSpacing: 0.4 }}>
                          COMUNICADO IMPORTANTE
                        </Text>
                      </View>

                      <TouchableOpacity
                        onPress={() => handlePricingNoticeAction('later')}
                        disabled={savingPricingNotice}
                        style={{ padding: 6 }}
                      >
                        <Text style={{ fontSize: 18, color: '#6B7280', fontWeight: '600' }}>✕</Text>
                      </TouchableOpacity>
                    </View>

                    <Text style={{ fontSize: 20, fontWeight: '700', color: '#1B4332', marginBottom: 6 }}>
                      Comunicado importante sobre os planos da Yelo
                    </Text>
                    <Text style={{ fontSize: 13.5, color: '#4B5563', lineHeight: 20, marginBottom: 14 }}>
                      A Yelo está passando por algumas alterações de planos e valores para continuar evoluindo a plataforma e atraindo mais pacientes. As novas regras entram em vigor em 01/01/2027, e queremos te avisar com antecedência.
                    </Text>

                    <View
                      style={{
                        backgroundColor: '#FEF3C7',
                        borderWidth: 1,
                        borderColor: '#FCD34D',
                        borderRadius: 12,
                        padding: 12,
                        marginBottom: 12,
                      }}
                    >
                      <Text style={{ fontSize: 12.5, color: '#92400E', lineHeight: 18 }}>
                        💡 Sua conta ainda não possui assinatura ativa: contratações feitas a partir de 01/01/2027 seguirão os novos valores.
                      </Text>
                    </View>

                    <View
                      style={{
                        backgroundColor: '#FFFBEB',
                        borderWidth: 1,
                        borderColor: '#FDE68A',
                        borderRadius: 14,
                        padding: 14,
                        marginBottom: 10,
                      }}
                    >
                      <Text style={{ fontSize: 14, fontWeight: '700', color: '#92400E', marginBottom: 6 }}>
                        Como ficam os novos planos a partir de 01/01/2027
                      </Text>
                      <Text style={{ fontSize: 12.8, color: '#374151', lineHeight: 19, marginBottom: 4 }}>
                        • <Text style={{ fontWeight: '700' }}>Plano Comunidade (Grátis):</Text> ferramentas internas da plataforma, sem aparecer nas buscas nem receber cliques de pacientes.
                      </Text>
                      <Text style={{ fontSize: 12.8, color: '#374151', lineHeight: 19 }}>
                        • <Text style={{ fontWeight: '700' }}>Plano Essencial:</Text> Semestral em 6x de R$ 99/mês, Trimestral em 3x de R$ 129/mês ou Mensal por R$ 159/mês (com 7 dias grátis).
                      </Text>
                    </View>

                    <View
                      style={{
                        backgroundColor: '#F0FDF4',
                        borderWidth: 1,
                        borderColor: '#BBF7D0',
                        borderRadius: 14,
                        padding: 14,
                        marginBottom: 16,
                      }}
                    >
                      <Text style={{ fontSize: 14, fontWeight: '700', color: '#166534', marginBottom: 6 }}>
                        Assinando ainda em dezembro (até 31/12/2026)
                      </Text>
                      <Text style={{ fontSize: 12.8, color: '#1F2937', lineHeight: 19, marginBottom: 4 }}>
                        Quem assinar até <Text style={{ fontWeight: '700' }}>31/12/2026</Text> garante as condições vigentes atualmente e mantém o valor enquanto a assinatura permanecer ativa:
                      </Text>
                      <Text style={{ fontSize: 12.8, color: '#1F2937', lineHeight: 19, marginBottom: 3 }}>
                        • <Text style={{ fontWeight: '700' }}>Plano Essencial Mensal:</Text> R$ 99/mês (sem fidelidade).
                      </Text>
                      <Text style={{ fontSize: 12.8, color: '#1F2937', lineHeight: 19 }}>
                        • <Text style={{ fontWeight: '700' }}>Benefícios atuais:</Text> 7 dias grátis sem cartão, Match Inteligente com pacientes, Agenda e Financeiro.
                      </Text>
                    </View>
                  </>
                );
              })()}
            </ScrollView>

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
              <TouchableOpacity
                onPress={() => handlePricingNoticeAction('later')}
                disabled={savingPricingNotice}
                style={{
                  flex: 1,
                  paddingVertical: 13,
                  borderRadius: 999,
                  borderWidth: 1.5,
                  borderColor: '#D1D5DB',
                  backgroundColor: '#FFFFFF',
                  alignItems: 'center',
                }}
              >
                <Text style={{ fontSize: 14, fontWeight: '600', color: '#374151' }}>
                  {savingPricingNotice ? 'Salvando...' : 'Ver depois'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => handlePricingNoticeAction('acknowledged')}
                disabled={savingPricingNotice}
                style={{
                  flex: 1.2,
                  paddingVertical: 13,
                  borderRadius: 999,
                  backgroundColor: '#1B4332',
                  alignItems: 'center',
                }}
              >
                <Text style={{ fontSize: 14, fontWeight: '700', color: '#FFFFFF' }}>
                  {savingPricingNotice ? 'Salvando...' : 'Ok, entendi'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal padronizado de explicação de métricas */}
      <YeloMetricTipModal
        tip={activeMetricTip}
        onClose={() => setActiveMetricTip(null)}
      />

      {/* Toast flutuante de baixo pra cima */}
      <YeloToast message={toastMessage} onDismiss={() => setToastMessage(null)} />
    </View>
  );
}
