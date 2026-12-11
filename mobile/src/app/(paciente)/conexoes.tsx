import React, { useState, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  RefreshControl,
  Linking,
} from 'react-native';
import { Feather, FontAwesome } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import YeloScrollView from '../../components/YeloScrollView';
import api from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { resolvePhotoUrl } from '../../utils/imageUrl';

type ConexoesTab = 'matches' | 'favorites' | 'reviews';

function decodeCleanBio(raw?: string | null): string {
  if (!raw) return '';
  return String(raw)
    .replace(/<br\s*[\/]?>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(?:amp;)?_x([0-9a-fA-F]{4})_/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(parseInt(num, 10)))
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function toStringList(raw: any): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map((v) => String(v || '').trim()).filter(Boolean);
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) return parsed.map((v) => String(v || '').trim()).filter(Boolean);
      } catch {}
    }
    return trimmed.split(',').map((v) => v.trim()).filter(Boolean);
  }
  return [];
}

export default function ConexoesHubScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string }>();
  const { user } = useAuth();
  const { showToast } = useToast();

  const normalizeTab = (t?: string): ConexoesTab => {
    if (t === 'favorites' || t === 'reviews' || t === 'matches') return t;
    return 'matches';
  };

  const [activeTab, setActiveTab] = useState<ConexoesTab>(() => normalizeTab(params.tab));
  const [matches, setMatches] = useState<any[]>([]);
  const [favorites, setFavorites] = useState<any[]>([]);
  const [reviews, setReviews] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [openingWhatsAppId, setOpeningWhatsAppId] = useState<number | null>(null);

  useEffect(() => {
    if (params.tab) {
      setActiveTab(normalizeTab(params.tab));
    }
  }, [params.tab]);

  const loadData = useCallback(async (silent = false) => {
    try {
      if (!silent) setIsLoading(true);
      const [matchRes, favRes, revRes] = await Promise.all([
        api.get('/api/psychologists/matches').catch(() => ({ data: { results: [] } })),
        api.get('/api/patients/favorites').catch(() => ({ data: [] })),
        api.get('/api/patients/me/reviews').catch(() => ({ data: [] })),
      ]);

      const favList = Array.isArray(favRes.data) ? favRes.data : [];
      const favIds = new Set(favList.map((f: any) => Number(f.id)));
      setFavorites(favList);

      const rawMatches = Array.isArray(matchRes.data)
        ? matchRes.data
        : matchRes.data?.results || [];
      setMatches(
        rawMatches.map((m: any) => ({
          ...m,
          isFavorited: Boolean(m.isFavorited) || favIds.has(Number(m.id)),
        }))
      );

      if (Array.isArray(revRes.data)) setReviews(revRes.data);
    } catch (e) {
      console.error('Erro ao carregar conexões:', e);
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData(false);
    }, [loadData])
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData(true);
  }, [loadData]);

  const handleToggleFavorite = async (profile: any) => {
    const id = Number(profile.id);
    if (!id) return;

    try {
      const res = await api.put('/api/patients/me/favorites', { psychologistId: id });
      const serverFav = Boolean(res.data?.favorited);
      showToast(
        res.data?.message ||
          (serverFav ? 'Adicionado aos favoritos!' : 'Removido dos favoritos.'),
        'success'
      );

      setMatches((prev) =>
        prev.map((m) => (Number(m.id) === id ? { ...m, isFavorited: serverFav } : m))
      );

      if (serverFav) {
        const favRes = await api.get('/api/patients/favorites').catch(() => ({ data: null }));
        if (Array.isArray(favRes.data)) {
          setFavorites(favRes.data);
        } else {
          setFavorites((prev) =>
            prev.some((f) => Number(f.id) === id) ? prev : [{ ...profile, isFavorited: true }, ...prev]
          );
        }
      } else {
        setFavorites((prev) => prev.filter((f) => Number(f.id) !== id));
      }
    } catch (e: any) {
      showToast(e?.response?.data?.error || 'Não foi possível atualizar favorito.', 'error');
    }
  };

  const handleWhatsAppClick = async (profile: any) => {
    if (!profile || openingWhatsAppId === profile.id) return;
    setOpeningWhatsAppId(profile.id);
    try {
      const qs = new URLSearchParams();
      qs.append('utm_source', 'patient_dashboard_mobile');
      qs.append('source', 'patient_dashboard');
      if (user?.nome) qs.append('guest_name', user.nome);

      const res = await api.get(`/api/public/whatsapp/link/${profile.id}?${qs.toString()}`);
      if (res.data?.url) {
        await Linking.openURL(res.data.url);
      } else {
        throw new Error('Link indisponível');
      }
    } catch {
      const cleanPhone = String(profile.telefone || '').replace(/\D/g, '');
      if (cleanPhone) {
        const firstName = String(profile.nome || 'Profissional').split(' ')[0];
        const msg = `Olá, ${firstName}! Encontrei seu perfil na Yelo e gostaria de saber como funciona seu atendimento.`;
        await Linking.openURL(`https://wa.me/55${cleanPhone}?text=${encodeURIComponent(msg)}`);
      } else if (profile.slug) {
        router.push(`/${profile.slug}` as any);
      }
    } finally {
      setOpeningWhatsAppId(null);
    }
  };

  const renderProCard = (pro: any, forceFav?: boolean) => {
    const isFav = typeof forceFav === 'boolean' ? forceFav : Boolean(pro.isFavorited);
    const isMensal = pro.tipo_cobranca === 'mensal';
    const rawPrice = isMensal
      ? pro.valor_mensal_numero || pro.valor_sessao_numero
      : pro.valor_sessao_numero || pro.valor_mensal_numero;
    const priceNum = Number(rawPrice);
    const priceLabel =
      Number.isFinite(priceNum) && priceNum > 0
        ? `R$ ${Math.round(priceNum)} / ${isMensal ? 'mês' : 'sessão'}`
        : 'Valor a combinar';

    const approaches = toStringList(pro.abordagens_tecnicas);
    const primaryApproach = approaches[0] || 'Psicologia Clínica';
    const topics = toStringList(pro.temas_atuacao).slice(0, 3);
    const bioText = decodeCleanBio(pro.bio);

    return (
      <TouchableOpacity
        key={pro.id}
        activeOpacity={0.95}
        onPress={() => pro.slug && router.push(`/${pro.slug}` as any)}
        className="bg-white rounded-[20px] mb-4 border border-[#e5e7eb] p-[18px]"
        style={{
          shadowColor: '#1B4332',
          shadowOffset: { width: 0, height: 6 },
          shadowOpacity: 0.06,
          shadowRadius: 16,
          elevation: 2,
        }}
      >
        {/* Top Row: Foto grande + Nome + CRP + Favorito */}
        <View className="flex-row items-center gap-3.5 mb-3">
          <Image
            source={{ uri: resolvePhotoUrl(pro.fotoUrl) }}
            className="w-[72px] h-[72px] rounded-full border-2 border-[#E6F4F1] bg-[#f3f4f6]"
            resizeMode="cover"
          />
          <View className="flex-1 min-w-0">
            <Text className="font-title text-[#1B4332] text-[18px] leading-[22px] mb-1" numberOfLines={2}>
              {pro.nome}
            </Text>
            <View className="self-start bg-[#ecfdf5] border border-[#bbf7d0] rounded-full px-2.5 py-0.5">
              <Text className="font-sans text-[#166534] text-[11px] font-bold">
                ✓ CRP {pro.crp || 'Ativo'}
              </Text>
            </View>
          </View>
          <TouchableOpacity
            onPress={(e) => {
              e.stopPropagation?.();
              handleToggleFavorite(pro);
            }}
            activeOpacity={0.7}
            className={`w-[38px] h-[38px] rounded-full items-center justify-center border ${
              isFav ? 'bg-[#fff1f2] border-[#fecdd3]' : 'bg-[#f9fafb] border-[#e5e7eb]'
            }`}
          >
            <FontAwesome
              name={isFav ? 'heart' : 'heart-o'}
              size={16}
              color={isFav ? '#E63946' : '#6b7280'}
            />
          </TouchableOpacity>
        </View>

        {/* Pílulas de Abordagem e Temas */}
        <View className="flex-row flex-wrap gap-1.5 mb-3">
          <View className="bg-[#E6F4F1] rounded-full px-3 py-1">
            <Text className="font-sans text-[#1B4332] text-[11.5px] font-bold">
              {primaryApproach}
            </Text>
          </View>
          {topics.map((topic) => (
            <View
              key={topic}
              className="bg-[#f9fafb] border border-[#e5e7eb] rounded-full px-2.5 py-1"
            >
              <Text className="font-sans text-[#4b5563] text-[11.5px] font-medium">
                {topic}
              </Text>
            </View>
          ))}
        </View>

        {/* Bio real */}
        {bioText ? (
          <Text
            className="font-sans text-[#4b5563] text-[13.5px] leading-[20px] mb-3.5"
            numberOfLines={3}
          >
            {bioText}
          </Text>
        ) : null}

        {/* Footer: Preço + Ver perfil + WhatsApp */}
        <View className="pt-3 border-t border-[#f3f4f6] gap-3">
          <View className="flex-row items-center justify-between gap-3">
            <View className="flex-1 min-w-0">
              <Text className="font-sans text-[#1B4332] text-[15px] font-bold" numberOfLines={1}>
                {priceLabel}
              </Text>
              <Text className="font-sans text-[#6b7280] text-[11px]" numberOfLines={1}>
                Combinado direto no WhatsApp
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => pro.slug && router.push(`/${pro.slug}` as any)}
              className="bg-[#f0fdf4] border border-[#bbf7d0] px-3.5 py-2 rounded-full"
            >
              <Text className="font-sans font-bold text-[#1B4332] text-[12.5px]">
                Ver perfil →
              </Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            activeOpacity={0.85}
            disabled={openingWhatsAppId === pro.id}
            onPress={() => handleWhatsAppClick(pro)}
            className="w-full bg-[#1B4332] py-3 px-4 rounded-full flex-row items-center justify-center gap-2"
          >
            {openingWhatsAppId === pro.id ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <FontAwesome name="whatsapp" size={17} color="#ffffff" />
            )}
            <Text className="font-sans font-bold text-white text-[14px]">
              {openingWhatsAppId === pro.id ? 'Abrindo WhatsApp...' : 'Chamar no WhatsApp'}
            </Text>
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <YeloScrollView
      className="flex-1 bg-[#f9fafb]"
      contentContainerStyle={{ padding: 20, paddingBottom: 120 }}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#1B4332']} />
      }
    >
      {/* Cabeçalho Verde Padrão Yelo */}
      <View className="bg-[#1B4332] rounded-[20px] p-[22px] mb-[18px] shadow-sm overflow-hidden">
        <View className="flex-row items-center justify-between gap-3">
          <View className="flex-1">
            <Text className="font-title text-white text-[26px] mb-1">Conexões</Text>
            <Text className="font-sans text-white/85 text-[13.5px] leading-5">
              Seus matches, psicólogos favoritos e avaliações em um só lugar.
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => router.push('/questionario')}
            activeOpacity={0.85}
            className="bg-[#FFEE8C] px-3.5 py-2 rounded-full"
          >
            <Text className="font-sans font-bold text-[#1B4332] text-[12px]">
              Novo Match
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Tabs em Pílula */}
      <View className="flex-row bg-[#e9ecef] p-1 rounded-full mb-5">
        <TouchableOpacity
          onPress={() => setActiveTab('matches')}
          className={`flex-1 py-2.5 rounded-full items-center ${
            activeTab === 'matches' ? 'bg-white shadow-sm' : ''
          }`}
        >
          <Text
            className={`font-sans font-bold text-[12.5px] ${
              activeTab === 'matches' ? 'text-[#1B4332]' : 'text-[#666]'
            }`}
            numberOfLines={1}
          >
            Matches ({matches.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => setActiveTab('favorites')}
          className={`flex-1 py-2.5 rounded-full items-center ${
            activeTab === 'favorites' ? 'bg-white shadow-sm' : ''
          }`}
        >
          <Text
            className={`font-sans font-bold text-[12.5px] ${
              activeTab === 'favorites' ? 'text-[#1B4332]' : 'text-[#666]'
            }`}
            numberOfLines={1}
          >
            Favoritos ({favorites.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => setActiveTab('reviews')}
          className={`flex-1 py-2.5 rounded-full items-center ${
            activeTab === 'reviews' ? 'bg-white shadow-sm' : ''
          }`}
        >
          <Text
            className={`font-sans font-bold text-[12.5px] ${
              activeTab === 'reviews' ? 'text-[#1B4332]' : 'text-[#666]'
            }`}
            numberOfLines={1}
          >
            Avaliações ({reviews.length})
          </Text>
        </TouchableOpacity>
      </View>

      {/* Conteúdo Dinâmico */}
      {isLoading ? (
        <View className="py-12 items-center">
          <ActivityIndicator size="large" color="#1B4332" />
          <Text className="font-sans text-[#666] mt-3 text-[13px]">Carregando conexões...</Text>
        </View>
      ) : activeTab === 'matches' ? (
        matches.length === 0 ? (
          <View className="bg-white rounded-[20px] p-8 items-center border border-[#e5e7eb]">
            <View className="w-14 h-14 rounded-full bg-[#e8f5e9] items-center justify-center mb-3">
              <Feather name="users" size={26} color="#1B4332" />
            </View>
            <Text className="font-title text-[#1B4332] text-[18px] mb-2 text-center">
              Nenhum match salvo ainda
            </Text>
            <Text className="font-sans text-[#666] text-[14px] text-center mb-5 leading-5">
              Responda o questionário logado para ver aqui os psicólogos com maior compatibilidade com você.
            </Text>
            <TouchableOpacity
              onPress={() => router.push('/questionario')}
              className="bg-[#1B4332] py-3 px-6 rounded-full"
            >
              <Text className="text-white font-bold font-sans text-[13.5px]">
                Responder Questionário
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View>{matches.map((m) => renderProCard(m))}</View>
        )
      ) : activeTab === 'favorites' ? (
        favorites.length === 0 ? (
          <View className="bg-white rounded-[20px] p-8 items-center border border-[#e5e7eb]">
            <View className="w-14 h-14 rounded-full bg-[#fef3c7] items-center justify-center mb-3">
              <Feather name="heart" size={26} color="#F59E0B" />
            </View>
            <Text className="font-title text-[#1B4332] text-[18px] mb-2 text-center">
              Nenhum favorito salvo
            </Text>
            <Text className="font-sans text-[#666] text-[14px] text-center mb-5 leading-5">
              Ao explorar psicólogos nos matches ou na página do profissional, toque no coração para guardá-los aqui.
            </Text>
            <TouchableOpacity
              onPress={() => router.push('/questionario')}
              className="bg-[#1B4332] py-3 px-6 rounded-full"
            >
              <Text className="text-white font-bold font-sans text-[13.5px]">
                Explorar Psicólogos
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View>{favorites.map((fav) => renderProCard(fav, true))}</View>
        )
      ) : reviews.length === 0 ? (
        <View className="bg-white rounded-[20px] p-8 items-center border border-[#e5e7eb]">
          <View className="w-14 h-14 rounded-full bg-[#fce7f3] items-center justify-center mb-3">
            <Feather name="message-square" size={26} color="#BE185D" />
          </View>
          <Text className="font-title text-[#1B4332] text-[18px] mb-2 text-center">
            Nenhuma avaliação enviada
          </Text>
          <Text className="font-sans text-[#666] text-[14px] text-center leading-5">
            Quando você deixar uma avaliação no perfil público de um terapeuta, ela aparecerá aqui para consultar ou editar.
          </Text>
        </View>
      ) : (
        <View className="gap-3">
          {reviews.map((r) => (
            <TouchableOpacity
              key={r.id}
              activeOpacity={0.85}
              onPress={() => r.psychologist?.slug && router.push(`/${r.psychologist.slug}` as any)}
              className="bg-white rounded-[20px] p-5 border border-[#e5e7eb] shadow-sm"
            >
              <View className="flex-row items-center gap-3 mb-2.5">
                <Image
                  source={{ uri: resolvePhotoUrl(r.psychologist?.fotoUrl) }}
                  className="w-12 h-12 rounded-full bg-[#f3f4f6] border border-[#E6F4F1]"
                />
                <View className="flex-1">
                  <Text className="font-title text-[#1B4332] text-[16px]">
                    {r.psychologist?.nome || 'Profissional Yelo'}
                  </Text>
                  <Text className="font-sans text-[#6b7280] text-[12px]">
                    Avaliado em {new Date(r.createdAt).toLocaleDateString('pt-BR')}
                  </Text>
                </View>
                <Text className="text-[#f59e0b] text-[14px] font-bold">
                  {'★'.repeat(r.rating || 5)}
                </Text>
              </View>
              <Text className="font-sans text-[#4b5563] text-[14px] leading-5 mb-2">
                {r.comment || 'Sem comentário por escrito.'}
              </Text>
              {r.psychologist?.slug ? (
                <Text className="font-sans font-bold text-[#1B4332] text-[12.5px]">
                  Ver ou editar avaliação no perfil →
                </Text>
              ) : null}
            </TouchableOpacity>
          ))}
        </View>
      )}
    </YeloScrollView>
  );
}
