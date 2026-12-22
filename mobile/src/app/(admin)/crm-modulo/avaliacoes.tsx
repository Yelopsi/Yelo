import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Alert, ActivityIndicator, RefreshControl } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import api from '../../../services/api';

export default function AvaliacoesScreen() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'psis' | 'pacientes' | 'perfis'>('psis');
  const [filterStar, setFilterStar] = useState('Todas');
  const [uxFilter, setUxFilter] = useState<'Todos' | 'Com comentário'>('Todos');
  const [perfisFilter, setPerfisFilter] = useState<'Todas' | '5 Estrelas' | 'Baixas (<=3)' | 'Pendentes'>('Todas');
  const [reviews, setReviews] = useState<any[]>([]);
  const [platformReviews, setPlatformReviews] = useState<any[]>([]);
  const [uxStats, setUxStats] = useState<{ total: number; media: number }>({ total: 0, media: 0 });
  const [uxReviews, setUxReviews] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);

  const fetchReviews = async () => {
    try {
      setLoading(true);
      const [resPerfis, resPsis, resUx] = await Promise.all([
        api.get('/api/admin/reviews').catch(() => ({ data: [] })),
        api.get('/api/admin/platform-reviews').catch(() => ({ data: [] })),
        api.get('/api/admin/feedbacks').catch(() => ({ data: { stats: { total: 0, media: 0 }, reviews: [] } })),
      ]);
      setReviews(Array.isArray(resPerfis.data) ? resPerfis.data : []);
      setPlatformReviews(Array.isArray(resPsis.data) ? resPsis.data : []);
      const rawStats = resUx.data?.stats || {};
      setUxStats({
        total: parseInt(rawStats.total || 0, 10) || 0,
        media: rawStats.media !== null && rawStats.media !== undefined ? Number(rawStats.media) : 0,
      });
      setUxReviews(Array.isArray(resUx.data?.reviews) ? resUx.data.reviews : []);
      setOfflineMode(false);
    } catch (error) {
      setOfflineMode(true);
      setReviews([]);
      setPlatformReviews([]);
      setUxStats({ total: 0, media: 0 });
      setUxReviews([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchReviews();
  }, []);

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchReviews();
  };

  const avgPlatformRating =
    platformReviews.length > 0
      ? (
          platformReviews.reduce((acc, r) => acc + Number(r.rating || 0), 0) /
          platformReviews.length
        ).toFixed(1)
      : '0.0';
  const approvedPlatformTestimonials = platformReviews.filter((r) => Boolean(r.isTestimonial)).length;

  const filteredPlatformReviews = platformReviews.filter((r) => {
    const ratingNum = Number(r.rating || 0);
    if (filterStar === '5 Estrelas') return ratingNum === 5;
    if (filterStar === 'Aprovados LP') return Boolean(r.isTestimonial);
    if (filterStar === 'Reclamações') return ratingNum <= 3;
    return true;
  });

  const avgProfileRating =
    reviews.length > 0
      ? (reviews.reduce((acc, r) => acc + Number(r.rating || 0), 0) / reviews.length).toFixed(1)
      : '0.0';

  const filteredProfileReviews = reviews.filter((r) => {
    const ratingNum = Number(r.rating || 0);
    if (perfisFilter === '5 Estrelas') return ratingNum === 5;
    if (perfisFilter === 'Baixas (<=3)') return ratingNum <= 3;
    if (perfisFilter === 'Pendentes') return r.status === 'pending';
    return true;
  });

  const handleDeleteProfileReview = (id: number | string) => {
    Alert.alert(
      'Excluir avaliação',
      'Tem certeza que deseja excluir esta avaliação do perfil do profissional? Esta ação não pode ser desfeita.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/api/admin/reviews/${id}`);
              Alert.alert('Sucesso', 'Avaliação excluída com sucesso.');
              await fetchReviews();
            } catch {
              Alert.alert('Erro', 'Não foi possível excluir a avaliação.');
            }
          },
        },
      ]
    );
  };

  const handleToggleTestimonial = async (id: number | string, nextState: boolean) => {
    try {
      await api.put(`/api/admin/platform-reviews/${id}/testimonial`, { isTestimonial: nextState });
      Alert.alert(
        'Sucesso',
        nextState ? 'Depoimento adicionado à Landing Page!' : 'Depoimento removido da Landing Page.'
      );
      await fetchReviews();
    } catch {
      Alert.alert('Erro', 'Não foi possível atualizar o status de prova social.');
    }
  };

  const handleDeletePlatformReview = (id: number | string) => {
    Alert.alert(
      'Excluir avaliação',
      'Tem certeza que deseja excluir esta avaliação da plataforma?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/api/admin/platform-reviews/${id}`);
              Alert.alert('Sucesso', 'Avaliação da plataforma excluída.');
              await fetchReviews();
            } catch {
              Alert.alert('Erro', 'Não foi possível excluir a avaliação.');
            }
          },
        },
      ]
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#f8fafc' }}>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 130 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} colors={['#1B4332']} tintColor="#1B4332" />
        }
      >
        {offlineMode && (
          <View
            style={{
              backgroundColor: '#fef3c7',
              padding: 12,
              borderRadius: 14,
              marginBottom: 14,
              borderWidth: 1,
              borderColor: '#fde68a',
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <Feather name="wifi-off" size={16} color="#d97706" style={{ marginRight: 8 }} />
            <Text style={{ fontFamily: 'Inter_500Medium', color: '#b45309', fontSize: 12, flex: 1 }}>
              Modo Offline ativado (conectando aos servidores Yelo...).
            </Text>
          </View>
        )}

        {/* Header com Identidade Yelo */}
        <View
          style={{
            backgroundColor: '#1B4332',
            borderRadius: 20,
            padding: 20,
            marginBottom: 20,
            borderWidth: 1,
            borderColor: '#2D6A4F',
            shadowColor: '#1B4332',
            shadowOpacity: 0.15,
            shadowRadius: 10,
            shadowOffset: { width: 0, height: 4 },
          }}
        >
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={{ fontFamily: 'Fraunces_700Bold', color: '#ffffff', fontSize: 22 }}>
                Avaliações & NPS ⭐
              </Text>
              <Text style={{ fontFamily: 'Inter_400Regular', color: 'rgba(255,255,255,0.85)', fontSize: 13, marginTop: 4 }}>
                Feedbacks e notas enviadas por pacientes e psicólogos na Yelo.
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/(admin)/crm'))}
              style={{
                backgroundColor: 'rgba(255,255,255,0.15)',
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: 999,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
              }}
              activeOpacity={0.8}
            >
              <Feather name="arrow-left" size={14} color="#ffffff" />
              <Text style={{ fontFamily: 'Inter_600SemiBold', color: '#ffffff', fontSize: 11 }}>CRM Hub</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Abas Pílula */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginBottom: 20 }}
          contentContainerStyle={{ gap: 8 }}
        >
          <TouchableOpacity
            onPress={() => setActiveTab('psis')}
            style={{
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: 14,
              paddingVertical: 10,
              borderRadius: 999,
              backgroundColor: activeTab === 'psis' ? '#1B4332' : '#ffffff',
              borderWidth: 1,
              borderColor: activeTab === 'psis' ? '#1B4332' : '#e2e8f0',
            }}
            activeOpacity={0.8}
          >
            <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 12.5, color: activeTab === 'psis' ? '#ffffff' : '#64748b' }}>
              Psicólogos ({platformReviews.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setActiveTab('pacientes')}
            style={{
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: 14,
              paddingVertical: 10,
              borderRadius: 999,
              backgroundColor: activeTab === 'pacientes' ? '#1B4332' : '#ffffff',
              borderWidth: 1,
              borderColor: activeTab === 'pacientes' ? '#1B4332' : '#e2e8f0',
            }}
            activeOpacity={0.8}
          >
            <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 12.5, color: activeTab === 'pacientes' ? '#ffffff' : '#64748b' }}>
              Pacientes UX ({uxStats.total})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setActiveTab('perfis')}
            style={{
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: 14,
              paddingVertical: 10,
              borderRadius: 999,
              backgroundColor: activeTab === 'perfis' ? '#1B4332' : '#ffffff',
              borderWidth: 1,
              borderColor: activeTab === 'perfis' ? '#1B4332' : '#e2e8f0',
            }}
            activeOpacity={0.8}
          >
            <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 12.5, color: activeTab === 'perfis' ? '#ffffff' : '#64748b' }}>
              Perfis dos Psis ({reviews.length})
            </Text>
          </TouchableOpacity>
        </ScrollView>

        {/* CONTEÚDO DA ABA: PSICÓLOGOS */}
        {activeTab === 'psis' && (
          <View>
            {/* KPI Cards Uniformes sem bordas vazando */}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 20 }}>
              <View
                style={{
                  flex: 1,
                  minWidth: '46%',
                  backgroundColor: '#ffffff',
                  padding: 16,
                  borderRadius: 20,
                  borderWidth: 1,
                  borderColor: '#e2e8f0',
                }}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <Text style={{ fontFamily: 'Inter_600SemiBold', color: '#64748b', fontSize: 11, textTransform: 'uppercase' }}>
                    Total de Avaliações
                  </Text>
                  <View style={{ width: 28, height: 28, borderRadius: 999, backgroundColor: '#eff6ff', alignItems: 'center', justifyContent: 'center' }}>
                    <Feather name="message-square" size={14} color="#2563eb" />
                  </View>
                </View>
                <Text style={{ fontFamily: 'Fraunces_700Bold', color: '#1e293b', fontSize: 24 }}>{platformReviews.length}</Text>
              </View>

              <View
                style={{
                  flex: 1,
                  minWidth: '46%',
                  backgroundColor: '#ffffff',
                  padding: 16,
                  borderRadius: 20,
                  borderWidth: 1,
                  borderColor: '#e2e8f0',
                }}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <Text style={{ fontFamily: 'Inter_600SemiBold', color: '#64748b', fontSize: 11, textTransform: 'uppercase' }}>
                    Nota Média (NPS)
                  </Text>
                  <View style={{ width: 28, height: 28, borderRadius: 999, backgroundColor: '#fffbeb', alignItems: 'center', justifyContent: 'center' }}>
                    <Feather name="star" size={14} color="#f59e0b" />
                  </View>
                </View>
                <Text style={{ fontFamily: 'Fraunces_700Bold', color: '#f59e0b', fontSize: 24 }}>{avgPlatformRating}</Text>
              </View>

              <View
                style={{
                  width: '100%',
                  backgroundColor: '#ffffff',
                  padding: 16,
                  borderRadius: 20,
                  borderWidth: 1,
                  borderColor: '#e2e8f0',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <View>
                  <Text style={{ fontFamily: 'Inter_600SemiBold', color: '#64748b', fontSize: 11, textTransform: 'uppercase', marginBottom: 4 }}>
                    Destaques na Landing Page
                  </Text>
                  <Text style={{ fontFamily: 'Fraunces_700Bold', color: '#10b981', fontSize: 22 }}>
                    {approvedPlatformTestimonials} {approvedPlatformTestimonials === 1 ? 'aprovado' : 'aprovados'}
                  </Text>
                </View>
                <View style={{ width: 36, height: 36, borderRadius: 999, backgroundColor: '#ecfdf5', alignItems: 'center', justifyContent: 'center' }}>
                  <Feather name="award" size={18} color="#10b981" />
                </View>
              </View>
            </View>

            {/* Filtros Rápidos Pílula */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }} contentContainerStyle={{ gap: 8 }}>
              {['Todas', '5 Estrelas', 'Aprovados LP', 'Reclamações'].map((f) => (
                <TouchableOpacity
                  key={f}
                  onPress={() => setFilterStar(f)}
                  style={{
                    paddingHorizontal: 14,
                    paddingVertical: 7,
                    borderRadius: 999,
                    borderWidth: 1,
                    backgroundColor: filterStar === f ? '#1B4332' : '#ffffff',
                    borderColor: filterStar === f ? '#1B4332' : '#e2e8f0',
                  }}
                  activeOpacity={0.8}
                >
                  <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 12, color: filterStar === f ? '#ffffff' : '#64748b' }}>
                    {f}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            {/* Lista de Avaliações */}
            <View style={{ gap: 12 }}>
              {loading ? (
                <ActivityIndicator color="#1B4332" style={{ marginVertical: 30 }} />
              ) : filteredPlatformReviews.length === 0 ? (
                <View style={{ backgroundColor: '#ffffff', borderRadius: 20, padding: 30, alignItems: 'center', borderWidth: 1, borderColor: '#e2e8f0' }}>
                  <Text style={{ fontSize: 24, marginBottom: 6 }}>⭐</Text>
                  <Text style={{ fontFamily: 'Fraunces_700Bold', color: '#1B4332', fontSize: 16 }}>Nenhuma avaliação encontrada</Text>
                  <Text style={{ fontFamily: 'Inter_400Regular', color: '#64748b', fontSize: 12, marginTop: 4 }}>
                    Não há registros para o filtro selecionado.
                  </Text>
                </View>
              ) : (
                filteredPlatformReviews.map((item, index) => {
                  const psiName = item.psychologistName || 'Usuário Removido';
                  const psiEmail = item.psychologistEmail || '';
                  const ratingVal = Number(item.rating || 0);
                  const isApproved = Boolean(item.isTestimonial);
                  return (
                  <View
                    key={item.id || index}
                    style={{
                      backgroundColor: '#ffffff',
                      borderRadius: 20,
                      padding: 16,
                      borderWidth: 1,
                      borderColor: isApproved ? '#bbf7d0' : '#e2e8f0',
                      shadowColor: '#000',
                      shadowOpacity: 0.02,
                      shadowRadius: 4,
                      elevation: 1,
                    }}
                  >
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, paddingRight: 8 }}>
                        <View
                          style={{
                            width: 38,
                            height: 38,
                            borderRadius: 999,
                            backgroundColor: '#e8f5e9',
                            alignItems: 'center',
                            justifyContent: 'center',
                            borderWidth: 1,
                            borderColor: '#c8e6c9',
                          }}
                        >
                          <Text style={{ fontFamily: 'Inter_700Bold', color: '#1B4332', fontSize: 13 }}>
                            {psiName.slice(0, 2).toUpperCase()}
                          </Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontFamily: 'Fraunces_700Bold', color: '#1e293b', fontSize: 15 }} numberOfLines={1}>
                            {psiName}
                          </Text>
                          {psiEmail ? (
                            <Text style={{ fontFamily: 'Inter_400Regular', color: '#64748b', fontSize: 11 }} numberOfLines={1}>
                              {psiEmail}
                            </Text>
                          ) : null}
                          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 3, flexWrap: 'wrap', gap: 4 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                              {[...Array(5)].map((_, i) => (
                                <Feather
                                  key={i}
                                  name="star"
                                  size={13}
                                  color={i < ratingVal ? '#f59e0b' : '#e2e8f0'}
                                  style={{ marginRight: 2 }}
                                />
                              ))}
                              <Text style={{ fontFamily: 'Inter_700Bold', color: '#f59e0b', fontSize: 12, marginLeft: 4 }}>
                                {ratingVal.toFixed(1)}
                              </Text>
                            </View>
                            {isApproved ? (
                              <View style={{ backgroundColor: '#dcfce7', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 }}>
                                <Text style={{ fontFamily: 'Inter_700Bold', color: '#166534', fontSize: 9.5 }}>
                                  Na Landing Page
                                </Text>
                              </View>
                            ) : null}
                          </View>
                        </View>
                      </View>
                      <Text style={{ fontFamily: 'Inter_400Regular', color: '#94a3b8', fontSize: 11 }}>
                        {item.createdAt ? new Date(item.createdAt).toLocaleDateString('pt-BR') : ''}
                      </Text>
                    </View>

                    <Text style={{ fontFamily: 'Inter_400Regular', color: '#475569', fontSize: 13, lineHeight: 19, fontStyle: 'italic', marginBottom: 14 }}>
                      {item.comment ? `"${item.comment}"` : 'Sem comentário.'}
                    </Text>

                    <View style={{ flexDirection: 'row', gap: 10, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#f1f5f9' }}>
                      <TouchableOpacity
                        onPress={() => handleToggleTestimonial(item.id, !isApproved)}
                        style={{
                          flex: 1,
                          backgroundColor: isApproved ? '#fffbeb' : '#f0fdf4',
                          borderWidth: 1,
                          borderColor: isApproved ? '#fde68a' : '#bbf7d0',
                          paddingVertical: 9,
                          borderRadius: 999,
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 6,
                        }}
                        activeOpacity={0.8}
                      >
                        <Feather
                          name={isApproved ? 'x-circle' : 'check-circle'}
                          size={14}
                          color={isApproved ? '#b45309' : '#16a34a'}
                        />
                        <Text style={{ fontFamily: 'Inter_700Bold', color: isApproved ? '#b45309' : '#16a34a', fontSize: 12 }}>
                          {isApproved ? 'Remover da LP' : 'Aprovar p/ LP'}
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => handleDeletePlatformReview(item.id)}
                        style={{
                          flex: 1,
                          backgroundColor: '#fef2f2',
                          borderWidth: 1,
                          borderColor: '#fecaca',
                          paddingVertical: 9,
                          borderRadius: 999,
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 6,
                        }}
                        activeOpacity={0.8}
                      >
                        <Feather name="trash-2" size={14} color="#dc2626" />
                        <Text style={{ fontFamily: 'Inter_600SemiBold', color: '#dc2626', fontSize: 12 }}>Excluir</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                  );
                })
              )}
            </View>
          </View>
        )}

        {/* CONTEÚDO DA ABA: PACIENTES */}
        {activeTab === 'pacientes' && (
          <View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 20 }}>
              <View
                style={{
                  flex: 1,
                  minWidth: '46%',
                  backgroundColor: '#ffffff',
                  padding: 16,
                  borderRadius: 20,
                  borderWidth: 1,
                  borderColor: '#e2e8f0',
                }}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <Text style={{ fontFamily: 'Inter_600SemiBold', color: '#64748b', fontSize: 11, textTransform: 'uppercase' }}>
                    Total Feedbacks
                  </Text>
                  <View style={{ width: 28, height: 28, borderRadius: 999, backgroundColor: '#eff6ff', alignItems: 'center', justifyContent: 'center' }}>
                    <Feather name="users" size={14} color="#2563eb" />
                  </View>
                </View>
                <Text style={{ fontFamily: 'Fraunces_700Bold', color: '#1e293b', fontSize: 24 }}>{uxStats.total}</Text>
                <Text style={{ fontFamily: 'Inter_400Regular', color: '#64748b', fontSize: 10, marginTop: 2 }}>
                  Reais (sem testes)
                </Text>
              </View>

              <View
                style={{
                  flex: 1,
                  minWidth: '46%',
                  backgroundColor: '#ffffff',
                  padding: 16,
                  borderRadius: 20,
                  borderWidth: 1,
                  borderColor: '#e2e8f0',
                }}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <Text style={{ fontFamily: 'Inter_600SemiBold', color: '#64748b', fontSize: 11, textTransform: 'uppercase' }}>
                    Nota Média UX
                  </Text>
                  <View style={{ width: 28, height: 28, borderRadius: 999, backgroundColor: '#fffbeb', alignItems: 'center', justifyContent: 'center' }}>
                    <Feather name="star" size={14} color="#f59e0b" />
                  </View>
                </View>
                <Text style={{ fontFamily: 'Fraunces_700Bold', color: '#f59e0b', fontSize: 24 }}>
                  {uxStats.total > 0 ? Number(uxStats.media || 0).toFixed(1) : '0.0'}
                </Text>
              </View>
            </View>

            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
              {(['Todos', 'Com comentário'] as const).map((f) => (
                <TouchableOpacity
                  key={f}
                  onPress={() => setUxFilter(f)}
                  style={{
                    paddingHorizontal: 14,
                    paddingVertical: 7,
                    borderRadius: 999,
                    borderWidth: 1,
                    backgroundColor: uxFilter === f ? '#1B4332' : '#ffffff',
                    borderColor: uxFilter === f ? '#1B4332' : '#e2e8f0',
                  }}
                  activeOpacity={0.8}
                >
                  <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 12, color: uxFilter === f ? '#ffffff' : '#64748b' }}>
                    {f}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={{ fontFamily: 'Fraunces_700Bold', color: '#1B4332', fontSize: 16, marginBottom: 12 }}>
              Comentários de Usuários (Exit-Intent)
            </Text>

            <View style={{ gap: 12 }}>
              {loading ? (
                <ActivityIndicator color="#1B4332" style={{ marginVertical: 30 }} />
              ) : (() => {
                const filteredUx = uxFilter === 'Com comentário'
                  ? uxReviews.filter((r) => r.feedback && String(r.feedback).trim().length > 0)
                  : uxReviews;
                if (filteredUx.length === 0) {
                  return (
                    <View style={{ backgroundColor: '#ffffff', borderRadius: 20, padding: 30, alignItems: 'center', borderWidth: 1, borderColor: '#e2e8f0' }}>
                      <Text style={{ fontSize: 24, marginBottom: 6 }}>💬</Text>
                      <Text style={{ fontFamily: 'Fraunces_700Bold', color: '#1B4332', fontSize: 16 }}>Nenhum feedback de UX</Text>
                      <Text style={{ fontFamily: 'Inter_400Regular', color: '#64748b', fontSize: 12, marginTop: 4 }}>
                        Não há registros para o filtro selecionado.
                      </Text>
                    </View>
                  );
                }
                return filteredUx.map((item, index) => {
                  const ratingVal = Math.max(0, Math.min(5, Math.round(Number(item.rating || 0))));
                  const hasFeedback = Boolean(item.feedback && String(item.feedback).trim().length > 0);
                  const dateLabel = item.createdAt
                    ? new Date(item.createdAt).toLocaleDateString('pt-BR', {
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : '-';
                  return (
                    <View
                      key={`${item.createdAt || index}-${index}`}
                      style={{
                        backgroundColor: '#ffffff',
                        borderRadius: 20,
                        padding: 16,
                        borderWidth: 1,
                        borderColor: '#e2e8f0',
                        shadowColor: '#000',
                        shadowOpacity: 0.02,
                        shadowRadius: 4,
                        elevation: 1,
                      }}
                    >
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                        <Text style={{ fontFamily: 'Inter_500Medium', color: '#64748b', fontSize: 11.5 }}>
                          {dateLabel}
                        </Text>
                        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                          {[...Array(5)].map((_, i) => (
                            <Feather
                              key={i}
                              name="star"
                              size={13}
                              color={i < ratingVal ? '#f59e0b' : '#e2e8f0'}
                              style={{ marginRight: 2 }}
                            />
                          ))}
                          <Text style={{ fontFamily: 'Inter_700Bold', color: '#f59e0b', fontSize: 12, marginLeft: 3 }}>
                            {ratingVal}
                          </Text>
                        </View>
                      </View>

                      <Text
                        style={{
                          fontFamily: 'Inter_400Regular',
                          color: hasFeedback ? '#334155' : '#94a3b8',
                          fontSize: 13,
                          lineHeight: 19,
                          fontStyle: hasFeedback ? 'normal' : 'italic',
                        }}
                      >
                        {hasFeedback ? `"${item.feedback}"` : 'Sem comentário'}
                      </Text>
                    </View>
                  );
                });
              })()}
            </View>
          </View>
        )}

        {/* CONTEÚDO DA ABA: PERFIS DOS PSIS */}
        {activeTab === 'perfis' && (
          <View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 20 }}>
              <View
                style={{
                  flex: 1,
                  minWidth: '46%',
                  backgroundColor: '#ffffff',
                  padding: 16,
                  borderRadius: 20,
                  borderWidth: 1,
                  borderColor: '#e2e8f0',
                }}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <Text style={{ fontFamily: 'Inter_600SemiBold', color: '#64748b', fontSize: 11, textTransform: 'uppercase' }}>
                    Total de Avaliações
                  </Text>
                  <View style={{ width: 28, height: 28, borderRadius: 999, backgroundColor: '#ecfdf5', alignItems: 'center', justifyContent: 'center' }}>
                    <Feather name="check-circle" size={14} color="#10b981" />
                  </View>
                </View>
                <Text style={{ fontFamily: 'Fraunces_700Bold', color: '#10b981', fontSize: 24 }}>{reviews.length}</Text>
              </View>

              <View
                style={{
                  flex: 1,
                  minWidth: '46%',
                  backgroundColor: '#ffffff',
                  padding: 16,
                  borderRadius: 20,
                  borderWidth: 1,
                  borderColor: '#e2e8f0',
                }}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <Text style={{ fontFamily: 'Inter_600SemiBold', color: '#64748b', fontSize: 11, textTransform: 'uppercase' }}>
                    Nota Média
                  </Text>
                  <View style={{ width: 28, height: 28, borderRadius: 999, backgroundColor: '#fffbeb', alignItems: 'center', justifyContent: 'center' }}>
                    <Feather name="star" size={14} color="#f59e0b" />
                  </View>
                </View>
                <Text style={{ fontFamily: 'Fraunces_700Bold', color: '#f59e0b', fontSize: 24 }}>{avgProfileRating}</Text>
              </View>
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }} contentContainerStyle={{ gap: 8 }}>
              {(['Todas', '5 Estrelas', 'Baixas (<=3)', 'Pendentes'] as const).map((f) => (
                <TouchableOpacity
                  key={f}
                  onPress={() => setPerfisFilter(f)}
                  style={{
                    paddingHorizontal: 14,
                    paddingVertical: 7,
                    borderRadius: 999,
                    borderWidth: 1,
                    backgroundColor: perfisFilter === f ? '#1B4332' : '#ffffff',
                    borderColor: perfisFilter === f ? '#1B4332' : '#e2e8f0',
                  }}
                  activeOpacity={0.8}
                >
                  <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 12, color: perfisFilter === f ? '#ffffff' : '#64748b' }}>
                    {f}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <Text style={{ fontFamily: 'Fraunces_700Bold', color: '#1B4332', fontSize: 16, marginBottom: 4 }}>
              Avaliações nos Perfis Públicos
            </Text>
            <Text style={{ fontFamily: 'Inter_400Regular', color: '#64748b', fontSize: 12, marginBottom: 12 }}>
              Comentários e notas que os pacientes enviaram sobre as consultas realizadas.
            </Text>

            <View style={{ gap: 12 }}>
              {loading ? (
                <ActivityIndicator color="#1B4332" style={{ marginVertical: 30 }} />
              ) : filteredProfileReviews.length === 0 ? (
                <View style={{ backgroundColor: '#ffffff', borderRadius: 20, padding: 30, alignItems: 'center', borderWidth: 1, borderColor: '#e2e8f0' }}>
                  <Text style={{ fontSize: 24, marginBottom: 6 }}>⭐</Text>
                  <Text style={{ fontFamily: 'Fraunces_700Bold', color: '#1B4332', fontSize: 16 }}>Nenhuma avaliação encontrada</Text>
                  <Text style={{ fontFamily: 'Inter_400Regular', color: '#64748b', fontSize: 12, marginTop: 4 }}>
                    Não há registros para o filtro selecionado.
                  </Text>
                </View>
              ) : (
                filteredProfileReviews.map((item, index) => {
                  const patName = item.patient?.nome || item.Patient?.nome || 'Anônimo';
                  const psiName = item.psychologist?.nome || item.Psychologist?.nome || 'Desconhecido';
                  const ratingVal = Math.max(0, Math.min(5, Math.round(Number(item.rating || 0))));
                  const hasComment = Boolean(item.comment && String(item.comment).trim().length > 0);
                  const dateLabel = item.createdAt
                    ? new Date(item.createdAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
                    : '-';
                  const isPending = item.status === 'pending';
                  const isApproved = item.status === 'approved';
                  const statusBg = isPending ? '#fef08a' : isApproved ? '#bbf7d0' : '#fecaca';
                  const statusColor = isPending ? '#854d0e' : isApproved ? '#166534' : '#991b1b';
                  const statusLabel = isPending ? 'Pendente' : isApproved ? 'Aprovado' : 'Rejeitado';

                  return (
                    <View
                      key={item.id || index}
                      style={{
                        backgroundColor: '#ffffff',
                        borderRadius: 20,
                        padding: 16,
                        borderWidth: 1,
                        borderColor: '#e2e8f0',
                        shadowColor: '#000',
                        shadowOpacity: 0.02,
                        shadowRadius: 4,
                        elevation: 1,
                      }}
                    >
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                        <View style={{ flex: 1, paddingRight: 8 }}>
                          <Text style={{ fontFamily: 'Fraunces_700Bold', color: '#1e293b', fontSize: 15 }} numberOfLines={1}>
                            {patName}
                          </Text>
                          <Text style={{ fontFamily: 'Inter_500Medium', color: '#1B4332', fontSize: 12, marginTop: 2 }} numberOfLines={1}>
                            para {psiName}
                          </Text>
                        </View>
                        <Text style={{ fontFamily: 'Inter_400Regular', color: '#94a3b8', fontSize: 11 }}>
                          {dateLabel}
                        </Text>
                      </View>

                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                          {[...Array(5)].map((_, i) => (
                            <Feather
                              key={i}
                              name="star"
                              size={13}
                              color={i < ratingVal ? '#f59e0b' : '#e2e8f0'}
                              style={{ marginRight: 2 }}
                            />
                          ))}
                          <Text style={{ fontFamily: 'Inter_700Bold', color: '#f59e0b', fontSize: 12, marginLeft: 4 }}>
                            {ratingVal.toFixed(1)}
                          </Text>
                        </View>
                        <View style={{ backgroundColor: statusBg, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 }}>
                          <Text style={{ fontFamily: 'Inter_700Bold', color: statusColor, fontSize: 10 }}>
                            {statusLabel}
                          </Text>
                        </View>
                      </View>

                      <Text
                        style={{
                          fontFamily: 'Inter_400Regular',
                          color: hasComment ? '#475569' : '#94a3b8',
                          fontSize: 13,
                          lineHeight: 19,
                          fontStyle: hasComment ? 'normal' : 'italic',
                          marginBottom: 14,
                        }}
                      >
                        {hasComment ? `"${item.comment}"` : 'Sem comentário'}
                      </Text>

                      <View style={{ paddingTop: 12, borderTopWidth: 1, borderTopColor: '#f1f5f9' }}>
                        <TouchableOpacity
                          onPress={() => handleDeleteProfileReview(item.id)}
                          style={{
                            width: '100%',
                            backgroundColor: '#fef2f2',
                            borderWidth: 1,
                            borderColor: '#fecaca',
                            paddingVertical: 9,
                            borderRadius: 999,
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 6,
                          }}
                          activeOpacity={0.8}
                        >
                          <Feather name="trash-2" size={14} color="#dc2626" />
                          <Text style={{ fontFamily: 'Inter_600SemiBold', color: '#dc2626', fontSize: 12 }}>Excluir</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })
              )}
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );
}
