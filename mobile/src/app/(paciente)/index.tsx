import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import YeloScrollView from '../../components/YeloScrollView';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../services/api';
import { resolvePhotoUrl } from '../../utils/imageUrl';

export default function VisaoGeralScreen() {
  const router = useRouter();
  const { user, updateUser } = useAuth();

  const [patientData, setPatientData] = useState<any>(null);
  const [matches, setMatches] = useState<any[]>([]);
  const [favorites, setFavorites] = useState<any[]>([]);
  const [reviews, setReviews] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      const [meRes, matchRes, favRes, revRes] = await Promise.all([
        api.get('/api/patients/me').catch(() => ({ data: null })),
        api.get('/api/psychologists/matches').catch(() => ({ data: { results: [] } })),
        api.get('/api/patients/favorites').catch(() => ({ data: [] })),
        api.get('/api/patients/me/reviews').catch(() => ({ data: [] })),
      ]);

      if (meRes.data) {
        setPatientData(meRes.data);
        if (meRes.data.nome || meRes.data.fotoUrl) {
          updateUser({
            nome: meRes.data.nome,
            fotoUrl: meRes.data.fotoUrl,
          });
        }
      }

      const rawMatches = Array.isArray(matchRes.data)
        ? matchRes.data
        : matchRes.data?.results || [];
      setMatches(rawMatches);

      if (Array.isArray(favRes.data)) setFavorites(favRes.data);
      if (Array.isArray(revRes.data)) setReviews(revRes.data);
    } catch (e) {
      console.error('Erro ao carregar dados do paciente:', e);
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  }, [updateUser]);

  useFocusEffect(
    useCallback(() => {
      fetchData();
    }, [fetchData])
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchData();
  }, [fetchData]);

  const nomeExibicao = patientData?.nome || user?.nome || 'Paciente';
  const primeiroNome = nomeExibicao.split(' ')[0];
  const genero = patientData?.identidade_genero;
  const saudacao =
    genero === 'Masculino'
      ? 'Bem-vindo'
      : genero === 'Feminino'
      ? 'Bem-vinda'
      : 'Olá';

  if (isLoading) {
    return (
      <View className="flex-1 bg-[#f9fafb] items-center justify-center p-6">
        <ActivityIndicator size="large" color="#1B4332" />
        <Text className="font-sans text-[#666] mt-4">Carregando seu espaço...</Text>
      </View>
    );
  }

  return (
    <YeloScrollView
      className="flex-1 bg-[#f9fafb]"
      contentContainerStyle={{ padding: 20, paddingBottom: 120 }}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#1B4332']} />
      }
    >
      {/* Hero Verde Padrão Yelo */}
      <View className="bg-[#1B4332] rounded-[24px] p-[24px] mb-[20px] shadow-[0_4px_20px_rgba(27,67,50,0.15)] relative overflow-hidden">
        <View className="absolute top-[-20px] right-[-20px] w-[120px] h-[120px] bg-white/10 rounded-full" />
        <View className="absolute bottom-[-40px] right-[40px] w-[80px] h-[80px] bg-white/5 rounded-full" />

        <Text className="font-title text-white text-[28px] leading-[34px] mb-[8px]">
          {saudacao}, <Text className="text-[#FFEE8C]">{primeiroNome}</Text>! 👋
        </Text>
        <Text className="font-sans text-white/90 text-[15px] leading-[22px] max-w-[92%]">
          Este é o seu espaço seguro para acompanhar seus matches, favoritos e sua jornada de cuidado.
        </Text>

        <TouchableOpacity
          onPress={() => router.push('/questionario')}
          activeOpacity={0.85}
          className="mt-4 bg-[#FFEE8C] self-start px-5 py-2.5 rounded-full shadow-sm"
        >
          <Text className="font-sans font-bold text-[#1B4332] text-[13px] uppercase tracking-wide">
            {matches.length > 0 ? 'Refazer Questionário ✨' : 'Fazer Match Agora ✨'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Grid de KPIs Reais */}
      <View className="gap-[14px] mb-6">
        {/* KPI 1 - Matches Compatíveis */}
        <TouchableOpacity
          onPress={() =>
            router.navigate({ pathname: '/(paciente)/conexoes', params: { tab: 'matches' } } as any)
          }
          activeOpacity={0.8}
          className="bg-white rounded-[20px] p-[20px] border-t-4 border-[#1B4332] shadow-[0_4px_15px_rgba(0,0,0,0.03)]"
        >
          <View className="flex-row items-center justify-between mb-[10px]">
            <View className="flex-row items-center gap-[10px]">
              <View className="w-[40px] h-[40px] bg-[#e8f5e9] rounded-full items-center justify-center">
                <Feather name="user-check" size={20} color="#1B4332" />
              </View>
              <Text className="font-title text-[#333] text-[18px]">Matches Compatíveis</Text>
            </View>
            <Text className="font-title text-[#1B4332] text-[28px]">{matches.length}</Text>
          </View>
          <Text className="font-sans text-[#666] text-[13px]">
            {matches.length === 0
              ? 'Responda o questionário para receber recomendações personalizadas'
              : matches.length === 1
              ? '1 psicólogo compatível com suas preferências'
              : `${matches.length} psicólogos compatíveis com suas preferências`}
          </Text>
        </TouchableOpacity>

        {/* KPI 2 - Favoritos Salvos */}
        <TouchableOpacity
          onPress={() =>
            router.navigate({ pathname: '/(paciente)/conexoes', params: { tab: 'favorites' } } as any)
          }
          activeOpacity={0.8}
          className="bg-white rounded-[20px] p-[20px] border-t-4 border-[#F59E0B] shadow-[0_4px_15px_rgba(0,0,0,0.03)]"
        >
          <View className="flex-row items-center justify-between mb-[10px]">
            <View className="flex-row items-center gap-[10px]">
              <View className="w-[40px] h-[40px] bg-[#fef3c7] rounded-full items-center justify-center">
                <Feather name="heart" size={20} color="#F59E0B" />
              </View>
              <Text className="font-title text-[#333] text-[18px]">Favoritos Salvos</Text>
            </View>
            <Text className="font-title text-[#1B4332] text-[28px]">{favorites.length}</Text>
          </View>
          <Text className="font-sans text-[#666] text-[13px]">
            {favorites.length === 1
              ? '1 profissional guardado para consultar depois'
              : `${favorites.length} profissionais guardados para consultar depois`}
          </Text>
        </TouchableOpacity>

        {/* KPI 3 - Minhas Avaliações */}
        <TouchableOpacity
          onPress={() =>
            router.navigate({ pathname: '/(paciente)/conexoes', params: { tab: 'reviews' } } as any)
          }
          activeOpacity={0.8}
          className="bg-white rounded-[20px] p-[20px] border-t-4 border-[#BE185D] shadow-[0_4px_15px_rgba(0,0,0,0.03)]"
        >
          <View className="flex-row items-center justify-between mb-[10px]">
            <View className="flex-row items-center gap-[10px]">
              <View className="w-[40px] h-[40px] bg-[#fce7f3] rounded-full items-center justify-center">
                <Feather name="message-square" size={20} color="#BE185D" />
              </View>
              <Text className="font-title text-[#333] text-[18px]">Minhas Avaliações</Text>
            </View>
            <Text className="font-title text-[#1B4332] text-[28px]">{reviews.length}</Text>
          </View>
          <Text className="font-sans text-[#666] text-[13px]">
            {reviews.length === 1 ? '1 feedback registrado' : `${reviews.length} feedbacks registrados`}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Seção: Seus Matches Recentes */}
      {matches.length > 0 && (
        <View className="mb-6">
          <View className="flex-row justify-between items-center mb-3">
            <Text className="font-title text-[#1B4332] text-[20px]">Seus Matches</Text>
            <TouchableOpacity
              onPress={() =>
                router.navigate({ pathname: '/(paciente)/conexoes', params: { tab: 'matches' } } as any)
              }
            >
              <Text className="font-sans font-bold text-[#1B4332] text-[13px]">Ver todos →</Text>
            </TouchableOpacity>
          </View>

          {matches.slice(0, 2).map((pro) => {
            const isMensal = pro.tipo_cobranca === 'mensal';
            const rawVal = isMensal
              ? pro.valor_mensal_numero || pro.valor_sessao_numero
              : pro.valor_sessao_numero || pro.valor_mensal_numero;
            const numVal = Number(rawVal);
            const priceLabel =
              Number.isFinite(numVal) && numVal > 0
                ? `R$ ${Math.round(numVal)} / ${isMensal ? 'mês' : 'sessão'}`
                : 'Valor a combinar';

            return (
              <TouchableOpacity
                key={pro.id}
                activeOpacity={0.85}
                onPress={() => router.push(`/${pro.slug}` as any)}
                className="bg-white rounded-[18px] p-4 mb-3 border border-[#e5e7eb] flex-row items-center shadow-sm"
              >
                <Image
                  source={{ uri: resolvePhotoUrl(pro.fotoUrl) }}
                  className="w-14 h-14 rounded-full mr-3.5 bg-[#f0f0f0] border border-[#e6f4f1]"
                />
                <View className="flex-1">
                  <Text className="font-title text-[#1B4332] text-[16px] mb-0.5">{pro.nome}</Text>
                  <Text className="font-sans text-[#666] text-[12px] mb-1">
                    ✓ CRP {pro.crp || 'Ativo'}
                  </Text>
                  <Text className="font-sans font-bold text-[#1B4332] text-[13px]">
                    {priceLabel}
                  </Text>
                </View>
                <Feather name="chevron-right" size={20} color="#9ca3af" />
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {/* Seção: Salvos Recentemente */}
      {favorites.length > 0 && (
        <View className="mb-6">
          <View className="flex-row justify-between items-center mb-3">
            <Text className="font-title text-[#1B4332] text-[20px]">Salvos Recentemente</Text>
            <TouchableOpacity
              onPress={() =>
                router.navigate({ pathname: '/(paciente)/conexoes', params: { tab: 'favorites' } } as any)
              }
            >
              <Text className="font-sans font-bold text-[#1B4332] text-[13px]">Ver todos →</Text>
            </TouchableOpacity>
          </View>

          {favorites.slice(0, 3).map((fav) => (
            <TouchableOpacity
              key={fav.id}
              activeOpacity={0.85}
              onPress={() => router.push(`/${fav.slug}` as any)}
              className="bg-white rounded-[18px] p-4 mb-3 border border-[#e5e7eb] flex-row items-center shadow-sm"
            >
              <Image
                source={{ uri: resolvePhotoUrl(fav.fotoUrl) }}
                className="w-14 h-14 rounded-full mr-3.5 bg-[#f0f0f0] border border-[#e6f4f1]"
              />
              <View className="flex-1">
                <Text className="font-title text-[#1B4332] text-[16px] mb-0.5">{fav.nome}</Text>
                <Text className="font-sans text-[#666] text-[12px] mb-1">
                  ✓ CRP {fav.crp || 'Ativo'}
                </Text>
                <Text className="font-sans font-bold text-[#1B4332] text-[13px]">
                  {fav.valor_sessao_numero ? `R$ ${Math.round(Number(fav.valor_sessao_numero))} / sessão` : 'Valor a combinar'}
                </Text>
              </View>
              <Feather name="chevron-right" size={20} color="#9ca3af" />
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* Banner de Ajuda / Questionário */}
      <View className="bg-[#f0fdf4] border border-[#bbf7d0] rounded-[20px] p-5 items-center">
        <Text className="font-title text-[#166534] text-[18px] mb-1 text-center">
          Precisa de uma nova recomendação?
        </Text>
        <Text className="font-sans text-[#15803d] text-[13px] text-center mb-4 leading-5">
          Nosso algoritmo leva menos de 2 minutos para conectar você aos psicólogos mais adequados para o seu momento.
        </Text>
        <TouchableOpacity
          onPress={() => router.push('/questionario')}
          activeOpacity={0.85}
          className="bg-[#1B4332] py-2.5 px-6 rounded-full"
        >
          <Text className="text-white font-bold font-sans text-[13px]">
            {matches.length > 0 ? 'Refazer Questionário' : 'Responder Questionário'}
          </Text>
        </TouchableOpacity>
      </View>
    </YeloScrollView>
  );
}
