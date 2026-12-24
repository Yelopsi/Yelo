import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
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
  RefreshControl,
} from 'react-native';
import { Feather, FontAwesome, FontAwesome5, Ionicons } from '@expo/vector-icons';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import { WebView } from 'react-native-webview';
import Svg, { Path } from 'react-native-svg';
import api from '../services/api';
import { resolvePhotoUrl } from '../utils/imageUrl';
import { goBackOrHome } from '../utils/navigation';
import VerifiedBadgeIcon from '../components/VerifiedBadgeIcon';
import { useAuth } from '../contexts/AuthContext';
import { stripBioHtml } from '../utils/bioHtml';

export { stripBioHtml };

const VerifiedBadge = ({ size = 24 }: { size?: number }) => <VerifiedBadgeIcon size={size} />;

function GoogleLogoSvg({ size = 14 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
      />
      <Path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.34 24 12 24z"
      />
      <Path
        fill="#FBBC05"
        d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.99 0 12s.45 3.82 1.25 5.42l4.03-3.15z"
      />
      <Path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.34 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"
      />
    </Svg>
  );
}

interface AvailabilitySlot {
  id: string | number;
  start: string;
  end?: string;
  status?: string;
  isRecurring?: boolean;
}

interface DayGroup {
  dateKey: string;
  labelTop: string;
  labelSub: string;
  fullLabel: string;
  slots: {
    id: string;
    start: string;
    timeLabel: string;
    hour: number;
    period: 'Manhã' | 'Tarde' | 'Noite';
    durLabel: string;
  }[];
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
    return trimmed
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function formatPracticeTags(rawList: any): string[] {
  const tags = normalizeList(rawList);
  const set = new Set<string>();
  for (const tag of tags) {
    let display = tag.trim();
    if (!display) continue;
    if (display === 'Que faça parte da comunidade LGBTQIAPN+' || display === 'Comunidade LGBTQIAPN+') {
      display = 'Faz parte da comunidade LGBTQIAPN+ / Afirmativa';
    } else if (display === 'LGBTQIAPN+ friendly' || display === 'LGBTQIAPN+ Friendly') {
      display = 'LGBTQIAPN+ Friendly 🏳️‍🌈';
    } else if (display.includes('não-branca') || display.includes('Antirracista')) {
      display = 'Pessoa não-branca // Prática Antirracista';
    } else if (display.includes('Feminista')) {
      display = 'Perspectiva Feminista';
    } else if (
      display.includes('Neurodiversidade') ||
      display.includes('TDAH') ||
      display.includes('Autismo')
    ) {
      display = 'Neurodiversidade (TDAH, Autismo)';
    }
    if (display !== 'Indiferente' && display !== 'Nenhuma específica') {
      set.add(display);
    }
  }
  return Array.from(set);
}

function formatGenericTags(rawList: any): string[] {
  const set = new Set<string>();
  for (const tag of normalizeList(rawList)) {
    const clean = tag.trim();
    if (clean && clean !== 'Indiferente' && clean !== 'Nenhuma específica') {
      set.add(clean);
    }
  }
  return Array.from(set);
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
      return clean.includes('linkedin.com') ? `https://${clean}` : `https://www.linkedin.com/in/${clean}`;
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

function resolveGenderMeta(generoIdentidade: any) {
  let genVal = generoIdentidade;
  if (typeof genVal === 'string' && genVal.trim().startsWith('[')) {
    try {
      genVal = JSON.parse(genVal)[0];
    } catch (_) {}
  } else if (Array.isArray(genVal)) {
    genVal = genVal[0];
  }
  const genStr = String(genVal || '').trim();
  const genLower = genStr.toLowerCase();

  let profTitle = 'Psicólogo(a) Clínico(a)';
  let novoText = 'Novo(a) na Yelo';
  let pronome = '';

  if (genStr === 'Feminino' || genLower.includes('feminin')) {
    profTitle = 'Psicóloga Clínica';
    novoText = 'Nova na Yelo';
    pronome = 'a ';
  } else if (genStr === 'Masculino' || genLower.includes('masculin')) {
    profTitle = 'Psicólogo Clínico';
    novoText = 'Novo na Yelo';
    pronome = 'o ';
  } else if (genStr === 'Não-binário' || genStr === 'Outro') {
    profTitle = 'Psicólogue Clínique';
    novoText = 'Nove na Yelo';
    pronome = '';
  }

  return { profTitle, novoText, pronome };
}

export default function PerfilPublicoScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { user } = useAuth();
  const [refreshing, setRefreshing] = useState(false);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [psicologo, setPsicologo] = useState<any>(null);
  const [reviews, setReviews] = useState<any[]>([]);
  const [isBioExpanded, setIsBioExpanded] = useState(false);

  // Ancoras de scroll
  const [reviewsY, setReviewsY] = useState(0);
  const [agendaY, setAgendaY] = useState(0);

  // Agenda Pública
  const [agendaExpanded, setAgendaExpanded] = useState(false);
  const [availabilitySlots, setAvailabilitySlots] = useState<AvailabilitySlot[]>([]);
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);
  const [selectedPeriod, setSelectedPeriod] = useState<'all' | 'Manhã' | 'Tarde' | 'Noite'>('all');
  const [selectedSlot, setSelectedSlot] = useState<{
    dateLabel: string;
    timeLabel: string;
    period: string;
  } | null>(null);
  const [nextSlotBadgeDismissed, setNextSlotBadgeDismissed] = useState(false);

  // Modais: Reels Video, Avaliações Completas, Escrever Avaliação e Nome WhatsApp
  const [reelModalVisible, setReelModalVisible] = useState(false);
  const [allReviewsModalVisible, setAllReviewsModalVisible] = useState(false);
  const [reviewModalVisible, setReviewModalVisible] = useState(false);
  const [reviewRating, setReviewRating] = useState<number>(0);
  const [reviewComment, setReviewComment] = useState('');
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [myReview, setMyReview] = useState<{ id: number; rating: number; comment: string } | null>(null);

  const [nameModalVisible, setNameModalVisible] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [pendingSlotMessage, setPendingSlotMessage] = useState<string | null>(null);
  const [isSubmittingWhatsApp, setIsSubmittingWhatsApp] = useState(false);

  const loadProfileData = useCallback(
    async (trackAppearance = true) => {
      if (!slug) return;
      try {
        if (trackAppearance) setIsLoading(true);
        setErrorMsg(null);

        const [profileRes, availRes] = await Promise.all([
          api.get(`/api/psychologists/slug/${slug}`),
          api.get(`/api/public/psychologists/${slug}/availability`).catch(() => ({ data: [] })),
        ]);

        const data = profileRes.data;
        setPsicologo(data);
        setReviews(Array.isArray(data?.reviews) ? data.reviews : []);

        if (data?.id) {
          const myRevRes = await api.get(`/api/reviews/my/${data.id}`).catch(() => ({ data: { review: null } }));
          setMyReview(myRevRes?.data?.review || null);
        } else {
          setMyReview(null);
        }

        const slots =
          data?.show_public_availability === false
            ? []
            : Array.isArray(availRes?.data)
              ? availRes.data
              : [];
        setAvailabilitySlots(slots);

        const savedName = await SecureStore.getItemAsync('yelo_guest_name');
        if (savedName) setGuestName(savedName);

        if (trackAppearance && data?.id) {
          const isProOrAdmin = user?.type === 'psychologist' || user?.type === 'admin';
          api
            .post(`/api/psychologists/${data.id}/appearance`, {
              type: 'direct_view',
              actor_type: isProOrAdmin ? `${user?.type}_logged` : 'patient',
            })
            .catch(() => {});
        }
      } catch (err: any) {
        console.error('Erro ao buscar perfil do psicólogo:', err);
        setErrorMsg(err.response?.data?.error || 'Perfil não encontrado ou indisponível.');
      } finally {
        setIsLoading(false);
      }
    },
    [slug, user?.type]
  );

  useEffect(() => {
    loadProfileData(true);
  }, [loadProfileData]);

