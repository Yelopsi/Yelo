import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Image,
  Platform,
  ActivityIndicator,
  Linking,
  Share,
  Modal,
  TextInput,
  Alert,
  KeyboardAvoidingView,
} from 'react-native';
import { Feather, FontAwesome, Ionicons } from '@expo/vector-icons';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import { WebView } from 'react-native-webview';
import api from '../services/api';
import { resolvePhotoUrl } from '../utils/imageUrl';
import { goBackOrHome } from '../utils/navigation';
import VerifiedBadgeIcon from '../components/VerifiedBadgeIcon';
import { useAuth } from '../contexts/AuthContext';

const VerifiedBadge = () => <VerifiedBadgeIcon size={24} />;

interface AvailabilitySlot {
  id: string | number;
  start: string;
  end?: string;
  isRecurring?: boolean;
}

interface DayGroup {
  dateKey: string;
  labelTop: string;
  labelSub: string;
  fullLabel: string;
  slots: {
    id: string | number;
    start: string;
    timeLabel: string;
    hour: number;
    period: 'Manhã' | 'Tarde' | 'Noite';
  }[];
}

function stripBioHtml(raw?: string | null): string {
  if (!raw) return '';
  return String(raw)
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\s*\/\s*(p|div|h[1-6]|blockquote)\s*>/gi, '\n\n')
    .replace(/<\s*li[^>]*>/gi, '\n• ')
    .replace(/<\s*\/\s*li\s*>/gi, '')
    .replace(/<\s*\/\s*(ul|ol)\s*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function normalizeList(val: any): string[] {
  if (!val) return [];
  if (Array.isArray(val)) return val.map((v) => String(v || '').trim()).filter(Boolean);
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed || trimmed === '[]' || trimmed === 'null') return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((v) => String(v || '').trim()).filter(Boolean);
        }
      } catch (_) {}
    }
    return trimmed.split(',').map((s) => s.trim()).filter(Boolean);
  }
  return [];
}

function getBrtDateParts(iso: string) {
  const d = new Date(iso);
  const dateKey = d.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const timeLabel = d.toLocaleTimeString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    minute: '2-digit',
  });
  const hour = parseInt(timeLabel.split(':')[0] || '12', 10);
  const period: 'Manhã' | 'Tarde' | 'Noite' =
    hour < 12 ? 'Manhã' : hour < 18 ? 'Tarde' : 'Noite';
  return { dateKey, timeLabel, hour, period };
}

