import React, { useState, useEffect, useCallback } from 'react';
import { 
  View, 
  Text, 
  TouchableOpacity, 
  Image, 
  ActivityIndicator, 
  Alert,
  Linking
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { Feather, FontAwesome } from '@expo/vector-icons';
import YeloScrollView from '../components/YeloScrollView';
import Footer from '../components/Footer';
import PublicBottomNav from '../components/PublicBottomNav';
import PublicHeader from '../components/PublicHeader';
import api from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { resolvePhotoUrl } from '../utils/imageUrl';

function decodeBioEscapes(raw?: string | null): string {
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
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item || '').trim()).filter(Boolean);
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) return parsed.map((i) => String(i || '').trim()).filter(Boolean);
      } catch (e) {}
    }
    return trimmed.split(',').map((item) => item.trim()).filter(Boolean);
  }
  return [];
}

export default function ResultadosScreen() {
  const { answers } = useLocalSearchParams();
  const { user, token } = useAuth();
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [favorites, setFavorites] = useState<Record<number, boolean>>({});
  const [isScrolled, setIsScrolled] = useState(false);
  const [results, setResults] = useState<any[]>([]);
  const [parsedAnswers, setParsedAnswers] = useState<any>({});
  const [hasLoadedMore, setHasLoadedMore] = useState(false);
  const [openingWhatsAppId, setOpeningWhatsAppId] = useState<number | null>(null);

  const handleWhatsAppClick = async (profile: any) => {
    if (!profile || openingWhatsAppId === profile.id) return;
    setOpeningWhatsAppId(profile.id);
    try {
      const params = new URLSearchParams();
      params.append('utm_source', parsedAnswers?.utm_source || 'mobile_app');
      params.append('source', 'match_card');
      if (parsedAnswers?.searchId) {
        params.append('searchId', String(parsedAnswers.searchId));
      }
      if (user?.nome) {
        params.append('guest_name', user.nome);
      }

      const res = await api.get(`/api/public/whatsapp/link/${profile.id}?${params.toString()}`);
      const data = res.data;
      if (data && data.url) {
        await Linking.openURL(data.url);
      } else {
        throw new Error('URL não retornada');
      }
    } catch (e) {
      const cleanPhone = String(profile.telefone || '').replace(/\D/g, '');
      if (cleanPhone) {
        const firstName = String(profile.nome || 'Profissional').split(' ')[0];
        const fallbackMsg = `Olá, ${firstName}! Encontrei seu perfil na Yelo e gostaria de tirar algumas dúvidas sobre como funciona o seu atendimento.`;
        await Linking.openURL(`https://wa.me/55${cleanPhone}?text=${encodeURIComponent(fallbackMsg)}`);
      } else if (profile.slug) {
        router.push(`/${profile.slug}` as any);
      }
    } finally {
      setOpeningWhatsAppId(null);
    }
  };

  const fetchMatches = useCallback(async () => {
    let currentAnswers: any = {};
    if (answers) {
      try {
        currentAnswers = JSON.parse(answers as string);
        setParsedAnswers(currentAnswers);
      } catch (e) {
        console.error("Erro ao fazer parse das respostas:", e);
      }
    }

    try {
      let fetchedResults: any[] = [];
      const hasAnswers = currentAnswers && typeof currentAnswers === 'object' && Object.keys(currentAnswers).length > 0 && currentAnswers.faixa_valor;

      if (hasAnswers) {
        const response = await api.post('/api/psychologists/match', currentAnswers);
        fetchedResults = response.data?.results || [];
      } else if (user?.type === 'patient' && token) {
        const response = await api.get('/api/psychologists/matches');
        fetchedResults = response.data?.results || [];
      }

      setResults(fetchedResults);

      const initialFavs: Record<number, boolean> = {};
      fetchedResults.forEach((p: any) => {
        if (p.isFavorited) initialFavs[Number(p.id)] = true;
      });

      if (user?.type === 'patient' && token) {
        try {
          const favRes = await api.get('/api/patients/favorites');
          if (Array.isArray(favRes.data)) {
            favRes.data.forEach((f: any) => {
              initialFavs[Number(f.id)] = true;
            });
          }
        } catch {}
      }
      setFavorites(initialFavs);
    } catch (error) {
      console.error("Erro ao buscar matches:", error);
      Alert.alert("Aviso", "Não foi possível carregar os resultados ideais no momento.");
    } finally {
      setIsLoading(false);
    }
  }, [answers, user?.type, token]);

  useEffect(() => {
    fetchMatches();
  }, [fetchMatches]);

  const handleLoadMore = async () => {
    if (isLoadingMore || hasLoadedMore) return;
    setIsLoadingMore(true);

    try {
      const currentIds = results.map(r => r.id);
      const response = await api.post('/api/psychologists/match', {
        ...parsedAnswers,
        excludeIds: currentIds,
      });

      const data = response.data;
      if (data && data.results && data.results.length > 0) {
        setResults(prev => [...prev, ...data.results]);
      }
      setHasLoadedMore(true);
    } catch (e) {
      console.error("Erro ao carregar mais psicólogos:", e);
    } finally {
      setIsLoadingMore(false);
    }
  };

  const toggleFavorite = async (id: number) => {
    if (!token || user?.type !== 'patient') {
      Alert.alert("Favoritos", "Entre em uma conta de paciente para salvar profissionais favoritos.");
      return;
    }

    const prevFav = !!favorites[id];
    const isNowFav = !prevFav;
    setFavorites(prev => ({ ...prev, [id]: isNowFav }));

    try {
      const res = await api.put('/api/patients/me/favorites', { psychologistId: id });
      const serverFav = typeof res.data?.favorited === 'boolean' ? res.data.favorited : isNowFav;
      setFavorites(prev => ({ ...prev, [id]: serverFav }));
      Alert.alert("Sucesso", res.data?.message || (serverFav ? "Adicionado aos favoritos!" : "Removido dos favoritos."));
    } catch (e: any) {
      setFavorites(prev => ({ ...prev, [id]: prevFav }));
      Alert.alert("Erro", e?.response?.data?.error || "Não foi possível atualizar seu favorito.");
    }
  };

  // Mapeia o score original (0 a 100) para a faixa perceptiva (85% a 99%) igual ao site web
  const calculateDisplayScore = (score: any, matchScore: any) => {
    const raw = parseFloat(score ?? matchScore ?? 80);
    if (isNaN(raw)) return '94.5';
    return (85 + (raw * 0.14)).toFixed(1);
  };

  const formatModalityInfo = (rawModalidade: any) => {
    let items: any[] = [];
    if (Array.isArray(rawModalidade)) {
      items = rawModalidade;
    } else if (typeof rawModalidade === 'string' && rawModalidade.trim() !== '') {
      const trimmed = rawModalidade.trim();
      if (trimmed.startsWith('[')) {
        try {
          const parsed = JSON.parse(trimmed);
          if (Array.isArray(parsed)) items = parsed;
        } catch (e) {
          items = [trimmed];
        }
      } else {
        items = trimmed.split(/[,/|]+/);
      }
    }

    const normalized = items
      .map((item) => String(item || '').trim().toLowerCase())
      .filter(Boolean);

    if (normalized.length === 0) return null;

    const hasHybridKeyword = normalized.some((v) =>
      v.includes('híbrid') || v.includes('hibrid') || v.includes('ambos') || v.includes('indiferente')
    );
    const hasOnline = hasHybridKeyword || normalized.some((v) => v.includes('online'));
    const hasPresencial = hasHybridKeyword || normalized.some((v) => v.includes('presencial'));

    if (hasOnline && hasPresencial) {
      return { icon: 'check-circle' as const, label: 'Atende Online e Presencial' };
    }
    if (hasOnline) {
      return { icon: 'video' as const, label: 'Atende Online' };
    }
    if (hasPresencial) {
      return { icon: 'map-pin' as const, label: 'Atende Presencial' };
    }
    return null;
  };

  if (isLoading) {
    return (
      <View className="flex-1 bg-white items-center justify-center p-6">
        <ActivityIndicator size={54} color="#1B4332" />
        <Text className="text-[#1B4332] font-title text-[24px] mt-6 mb-2 text-center">
          Encontrando seus matches...
        </Text>
        <Text className="text-[#666] font-sans text-[15px] text-center">
          Analisando compatibilidade clínica com o seu perfil
        </Text>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#1B4332' }}>
      <SafeAreaView style={{ flex: 1, backgroundColor: isScrolled ? '#ffffff' : '#1B4332' }} edges={['top']}>
        <PublicHeader isScrolled={isScrolled} />
        <YeloScrollView 
          refreshColor="#1B4332" 
          contentContainerStyle={{ flexGrow: 1, backgroundColor: '#f9fafb' }}
          onScroll={(e) => setIsScrolled(e.nativeEvent.contentOffset.y > 20)}
          scrollEventThrottle={16}
          onRefreshAction={fetchMatches}
        >
          {/* HERO SECTION */}
          <View className="bg-[#1B4332] pt-[30px] px-[20px] pb-[120px] items-center z-0">
            <Text className="text-white font-title text-[30px] mb-[12px] text-center">
              Top Profissionais Recomendados
            </Text>
            <Text className="text-white/90 font-sans text-[16px] text-center max-w-[500px] leading-6">
              Com base nas suas respostas, selecionamos os terapeutas com maior afinidade para o seu momento de vida.
            </Text>
          </View>

          {/* RESULTS WRAPPER */}
          <View className="flex-1 px-[16px] -mt-[70px] z-10 w-full max-w-[650px] self-center pb-12">
            
            {results.length === 0 ? (
              <View 
                className="bg-white rounded-[24px] p-8 items-center border border-black/5" 
                style={{ shadowColor: "#000", shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.06, shadowRadius: 30 }}
              >
                <Text className="font-title text-[#1B4332] text-2xl text-center mb-3">
                  Nenhum profissional encontrado
                </Text>
                <Text className="font-sans text-[#666] text-center text-[15px] leading-6">
                  Tente ajustar suas preferências no questionário para ver mais opções que combinem com você.
                </Text>
                <TouchableOpacity 
                  onPress={() => router.replace('/questionario')} 
                  className="mt-6 bg-[#1B4332] rounded-full py-3.5 px-8"
                >
                  <Text className="text-white font-bold text-[16px]">Refazer Questionário</Text>
                </TouchableOpacity>
              </View>
            ) : (
              results.map((profile) => {
                const scoreText = calculateDisplayScore(profile.score, profile.matchScore);
                const isFav = !!favorites[profile.id];
                const isMensal = profile.tipo_cobranca === 'mensal';
                const rawPrice = isMensal
                  ? (profile.valor_mensal_numero || profile.valor_sessao_numero)
                  : (profile.valor_sessao_numero || profile.valor_mensal_numero);
                const priceNum = Number(rawPrice);
                const priceLabel = Number.isFinite(priceNum) && priceNum > 0
                  ? `R$ ${Math.round(priceNum)} / ${isMensal ? 'mês' : 'sessão'}`
                  : 'Valor a combinar';
                const modalityInfo = formatModalityInfo(profile.modalidade);
                const approaches = toStringList(profile.abordagens_tecnicas);
                const primaryApproach = approaches[0] || 'Psicologia Clínica';
                const topics = toStringList(profile.temas_atuacao).slice(0, 3);
                const bioText = decodeBioEscapes(profile.bio);
                const reviewCount = Number(profile.reviewCount || 0);
                const avgRating = profile.averageRating
                  ? Number(profile.averageRating).toFixed(1)
                  : null;

                return (
                  <TouchableOpacity
                    key={profile.id}
                    activeOpacity={0.95}
                    onPress={() => router.push(`/${profile.slug}` as any)}
                    className="bg-white rounded-[20px] mb-[22px] border border-[#e5e7eb] p-[20px]"
                    style={{
                      shadowColor: '#1B4332',
                      shadowOffset: { width: 0, height: 8 },
                      shadowOpacity: 0.07,
                      shadowRadius: 22,
                      elevation: 3
                    }}
                  >
                    {/* Badge Row: % Compatível + Favorito */}
                    <View className="flex-row items-center justify-between mb-3.5">
                      <View className="bg-[#1B4332] px-[12px] py-[5px] rounded-full">
                        <Text className="text-[#FFEE8C] font-bold text-[12px] font-sans tracking-wide">
                          {scoreText}% Compatível
                        </Text>
                      </View>
                      <TouchableOpacity
                        onPress={(e) => {
                          e.stopPropagation?.();
                          toggleFavorite(profile.id);
                        }}
                        className="w-[36px] h-[36px] bg-[#f9fafb] border border-[#e5e7eb] rounded-full items-center justify-center"
                      >
                        <Feather
                          name="heart"
                          size={17}
                          color={isFav ? '#E63946' : '#6b7280'}
                        />
                      </TouchableOpacity>
                    </View>

                    {/* Top: Avatar circular + Nome + CRP verificado */}
                    <View className="flex-row items-center gap-4 mb-3">
                      <Image
                        source={{ uri: resolvePhotoUrl(profile.fotoUrl) }}
                        className="w-[88px] h-[88px] rounded-full border-[3px] border-[#E6F4F1]"
                        resizeMode="cover"
                      />
                      <View className="flex-1">
                        <Text className="font-title text-[#1B4332] text-[19px] leading-[23px] mb-1">
                          {profile.nome}
                        </Text>
                        <View className="self-start bg-[#ecfdf5] border border-[#bbf7d0] rounded-full px-2.5 py-0.5">
                          <Text className="font-sans text-[#166534] text-[11.5px] font-bold">
                            ✓ CRP {profile.crp}
                          </Text>
                        </View>
                      </View>
                    </View>

                    {/* Meta: Avaliação + Modalidade */}
                    {(reviewCount > 0 && avgRating) || modalityInfo ? (
                      <View className="flex-row flex-wrap items-center gap-2 pb-3 mb-3 border-b border-[#f3f4f6]">
                        {reviewCount > 0 && avgRating ? (
                          <Text className="font-sans text-[#92400e] text-[13px] font-bold">
                            ★ {avgRating} ({reviewCount} {reviewCount === 1 ? 'avaliação' : 'avaliações'})
                          </Text>
                        ) : null}
                        {reviewCount > 0 && avgRating && modalityInfo ? (
                          <Text className="font-sans text-[#9ca3af] text-[13px]">•</Text>
                        ) : null}
                        {modalityInfo ? (
                          <View className="flex-row items-center gap-1.5">
                            <Feather name={modalityInfo.icon} size={13} color="#15803d" />
                            <Text className="font-sans text-[#4b5563] text-[13px] font-medium">
                              {modalityInfo.label.replace(/^Atende\s+/i, '')}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    ) : null}

                    {/* Tags: Abordagem + até 3 Temas */}
                    <View className="flex-row flex-wrap gap-1.5 mb-3">
                      <View className="bg-[#E6F4F1] rounded-full px-2.5 py-1">
                        <Text className="font-sans text-[#1B4332] text-[11.5px] font-bold">
                          {primaryApproach}
                        </Text>
                      </View>
                      {topics.map((topic) => (
                        <View key={topic} className="bg-[#f3f4f6] rounded-full px-2.5 py-1">
                          <Text className="font-sans text-[#4b5563] text-[11.5px] font-medium">
                            {topic}
                          </Text>
                        </View>
                      ))}
                    </View>

                    {/* Bio resumida */}
                    {bioText ? (
                      <Text className="font-sans text-[#4b5563] text-[13.5px] leading-[20px] mb-4" numberOfLines={3}>
                        {bioText}
                      </Text>
                    ) : null}

                    {/* Footer: Preço + Ver perfil lado a lado, e WhatsApp largura total */}
                    <View className="pt-3 border-t border-[#f3f4f6] gap-3">
                      <View className="flex-row items-center justify-between gap-3">
                        <View className="flex-1 min-w-0">
                          <Text className="font-sans text-[#1B4332] text-[15px] font-bold" numberOfLines={1}>
                            {priceLabel}
                          </Text>
                          <Text className="font-sans text-[#6b7280] text-[11.5px]" numberOfLines={1}>
                            Combinado direto no WhatsApp
                          </Text>
                        </View>

                        <TouchableOpacity
                          onPress={() => router.push(`/${profile.slug}` as any)}
                          className="bg-[#f0fdf4] border border-[#bbf7d0] px-[15px] py-[8px] rounded-full shrink-0"
                        >
                          <Text className="font-sans font-bold text-[#1B4332] text-[13px]">
                            Ver perfil →
                          </Text>
                        </TouchableOpacity>
                      </View>

                      <TouchableOpacity
                        activeOpacity={0.85}
                        disabled={openingWhatsAppId === profile.id}
                        onPress={() => handleWhatsAppClick(profile)}
                        className="w-full bg-[#1B4332] py-[13px] px-[20px] rounded-[50px] flex-row items-center justify-center gap-2"
                        style={{ shadowColor: '#1B4332', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.25, shadowRadius: 10 }}
                      >
                        {openingWhatsAppId === profile.id ? (
                          <ActivityIndicator size="small" color="#ffffff" />
                        ) : (
                          <FontAwesome name="whatsapp" size={18} color="#ffffff" />
                        )}
                        <Text className="font-sans font-extrabold text-white text-[15px] tracking-wide">
                          {openingWhatsAppId === profile.id ? 'Abrindo WhatsApp...' : 'Chamar no WhatsApp'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </TouchableOpacity>
                );
              })
            )}

            {/* Botão Ver Mais Profissionais (Carrega mais 3 psicólogos) */}
            {results.length > 0 && !hasLoadedMore && (
              <TouchableOpacity
                onPress={handleLoadMore}
                disabled={isLoadingMore}
                className="self-center bg-white border border-[#1B4332] py-3 px-8 rounded-full mb-8 mt-2 items-center justify-center flex-row shadow-sm"
              >
                {isLoadingMore ? (
                  <ActivityIndicator size="small" color="#1B4332" />
                ) : (
                  <Text className="font-sans font-bold text-[#1B4332] text-[15px]">
                    Ver mais profissionais
                  </Text>
                )}
              </TouchableOpacity>
            )}

            {/* Secundary Action (Refazer Busca) */}
            <View className="items-center mt-[24px] mb-[20px]">
              <Text className="font-sans text-[15px] text-[#666] mb-[14px]">
                Quer explorar outras possibilidades?
              </Text>
              <TouchableOpacity 
                onPress={() => router.replace('/questionario')}
                className="border border-[#1B4332] rounded-[50px] py-[10px] px-[26px]"
              >
                <Text className="font-sans font-bold text-[#1B4332] text-[15px]">
                  Refazer Questionário
                </Text>
              </TouchableOpacity>
              <Text className="font-sans font-medium text-[#888] text-[12px] mt-[14px] text-center px-4 leading-4">
                ✨ Lembre-se: O match é por nossa conta e sem compromisso. O pagamento das sessões é combinado direto com o/a psicólogo/a.
              </Text>
            </View>

          </View>

          <Footer />
        </YeloScrollView>
        <PublicBottomNav />
      </SafeAreaView>
    </View>
  );
}