  // Agrupamento dos horários (Tempo real ou Horários habituais quando vazio, igual à Web)
  const { dayGroups, isRealSchedule } = useMemo<{ dayGroups: DayGroup[]; isRealSchedule: boolean }>(() => {
    if (!psicologo || psicologo.show_public_availability === false) {
      return { dayGroups: [], isRealSchedule: false };
    }

    const nowPlus1h = Date.now() + 60 * 60 * 1000;
    const realAvailable = availabilitySlots
      .filter((s) => s && s.start && (!s.status || s.status === 'available') && new Date(s.start).getTime() > nowPlus1h)
      .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());

    const defaultDurLabel =
      psicologo.free_session_active && psicologo.free_session_time
        ? `Grátis ${String(psicologo.free_session_time).replace(' minutos', 'm')}`
        : '50 min';

    const todayBrt = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
    const tomorrowBrt = new Date(Date.now() + 24 * 60 * 60 * 1000).toLocaleDateString('en-CA', {
      timeZone: 'America/Sao_Paulo',
    });

    const makeHeader = (dateKey: string) => {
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
      return { labelTop, labelSub: dayMonth, fullLabel };
    };

    if (realAvailable.length > 0) {
      const grouped = new Map<string, DayGroup>();
      for (const slot of realAvailable) {
        const { dateKey, timeLabel, hour, period } = getBrtDateParts(slot.start);
        if (!grouped.has(dateKey)) {
          const hdr = makeHeader(dateKey);
          grouped.set(dateKey, {
            dateKey,
            ...hdr,
            slots: [],
          });
        }
        let durLabel = defaultDurLabel;
        if (!(psicologo.free_session_active && psicologo.free_session_time) && slot.end) {
          const mins = Math.round((new Date(slot.end).getTime() - new Date(slot.start).getTime()) / 60000);
          if (!Number.isNaN(mins) && mins > 0) {
            durLabel = mins >= 60 && mins % 60 === 0 ? `${mins / 60}h` : `${mins} min`;
          }
        }
        grouped.get(dateKey)!.slots.push({
          id: String(slot.id || `${dateKey}-${timeLabel}`),
          start: slot.start,
          timeLabel,
          hour,
          period,
          durLabel,
        });
      }
      return { dayGroups: Array.from(grouped.values()).slice(0, 7), isRealSchedule: true };
    }

    // Fallback: horários habituais com base em disponibilidade_periodo (paridade com psi_perfil_publico.js)
    let periodosPsi = normalizeList(psicologo.disponibilidade_periodo);
    if (periodosPsi.length === 0) {
      periodosPsi = ['Manhã', 'Tarde', 'Noite'];
    }
    const templateByPeriod: Record<string, string[]> = {
      Manhã: ['09:00', '10:30'],
      Tarde: ['14:00', '15:30', '17:00'],
      Noite: ['19:00', '20:30'],
    };

    const buckets: DayGroup[] = [];
    const baseMs = Date.now();
    let offset = 1;
    while (buckets.length < 5 && offset < 12) {
      const candidate = new Date(baseMs + offset * 24 * 60 * 60 * 1000);
      offset++;
      const dateKey = candidate.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
      const [y, m, d] = dateKey.split('-').map(Number);
      const refUtc = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
      if (refUtc.getUTCDay() === 0) continue; // Pula domingo
      const hdr = makeHeader(dateKey);
      const slots: DayGroup['slots'] = [];

      for (const per of periodosPsi) {
        const list = templateByPeriod[per];
        if (!list) continue;
        list.forEach((t, idx) => {
          if ((d + idx) % 4 !== 0) {
            slots.push({
              id: `${dateKey}-${t}`,
              start: `${dateKey}T${t}:00-03:00`,
              timeLabel: t,
              hour: parseInt(t.split(':')[0], 10),
              period: per as 'Manhã' | 'Tarde' | 'Noite',
              durLabel: defaultDurLabel,
            });
          }
        });
      }

      if (slots.length > 0) {
        buckets.push({ dateKey, ...hdr, slots });
      }
    }

    return { dayGroups: buckets, isRealSchedule: false };
  }, [availabilitySlots, psicologo]);

  useEffect(() => {
    if (dayGroups.length > 0 && (!selectedDayKey || !dayGroups.some((d) => d.dateKey === selectedDayKey))) {
      setSelectedDayKey(dayGroups[0].dateKey);
    }
  }, [dayGroups, selectedDayKey]);

  const activeDayGroup = useMemo(
    () => dayGroups.find((d) => d.dateKey === selectedDayKey) || dayGroups[0] || null,
    [dayGroups, selectedDayKey]
  );

  const availablePeriodsForDay = useMemo(() => {
    if (!activeDayGroup) return [];
    return (['Manhã', 'Tarde', 'Noite'] as const).filter((p) =>
      activeDayGroup.slots.some((s) => s.period === p)
    );
  }, [activeDayGroup]);

  const visiblePeriodSlots = useMemo(() => {
    if (!activeDayGroup) return [];
    if (selectedPeriod === 'all') return activeDayGroup.slots;
    return activeDayGroup.slots.filter((s) => s.period === selectedPeriod);
  }, [activeDayGroup, selectedPeriod]);

  const nextAvailableSlot = useMemo(() => {
    if (!isRealSchedule) return null;
    const firstDay = dayGroups[0];
    const firstSlot = firstDay?.slots?.[0];
    if (!firstDay || !firstSlot) return null;
    return {
      dateKey: firstDay.dateKey,
      fullLabel: firstDay.fullLabel,
      timeLabel: firstSlot.timeLabel,
      shortText: `${firstDay.labelTop}, às ${firstSlot.timeLabel.replace(':', 'h')}`,
    };
  }, [dayGroups, isRealSchedule]);

  const handleShare = async () => {
    if (!psicologo) return;
    try {
      await Share.share({
        message: `Conheça o perfil de ${psicologo.nome} na Yelo: https://www.yelopsi.com.br/${slug}`,
        url: `https://www.yelopsi.com.br/${slug}`,
      });
    } catch (_) {}
  };

  const handleFreemiumClick = async () => {
    if (!psicologo) return;
    try {
      await api.post('/api/public/missed-lead', {
        psychologistId: psicologo.id,
        source: 'mobile_app',
      });
    } catch (_) {}
    router.push('/questionario');
  };

  const handleWhatsAppClick = async (customSlotMsg?: string) => {
    if (!psicologo) return;
    if (psicologo.isFreemium) {
      await handleFreemiumClick();
      return;
    }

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

  const openReviewModal = (useExisting = Boolean(myReview)) => {
    if (useExisting && myReview) {
      setReviewRating(Number(myReview.rating) || 0);
      setReviewComment(myReview.comment || '');
    } else {
      setReviewRating(0);
      setReviewComment('');
    }
    setReviewModalVisible(true);
  };

  const handleSubmitReview = async () => {
    if (!psicologo) return;
    if (!reviewRating || reviewRating < 1) {
      Alert.alert('Atenção', 'Por favor, selecione uma nota de 1 a 5 estrelas.');
      return;
    }

    const isEditing = Boolean(myReview?.id);
    setIsSubmittingReview(true);
    try {
      if (isEditing && myReview) {
        await api.put(`/api/reviews/${myReview.id}`, {
          rating: reviewRating,
          comment: reviewComment.trim(),
        });
      } else {
        await api.post('/api/reviews', {
          psychologistId: psicologo.id,
          rating: reviewRating,
          comment: reviewComment.trim(),
        });
      }
      setReviewModalVisible(false);
      setReviewRating(0);
      setReviewComment('');
      Alert.alert('Obrigado!', isEditing ? 'Avaliação atualizada com sucesso.' : 'Avaliação enviada com sucesso.');
      loadProfileData(false);
    } catch (err: any) {
      const status = err?.response?.status;
      if (status === 401) {
        Alert.alert(
          'Identificação Necessária',
          'Apenas pacientes autenticados podem publicar ou editar avaliações. Deseja fazer login agora?',
          [
            { text: 'Cancelar', style: 'cancel' },
            {
              text: 'Fazer Login',
              onPress: () => {
                setReviewModalVisible(false);
                router.push('/login');
              },
            },
          ]
        );
      } else if (status === 409) {
        const existing = err?.response?.data?.existingReview;
        if (existing?.id) {
          setMyReview(existing);
          Alert.alert(
            'Você já avaliou este profissional',
            'Encontramos sua avaliação anterior. Deseja substituí-la pelo que acabou de preencher ou carregar a anterior para editar?',
            [
              {
                text: 'Carregar anterior',
                onPress: () => {
                  setReviewRating(Number(existing.rating) || 0);
                  setReviewComment(existing.comment || '');
                },
              },
              {
                text: 'Atualizar agora',
                onPress: async () => {
                  try {
                    setIsSubmittingReview(true);
                    await api.put(`/api/reviews/${existing.id}`, {
                      rating: reviewRating,
                      comment: reviewComment.trim(),
                    });
                    setReviewModalVisible(false);
                    setReviewRating(0);
                    setReviewComment('');
                    Alert.alert('Obrigado!', 'Avaliação atualizada com sucesso.');
                    loadProfileData(false);
                  } catch (putErr: any) {
                    Alert.alert('Erro', putErr?.response?.data?.error || 'Não foi possível atualizar sua avaliação.');
                  } finally {
                    setIsSubmittingReview(false);
                  }
                },
              },
            ]
          );
        } else {
          Alert.alert('Aviso', 'Você já avaliou este profissional.');
        }
      } else {
        Alert.alert('Erro', err?.response?.data?.error || 'Não foi possível enviar sua avaliação.');
      }
    } finally {
      setIsSubmittingReview(false);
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
    <View key={text} className="bg-[#f0fdf4] border border-[#bbf7d0] px-3 py-1 rounded-[20px]">
      <Text className="font-sans text-[#166534] text-[12.5px] font-semibold leading-[17px]">{text}</Text>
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

  const nameParts = (psicologo.nome || '').trim().split(/\s+/).filter(Boolean);
  const firstSingleName = nameParts[0] || 'Psicólogo';
  const restName = nameParts.slice(1).join(' ');
  const { profTitle, novoText, pronome } = resolveGenderMeta(psicologo.genero_identidade);

  // Campos de especialidades (com filtro/normalização igual à Web)
  const temas = formatGenericTags(psicologo.temas_atuacao ?? psicologo.temas);
  const publico = formatGenericTags(psicologo.publico_alvo ?? psicologo.publico);
  const abordagens = formatGenericTags(psicologo.abordagens_tecnicas);
  const praticas = formatPracticeTags(psicologo.praticas_inclusivas ?? psicologo.praticas_afirmativas);
  const modalidadeList = normalizeList(psicologo.modalidade);
  const modalidadeLabel = modalidadeList.length > 0 ? modalidadeList.join(' // ') : 'Online';
  const cleanBio = stripBioHtml(psicologo.bio);
  const locText = psicologo.cidade && psicologo.estado ? `${psicologo.cidade}, ${psicologo.estado}` : '';
  const hasLocation = Boolean(locText);

  // Experiência clínica (texto completo e curto como na Web)
  let expTextFull = '';
  let expTextShort = '';
  if (psicologo.ano_inicio_experiencia) {
    const anos = new Date().getFullYear() - parseInt(String(psicologo.ano_inicio_experiencia), 10);
    if (!Number.isNaN(anos) && anos >= 0) {
      expTextFull =
        anos === 0
          ? 'Menos de 1 ano de experiência'
          : `Profissional com ${anos} ano${anos > 1 ? 's' : ''} de experiência`;
      expTextShort = anos === 0 ? 'Menos de 1 ano' : `${anos} ano${anos > 1 ? 's' : ''}`;
    }
  } else if (psicologo.experiencia) {
    expTextFull = String(psicologo.experiencia);
    expTextShort = String(psicologo.experiencia);
  }

  // Idade e aniversário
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

  // Avaliações Yelo + Google Meu Negócio
  let gData = psicologo.google_reviews_data;
  if (typeof gData === 'string') {
    try {
      gData = JSON.parse(gData);
    } catch (_) {
      gData = null;
    }
  }
  const hasGoogleReviews = Boolean(
    (psicologo.google_business_url || psicologo.google_place_id) &&
      gData &&
      gData.success &&
      !gData.is_simulated &&
      gData.is_live === true &&
      Array.isArray(gData.reviews) &&
      gData.reviews.length > 0
  );
  const googleReviews = hasGoogleReviews
    ? [...(gData.reviews as any[])].sort((a, b) => {
        const aTxt = a?.text && String(a.text).trim().length > 0 ? 1 : 0;
        const bTxt = b?.text && String(b.text).trim().length > 0 ? 1 : 0;
        return bTxt - aTxt;
      })
    : [];
  const googleRating = hasGoogleReviews && gData.rating ? Number(gData.rating) : 5.0;
  const googleTotalCount = hasGoogleReviews ? Number(gData.user_ratings_total || googleReviews.length || 0) : 0;
  const googleMapsUrl = (hasGoogleReviews && (gData.place_url || psicologo.google_business_url)) || null;

  const sortedYeloReviews = [...reviews].sort((a, b) => {
    const aTxt = a?.comment && String(a.comment).trim().length > 0 ? 1 : 0;
    const bTxt = b?.comment && String(b.comment).trim().length > 0 ? 1 : 0;
    if (aTxt !== bTxt) return bTxt - aTxt;
    return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
  });

  const yeloReviewCount = sortedYeloReviews.length;
  const yeloAvg =
    yeloReviewCount > 0
      ? (sortedYeloReviews.reduce((acc, r) => acc + (Number(r.rating) || 5), 0) / yeloReviewCount).toFixed(1)
      : '0.0';

  const totalCombinedReviewsCount = yeloReviewCount + (hasGoogleReviews ? googleReviews.length : 0);
  const totalCombinedBadgeCount = yeloReviewCount + googleTotalCount;

  let effectiveAggregateRating = yeloAvg;
  if (yeloReviewCount === 0 && hasGoogleReviews) {
    effectiveAggregateRating = googleRating.toFixed(1);
  } else if (yeloReviewCount > 0 && hasGoogleReviews && totalCombinedBadgeCount > 0) {
    const totalScore = parseFloat(yeloAvg) * yeloReviewCount + googleRating * googleTotalCount;
    effectiveAggregateRating = (totalScore / totalCombinedBadgeCount).toFixed(1);
  }

  const safeHttps = (val?: string | null) => {
    const str = String(val || '').trim();
    return /^https:\/\//i.test(str) ? str.replace(/["'<>]/g, '') : '';
  };
  const safeVideoUrl = safeHttps(psicologo.video_url || psicologo.reels_url || psicologo.video_apresentacao_url);
  const safePosterUrl = safeHttps(psicologo.video_poster_url);
  const hasReel = Boolean(safeVideoUrl);
  const reelSec = Number(psicologo.video_duration) || 0;
  const reelPillText = reelSec > 0 ? `Vídeo ${Math.round(reelSec)}s` : 'Vídeo';

  const postsAutor: any[] = Array.isArray(psicologo.postsAutor) ? psicologo.postsAutor : [];

  const socialItems = [
    { key: 'instagram', iconName: 'instagram' as const, url: buildSocialUrl('instagram', psicologo.instagram_url) },
    { key: 'linkedin', iconName: 'linkedin-in' as const, url: buildSocialUrl('linkedin', psicologo.linkedin_url) },
    { key: 'facebook', iconName: 'facebook-f' as const, url: buildSocialUrl('facebook', psicologo.facebook_url) },
    { key: 'tiktok', iconName: 'tiktok' as const, url: buildSocialUrl('tiktok', psicologo.tiktok_url) },
    { key: 'x', iconName: 'twitter' as const, url: buildSocialUrl('x', psicologo.x_url) },
  ].filter((s) => Boolean(s.url));

  const renderReviewsSection = () => {
    const displayedYelo = sortedYeloReviews.slice(0, 4);
    const displayedGoogle = googleReviews.slice(0, 4);
    const displayedTotal = displayedYelo.length + displayedGoogle.length;
    const isSingleReviewCard = displayedTotal === 1 && totalCombinedReviewsCount <= 5;
    const cardSizeClass = isSingleReviewCard
      ? 'w-full min-h-[126px]'
      : 'w-[280px] min-h-[164px] mr-3';

    const renderYeloCard = (r: any, i: number) => {
      const trimmedComment = (r.comment || '').trim();
      const hasComment = trimmedComment.length > 0;
      const authorLabel = r.patientName || 'Paciente Verificado';
      const authorInitial = (authorLabel.trim()[0] || 'P').toUpperCase();
      const formattedDate = r.createdAt ? new Date(r.createdAt).toLocaleDateString('pt-BR') : '';
      const isOwn = Boolean(myReview && Number(r.id) === Number(myReview.id));

      return (
        <TouchableOpacity
          key={`y-${r.id || i}`}
          activeOpacity={0.85}
          onPress={() => setAllReviewsModalVisible(true)}
          className={`${isOwn ? 'bg-[#f0fdf4] border-[#86efac]' : 'bg-[#f8faf9] border-[#e6ece8]'} border rounded-[16px] p-4 justify-between ${cardSizeClass}`}
        >
          <View>
            <View className="flex-row justify-between items-start gap-2.5 mb-2.5">
              <View className="flex-row items-center gap-2.5 flex-1">
                <View className="w-8 h-8 rounded-full bg-[#ecfdf5] border border-[#bbf7d0] items-center justify-center">
                  <Text className="font-sans font-bold text-[#1B4332] text-[12.5px]">{authorInitial}</Text>
                </View>
                <View className="flex-1">
                  <Text className="font-sans font-semibold text-[#1e293b] text-[14px]" numberOfLines={1}>
                    {authorLabel}
                  </Text>
                  {formattedDate ? (
                    <Text className="font-sans text-[#64748b] text-[11px]">{formattedDate}</Text>
                  ) : null}
                </View>
              </View>
              <Text className="text-[#f59e0b] text-[12.5px]">{'★'.repeat(Number(r.rating) || 5)}</Text>
            </View>

            <Text
              numberOfLines={4}
              className={`font-sans leading-[20px] mb-3 ${
                hasComment ? 'text-[#475569] text-[13.5px]' : 'text-[#94a3b8] italic text-[12.5px]'
              }`}
            >
              {hasComment ? `"${trimmedComment}"` : 'Avaliação sem comentário por escrito'}
            </Text>
          </View>

          <View className="pt-2.5 border-t border-black/5 flex-row items-center justify-between gap-2">
            {isOwn ? (
              <View className="bg-[#dcfce7] border border-[#bbf7d0] px-2 py-0.5 rounded-full">
                <Text className="font-sans font-bold text-[#166534] text-[11px]">Sua avaliação</Text>
              </View>
            ) : (
              <Text className="font-sans font-semibold text-[#166534] text-[11.5px]">✓ Avaliação Yelo</Text>
            )}
            {isOwn ? (
              <TouchableOpacity
                onPress={() => openReviewModal(true)}
                className="bg-white border border-[#1B4332] px-2.5 py-0.5 rounded-full"
              >
                <Text className="font-sans font-bold text-[#1B4332] text-[11.5px]">✏️ Editar</Text>
              </TouchableOpacity>
            ) : trimmedComment.length > 135 ? (
              <Text className="font-sans font-bold text-[#1B4332] text-[12px]">Ler completo →</Text>
            ) : null}
          </View>
        </TouchableOpacity>
      );
    };

    const renderGoogleCard = (gRev: any, idx: number) => {
      const trimmedGComment = (gRev.text || '').trim();
      const hasGComment = trimmedGComment.length > 0;
      const gName = gRev.author_name || 'Paciente Google';
      const gInitial = (gName.trim()[0] || 'P').toUpperCase();

      return (
        <TouchableOpacity
          key={`g-${idx}`}
          activeOpacity={0.85}
          onPress={() => setAllReviewsModalVisible(true)}
          className={`bg-[#f8fafc] border border-[#e2e8f0] rounded-[16px] p-4 justify-between ${cardSizeClass}`}
        >
          <View>
            <View className="flex-row justify-between items-start gap-2.5 mb-2.5">
              <View className="flex-row items-center gap-2.5 flex-1">
                {gRev.profile_photo_url ? (
                  <Image
                    source={{ uri: gRev.profile_photo_url }}
                    className="w-8 h-8 rounded-full bg-[#e2e8f0]"
                    resizeMode="cover"
                  />
                ) : (
                  <View className="w-8 h-8 rounded-full bg-[#e2e8f0] items-center justify-center">
                    <Text className="font-sans font-bold text-[#475569] text-[12.5px]">{gInitial}</Text>
                  </View>
                )}
                <View className="flex-1">
                  <Text className="font-sans font-semibold text-[#1e293b] text-[14px]" numberOfLines={1}>
                    {gName}
                  </Text>
                  <Text className="font-sans text-[#64748b] text-[11px]">
                    {gRev.relative_time_description || 'recentemente'}
                  </Text>
                </View>
              </View>
              <Text className="text-[#f59e0b] text-[12.5px]">{'★'.repeat(Number(gRev.rating) || 5)}</Text>
            </View>

            <Text
              numberOfLines={4}
              className={`font-sans leading-[20px] mb-3 ${
                hasGComment ? 'text-[#475569] text-[13.5px]' : 'text-[#94a3b8] italic text-[12.5px]'
              }`}
            >
              {hasGComment ? `"${trimmedGComment}"` : 'Avaliação sem comentário por escrito'}
            </Text>
          </View>

          <View className="pt-2.5 border-t border-black/5 flex-row items-center justify-between gap-2">
            <View className="flex-row items-center gap-1.5">
              <GoogleLogoSvg size={11} />
              <Text className="font-sans font-semibold text-[#475569] text-[11.5px]">Google Meu Negócio</Text>
            </View>
            {trimmedGComment.length > 135 ? (
              <Text className="font-sans font-bold text-[#1B4332] text-[12px]">Ler completo →</Text>
            ) : null}
          </View>
        </TouchableOpacity>
      );
    };

    return (
      <View
        onLayout={(e) => setReviewsY(e.nativeEvent.layout.y)}
        className="mx-2.5 bg-white rounded-[20px] px-4 py-5 mb-5 border border-[#f0f0f0] shadow-sm"
      >
        <View className="flex-row justify-between items-start flex-wrap gap-2.5 mb-3.5">
          <View className="flex-1 min-w-[200px]">
            <Text className="font-title-regular text-[#1B4332] text-[22px]">
              Avaliações dos Pacientes{totalCombinedReviewsCount > 0 ? ` (${totalCombinedReviewsCount})` : ''}
            </Text>
            <Text className="font-sans text-[#64748b] text-[13.5px] mt-0.5">
              Experiências e relatos de pessoas que acompanhei.
            </Text>
          </View>

          <TouchableOpacity
            onPress={() => openReviewModal(Boolean(myReview))}
            className="border-[1.5px] border-[#1B4332] rounded-full px-3.5 py-1.5"
          >
            <Text className="font-sans font-bold text-[#1B4332] text-[12.5px]">
              {myReview ? '✏️ Editar minha avaliação' : '+ Escrever avaliação'}
            </Text>
          </TouchableOpacity>
        </View>

        {hasGoogleReviews && (
          <View className="flex-row items-center justify-between gap-2.5 bg-[#f8fafc] border border-[#e2e8f0] rounded-[12px] px-3 py-2.5 mb-3.5">
            <View className="flex-row items-center gap-1.5 flex-1 flex-wrap">
              <GoogleLogoSvg size={16} />
              <Text className="font-sans font-bold text-[#1e293b] text-[13.5px]">
                {googleRating.toFixed(1)} <Text className="text-[#f59e0b]">★</Text>
              </Text>
              <Text className="font-sans text-[#64748b] text-[12.5px]">
                · {googleTotalCount} no Google
              </Text>
            </View>
            {googleMapsUrl ? (
              <TouchableOpacity onPress={() => Linking.openURL(googleMapsUrl)}>
                <Text className="font-sans font-semibold text-[#1B4332] text-[12.5px]">Ver no Maps ↗</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        )}

        {totalCombinedReviewsCount === 0 ? (
          <Text className="font-sans text-[#666] italic text-[14px] leading-5">
            Este profissional ingressou recentemente. Se você já conhece o trabalho, seja o primeiro a deixar um depoimento!
          </Text>
        ) : isSingleReviewCard ? (
          <View>
            {displayedYelo.map(renderYeloCard)}
            {displayedGoogle.map(renderGoogleCard)}
          </View>
        ) : (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ alignItems: 'stretch', paddingHorizontal: 16 }}
              className="-mx-4 pb-1"
            >
              {displayedYelo.map(renderYeloCard)}
              {displayedGoogle.map(renderGoogleCard)}

              {totalCombinedReviewsCount > 5 && (
                <TouchableOpacity
                  onPress={() => setAllReviewsModalVisible(true)}
                  className="w-[180px] min-h-[164px] border-[1.5px] border-[#1B4332] rounded-[16px] px-4 py-4 items-center justify-center mr-2"
                >
                  <Text className="font-sans font-bold text-[#1B4332] text-[13.5px] text-center">
                    Ver todas as {totalCombinedReviewsCount} avaliações
                  </Text>
                </TouchableOpacity>
              )}
            </ScrollView>

            {displayedTotal > 1 && (
              <View className="flex-row items-center justify-center gap-2 mt-2">
                <View className="flex-row items-center gap-1">
                  <View className="w-3.5 h-[5px] rounded-full bg-[#1B4332]" />
                  <View className="w-[5px] h-[5px] rounded-full bg-[#cbd5e1]" />
                  <View className="w-[5px] h-[5px] rounded-full bg-[#cbd5e1]" />
                </View>
                <Text className="font-sans text-[#94a3b8] text-[12px] font-medium">Deslize para ver mais</Text>
              </View>
            )}
          </>
        )}
      </View>
    );
  };

  const renderAgendaSection = () => {
    if (psicologo?.show_public_availability === false) return null;
    const freeSummary =
      psicologo.free_session_active && psicologo.free_session_time
        ? `Inclui conversa inicial grátis (${psicologo.free_session_time})`
        : 'Sessão de 50 min • Confirmação direta no WhatsApp';

    return (
      <View
        onLayout={(e) => setAgendaY(e.nativeEvent.layout.y)}
        className="mx-2.5 bg-white rounded-[20px] px-4 py-5 mb-5 border border-[#f0f0f0] shadow-sm"
      >
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => setAgendaExpanded((prev) => !prev)}
        >
          <View className="flex-row items-center justify-between gap-2">
            <Text className="font-title-regular text-[#1B4332] text-[22px] flex-1">Agenda & Horários</Text>
            <View className="flex-row items-center gap-1.5 bg-white border border-[#cbd5e1] px-3 py-1.5 rounded-full">
              <Text className="font-sans font-bold text-[#1B4332] text-[12px]">
                {agendaExpanded ? 'Ocultar' : 'Ver horários'}
              </Text>
              <Feather name={agendaExpanded ? 'chevron-up' : 'chevron-down'} size={14} color="#1B4332" />
            </View>
          </View>

          <Text className="font-sans text-[#64748b] text-[13px] mt-2 leading-[18px]">
            Escolha um dia e horário para pré-reservar direto no WhatsApp.
          </Text>

          <View className="mt-2.5 self-start flex-row items-center gap-1.5 bg-[#f0fdf4] border border-[#bbf7d0] px-3 py-1.5 rounded-full">
            <Feather name="clock" size={12} color="#166534" />
            <Text className="font-sans font-bold text-[#166534] text-[11.5px]">
              {isRealSchedule
                ? 'Horários em tempo real • Brasília'
                : 'Horários habituais • Confirmar no WhatsApp'}
            </Text>
          </View>
        </TouchableOpacity>

        {agendaExpanded && (
          <View className="mt-4 pt-4 border-t border-[#f1f5f9]">
            {dayGroups.length === 0 ? (
              <Text className="font-sans text-[#64748b] text-[13.5px] leading-5">
                Consulte horários disponíveis diretamente pelo WhatsApp.
              </Text>
            ) : (
              <>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-3.5">
                  <View className="flex-row gap-2">
                    {dayGroups.map((day) => {
                      const isSelected = activeDayGroup?.dateKey === day.dateKey;
                      return (
                        <TouchableOpacity
                          key={day.dateKey}
                          onPress={() => {
                            setSelectedDayKey(day.dateKey);
                            setSelectedPeriod('all');
                            setSelectedSlot(null);
                          }}
                          style={{
                            paddingHorizontal: 10,
                            paddingVertical: 9,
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
                              fontSize: 10.5,
                              fontWeight: '700',
                              textTransform: 'uppercase',
                              color: isSelected ? 'rgba(255,255,255,0.85)' : '#64748b',
                            }}
                          >
                            {day.labelTop}
                          </Text>
                          <Text
                            style={{
                              fontSize: 14,
                              fontWeight: '800',
                              color: isSelected ? '#ffffff' : '#334155',
                              marginVertical: 2,
                            }}
                          >
                            {day.labelSub}
                          </Text>
                          <Text
                            style={{
                              fontSize: 10.5,
                              fontWeight: '600',
                              color: isSelected ? '#FFEE8C' : '#15803d',
                            }}
                          >
                            {day.slots.length} livre{day.slots.length > 1 ? 's' : ''}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </ScrollView>

                {availablePeriodsForDay.length > 1 && (
                  <View className="flex-row flex-wrap gap-2 mb-3.5">
                    {(['all', ...availablePeriodsForDay] as const).map((period) => {
                      const isActive = selectedPeriod === period;
                      return (
                        <TouchableOpacity
                          key={period}
                          onPress={() => setSelectedPeriod(period)}
                          style={{
                            paddingHorizontal: 12,
                            paddingVertical: 5,
                            borderRadius: 999,
                            borderWidth: 1,
                            borderColor: isActive ? '#16a34a' : '#cbd5e1',
                            backgroundColor: isActive ? '#dcfce7' : '#ffffff',
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 12,
                              fontWeight: isActive ? '700' : '600',
                              color: isActive ? '#14532d' : '#475569',
                            }}
                          >
                            {period === 'all' ? 'Todos' : period}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}

                {visiblePeriodSlots.length === 0 ? (
                  <Text className="font-sans text-[#64748b] text-[13px] py-2 mb-3">
                    Nenhum horário neste turno para este dia. Tente outro turno ou dia.
                  </Text>
                ) : (
                  <View className="gap-3.5 mb-4">
                    {(selectedPeriod === 'all' ? availablePeriodsForDay : [selectedPeriod]).map((perName) => {
                      const groupSlots = visiblePeriodSlots.filter((s) => s.period === perName);
                      if (groupSlots.length === 0) return null;
                      const icon = perName === 'Manhã' ? '🌅' : perName === 'Tarde' ? '☀️' : '🌙';
                      return (
                        <View key={perName}>
                          <Text className="font-sans font-extrabold text-[#64748b] text-[11.5px] uppercase tracking-wider mb-2">
                            {icon} {perName}
                          </Text>
                          <View className="flex-row flex-wrap gap-2">
                            {groupSlots.map((slot) => {
                              const isPicked =
                                selectedSlot?.dateLabel === activeDayGroup?.fullLabel &&
                                selectedSlot?.timeLabel === slot.timeLabel;
                              return (
                                <TouchableOpacity
                                  key={slot.id}
                                  onPress={() =>
                                    setSelectedSlot((prev) =>
                                      prev?.dateLabel === activeDayGroup?.fullLabel && prev?.timeLabel === slot.timeLabel
                                        ? null
                                        : {
                                            dateLabel: activeDayGroup?.fullLabel || '',
                                            timeLabel: slot.timeLabel,
                                            period: slot.period,
                                          }
                                    )
                                  }
                                  style={{
                                    paddingHorizontal: 14,
                                    paddingVertical: 9,
                                    borderRadius: 12,
                                    borderWidth: 1.5,
                                    borderColor: isPicked ? '#1B4332' : '#cbd5e1',
                                    backgroundColor: isPicked ? '#1B4332' : '#ffffff',
                                    alignItems: 'center',
                                    minWidth: 88,
                                  }}
                                >
                                  <Text
                                    style={{
                                      fontSize: 13.5,
                                      fontWeight: '700',
                                      color: isPicked ? '#FFEE8C' : '#1e293b',
                                    }}
                                  >
                                    {isPicked ? `✓ ${slot.timeLabel}` : slot.timeLabel}
                                  </Text>
                                  <Text
                                    style={{
                                      fontSize: 10.5,
                                      fontWeight: '600',
                                      color: isPicked ? 'rgba(255,238,140,0.85)' : '#64748b',
                                      marginTop: 1,
                                    }}
                                  >
                                    {isPicked ? 'Selecionado' : slot.durLabel}
                                  </Text>
                                </TouchableOpacity>
                              );
                            })}
                          </View>
                        </View>
                      );
                    })}
                  </View>
                )}

                {selectedSlot ? (
                  <View className="bg-[#f0fdf4] border-[1.5px] border-[#86efac] rounded-[16px] p-4">
                    <Text className="font-sans font-bold text-[#1B4332] text-[14px]">
                      {selectedSlot.dateLabel} às {selectedSlot.timeLabel}
                    </Text>
                    <Text className="font-sans text-[#64748b] text-[12px] mt-0.5 mb-3">
                      {selectedSlot.period} • {freeSummary}
                    </Text>
                    <TouchableOpacity
                      onPress={() =>
                        handleWhatsAppClick(
                          `Olá, ${firstSingleName}! Vi seu perfil na Yelo e gostaria de pré-reservar o horário de ${selectedSlot.dateLabel} às ${selectedSlot.timeLabel}.`
                        )
                      }
                      className="bg-[#1B4332] rounded-full py-3 px-5 flex-row items-center justify-center gap-2"
                    >
                      <FontAwesome name="whatsapp" size={17} color="white" />
                      <Text className="font-sans font-bold text-white text-[13.5px]">
                        Pré-reservar {selectedSlot.timeLabel} no WhatsApp
                      </Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View className="bg-[#f8fafc] border border-dashed border-[#cbd5e1] rounded-[16px] px-4 py-3.5 items-center">
                    <Text className="font-sans font-bold text-[#334155] text-[13px] text-center">
                      Toque em um horário acima para pré-reservar
                    </Text>
                    <Text className="font-sans text-[#64748b] text-[12px] text-center mt-0.5">
                      Sem cobrança antecipada • Confirmação direto no WhatsApp
                    </Text>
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
    (psicologo.free_session_active && psicologo.free_session_time ? 38 : 0) +
    (nextAvailableSlot && !nextSlotBadgeDismissed ? 40 : 0);

  return (
    <View className="flex-1 bg-[#f9fafb]" style={{ paddingTop: insets.top }}>
      {/* HEADER SUPERIOR */}
      <View className="flex-row items-center justify-between px-4 py-2.5 bg-white border-b border-[#f0f0f0] z-20">
        <TouchableOpacity
          onPress={() => goBackOrHome(router)}
          className="w-9 h-9 rounded-full bg-[#f8f9fa] items-center justify-center"
        >
          <Feather name="arrow-left" size={19} color="#1B4332" />
        </TouchableOpacity>
        <Text className="font-title text-[#1B4332] text-[17px]">Perfil Profissional</Text>
        <TouchableOpacity
          onPress={handleShare}
          className="w-9 h-9 rounded-full bg-[#f8f9fa] items-center justify-center"
        >
          <Ionicons name="share-outline" size={19} color="#1B4332" />
        </TouchableOpacity>
      </View>

      <ScrollView
        ref={scrollRef}
        className="flex-1"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 175 + bottomBannerExtra }}
        alwaysBounceVertical
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              try {
                await loadProfileData(false);
              } finally {
                setRefreshing(false);
              }
            }}
            colors={['#1B4332']}
            tintColor="#1B4332"
          />
        }
      >
        {/* CARD 1: HERO + MOBILE QUICK INFO + SOBRE MIM + ESPECIALIDADES */}
        <View className="mx-2.5 mt-3.5 bg-white rounded-[20px] px-4 py-5 mb-5 border border-[#f0f0f0] shadow-sm">
          {/* HERO */}
          <View className="items-center mb-6">
            <TouchableOpacity
              activeOpacity={hasReel ? 0.85 : 1}
              disabled={!hasReel}
              onPress={() => {
                if (hasReel) setReelModalVisible(true);
              }}
              className="items-center mb-4"
            >
              {hasReel ? (
                <View className="w-[140px] h-[140px] rounded-full p-[4px] bg-[#10b981] shadow-sm">
                  <Image
                    source={{ uri: resolvePhotoUrl(psicologo.fotoUrl) }}
                    className="w-full h-full rounded-full border-[3px] border-white"
                    resizeMode="cover"
                  />
                </View>
              ) : (
                <View className="w-[140px] h-[140px] rounded-full p-1 border-2 border-dashed border-[#1B4332]">
                  <Image
                    source={{ uri: resolvePhotoUrl(psicologo.fotoUrl) }}
                    className="w-full h-full rounded-full"
                    resizeMode="cover"
                  />
                </View>
              )}

              {hasReel && (
                <View className="flex-row items-center gap-1.5 bg-[#1B4332] border-2 border-white px-3 py-1 rounded-full -mt-4 shadow-sm">
                  <Feather name="play" size={11} color="#FFEE8C" />
                  <Text className="font-sans font-bold text-[#FFEE8C] text-[11.5px]">{reelPillText}</Text>
                </View>
              )}
            </TouchableOpacity>

            {/* NOME (Primeiro nome + selo verificado na 1a linha, restante na 2a linha igual web mobile) */}
            <View className="items-center mb-1.5">
              <View className="flex-row items-center justify-center relative">
                <Text className="font-title text-[#1B4332] text-[30px] leading-[34px]">{firstSingleName}</Text>
                <View className="ml-1 -mt-2">
                  <VerifiedBadge size={24} />
                </View>
              </View>
              {restName ? (
                <Text className="font-title text-[#555] text-[20px] font-medium leading-[25px] text-center mt-0.5">
                  {restName}
                </Text>
              ) : null}
            </View>

            {/* SUBTÍTULO: Profissão | Abordagem */}
            <Text className="font-sans text-[#666] text-[14.5px] text-center px-3 mb-2.5 leading-5">
              {profTitle} | {abordagens[0] || 'Psicoterapia e Acolhimento'}
            </Text>

            {/* AVALIAÇÃO CLICÁVEL (paridade exata com psi_perfil_publico.ejs) */}
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => scrollRef.current?.scrollTo({ y: Math.max(0, reviewsY - 12), animated: true })}
              className="flex-row flex-wrap items-center justify-center mb-3.5"
            >
              {yeloReviewCount === 0 && !hasGoogleReviews ? (
                <Text className="font-sans text-[#666] text-[13.5px] font-semibold">{novoText}</Text>
              ) : yeloReviewCount === 0 && hasGoogleReviews ? (
                <>
                  <View className="flex-row items-center">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Text
                        key={star}
                        style={{ color: star <= Math.round(googleRating) ? '#f59e0b' : '#e5e7eb', fontSize: 17 }}
                      >
                        ★
                      </Text>
                    ))}
                  </View>
                  <Text className="font-sans text-[#1e293b] text-[13.5px] font-bold ml-1.5">
                    {googleRating.toFixed(1)}
                  </Text>
                  <View className="ml-2 flex-row items-center gap-1 bg-[#f1f5f9] border border-[#e2e8f0] px-2 py-0.5 rounded-[12px]">
                    <GoogleLogoSvg size={12} />
                    <Text className="font-sans font-semibold text-[#475569] text-[11.5px]">
                      Google ({googleTotalCount})
                    </Text>
                  </View>
                </>
              ) : (
                <>
                  <View className="flex-row items-center">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Text
                        key={star}
                        style={{ color: star <= Math.round(Number(yeloAvg)) ? '#f59e0b' : '#e5e7eb', fontSize: 17 }}
                      >
                        ★
                      </Text>
                    ))}
                  </View>
                  <Text className="font-sans text-[#666] text-[13.5px] font-semibold ml-1.5">
                    {yeloAvg} de 5
                  </Text>
                  {hasGoogleReviews && (
                    <View className="ml-2 flex-row items-center gap-1 bg-[#f1f5f9] border border-[#e2e8f0] px-2 py-0.5 rounded-[12px]">
                      <GoogleLogoSvg size={12} />
                      <Text className="font-sans font-semibold text-[#475569] text-[11.5px]">
                        + {googleTotalCount} no Google
                      </Text>
                    </View>
                  )}
                </>
              )}
            </TouchableOpacity>

            {/* BLOCO DE AUTORIDADE */}
            <View className="flex-row flex-wrap justify-center gap-2 mb-4">
              <View className="flex-row items-center gap-1.5 bg-[#f8f9fa] px-3 py-1.5 rounded-[20px] border border-[#eee]">
                <Text className="text-[12.5px] text-[#16a34a] font-bold">✓</Text>
                <Text className="font-sans font-semibold text-[#444] text-[12.5px]">CRP: {psicologo.crp}</Text>
              </View>
              <View className="flex-row items-center gap-1.5 bg-[#f8f9fa] px-3 py-1.5 rounded-[20px] border border-[#eee]">
                <Text className="text-[12.5px] text-[#0284c7]">🔒</Text>
                <Text className="font-sans font-semibold text-[#444] text-[12.5px]">Sigilo Garantido</Text>
              </View>
              {expTextFull ? (
                <View className="flex-row items-center gap-1.5 bg-[#f8f9fa] px-3 py-1.5 rounded-[20px] border border-[#eee]">
                  <Text className="text-[12.5px]">⭐</Text>
                  <Text className="font-sans font-semibold text-[#444] text-[12.5px]">{expTextFull}</Text>
                </View>
              ) : null}
              {idadeText ? (
                <View className="flex-row items-center gap-1.5 bg-[#f8f9fa] px-3 py-1.5 rounded-[20px] border border-[#eee]">
                  <Text className="text-[12.5px]">👤</Text>
                  <Text className="font-sans font-semibold text-[#444] text-[12.5px]">{idadeText}</Text>
                </View>
              ) : null}
              {isBirthday ? (
                <View className="flex-row items-center gap-1 bg-[#fffbeb] px-3 py-1.5 rounded-[20px] border border-[#fde68a]">
                  <Text className="text-[12.5px]">🎉</Text>
                  <Text className="font-sans font-bold text-[#b45309] text-[12.5px]">Feliz Aniversário!</Text>
                </View>
              ) : null}
            </View>

            {/* INFORMAÇÕES RÁPIDAS MOBILE (.mobile-quick-info) */}
            <View className="w-full border-t border-dashed border-[#eee] pt-3.5">
              {/* Linha de Confiança */}
              <View className="flex-row flex-wrap justify-center gap-x-5 gap-y-2 pb-3.5 mb-3 border-b border-dashed border-[#eee]">
                <View className="flex-row items-center gap-1.5">
                  <Feather name="shield" size={14} color="#16a34a" />
                  <Text className="font-sans font-bold text-[#16a34a] text-[11px] uppercase">Verificado</Text>
                </View>
                <View className="flex-row items-center gap-1.5">
                  <Feather name="check-circle" size={14} color="#1B4332" />
                  <Text className="font-sans font-bold text-[#1B4332] text-[11px] uppercase">CRP Ativo</Text>
                </View>
                {expTextShort ? (
                  <View className="flex-row items-center gap-1">
                    <Text className="text-[12px]">⭐</Text>
                    <Text className="font-sans font-bold text-[#f59e0b] text-[11px] uppercase">{expTextShort}</Text>
                  </View>
                ) : null}
              </View>

              {/* Idade / Localização / Atendimento */}
              <View className="flex-row flex-wrap justify-center items-center gap-x-5 gap-y-3">
                {idadeText ? (
                  <View className="flex-row items-center gap-2">
                    <View className="w-8 h-8 rounded-[10px] bg-[#f3e8ff] items-center justify-center">
                      <Text className="text-[14px]">👤</Text>
                    </View>
                    <View>
                      <Text className="font-sans font-bold text-[#888] text-[10px] uppercase tracking-wider">Idade</Text>
                      <Text className="font-sans font-semibold text-[#333] text-[13px]">
                        {idadeText}
                        {isBirthday ? ' 🎉 Parabéns!' : ''}
                      </Text>
                    </View>
                  </View>
                ) : null}

                {hasLocation ? (
                  <View className="flex-row items-center gap-2">
                    <View className="w-8 h-8 rounded-[10px] bg-[#e8f5e9] items-center justify-center">
                      <Text className="text-[14px]">📍</Text>
                    </View>
                    <View>
                      <Text className="font-sans font-bold text-[#888] text-[10px] uppercase tracking-wider">
                        Localização
                      </Text>
                      <Text className="font-sans font-semibold text-[#333] text-[13px]">{locText}</Text>
                    </View>
                  </View>
                ) : null}

                <View className="flex-row items-center gap-2">
                  <View className="w-8 h-8 rounded-[10px] bg-[#e0f2fe] items-center justify-center">
                    <Text className="text-[14px]">💻</Text>
                  </View>
                  <View>
                    <Text className="font-sans font-bold text-[#888] text-[10px] uppercase tracking-wider">
                      Atendimento
                    </Text>
                    <Text className="font-sans font-semibold text-[#333] text-[13px]">{modalidadeLabel}</Text>
                  </View>
                </View>
              </View>
            </View>
          </View>

          {/* SOBRE MIM (BIO SEM TAGS HTML) */}
          <View className="mb-8">
            <Text className="font-title-regular text-[#1B4332] text-[21px] mb-1">Sobre Mim</Text>
            <Text className="font-sans text-[#666] text-[13.5px] mb-3.5 border-b border-[#f0f0f0] pb-2.5">
              Conheça um pouco mais sobre minha trajetória e como posso te ajudar.
            </Text>
            <View className="bg-[#f8f9fa] p-4 rounded-[16px] border border-[#e9ecef]">
              <Text
                className="font-sans text-[#444] text-[15px] leading-[23px] text-left"
                numberOfLines={cleanBio.length > 350 && !isBioExpanded ? 5 : undefined}
              >
                {cleanBio || 'Biografia não informada.'}
              </Text>
              {cleanBio.length > 350 && (
                <TouchableOpacity onPress={() => setIsBioExpanded((prev) => !prev)} className="mt-2.5">
                  <Text className="font-sans font-bold text-[#1B4332] text-[14px] underline">
                    {isBioExpanded ? 'Mostrar menos' : 'Ler mais sobre mim'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* ESPECIALIDADES E ATUAÇÃO (GRID 2x2 IGUAL À WEB) */}
          <View>
            <Text className="font-title-regular text-[#1B4332] text-[21px] mb-1">Especialidades e Atuação</Text>
            <Text className="font-sans text-[#666] text-[13.5px] mb-4 border-b border-[#f0f0f0] pb-2.5">
              Áreas em que tenho maior experiência e foco de estudo.
            </Text>

            <View className="flex-row gap-3.5 mb-5">
              <View className="flex-1 min-w-0">
                <Text className="font-sans font-bold text-[#888] text-[11.5px] mb-2.5 uppercase tracking-wide">
                  Temas de Atuação
                </Text>
                {temas.length > 0 ? (
                  <View className="flex-row flex-wrap gap-1.5">{temas.map(renderTag)}</View>
                ) : (
                  <Text className="font-sans text-[#aaa] text-[13px] italic">Não informado</Text>
                )}
              </View>

              <View className="flex-1 min-w-0">
                <Text className="font-sans font-bold text-[#888] text-[11.5px] mb-2.5 uppercase tracking-wide">
                  Público-Alvo
                </Text>
                {publico.length > 0 ? (
                  <View className="flex-row flex-wrap gap-1.5">{publico.map(renderTag)}</View>
                ) : (
                  <Text className="font-sans text-[#aaa] text-[13px] italic">Não informado</Text>
                )}
              </View>
            </View>

            <View className="flex-row gap-3.5">
              <View className="flex-1 min-w-0">
                <Text className="font-sans font-bold text-[#888] text-[11.5px] mb-2.5 uppercase tracking-wide">
                  Abordagem Técnica
                </Text>
                {abordagens.length > 0 ? (
                  <View className="flex-row flex-wrap gap-1.5">{abordagens.map(renderTag)}</View>
                ) : (
                  <Text className="font-sans text-[#aaa] text-[13px] italic">Não informado</Text>
                )}
              </View>

              <View className="flex-1 min-w-0">
                <Text className="font-sans font-bold text-[#888] text-[11.5px] mb-2.5 uppercase tracking-wide">
                  Práticas Afirmativas
                </Text>
                {praticas.length > 0 ? (
                  <View className="flex-row flex-wrap gap-1.5">{praticas.map(renderTag)}</View>
                ) : (
                  <Text className="font-sans text-[#aaa] text-[13px] italic">Não informado</Text>
                )}
              </View>
            </View>
          </View>
        </View>

        {/* FORMAÇÃO ACADÊMICA */}
        {psicologo.formacao_nivel || psicologo.formacao_desc ? (
          <View className="mx-2.5 bg-white rounded-[20px] px-4 py-5 mb-5 border border-[#f0f0f0] shadow-sm">
            <Text className="font-title-regular text-[#1B4332] text-[21px] mb-1">Formação Acadêmica</Text>
            <Text className="font-sans text-[#666] text-[13.5px] mb-4 border-b border-[#f0f0f0] pb-2.5">
              Minha base de conhecimento e especializações.
            </Text>
            <View className="flex-row items-start gap-3.5">
              <View className="w-[44px] h-[44px] bg-[#e0f2fe] rounded-[12px] items-center justify-center mt-0.5">
                <Text className="text-[22px]">🎓</Text>
              </View>
              <View className="flex-1">
                <Text className="font-sans font-bold text-[#333] text-[16px] mb-1">
                  {psicologo.formacao_nivel || 'Formação Superior'}
                </Text>
                <Text className="font-sans text-[#666] text-[14px] leading-[21px]">
                  {psicologo.formacao_desc || 'Sem detalhes adicionais informados.'}
                </Text>
              </View>
            </View>
          </View>
        ) : null}

        {/* AVALIAÇÕES ACIMA DA AGENDA SE TIVER REVIEWS */}
        {totalCombinedReviewsCount > 0 && renderReviewsSection()}

        {/* AGENDA & HORÁRIOS */}
        {psicologo.show_public_availability !== false && renderAgendaSection()}

        {/* AVALIAÇÕES ABAIXO DA AGENDA SE ZERADA */}
        {totalCombinedReviewsCount === 0 && renderReviewsSection()}

        {/* ARTIGOS PUBLICADOS PELO PSICÓLOGO (Lista Editorial Compacta - Paridade Web) */}
        {postsAutor.length > 0 && (
          <View className="mx-2.5 bg-white rounded-[20px] px-4 py-5 mb-5 border border-[#f0f0f0] shadow-sm">
            <Text className="font-title-regular text-[#1B4332] text-[22px] mb-0.5">
              Artigos de {firstSingleName}
            </Text>
            <Text className="font-sans text-[#666] text-[13.5px] mb-2 border-b border-[#f0f0f0] pb-2.5">
              Conteúdos publicados no blog da Yelo.
            </Text>
            <View>
              {postsAutor.map((post, idx) => (
                <TouchableOpacity
                  key={String(post.id)}
                  activeOpacity={0.75}
                  onPress={() => {
                    if (post.slug) Linking.openURL(`https://www.yelopsi.com.br/blog/post/${post.slug}`);
                  }}
                  className={`py-3 flex-row items-center gap-3 ${
                    idx < postsAutor.length - 1 ? 'border-b border-[#f1f5f9]' : 'pb-1'
                  }`}
                >
                  <View className="w-[34px] h-[34px] rounded-[10px] bg-[#f0fdf4] border border-[#dcfce7] items-center justify-center">
                    <Feather name="file-text" size={16} color="#1B4332" />
                  </View>
                  <View className="flex-1 min-w-0">
                    <Text
                      numberOfLines={2}
                      className="font-sans font-semibold text-[#1B4332] text-[14.5px] leading-[19px] mb-1"
                    >
                      {post.titulo}
                    </Text>
                    <View className="flex-row items-center gap-2.5">
                      {post.createdAt ? (
                        <Text className="font-sans text-[#64748b] text-[12px]">
                          {new Date(post.createdAt).toLocaleDateString('pt-BR')}
                        </Text>
                      ) : null}
                      {Number(post.curtidas || 0) > 0 ? (
                        <View className="flex-row items-center gap-1">
                          <FontAwesome name="heart" size={11} color="#ef4444" />
                          <Text className="font-sans text-[#64748b] text-[12px]">{post.curtidas}</Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                  <Feather name="chevron-right" size={16} color="#94a3b8" />
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}

        {/* REDES SOCIAIS (ÍCONES CIRCULARES IGUAIS À WEB) */}
        {socialItems.length > 0 && (
          <View className="mx-2.5 bg-white rounded-[20px] px-4 py-5 mb-5 border border-[#f0f0f0] shadow-sm">
            <Text className="font-title-regular text-[#1B4332] text-[21px] mb-1">Redes Sociais</Text>
            <Text className="font-sans text-[#666] text-[13.5px] mb-4 border-b border-[#f0f0f0] pb-2.5">
              Acompanhe meus conteúdos e dicas diárias.
            </Text>
            <View className="flex-row flex-wrap gap-3">
              {socialItems.map((item) => (
                <TouchableOpacity
                  key={item.key}
                  onPress={() => item.url && Linking.openURL(item.url)}
                  className="w-[44px] h-[44px] rounded-full bg-[#f8f9fa] border border-[#e0e0e0] items-center justify-center"
                >
                  <FontAwesome5 name={item.iconName} size={18} color="#555" />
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
            <View className="flex-row items-center gap-2.5 flex-1 pr-3">
              <Image
                source={{ uri: resolvePhotoUrl(psicologo.fotoUrl) }}
                className="w-9 h-9 rounded-full border-2 border-[#FFEE8C]"
                resizeMode="cover"
              />
              <View className="flex-1">
                <Text className="font-sans font-bold text-white text-[15px]" numberOfLines={1}>
                  {psicologo.nome}
                </Text>
                <Text className="font-sans font-semibold text-[#FFEE8C] text-[12px]">
                  CRP: {psicologo.crp || 'Verificado'}
                </Text>
              </View>
            </View>
            <TouchableOpacity
              onPress={() => setReelModalVisible(false)}
              className="w-9 h-9 rounded-full bg-white/15 items-center justify-center"
            >
              <Feather name="x" size={20} color="#ffffff" />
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
            className="px-4 pt-3 flex-row gap-2.5 bg-[#0a120d]"
            style={{ paddingBottom: Math.max(insets.bottom, 16) }}
          >
            {psicologo.show_public_availability !== false && (
              <TouchableOpacity
                onPress={() => {
                  setReelModalVisible(false);
                  setAgendaExpanded(true);
                  setTimeout(
                    () => scrollRef.current?.scrollTo({ y: Math.max(0, agendaY - 20), animated: true }),
                    220
                  );
                }}
                className="flex-1 bg-[#FFEE8C] rounded-full py-3.5 items-center justify-center"
              >
                <Text className="font-sans font-extrabold text-[#1B4332] text-[14px]">Ver horários livres</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              onPress={() => {
                setReelModalVisible(false);
                setTimeout(() => handleWhatsAppClick(), 220);
              }}
              className="flex-1 bg-[#1B4332] border border-white/25 rounded-full py-3.5 items-center justify-center"
            >
              <Text className="font-sans font-bold text-white text-[14px]">Chamar no WhatsApp</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* MODAL TODAS AS AVALIAÇÕES (Com banner Google + barra fixa inferior igual à Web) */}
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

          <ScrollView className="flex-1 px-4 py-4" contentContainerStyle={{ paddingBottom: 150, gap: 12 }}>
            {hasGoogleReviews && (
              <View className="flex-row items-center justify-between gap-2.5 bg-[#f8fafc] border border-[#e2e8f0] rounded-[12px] px-3 py-2.5">
                <View className="flex-row items-center gap-1.5 flex-1 flex-wrap">
                  <GoogleLogoSvg size={16} />
                  <Text className="font-sans font-bold text-[#1e293b] text-[13.5px]">
                    {googleRating.toFixed(1)} <Text className="text-[#f59e0b]">★</Text>
                  </Text>
                  <Text className="font-sans text-[#64748b] text-[12.5px]">
                    · {googleTotalCount} no Google
                  </Text>
                </View>
                {googleMapsUrl ? (
                  <TouchableOpacity onPress={() => Linking.openURL(googleMapsUrl)}>
                    <Text className="font-sans font-semibold text-[#1B4332] text-[12.5px]">Ver no Maps ↗</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            )}

            {googleReviews.map((gRev, idx) => (
              <View key={`all-g-${idx}`} className="bg-white border-[1.5px] border-[#e2e8f0] rounded-[16px] p-4">
                <View className="flex-row justify-between items-start mb-2.5 gap-2">
                  <View className="flex-row items-center gap-2.5 flex-1">
                    {gRev.profile_photo_url ? (
                      <Image
                        source={{ uri: gRev.profile_photo_url }}
                        className="w-[38px] h-[38px] rounded-full bg-[#e2e8f0]"
                        resizeMode="cover"
                      />
                    ) : (
                      <View className="w-[38px] h-[38px] rounded-full bg-[#e2e8f0] items-center justify-center">
                        <Text className="font-sans font-bold text-[#475569] text-[14px]">
                          {(gRev.author_name || 'P')[0].toUpperCase()}
                        </Text>
                      </View>
                    )}
                    <View className="flex-1">
                      <Text className="font-sans font-semibold text-[#1e293b] text-[15px]" numberOfLines={1}>
                        {gRev.author_name || 'Paciente Google'}
                      </Text>
                      <Text className="font-sans text-[#64748b] text-[12px]">
                        {gRev.relative_time_description || 'recentemente'}
                      </Text>
                    </View>
                  </View>
                  <View className="items-end gap-1">
                    <Text className="text-[#f59e0b] text-[13px]">{'★'.repeat(Number(gRev.rating) || 5)}</Text>
                    <View className="flex-row items-center gap-1 bg-[#e2e8f0] px-2 py-0.5 rounded-[10px]">
                      <GoogleLogoSvg size={10} />
                      <Text className="font-sans font-semibold text-[#475569] text-[10.5px]">
                        Google Meu Negócio
                      </Text>
                    </View>
                  </View>
                </View>
                <Text
                  className={`font-sans italic leading-5 ${
                    gRev.text && String(gRev.text).trim() ? 'text-[#475569] text-[14px]' : 'text-[#888] text-[13px]'
                  }`}
                >
                  {gRev.text && String(gRev.text).trim()
                    ? `"${String(gRev.text).trim()}"`
                    : 'Avaliação sem comentário por escrito'}
                </Text>
              </View>
            ))}

            {sortedYeloReviews.map((rev, idx) => {
              const isOwn = Boolean(myReview && Number(rev.id) === Number(myReview.id));
              return (
                <View
                  key={`all-y-${rev.id || idx}`}
                  className={`${isOwn ? 'bg-[#f0fdf4] border-[#86efac]' : 'bg-white border-[#e9ecef]'} border rounded-[16px] p-4`}
                >
                  <View className="flex-row justify-between items-center mb-2">
                    <Text className="font-sans font-semibold text-[#333] text-[15px]">
                      {rev.patientName || 'Paciente Verificado'}
                    </Text>
                    <Text className="text-[#f59e0b] text-[13px]">{'★'.repeat(Number(rev.rating) || 5)}</Text>
                  </View>
                  <Text
                    className={`font-sans italic leading-5 ${
                      rev.comment && String(rev.comment).trim()
                        ? 'text-[#555] text-[14px]'
                        : 'text-[#888] text-[13px]'
                    }`}
                  >
                    {rev.comment && String(rev.comment).trim()
                      ? `"${String(rev.comment).trim()}"`
                      : 'Avaliação sem comentário por escrito'}
                  </Text>
                  {isOwn && (
                    <View className="flex-row items-center justify-between mt-3 pt-2.5 border-t border-[#166534]/15">
                      <View className="bg-[#dcfce7] border border-[#bbf7d0] px-2.5 py-0.5 rounded-full">
                        <Text className="font-sans font-bold text-[#166534] text-[11px]">Sua avaliação</Text>
                      </View>
                      <TouchableOpacity
                        onPress={() => {
                          setAllReviewsModalVisible(false);
                          setTimeout(() => openReviewModal(true), 200);
                        }}
                        className="bg-white border border-[#1B4332] px-3 py-1 rounded-full"
                      >
                        <Text className="font-sans font-bold text-[#1B4332] text-[12px]">✏️ Editar avaliação</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              );
            })}
          </ScrollView>

          {/* Barra Fixa Inferior do Modal (igual psi_perfil_publico.ejs) */}
          <View
            className="bg-white border-t border-[#eee] px-4 pt-2.5"
            style={{ paddingBottom: Platform.OS === 'ios' ? Math.max(insets.bottom, 12) : 12 }}
          >
            <View className="flex-row justify-between items-center mb-2">
              <Text className="font-sans font-bold text-[#333] text-[13px]">
                <Text className="text-[#f59e0b]">⭐ </Text>
                {(effectiveAggregateRating || '5.0').replace('.', ',')} de 5
              </Text>
              <View className="items-end">
                <Text className="font-sans font-bold text-[#888] text-[10px] uppercase">Por Sessão</Text>
                <Text className="font-sans font-extrabold text-[#1B4332] text-[17px]">{formatPrice(psicologo)}</Text>
              </View>
            </View>
            <TouchableOpacity
              onPress={() => {
                setAllReviewsModalVisible(false);
                setTimeout(() => handleWhatsAppClick(), 200);
              }}
              className="bg-[#1B4332] rounded-full py-3 flex-row items-center justify-center gap-2"
            >
              <FontAwesome name="whatsapp" size={18} color="white" />
              <Text className="font-sans font-bold text-white text-[14.5px]">
                {psicologo.isFreemium ? 'Buscar Psicólogo' : `Conversar com ${pronome}${firstSingleName}`}
              </Text>
            </TouchableOpacity>
            <Text className="font-sans text-[#888] text-[11px] text-center mt-1.5">
              Você falará diretamente com {firstSingleName}. Sem custo e sem compromisso.
            </Text>
          </View>
        </View>
      </Modal>

      {/* MODAL ESCREVER AVALIAÇÃO (Bottom Sheet igual à Web Mobile) */}
      <Modal
        visible={reviewModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setReviewModalVisible(false)}
      >
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
          <View className="flex-1 bg-black/50 justify-end">
            <View
              className="bg-white rounded-t-[24px] px-5 pt-4"
              style={{ paddingBottom: Math.max(insets.bottom, 24) + 12 }}
            >
              <View className="w-11 h-1.5 bg-[#cbd5e1] rounded-full self-center mb-4" />
              <TouchableOpacity
                onPress={() => setReviewModalVisible(false)}
                className="absolute top-4 right-4 w-9 h-9 items-center justify-center"
              >
                <Feather name="x" size={22} color="#64748b" />
              </TouchableOpacity>

              <View className="bg-[#f8f9fa] border border-[#e9ecef] rounded-[16px] p-5">
                <View className="items-center mb-4">
                  <Text className="font-title text-[#1B4332] text-[22px] text-center">
                    {myReview ? 'Editar sua avaliação' : 'Deixe sua avaliação'}
                  </Text>
                  <View className="mt-2.5 flex-row items-center gap-1.5 bg-white border border-[#e0e0e0] px-3 py-1.5 rounded-full">
                    <GoogleLogoSvg size={15} />
                    <Text className="font-sans text-[#555] text-[12.5px]">
                      Validadas pelo <Text className="font-bold">Google</Text>
                    </Text>
                  </View>
                </View>

                <View className="flex-row justify-center gap-2 mb-4">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <TouchableOpacity key={star} onPress={() => setReviewRating(star)} className="px-1">
                      <Text style={{ fontSize: 34, color: star <= reviewRating ? '#FFC107' : '#e4e5e9' }}>★</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <TextInput
                  value={reviewComment}
                  onChangeText={setReviewComment}
                  placeholder="Escreva como foi sua experiência (opcional)"
                  placeholderTextColor="#999"
                  multiline
                  numberOfLines={3}
                  textAlignVertical="top"
                  className="bg-white border border-[#ddd] rounded-[12px] p-3.5 font-sans text-[15px] text-[#333] min-h-[85px] mb-4"
                />

                <TouchableOpacity
                  onPress={handleSubmitReview}
                  disabled={isSubmittingReview}
                  className="bg-[#1B4332] rounded-full py-3.5 items-center justify-center shadow-sm"
                >
                  {isSubmittingReview ? (
                    <ActivityIndicator color="white" />
                  ) : (
                    <Text className="font-sans font-bold text-white text-[15.5px]">
                      {myReview ? 'Salvar alterações' : 'Avaliar Profissional'}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* MODAL CRO: CAPTURA DO NOME ANTES DO WHATSAPP */}
      <Modal
        visible={nameModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setNameModalVisible(false)}
      >
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
          <View className="flex-1 bg-black/60 items-center justify-center p-5">
            <View className="bg-white rounded-[24px] p-6 w-full max-w-[420px] shadow-xl">
              <View className="w-12 h-12 rounded-full bg-[#E8F5E9] items-center justify-center mb-3 self-center">
                <FontAwesome name="whatsapp" size={24} color="#1B4332" />
              </View>

              <Text className="font-title text-[#1B4332] text-[22px] text-center mb-2">Como podemos te chamar?</Text>
              <Text className="font-sans text-[#666] text-[14px] text-center mb-4 leading-5">
                Isso ajuda {firstSingleName} a te receber com mais carinho e agilidade na sua primeira mensagem.
              </Text>

              <TextInput
                value={guestName}
                onChangeText={setGuestName}
                placeholder="Digite seu primeiro nome ou apelido"
                placeholderTextColor="#999"
                autoCorrect
                spellCheck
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
                  <Text className="font-sans font-bold text-white text-[15px]">Continuar para o WhatsApp</Text>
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

      {/* STICKY BOTTOM BAR + BADGES FLUTUANTES (1:1 com psi_perfil_publico.ejs) */}
      <View className="absolute bottom-0 left-0 right-0" pointerEvents="box-none">
        {(psicologo.free_session_active && psicologo.free_session_time) ||
        (nextAvailableSlot && !nextSlotBadgeDismissed) ? (
          <View className="px-4 pb-2 gap-1.5" pointerEvents="box-none">
            {psicologo.free_session_active && psicologo.free_session_time ? (
              <View className="self-end bg-[#FFF4E5] border border-[#FFB020] px-3 py-1 rounded-[14px] shadow-sm">
                <Text className="font-sans font-bold text-[#B25E02] text-[12px]">
                  💬 Primeiro atendimento grátis: {psicologo.free_session_time}
                </Text>
              </View>
            ) : null}

            {nextAvailableSlot && !nextSlotBadgeDismissed ? (
              <View className="self-center bg-[#dcfce7] border border-[#86efac] pl-3 pr-2 py-1 rounded-full flex-row items-center gap-1.5 shadow-sm">
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={() => {
                    setAgendaExpanded(true);
                    setTimeout(
                      () => scrollRef.current?.scrollTo({ y: Math.max(0, agendaY - 20), animated: true }),
                      180
                    );
                  }}
                  className="flex-row items-center gap-1.5"
                >
                  <Feather name="clock" size={13} color="#15803d" />
                  <Text className="font-sans font-bold text-[#15803d] text-[12px]">
                    Próximo horário: <Text className="underline">{nextAvailableSlot.shortText}</Text>
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setNextSlotBadgeDismissed(true)}
                  className="p-1"
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Feather name="x" size={12} color="#15803d" />
                </TouchableOpacity>
              </View>
            ) : null}
          </View>
        ) : null}

        <View
          className="bg-white/95 px-4 pt-2.5 border-t border-black/5"
          style={{
            borderTopLeftRadius: 18,
            borderTopRightRadius: 18,
            paddingBottom: Platform.OS === 'ios' ? Math.max(insets.bottom, 10) : 12,
            shadowColor: '#000',
            shadowOffset: { width: 0, height: -4 },
            shadowOpacity: 0.08,
            shadowRadius: 16,
            elevation: 8,
          }}
        >
          {/* Linha 1: Avaliação esquerda + Preço direita */}
          <View className="flex-row justify-between items-center mb-1.5">
            <View>
              {yeloReviewCount === 0 ? (
                <Text className="font-sans text-[#666] text-[13px] font-semibold">{novoText}</Text>
              ) : (
                <Text className="font-sans text-[#333] text-[13px] font-bold">
                  <Text className="text-[#f59e0b]">⭐ </Text>
                  {yeloAvg.replace('.', ',')} de 5
                </Text>
              )}
            </View>

            <View className="items-end">
              {psicologo.tipo_cobranca === 'mensal' ? (
                <>
                  <Text className="font-sans font-bold text-[#888] text-[10px] uppercase">Mensal</Text>
                  <Text className="font-title-regular text-[#1B4332] text-[18px] leading-[21px]">
                    {formatPrice(psicologo)}
                  </Text>
                  <Text className="font-sans text-[#999] text-[10px]">1 sessão por semana</Text>
                </>
              ) : (
                <>
                  <Text className="font-title-regular text-[#1B4332] text-[18px] leading-[21px]">
                    {formatPrice(psicologo)}
                  </Text>
                  <Text className="font-sans font-semibold text-[#888] text-[10.5px]">Por Sessão</Text>
                </>
              )}
            </View>
          </View>

          {/* Linha 2: Botão full-width igual Web Mobile */}
          {psicologo.isFreemium ? (
            <TouchableOpacity
              onPress={handleFreemiumClick}
              className="w-full bg-[#1B4332] py-3 rounded-full flex-row items-center justify-center shadow-sm"
            >
              <Text className="font-sans font-bold text-white text-[15px]">Buscar Psicólogo</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              onPress={() => handleWhatsAppClick()}
              disabled={isSubmittingWhatsApp}
              className="w-full bg-[#1B4332] py-3 rounded-full flex-row items-center justify-center gap-2 shadow-sm"
            >
              {isSubmittingWhatsApp ? (
                <ActivityIndicator color="white" size="small" />
              ) : (
                <>
                  <FontAwesome name="whatsapp" size={18} color="white" />
                  <Text className="font-sans font-bold text-white text-[15px]">
                    Conversar com {pronome}
                    {firstSingleName}
                  </Text>
                </>
              )}
            </TouchableOpacity>
          )}

          {/* Linha 3: Subtítulo inferior */}
          <Text className="font-sans text-[#888] text-[11px] text-center mt-1.5">
            {psicologo.isFreemium
              ? 'Este profissional não recebe pacientes pelo Yelo. Busque outro psicólogo.'
              : `Você falará diretamente com ${firstSingleName}. Sem compromisso.`}
          </Text>
        </View>
      </View>
    </View>
  );
}