function buildSocialUrl(platform: string, raw?: string | null): string | null {
  if (!raw || !String(raw).trim()) return null;
  const val = String(raw).trim();
  if (/^https?:\/\//i.test(val)) return val;
  const clean = val.replace(/^@/, '').replace(/^\/+/, '');
  switch (platform) {
    case 'instagram':
      return `https://www.instagram.com/${clean}`;
    case 'linkedin':
      return clean.includes('linkedin.com')
        ? `https://${clean}`
        : `https://www.linkedin.com/in/${clean}`;
    case 'tiktok':
      return `https://www.tiktok.com/@${clean}`;
    case 'facebook':
      return `https://www.facebook.com/${clean}`;
    case 'x':
      return `https://x.com/${clean}`;
    default:
      return null;
  }
}

export default function PerfilPublicoScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { user } = useAuth();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [psicologo, setPsicologo] = useState<any>(null);
  const [reviews, setReviews] = useState<any[]>([]);
  const [isBioExpanded, setIsBioExpanded] = useState(false);

  // Agenda Pública
  const [agendaExpanded, setAgendaExpanded] = useState(false);
  const [agendaY, setAgendaY] = useState(0);
  const [availabilitySlots, setAvailabilitySlots] = useState<AvailabilitySlot[]>([]);
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);
  const [selectedPeriod, setSelectedPeriod] = useState<'all' | 'Manhã' | 'Tarde' | 'Noite'>('all');
  const [selectedSlot, setSelectedSlot] = useState<{ dateLabel: string; timeLabel: string } | null>(null);

  // Modais: Reels Video, Avaliações Completas e Nome WhatsApp
  const [reelModalVisible, setReelModalVisible] = useState(false);
  const [allReviewsModalVisible, setAllReviewsModalVisible] = useState(false);
  const [nameModalVisible, setNameModalVisible] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [pendingSlotMessage, setPendingSlotMessage] = useState<string | null>(null);
  const [isSubmittingWhatsApp, setIsSubmittingWhatsApp] = useState(false);

  useEffect(() => {
    if (!slug) return;
    let isMounted = true;

    const fetchProfile = async () => {
      try {
        setIsLoading(true);
        setErrorMsg(null);

        const [profileRes, availRes] = await Promise.all([
          api.get(`/api/psychologists/slug/${slug}`),
          api.get(`/api/public/psychologists/${slug}/availability`).catch(() => ({ data: [] })),
        ]);

        if (!isMounted) return;
        const data = profileRes.data;
        setPsicologo(data);
        setReviews(Array.isArray(data?.reviews) ? data.reviews : []);

        const slots = data?.show_public_availability === false
          ? []
          : (Array.isArray(availRes?.data) ? availRes.data : []);
        setAvailabilitySlots(slots);

        const savedName = await SecureStore.getItemAsync('yelo_guest_name');
        if (savedName && isMounted) setGuestName(savedName);

        // Registra visualização pública (classificada corretamente por ator)
        if (data?.id) {
          const isProOrAdmin = user?.type === 'psychologist' || user?.type === 'admin';
          api
            .post(`/api/psychologists/${data.id}/appearance`, {
              type: 'direct_view',
              actor_type: isProOrAdmin ? `${user?.type}_logged` : 'patient',
            })
            .catch(() => {});
        }
      } catch (err: any) {
        if (!isMounted) return;
        console.error('Erro ao buscar perfil do psicólogo:', err);
        setErrorMsg(err.response?.data?.error || 'Perfil não encontrado ou indisponível.');
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    fetchProfile();
    return () => {
      isMounted = false;
    };
  }, [slug, user?.type]);

  // Agrupamento dos horários livres por dia (BRT)
  const dayGroups = useMemo<DayGroup[]>(() => {
    if (!availabilitySlots.length) return [];
    const todayBrt = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
    const tomorrowBrt = new Date(Date.now() + 24 * 60 * 60 * 1000).toLocaleDateString('en-CA', {
      timeZone: 'America/Sao_Paulo',
    });

    const grouped = new Map<string, DayGroup>();
    for (const slot of availabilitySlots) {
      if (!slot.start) continue;
      const { dateKey, timeLabel, hour, period } = getBrtDateParts(slot.start);
      if (!grouped.has(dateKey)) {
        const [y, m, d] = dateKey.split('-').map(Number);
        const refDate = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
        const weekdayShort = refDate
          .toLocaleDateString('pt-BR', { weekday: 'short', timeZone: 'America/Sao_Paulo' })
          .replace('.', '');
        const dayMonth = `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
        const labelTop =
          dateKey === todayBrt
            ? 'Hoje'
            : dateKey === tomorrowBrt
              ? 'Amanhã'
              : weekdayShort.charAt(0).toUpperCase() + weekdayShort.slice(1);
        const fullLabel =
          dateKey === todayBrt
            ? `Hoje (${dayMonth})`
            : dateKey === tomorrowBrt
              ? `Amanhã (${dayMonth})`
              : `${labelTop} (${dayMonth})`;

        grouped.set(dateKey, {
          dateKey,
          labelTop,
          labelSub: dayMonth,
          fullLabel,
          slots: [],
        });
      }
      grouped.get(dateKey)!.slots.push({
        id: slot.id,
        start: slot.start,
        timeLabel,
        hour,
        period,
      });
    }
    return Array.from(grouped.values()).slice(0, 7);
  }, [availabilitySlots]);

  useEffect(() => {
    if (dayGroups.length > 0 && (!selectedDayKey || !dayGroups.some((d) => d.dateKey === selectedDayKey))) {
      setSelectedDayKey(dayGroups[0].dateKey);
    }
  }, [dayGroups, selectedDayKey]);

  const activeDayGroup = useMemo(
    () => dayGroups.find((d) => d.dateKey === selectedDayKey) || dayGroups[0] || null,
    [dayGroups, selectedDayKey]
  );

  const visiblePeriodSlots = useMemo(() => {
    if (!activeDayGroup) return [];
    if (selectedPeriod === 'all') return activeDayGroup.slots;
    return activeDayGroup.slots.filter((s) => s.period === selectedPeriod);
  }, [activeDayGroup, selectedPeriod]);

  const nextAvailableSlot = useMemo(() => {
    const firstDay = dayGroups[0];
    const firstSlot = firstDay?.slots?.[0];
    if (!firstDay || !firstSlot) return null;
    return {
      dateKey: firstDay.dateKey,
      fullLabel: firstDay.fullLabel,
      timeLabel: firstSlot.timeLabel,
      shortText: `${firstDay.labelTop} às ${firstSlot.timeLabel}`,
    };
  }, [dayGroups]);

  const handleShare = async () => {
    if (!psicologo) return;
    try {
      await Share.share({
        message: `Conheça o perfil de ${psicologo.nome} na Yelo: https://www.yelopsi.com.br/${slug}`,
        url: `https://www.yelopsi.com.br/${slug}`,
      });
    } catch (_) {}
  };

  const handleWhatsAppClick = async (customSlotMsg?: string) => {
    if (!psicologo) return;
    setPendingSlotMessage(customSlotMsg || null);

    const savedName = await SecureStore.getItemAsync('yelo_guest_name');
    if (savedName && savedName.trim() !== '') {
      proceedToWhatsApp(savedName.trim(), customSlotMsg);
    } else {
      setNameModalVisible(true);
    }
  };

  const proceedToWhatsApp = async (nameToPass: string, customSlotMsg?: string | null) => {
    if (!psicologo) return;
    setIsSubmittingWhatsApp(true);
    const slotMsg = customSlotMsg !== undefined ? customSlotMsg : pendingSlotMessage;

    try {
      if (nameToPass) {
        await SecureStore.setItemAsync('yelo_guest_name', nameToPass);
      }

      const params = new URLSearchParams();
      params.append('utm_source', 'mobile_app');
      if (nameToPass) params.append('guest_name', nameToPass);
      if (slotMsg) params.append('custom_message', slotMsg);

      const res = await api.get(`/api/public/whatsapp/link/${psicologo.id}?${params.toString()}`);
      const data = res.data;

      if (data && data.url) {
        await Linking.openURL(data.url);
      } else {
        throw new Error('URL não retornada pelo servidor');
      }
    } catch (_) {
      const cleanPhone = (psicologo.telefone || '').replace(/\D/g, '');
      if (cleanPhone) {
        const firstWord = (psicologo.nome || '').trim().split(' ')[0] || 'Psicólogo(a)';
        const defaultMsg = slotMsg
          ? slotMsg
          : `Olá, ${firstWord}! Encontrei seu perfil na Yelo e gostaria de tirar algumas dúvidas sobre como funciona o seu atendimento.`;
        const fallbackUrl = `https://wa.me/55${cleanPhone}?text=${encodeURIComponent(defaultMsg)}`;
        Linking.openURL(fallbackUrl);
      } else {
        Alert.alert('Erro', 'Não foi possível abrir o WhatsApp deste profissional.');
      }
    } finally {
      setIsSubmittingWhatsApp(false);
      setNameModalVisible(false);
      setPendingSlotMessage(null);
    }
  };

  const formatPrice = (psi: any) => {
    const isMensal = psi.tipo_cobranca === 'mensal';
    const val = isMensal
      ? psi.valor_mensal_numero || psi.valor_sessao_numero
      : psi.valor_sessao_numero || psi.valor_mensal_numero;

    if (!val || Number(val) <= 0) return 'A combinar';
    return Number(val).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  };

  const renderTag = (text: string) => (
    <View key={text} className="bg-[#f0fdf4] border border-[#bbf7d0] px-3.5 py-1.5 rounded-[20px] mr-2 mb-2">
      <Text className="font-sans text-[#166534] text-[13px] font-semibold">{text}</Text>
    </View>
  );

  if (isLoading) {
    return (
      <View className="flex-1 bg-white items-center justify-center p-6">
        <ActivityIndicator size="large" color="#1B4332" />
        <Text className="text-[#1B4332] font-title text-[20px] mt-4">Carregando perfil...</Text>
      </View>
    );
  }

  if (errorMsg || !psicologo) {
    return (
      <View className="flex-1 bg-white items-center justify-center p-8">
        <Text className="font-title text-[#1B4332] text-[24px] mb-2 text-center">Perfil indisponível</Text>
        <Text className="font-sans text-[#666] text-[15px] text-center mb-6">
          {errorMsg || 'Este perfil não pôde ser encontrado ou foi pausado pelo profissional.'}
        </Text>
        <TouchableOpacity
          onPress={() => goBackOrHome(router)}
          className="bg-[#1B4332] rounded-full py-3.5 px-8"
        >
          <Text className="text-white font-bold text-[15px]">Voltar</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const nameParts = (psicologo.nome || '').trim().split(' ');
  const firstName = nameParts.slice(0, 2).join(' ');
  const restName = nameParts.slice(2).join(' ');
  const firstSingleName = nameParts[0] || 'Psicólogo';

  // Campos reais do backend com fallback seguro
  const temas = normalizeList(psicologo.temas_atuacao ?? psicologo.temas);
  const publico = normalizeList(psicologo.publico_alvo ?? psicologo.publico);
  const abordagens = normalizeList(psicologo.abordagens_tecnicas);
  const praticas = normalizeList(psicologo.praticas_inclusivas ?? psicologo.praticas_afirmativas);
  const modalidadeList = normalizeList(psicologo.modalidade);
  const modalidadeLabel = modalidadeList.length > 0 ? modalidadeList.join(' // ') : 'Online';
  const cleanBio = stripBioHtml(psicologo.bio);

  // Experiência clínica e idade
  let expLabel = '';
  if (psicologo.ano_inicio_experiencia) {
    const anos = new Date().getFullYear() - parseInt(String(psicologo.ano_inicio_experiencia), 10);
    if (!Number.isNaN(anos) && anos >= 0) {
      expLabel = anos === 0 ? 'Menos de 1 ano de experiência' : `${anos} ano${anos > 1 ? 's' : ''} de experiência`;
    }
  } else if (psicologo.experiencia) {
    expLabel = String(psicologo.experiencia);
  }

  let idadeText = '';
  let isBirthday = false;
  if (psicologo.data_nascimento) {
    const parts = String(psicologo.data_nascimento).split('-');
    if (parts.length >= 3) {
      const bYear = parseInt(parts[0], 10);
      const bMonth = parseInt(parts[1], 10) - 1;
      const bDay = parseInt(parts[2].substring(0, 2), 10);
      const today = new Date();
      let age = today.getFullYear() - bYear;
      const mDiff = today.getMonth() - bMonth;
      if (mDiff < 0 || (mDiff === 0 && today.getDate() < bDay)) age -= 1;
      if (age >= 18 && age < 110) idadeText = `${age} anos`;
      if (today.getMonth() === bMonth && today.getDate() === bDay) isBirthday = true;
    }
  }

  // Google Reviews + Avaliações Yelo (igual views/psi_perfil_publico.ejs)
  let gData = psicologo.google_reviews_data;
  if (typeof gData === 'string') {
    try { gData = JSON.parse(gData); } catch (_) { gData = null; }
  }
  const hasGoogleReviews = Boolean(
    gData && gData.success && !gData.is_simulated && gData.is_live === true && Array.isArray(gData.reviews) && gData.reviews.length > 0
  );
  const googleReviews = hasGoogleReviews ? (gData.reviews as any[]) : [];
  const googleRating = hasGoogleReviews ? Number(gData.rating || 5) : 0;
  const googleTotalCount = hasGoogleReviews ? Number(gData.user_ratings_total || googleReviews.length || 0) : 0;

  const yeloReviewCount = reviews.length;
  const totalCombinedReviewsCount = yeloReviewCount + googleTotalCount;
  let combinedAvg = 0;
  if (totalCombinedReviewsCount > 0) {
    const yeloSum = reviews.reduce((acc, r) => acc + (Number(r.rating) || 5), 0);
    combinedAvg = Number(((yeloSum + googleRating * googleTotalCount) / totalCombinedReviewsCount).toFixed(1));
  }

  let novoText = 'Novo(a) na Yelo';
  if (psicologo.genero_identidade === 'Feminino') novoText = 'Nova na Yelo';
  else if (psicologo.genero_identidade === 'Masculino') novoText = 'Novo na Yelo';
  else if (psicologo.genero_identidade === 'Não-binário' || psicologo.genero_identidade === 'Outro') novoText = 'Nove na Yelo';

  const safeHttps = (val?: string | null) => {
    const str = String(val || '').trim();
    return /^https:\/\//i.test(str) ? str.replace(/["'<>]/g, '') : '';
  };
  const safeVideoUrl = safeHttps(psicologo.video_url);
  const safePosterUrl = safeHttps(psicologo.video_poster_url);
  const hasReel = Boolean(safeVideoUrl);
  const reelSec = Number(psicologo.video_duration) || 0;
  const reelPillText = reelSec > 0 ? `Vídeo ${Math.round(reelSec)}s` : 'Vídeo';

  const socialItems = [
    { key: 'instagram', label: 'Instagram', url: buildSocialUrl('instagram', psicologo.instagram_url), bg: '#fdf2f8', border: '#fbcfe8', color: '#be185d' },
    { key: 'linkedin', label: 'LinkedIn', url: buildSocialUrl('linkedin', psicologo.linkedin_url), bg: '#eff6ff', border: '#bfdbfe', color: '#1d4ed8' },
    { key: 'tiktok', label: 'TikTok', url: buildSocialUrl('tiktok', psicologo.tiktok_url), bg: '#f8fafc', border: '#cbd5e1', color: '#0f172a' },
    { key: 'facebook', label: 'Facebook', url: buildSocialUrl('facebook', psicologo.facebook_url), bg: '#eff6ff', border: '#bfdbfe', color: '#1e40af' },
    { key: 'x', label: 'X', url: buildSocialUrl('x', psicologo.x_url), bg: '#f8fafc', border: '#cbd5e1', color: '#0f172a' },
  ].filter((s) => Boolean(s.url));

  const renderReviewsSection = () => (
    <View className="mx-3 bg-white rounded-[22px] p-5 mb-5 border border-[#f0f0f0] shadow-sm">
      <View className="flex-row items-center justify-between mb-1">
        <Text className="font-title-regular text-[#1B4332] text-[22px]">
          Avaliações ({totalCombinedReviewsCount})
        </Text>
        {totalCombinedReviewsCount > 0 && (
          <TouchableOpacity
            onPress={() => setAllReviewsModalVisible(true)}
            className="bg-[#f0fdf4] border border-[#bbf7d0] px-3 py-1.5 rounded-full"
          >
            <Text className="font-sans font-bold text-[#1B4332] text-[12px]">Ver todas</Text>
          </TouchableOpacity>
        )}
      </View>
      <Text className="font-sans text-[#777] text-[13px] mb-4 border-b border-[#f0f0f0] pb-2">
        Experiências reais de pacientes atendidos.
      </Text>

      {totalCombinedReviewsCount === 0 ? (
        <View className="py-5 items-center">
          <Text className="font-sans text-[#888] text-[14px] text-center">
            Este profissional mantém avaliações em sigilo ou ainda não possui avaliações públicas.
          </Text>
        </View>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-1 -mx-5 px-5">
          {googleReviews.map((gRev, idx) => (
            <View key={`g-${idx}`} className="bg-[#f8fafc] border border-[#e2e8f0] rounded-[16px] p-4 w-[280px] mr-3">
              <View className="flex-row justify-between items-center mb-1.5">
                <Text className="font-title-regular text-[#1e293b] text-[14px] flex-1 pr-2" numberOfLines={1}>
                  {gRev.author_name || 'Paciente Google'}
                </Text>
                <Text className="text-[#f59e0b] text-[13px]">{'★'.repeat(Number(gRev.rating) || 5)}</Text>
              </View>
              <Text className="font-sans text-[11px] font-bold text-[#475569] mb-2">Google Meu Negócio</Text>
              <Text className="font-sans text-[#475569] text-[13px] italic leading-[20px]">
                "{gRev.text?.trim() || 'Avaliação verificada via Google.'}"
              </Text>
            </View>
          ))}
          {reviews.map((r, i) => (
            <View key={`y-${i}`} className="bg-[#f8f9fa] border border-[#e9ecef] rounded-[16px] p-4 w-[280px] mr-3">
              <View className="flex-row justify-between items-center mb-2">
                <Text className="font-title-regular text-[#333] text-[14px]">
                  {r.patientName || 'Paciente Verificado'}
                </Text>
                <Text className="text-[#f59e0b] text-[13px]">{'★'.repeat(Number(r.rating) || 5)}</Text>
              </View>
              <Text className="font-sans text-[#555] text-[13px] italic leading-[20px]">
                "{r.comment?.trim() || 'Atendimento muito acolhedor e profissional.'}"
              </Text>
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );

  const renderAgendaSection = () => {
    if (psicologo?.show_public_availability === false) return null;
    return (
    <View
      onLayout={(e) => setAgendaY(e.nativeEvent.layout.y)}
      className="mx-3 bg-white rounded-[22px] p-5 mb-5 border border-[#f0f0f0] shadow-sm"
    >
      <TouchableOpacity
        activeOpacity={0.8}
        onPress={() => setAgendaExpanded((prev) => !prev)}
        className="flex-row items-center justify-between"
      >
        <View className="flex-1 pr-3">
          <Text className="font-title-regular text-[#1B4332] text-[22px]">Agenda & Horários</Text>
          <Text className="font-sans text-[#64748b] text-[13px] mt-0.5">
            Escolha um dia e horário para pré-reservar direto no WhatsApp.
          </Text>
        </View>
        <View className="flex-row items-center gap-1.5 bg-[#f0fdf4] border border-[#bbf7d0] px-3 py-1.5 rounded-full">
          <Text className="font-sans font-bold text-[#1B4332] text-[12px]">
            {agendaExpanded ? 'Ocultar' : 'Ver horários'}
          </Text>
          <Feather name={agendaExpanded ? 'chevron-up' : 'chevron-down'} size={14} color="#1B4332" />
        </View>
      </TouchableOpacity>

      {agendaExpanded && (
        <View className="mt-4 pt-4 border-t border-[#f1f5f9]">
          <View className="flex-row items-center gap-1.5 mb-3">
            <Feather name="clock" size={13} color="#166534" />
            <Text className="font-sans font-semibold text-[#166534] text-[12px]">
              Horário de Brasília (BRT)
            </Text>
          </View>

          {dayGroups.length === 0 ? (
            <View className="bg-[#f8fafc] border border-[#e2e8f0] rounded-[16px] p-4 items-center">
              <Text className="font-sans text-[#64748b] text-[13.5px] text-center leading-5">
                {firstSingleName} prefere combinar os melhores horários diretamente pelo WhatsApp. Toque no botão abaixo para consultar a disponibilidade!
              </Text>
            </View>
          ) : (
            <>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-3">
                <View className="flex-row gap-2">
                  {dayGroups.map((day) => {
                    const isSelected = activeDayGroup?.dateKey === day.dateKey;
                    return (
                      <TouchableOpacity
                        key={day.dateKey}
                        onPress={() => {
                          setSelectedDayKey(day.dateKey);
                          setSelectedSlot(null);
                        }}
                        style={{
                          paddingHorizontal: 14,
                          paddingVertical: 10,
                          borderRadius: 14,
                          borderWidth: 1.5,
                          borderColor: isSelected ? '#1B4332' : '#e2e8f0',
                          backgroundColor: isSelected ? '#1B4332' : '#f8fafc',
                          alignItems: 'center',
                          minWidth: 74,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 12,
                            fontWeight: '700',
                            color: isSelected ? '#FFEE8C' : '#1B4332',
                          }}
                        >
                          {day.labelTop}
                        </Text>
                        <Text
                          style={{
                            fontSize: 11.5,
                            fontWeight: '600',
                            color: isSelected ? '#ffffff' : '#64748b',
                            marginTop: 2,
                          }}
                        >
                          {day.labelSub}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </ScrollView>

              <View className="flex-row flex-wrap gap-2 mb-3">
                {(['all', 'Manhã', 'Tarde', 'Noite'] as const).map((period) => {
                  const isActive = selectedPeriod === period;
                  return (
                    <TouchableOpacity
                      key={period}
                      onPress={() => setSelectedPeriod(period)}
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 6,
                        borderRadius: 999,
                        borderWidth: 1,
                        borderColor: isActive ? '#1B4332' : '#e2e8f0',
                        backgroundColor: isActive ? '#f0fdf4' : '#ffffff',
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: '700',
                          color: isActive ? '#1B4332' : '#64748b',
                        }}
                      >
                        {period === 'all' ? 'Todos' : period}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {visiblePeriodSlots.length === 0 ? (
                <Text className="font-sans text-[#64748b] text-[13px] py-3">
                  Nenhum horário disponível neste turno para {activeDayGroup?.fullLabel}.
                </Text>
              ) : (
                <View className="flex-row flex-wrap gap-2 mb-4">
                  {visiblePeriodSlots.map((slot) => {
                    const isPicked =
                      selectedSlot?.dateLabel === activeDayGroup?.fullLabel &&
                      selectedSlot?.timeLabel === slot.timeLabel;
                    return (
                      <TouchableOpacity
                        key={String(slot.id)}
                        onPress={() =>
                          setSelectedSlot({
                            dateLabel: activeDayGroup?.fullLabel || '',
                            timeLabel: slot.timeLabel,
                          })
                        }
                        style={{
                          paddingHorizontal: 14,
                          paddingVertical: 9,
                          borderRadius: 12,
                          borderWidth: 1.5,
                          borderColor: isPicked ? '#1B4332' : '#bbf7d0',
                          backgroundColor: isPicked ? '#1B4332' : '#f0fdf4',
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 13.5,
                            fontWeight: '700',
                            color: isPicked ? '#ffffff' : '#166534',
                          }}
                        >
                          {slot.timeLabel}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}

              {selectedSlot && (
                <View className="bg-[#f8fafc] border border-[#bbf7d0] rounded-[16px] p-4">
                  <Text className="font-sans font-bold text-[#1B4332] text-[14px]">
                    Horário selecionado: {selectedSlot.dateLabel} às {selectedSlot.timeLabel}
                  </Text>
                  <Text className="font-sans text-[#64748b] text-[12px] mt-1 mb-3">
                    Sem cobrança antecipada • Confirmação direto no WhatsApp
                  </Text>
                  <TouchableOpacity
                    onPress={() =>
                      handleWhatsAppClick(
                        `Olá, ${firstSingleName}! Vi seu perfil na Yelo e gostaria de pré-reservar o horário de ${selectedSlot.dateLabel} às ${selectedSlot.timeLabel}.`
                      )
                    }
                    className="bg-[#1B4332] rounded-full py-3 px-5 flex-row items-center justify-center gap-2"
                  >
                    <FontAwesome name="whatsapp" size={18} color="white" />
                    <Text className="font-sans font-bold text-white text-[14px]">
                      Confirmar horário no WhatsApp
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
            </>
          )}
        </View>
      )}
    </View>
    );
  };

  const bottomBannerExtra =
    (psicologo.free_session_active && psicologo.free_session_time ? 40 : 0) +
    (nextAvailableSlot ? 38 : 0);

  return (
    <View className="flex-1 bg-[#f9fafb]" style={{ paddingTop: insets.top }}>
      {/* HEADER SUPERIOR */}
      <View className="flex-row items-center justify-between px-4 py-3 bg-white border-b border-[#f0f0f0] z-20">
        <TouchableOpacity
          onPress={() => goBackOrHome(router)}
          className="w-10 h-10 rounded-full bg-[#f8f9fa] items-center justify-center"
        >
          <Feather name="arrow-left" size={20} color="#1B4332" />
        </TouchableOpacity>
        <Text className="font-title text-[#1B4332] text-[18px]">Perfil Profissional</Text>
        <TouchableOpacity
          onPress={handleShare}
          className="w-10 h-10 rounded-full bg-[#f8f9fa] items-center justify-center"
        >
          <Ionicons name="share-outline" size={20} color="#1B4332" />
        </TouchableOpacity>
      </View>

      <ScrollView
        ref={scrollRef}
        className="flex-1"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 150 + bottomBannerExtra }}
      >
        {/* CARD PRINCIPAL: HERO + SOBRE MIM + ESPECIALIDADES */}
        <View className="mx-3 mt-4 bg-white rounded-[22px] p-5 mb-5 border border-[#f0f0f0] shadow-sm">
          <View className="items-center mb-6">
            <TouchableOpacity
              activeOpacity={hasReel ? 0.85 : 1}
              disabled={!hasReel}
              onPress={() => {
                if (hasReel) setReelModalVisible(true);
              }}
              className="items-center mb-4"
            >
              <View
                className="w-[130px] h-[130px] rounded-full p-1 shadow-sm"
                style={{
                  borderWidth: hasReel ? 3 : 2,
                  borderStyle: hasReel ? 'solid' : 'dashed',
                  borderColor: hasReel ? '#16a34a' : '#1B4332',
                }}
              >
                <Image
                  source={{ uri: resolvePhotoUrl(psicologo.fotoUrl) }}
                  className="w-full h-full rounded-full"
                  resizeMode="cover"
                />
              </View>
              {hasReel && (
                <View className="flex-row items-center gap-1.5 bg-[#1B4332] border-2 border-white px-3 py-1 rounded-full -mt-4 shadow-sm">
                  <Feather name="play" size={11} color="#FFEE8C" />
                  <Text className="font-sans font-bold text-white text-[11.5px]">{reelPillText}</Text>
                </View>
              )}
            </TouchableOpacity>

            <View className="items-center mb-1">
              <View className="flex-row items-center">
                <Text className="font-title text-[#1B4332] text-[28px] leading-[32px]">{firstName}</Text>
                <View className="ml-1 -mt-2">
                  <VerifiedBadge />
                </View>
              </View>
              {restName ? (
                <Text className="font-title text-[#555] text-[22px] font-medium leading-[26px] mt-1">{restName}</Text>
              ) : null}
            </View>

            <Text className="font-sans text-[#666] text-[15px] text-center px-4 mb-3 mt-1.5 leading-5">
              {psicologo.titulo || (abordagens.length > 0 ? abordagens.join(', ') : 'Psicólogo(a) Clínico(a)')}
            </Text>

            {/* AVALIAÇÃO / NOVO NA YELO */}
            <View className="flex-row flex-wrap items-center justify-center mb-4">
              {totalCombinedReviewsCount === 0 ? (
                <Text className="font-sans text-[#666] text-[14px] font-semibold">{novoText}</Text>
              ) : (
                <>
                  <View className="flex-row items-center">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Text
                        key={star}
                        style={{ color: star <= Math.round(combinedAvg) ? '#f59e0b' : '#e5e7eb', fontSize: 16 }}
                      >
                        ★
                      </Text>
                    ))}
                  </View>
                  <Text className="font-sans text-[#444] text-[14px] font-semibold ml-1.5">
                    {combinedAvg.toFixed(1)} de 5 ({totalCombinedReviewsCount})
                  </Text>
                  {hasGoogleReviews && (
                    <View className="ml-2 bg-[#f1f5f9] border border-[#e2e8f0] px-2 py-0.5 rounded-full">
                      <Text className="font-sans font-semibold text-[#475569] text-[11px]">
                        Google ({googleTotalCount})
                      </Text>
                    </View>
                  )}
                </>
              )}
            </View>

            {/* BLOCO DE AUTORIDADE */}
            <View className="flex-row flex-wrap justify-center gap-2 mt-1 mb-5">
              <View className="flex-row items-center gap-1.5 bg-[#f8f9fa] px-3 py-1.5 rounded-[20px] border border-[#eee]">
                <Text className="text-[13px] text-[#16a34a] font-bold">✓</Text>
                <Text className="font-sans font-semibold text-[#444] text-[13px]">CRP: {psicologo.crp}</Text>
              </View>
              <View className="flex-row items-center gap-1.5 bg-[#f8f9fa] px-3 py-1.5 rounded-[20px] border border-[#eee]">
                <Text className="text-[13px] text-[#0284c7]">🔒</Text>
                <Text className="font-sans font-semibold text-[#444] text-[13px]">Sigilo Garantido</Text>
              </View>
              {expLabel ? (
                <View className="flex-row items-center gap-1.5 bg-[#f8f9fa] px-3 py-1.5 rounded-[20px] border border-[#eee]">
                  <Text className="text-[13px]">⭐</Text>
                  <Text className="font-sans font-semibold text-[#444] text-[13px]">{expLabel}</Text>
                </View>
              ) : null}
              {isBirthday && (
                <View className="flex-row items-center gap-1 bg-[#fffbeb] px-3 py-1.5 rounded-[20px] border border-[#fde68a]">
                  <Text className="text-[13px]">🎉</Text>
                  <Text className="font-sans font-bold text-[#b45309] text-[13px]">Feliz Aniversário!</Text>
                </View>
              )}
            </View>

            {/* QUICK INFO GRID */}
            <View className="flex-row justify-around items-center gap-3 mt-1 mb-2 w-full border-t border-[#f0f0f0] pt-4">
              {idadeText ? (
                <View className="flex-row items-center gap-2">
                  <View className="w-8 h-8 rounded-[10px] bg-[#f3e8ff] items-center justify-center">
                    <Text className="text-[15px]">👤</Text>
                  </View>
                  <View>
                    <Text className="font-sans font-bold text-[#888] text-[10.5px] uppercase">Idade</Text>
                    <Text className="font-sans font-bold text-[#333] text-[13.5px]">{idadeText}</Text>
                  </View>
                </View>
              ) : null}

              <View className="flex-row items-center gap-2">
                <View className="w-8 h-8 rounded-[10px] bg-[#e8f5e9] items-center justify-center">
                  <Text className="text-[15px]">📍</Text>
                </View>
                <View>
                  <Text className="font-sans font-bold text-[#888] text-[10.5px] uppercase">Local</Text>
                  <Text className="font-sans font-bold text-[#333] text-[13.5px]">
                    {psicologo.cidade ? `${psicologo.cidade}, ${psicologo.estado || 'BR'}` : psicologo.estado || 'Brasil'}
                  </Text>
                </View>
              </View>

              <View className="flex-row items-center gap-2">
                <View className="w-8 h-8 rounded-[10px] bg-[#e0f2fe] items-center justify-center">
                  <Text className="text-[15px]">💻</Text>
                </View>
                <View>
                  <Text className="font-sans font-bold text-[#888] text-[10.5px] uppercase">Atende</Text>
                  <Text className="font-sans font-bold text-[#333] text-[13.5px]">{modalidadeLabel}</Text>
                </View>
              </View>
            </View>
          </View>

          {/* SOBRE MIM (BIO SEM TAGS HTML) */}
          {cleanBio ? (
            <View className="mb-8 mt-2">
              <Text className="font-title-regular text-[#1B4332] text-[20px] mb-1">Sobre Mim</Text>
              <Text className="font-sans text-[#777] text-[13px] mb-4 border-b border-[#f0f0f0] pb-2">
                Conheça um pouco mais sobre minha trajetória e abordagem.
              </Text>
              <View className="bg-[#f9fafb] p-4 rounded-[16px] border border-[#f0f0f0]">
                <Text
                  className="font-sans text-[#444] text-[15px] leading-[23px] text-left"
                  numberOfLines={isBioExpanded ? undefined : 6}
                >
                  {cleanBio}
                </Text>
                {cleanBio.length > 260 && (
                  <TouchableOpacity onPress={() => setIsBioExpanded(!isBioExpanded)} className="mt-3">
                    <Text className="font-sans font-bold text-[#1B4332] text-[14px] underline">
                      {isBioExpanded ? 'Mostrar menos' : 'Ler mais sobre mim'}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          ) : null}

          {/* ESPECIALIDADES */}
          <View className="mb-2">
            <Text className="font-title-regular text-[#1B4332] text-[20px] mb-1">Especialidades e Atuação</Text>
            <Text className="font-sans text-[#777] text-[13px] mb-4 border-b border-[#f0f0f0] pb-2">
              Áreas em que tenho maior experiência e foco de estudo.
            </Text>

            {temas.length > 0 && (
              <View className="mb-3">
                <Text className="font-sans font-bold text-[#888] text-[12.5px] mb-2 uppercase tracking-wide">
                  Temas de Atuação
                </Text>
                <View className="flex-row flex-wrap">{temas.map(renderTag)}</View>
              </View>
            )}

            {publico.length > 0 && (
              <View className="mb-3">
                <Text className="font-sans font-bold text-[#888] text-[12.5px] mb-2 uppercase tracking-wide">
                  Público-Alvo
                </Text>
                <View className="flex-row flex-wrap">{publico.map(renderTag)}</View>
              </View>
            )}

            {abordagens.length > 0 && (
              <View className="mb-3">
                <Text className="font-sans font-bold text-[#888] text-[12.5px] mb-2 uppercase tracking-wide">
                  Abordagem Técnica
                </Text>
                <View className="flex-row flex-wrap">{abordagens.map(renderTag)}</View>
              </View>
            )}

            {praticas.length > 0 && (
              <View className="mb-1">
                <Text className="font-sans font-bold text-[#888] text-[12.5px] mb-2 uppercase tracking-wide">
                  Práticas Afirmativas
                </Text>
                <View className="flex-row flex-wrap">{praticas.map(renderTag)}</View>
              </View>
            )}
          </View>
        </View>

        {/* FORMAÇÃO ACADÊMICA (SEMPRE ACIMA DE AVALIAÇÕES) */}
        {(psicologo.formacao_nivel || psicologo.formacao_desc) ? (
          <View className="mx-3 bg-white rounded-[22px] p-5 mb-5 border border-[#f0f0f0] shadow-sm">
            <Text className="font-title-regular text-[#1B4332] text-[20px] mb-1">Formação Acadêmica</Text>
            <Text className="font-sans text-[#777] text-[13px] mb-4 border-b border-[#f0f0f0] pb-2">
              Minha base de conhecimento e especializações.
            </Text>
            <View className="flex-row items-start gap-3 bg-[#f9fafb] p-4 rounded-[16px] border border-[#f0f0f0]">
              <View className="w-[42px] h-[42px] bg-[#e0f2fe] rounded-[12px] items-center justify-center mt-0.5">
                <Text className="text-[22px]">🎓</Text>
              </View>
              <View className="flex-1">
                {psicologo.formacao_nivel ? (
                  <Text className="font-title-regular text-[#333] text-[16px] mb-1">{psicologo.formacao_nivel}</Text>
                ) : null}
                {psicologo.formacao_desc ? (
                  <Text className="font-sans text-[#666] text-[14px] leading-[21px]">{psicologo.formacao_desc}</Text>
                ) : null}
              </View>
            </View>
          </View>
        ) : null}

        {/* AVALIAÇÕES ACIMA DA AGENDA SE POSSUIR REVIEWS */}
        {totalCombinedReviewsCount > 0 && renderReviewsSection()}

        {/* AGENDA & HORÁRIOS */}
        {psicologo.show_public_availability !== false && renderAgendaSection()}

        {/* AVALIAÇÕES ABAIXO DA AGENDA SE ZERADA (MESMA REGRA DA WEB) */}
        {totalCombinedReviewsCount === 0 && renderReviewsSection()}

        {/* REDES SOCIAIS */}
        {socialItems.length > 0 && (
          <View className="mx-3 bg-white rounded-[22px] p-5 mb-5 border border-[#f0f0f0] shadow-sm">
            <Text className="font-title-regular text-[#1B4332] text-[20px] mb-1">Redes Sociais</Text>
            <Text className="font-sans text-[#777] text-[13px] mb-4 border-b border-[#f0f0f0] pb-2">
              Acompanhe meus conteúdos e dicas diárias.
            </Text>
            <View className="flex-row flex-wrap gap-2.5">
              {socialItems.map((item) => (
                <TouchableOpacity
                  key={item.key}
                  onPress={() => item.url && Linking.openURL(item.url)}
                  style={{
                    backgroundColor: item.bg,
                    borderColor: item.border,
                    borderWidth: 1,
                    paddingHorizontal: 14,
                    paddingVertical: 9,
                    borderRadius: 999,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <Feather name="external-link" size={13} color={item.color} />
                  <Text style={{ fontSize: 13, fontWeight: '700', color: item.color }}>{item.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}
      </ScrollView>

      {/* MODAL REELS VIDEO PLAYER (FULLSCREEN) */}
      <Modal
        visible={reelModalVisible}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => setReelModalVisible(false)}
      >
        <View style={{ flex: 1, backgroundColor: '#050806', paddingTop: insets.top }}>
          <View className="flex-row items-center justify-between px-4 py-3">
            <View className="flex-1 pr-3">
              <Text className="font-sans font-bold text-[#FFEE8C] text-[12px] uppercase tracking-wider">
                ● Apresentação em Vídeo
              </Text>
              <Text className="font-title text-white text-[18px]" numberOfLines={1}>
                {psicologo.video_title || `Olá! Sou ${firstSingleName}`}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => setReelModalVisible(false)}
              className="w-10 h-10 rounded-full bg-white/15 items-center justify-center"
            >
              <Feather name="x" size={22} color="#ffffff" />
            </TouchableOpacity>
          </View>

          <View style={{ flex: 1, justifyContent: 'center', backgroundColor: '#000' }}>
            {hasReel && (
              <WebView
                allowsInlineMediaPlayback
                mediaPlaybackRequiresUserAction={false}
                source={{
                  html: `<!DOCTYPE html><html><body style="margin:0;background:#000;display:flex;align-items:center;justify-content:center;height:100vh;"><video src="${safeVideoUrl}" ${safePosterUrl ? `poster="${safePosterUrl}"` : ''} controls playsinline autoplay style="width:100%;height:100%;max-height:100vh;object-fit:contain;"></video></body></html>`,
                }}
                style={{ flex: 1, backgroundColor: '#000' }}
              />
            )}
          </View>

          <View
            className="px-4 pt-3 flex-row gap-3 bg-[#0a120d]"
            style={{ paddingBottom: Math.max(insets.bottom, 16) }}
          >
            {nextAvailableSlot && (
              <TouchableOpacity
                onPress={() => {
                  setReelModalVisible(false);
                  setAgendaExpanded(true);
                  setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, agendaY - 20), animated: true }), 220);
                }}
                className="flex-1 bg-white/15 border border-white/25 rounded-full py-3.5 items-center justify-center"
              >
                <Text className="font-sans font-bold text-white text-[14px]">Ver horários livres</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              onPress={() => {
                setReelModalVisible(false);
                setTimeout(() => handleWhatsAppClick(), 220);
              }}
              className="flex-1 bg-[#1B4332] rounded-full py-3.5 items-center justify-center flex-row gap-2"
            >
              <FontAwesome name="whatsapp" size={18} color="#FFEE8C" />
              <Text className="font-sans font-bold text-[#FFEE8C] text-[14px]">Conversar agora</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* MODAL TODAS AS AVALIAÇÕES */}
      <Modal
        visible={allReviewsModalVisible}
        animationType="slide"
        onRequestClose={() => setAllReviewsModalVisible(false)}
      >
        <View style={{ flex: 1, backgroundColor: '#f8f9fa', paddingTop: insets.top }}>
          <View className="flex-row items-center justify-between px-4 py-3.5 bg-white border-b border-[#eee]">
            <TouchableOpacity onPress={() => setAllReviewsModalVisible(false)} className="p-1.5">
              <Feather name="arrow-left" size={22} color="#1B4332" />
            </TouchableOpacity>
            <Text className="font-title text-[#1B4332] text-[18px]">
              Todas as Avaliações ({totalCombinedReviewsCount})
            </Text>
            <View style={{ width: 30 }} />
          </View>
          <ScrollView className="flex-1 px-4 py-4" contentContainerStyle={{ paddingBottom: 40, gap: 12 }}>
            {hasGoogleReviews && (
              <View className="bg-white border border-[#e2e8f0] rounded-[16px] p-4 mb-1">
                <Text className="font-sans font-bold text-[#1e293b] text-[15px]">
                  {googleRating} de 5 no Google Maps ★
                </Text>
                <Text className="font-sans text-[#64748b] text-[12.5px] mt-0.5">
                  {googleTotalCount} avaliações verificadas pelo Google
                </Text>
              </View>
            )}
            {googleReviews.map((gRev, idx) => (
              <View key={`all-g-${idx}`} className="bg-white border border-[#e2e8f0] rounded-[16px] p-4">
                <View className="flex-row justify-between items-center mb-1.5">
                  <Text className="font-sans font-bold text-[#1e293b] text-[15px]">
                    {gRev.author_name || 'Paciente Google'}
                  </Text>
                  <Text className="text-[#f59e0b] text-[13px]">{'★'.repeat(Number(gRev.rating) || 5)}</Text>
                </View>
                <Text className="font-sans text-[#475569] text-[14px] italic leading-5">
                  "{gRev.text?.trim() || 'Avaliação sem comentário por escrito'}"
                </Text>
              </View>
            ))}
            {reviews.map((rev, idx) => (
              <View key={`all-y-${idx}`} className="bg-white border border-[#e9ecef] rounded-[16px] p-4">
                <View className="flex-row justify-between items-center mb-1.5">
                  <Text className="font-sans font-bold text-[#333] text-[15px]">
                    {rev.patientName || 'Paciente Verificado'}
                  </Text>
                  <Text className="text-[#f59e0b] text-[13px]">{'★'.repeat(Number(rev.rating) || 5)}</Text>
                </View>
                <Text className="font-sans text-[#555] text-[14px] italic leading-5">
                  "{rev.comment?.trim() || 'Avaliação sem comentário por escrito'}"
                </Text>
              </View>
            ))}
          </ScrollView>
        </View>
      </Modal>

      {/* MODAL CRO: CAPTURA DO NOME ANTES DO WHATSAPP (KEYBOARD SAFE) */}
      <Modal
        visible={nameModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setNameModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={{ flex: 1 }}
        >
          <View className="flex-1 bg-black/60 items-center justify-center p-5">
            <View className="bg-white rounded-[24px] p-6 w-full max-w-[420px] shadow-xl">
              <View className="w-12 h-12 rounded-full bg-[#E8F5E9] items-center justify-center mb-3 self-center">
                <FontAwesome name="whatsapp" size={24} color="#1B4332" />
              </View>

              <Text className="font-title text-[#1B4332] text-[22px] text-center mb-2">
                Como podemos te chamar?
              </Text>
              <Text className="font-sans text-[#666] text-[14px] text-center mb-4 leading-5">
                Isso ajuda {firstName} a te receber com mais carinho e agilidade na sua primeira mensagem.
              </Text>

              <TextInput
                value={guestName}
                onChangeText={setGuestName}
                placeholder="Digite seu primeiro nome ou apelido"
                placeholderTextColor="#999"
                autoCorrect={true}
                spellCheck={true}
                autoCapitalize="words"
                autoFocus
                className="bg-[#f8f9fa] border border-[#e0e0e0] rounded-[14px] px-4 py-3 font-sans text-[16px] text-[#333] mb-4"
                returnKeyType="done"
                onSubmitEditing={() => proceedToWhatsApp(guestName.trim())}
              />

              <TouchableOpacity
                onPress={() => proceedToWhatsApp(guestName.trim())}
                disabled={isSubmittingWhatsApp}
                className="bg-[#1B4332] rounded-full py-3.5 items-center justify-center mb-2.5"
              >
                {isSubmittingWhatsApp ? (
                  <ActivityIndicator color="white" />
                ) : (
                  <Text className="font-sans font-bold text-white text-[15px]">
                    Continuar para o WhatsApp
                  </Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => proceedToWhatsApp('')}
                disabled={isSubmittingWhatsApp}
                className="py-2 items-center justify-center"
              >
                <Text className="font-sans text-[#888] text-[14px] font-medium">
                  Prefiro não informar e ir direto
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* BOTTOM CTA (STICKY + BADGES FLUTUANTES) */}
      <View
        className="absolute bottom-0 left-0 right-0"
        pointerEvents="box-none"
      >
        {(psicologo.free_session_active && psicologo.free_session_time) || nextAvailableSlot ? (
          <View className="px-4 pb-2 items-end gap-1.5" pointerEvents="box-none">
            {psicologo.free_session_active && psicologo.free_session_time ? (
              <View className="bg-[#FFF4E5] border border-[#FFB020] px-3 py-1.5 rounded-[14px] shadow-sm">
                <Text className="font-sans font-bold text-[#B25E02] text-[12px]">
                  💬 Primeiro atendimento grátis: {psicologo.free_session_time}
                </Text>
              </View>
            ) : null}

            {nextAvailableSlot ? (
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => {
                  setAgendaExpanded(true);
                  setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, agendaY - 20), animated: true }), 180);
                }}
                className="self-center bg-[#dcfce7] border border-[#86efac] px-3.5 py-1.5 rounded-full flex-row items-center gap-1.5 shadow-sm"
              >
                <Feather name="clock" size={13} color="#15803d" />
                <Text className="font-sans font-bold text-[#15803d] text-[12px]">
                  Próximo horário: <Text className="underline">{nextAvailableSlot.shortText}</Text>
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        <View
          className="bg-white/95 px-5 py-4 flex-row items-center justify-between border-t border-[#f0f0f0]"
          style={{
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            paddingBottom: Platform.OS === 'ios' ? Math.max(insets.bottom, 16) : 16,
            shadowColor: '#000',
            shadowOffset: { width: 0, height: -4 },
            shadowOpacity: 0.08,
            shadowRadius: 15,
            elevation: 8,
          }}
        >
          <View className="flex-col justify-center flex-shrink mr-2">
            <Text className="font-sans font-bold text-[#888] text-[11px] uppercase tracking-wide mb-0.5">
              Por {psicologo.tipo_cobranca === 'mensal' ? 'Mês' : 'Sessão'}
            </Text>
            <Text className="font-title-regular text-[#1B4332] text-[24px]" numberOfLines={1}>
              {formatPrice(psicologo)}
            </Text>
          </View>

          <TouchableOpacity
            onPress={() => handleWhatsAppClick()}
            disabled={isSubmittingWhatsApp}
            className="bg-[#1B4332] px-5 py-3.5 rounded-[50px] flex-row items-center justify-center gap-2 shadow-sm flex-shrink-0"
          >
            {isSubmittingWhatsApp ? (
              <ActivityIndicator color="white" size="small" />
            ) : (
              <>
                <FontAwesome name="whatsapp" size={20} color="white" />
                <Text className="font-sans font-bold text-white text-[15px]">Falar pelo WhatsApp</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}
