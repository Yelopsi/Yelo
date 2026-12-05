import React, { useState, useEffect, useCallback } from 'react';
import { 
  View, 
  Text, 
  ScrollView, 
  TouchableOpacity, 
  ActivityIndicator, 
  RefreshControl, 
  TextInput, 
  Alert
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import api from '../../services/api';
import YeloToast from '../../components/YeloToast';
import NativeSelectMenu from '../../components/NativeSelectMenu';

export default function AdminHistoricoAlteracoesScreen() {
  const router = useRouter();

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  
  const [changes, setChanges] = useState<any[]>([]);
  const [psiEditions, setPsiEditions] = useState<any[]>([]);
  const [recentCommits, setRecentCommits] = useState<any[]>([]);
  
  const [activeTab, setActiveTab] = useState<'cataloged' | 'psi-preview' | 'git'>('cataloged');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [psiPreviewPage, setPsiPreviewPage] = useState(1);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastType, setToastType] = useState<'success' | 'error' | 'info'>('success');

  const fetchChangelog = async () => {
    try {
      const res = await api.get('/api/admin/system-changelog');
      if (res.data) {
        setChanges(res.data.changes || []);
        setPsiEditions(res.data.psiEditions || []);
        setRecentCommits(res.data.recentCommits || []);
      }
    } catch (err) {
      console.error('Erro ao carregar changelog:', err);
      setToastMessage('Falha ao sincronizar changelog.');
      setToastType('error');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    fetchChangelog();
  }, []);

  const onRefresh = useCallback(() => {
    setIsRefreshing(true);
    fetchChangelog();
  }, []);

  const handleSyncGit = async () => {
    try {
      setIsSyncing(true);
      const res = await api.post('/api/admin/system-changelog/sync');
      if (res.data?.success) {
        setToastMessage(`Git sincronizado! ${res.data.addedCount || 0} novas alterações.`);
        setToastType('success');
        fetchChangelog();
      } else {
        setToastMessage('Sincronização concluída sem novos commits.');
        setToastType('info');
      }
    } catch (err: any) {
      Alert.alert('Erro ao Sincronizar', err.response?.data?.error || 'Não foi possível sincronizar com o Git.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleTogglePsiVisibility = async (item: any, action: 'authorize' | 'cancel') => {
    try {
      const res = await api.post(`/api/admin/system-changelog/${item.id}/toggle-psi`, { action });
      setToastMessage(
        res.data?.message ||
        (action === 'authorize'
          ? 'Alteração autorizada para a segunda-feira!'
          : 'Envio cancelado para os psicólogos.')
      );
      setToastType('success');
      fetchChangelog();
    } catch (err: any) {
      Alert.alert('Erro', 'Não foi possível atualizar a publicação desta alteração.');
    }
  };

  // Filtros
  const categories = [
    'all',
    'auto-psi',
    'authorized-psi',
    'pending-psi',
    ...Array.from(new Set(changes.map(c => c.category).filter(Boolean)))
  ];

  const getCategoryOptionLabel = (cat: string) => {
    if (cat === 'all') return 'Todas as Categorias';
    if (cat === 'auto-psi') return '🤖 Vão Auto (Segunda)';
    if (cat === 'authorized-psi') return '✅ Autorizadas (Segunda)';
    if (cat === 'pending-psi') return '⛔ Não vão auto';
    return cat;
  };

  const filteredChanges = changes.filter(item => {
    const matchesSearch = !searchQuery ||
      item.title?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.psiTitle?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.summary?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.category?.toLowerCase().includes(searchQuery.toLowerCase());

    const isPub = item.publishedToPsi === true || item.publishedToPsi === 'true';
    const isAuto = !isPub && Boolean(item.willAutoPublishMonday);

    let matchesCategory = true;
    if (categoryFilter === 'auto-psi') matchesCategory = isAuto;
    else if (categoryFilter === 'authorized-psi') matchesCategory = isPub;
    else if (categoryFilter === 'pending-psi') matchesCategory = !isPub && !isAuto;
    else if (categoryFilter !== 'all') matchesCategory = item.category === categoryFilter;

    return matchesSearch && matchesCategory;
  });

  const filteredCommits = recentCommits.filter(c => {
    return !searchQuery || 
      c.message?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.author?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.hash?.toLowerCase().includes(searchQuery.toLowerCase());
  });

  if (isLoading) {
    return (
      <View className="flex-1 bg-[#f8fafc] items-center justify-center p-6">
        <ActivityIndicator size="large" color="#1B4332" />
        <Text className="font-sans text-[#64748b] mt-3">Carregando histórico de alterações...</Text>
      </View>
    );
  }

  const visibleCount = changes.filter(c => c.publishedToPsi === true || c.publishedToPsi === 'true').length;
  const autoCount = changes.filter(c => !(c.publishedToPsi === true || c.publishedToPsi === 'true') && Boolean(c.willAutoPublishMonday)).length;

  return (
    <View className="flex-1 bg-[#f8fafc]">
      <ScrollView
        className="flex-1"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 18, paddingBottom: 130 }}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} tintColor="#1B4332" />}
      >
        {/* HEADER */}
        <View className="bg-[#1B4332] rounded-[24px] p-5 mb-5 shadow-sm relative overflow-hidden">
          <View className="flex-row items-center justify-between mb-2">
            <View className="flex-1 mr-3">
              <View className="bg-[#FFEE8C]/20 border border-[#FFEE8C]/30 px-3 py-0.5 rounded-full self-start mb-2">
                <Text className="font-sans font-bold text-[#FFEE8C] text-[10.5px] uppercase">
                  🚀 Product & Tech Changelog
                </Text>
              </View>
              <Text className="font-title text-white text-[22px] leading-tight">
                Histórico do Sistema
              </Text>
              <Text className="font-sans text-white/80 text-[12px] mt-1 leading-snug">
                Registro contínuo e automático de modificações técnicas e regras de negócio.
              </Text>
            </View>

            <TouchableOpacity
              onPress={handleSyncGit}
              disabled={isSyncing}
              className="bg-white/15 border border-white/30 px-3.5 py-2.5 rounded-full flex-row items-center gap-1.5 self-start"
              activeOpacity={0.8}
            >
              {isSyncing ? (
                <ActivityIndicator color="white" size="small" />
              ) : (
                <>
                  <Feather name="refresh-cw" size={14} color="white" />
                  <Text className="font-sans font-bold text-white text-[11.5px]">Sync Git</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>

        {/* KPIS */}
        <View className="flex-row gap-2.5 mb-4">
          <View className="flex-1 bg-white p-3.5 rounded-[18px] border border-[#e2e8f0] shadow-xs">
            <Text className="font-sans text-[11px] text-[#64748b] font-semibold uppercase">Total</Text>
            <Text className="font-title text-[#1B4332] text-[20px] mt-0.5">{changes.length}</Text>
          </View>

          <View className="flex-1 bg-white p-3.5 rounded-[18px] border border-[#bbf7d0] shadow-xs">
            <Text className="font-sans text-[11px] text-[#16a34a] font-semibold uppercase">Seg (Autoriz.)</Text>
            <Text className="font-title text-[#16a34a] text-[20px] mt-0.5">{visibleCount} (+{autoCount} auto)</Text>
          </View>

          <View className="flex-1 bg-white p-3.5 rounded-[18px] border border-[#bfdbfe] shadow-xs">
            <Text className="font-sans text-[11px] text-[#2563eb] font-semibold uppercase">Commits Git</Text>
            <Text className="font-title text-[#2563eb] text-[20px] mt-0.5">{recentCommits.length}</Text>
          </View>
        </View>

        {/* ABAS */}
        <View className="flex-row bg-[#e2e8f0]/60 p-1 rounded-full mb-4 gap-1">
          <TouchableOpacity
            onPress={() => setActiveTab('cataloged')}
            className={`flex-1 py-2.5 rounded-full items-center justify-center ${
              activeTab === 'cataloged' ? 'bg-[#1B4332] shadow-sm' : 'bg-transparent'
            }`}
          >
            <Text className={`font-sans font-bold text-[11.5px] ${
              activeTab === 'cataloged' ? 'text-white' : 'text-[#475569]'
            }`} numberOfLines={1}>
              📦 Lista ({filteredChanges.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setActiveTab('psi-preview')}
            className={`flex-1 py-2.5 rounded-full items-center justify-center ${
              activeTab === 'psi-preview' ? 'bg-[#1B4332] shadow-sm' : 'bg-transparent'
            }`}
          >
            <Text className={`font-sans font-bold text-[11.5px] ${
              activeTab === 'psi-preview' ? 'text-white' : 'text-[#475569]'
            }`} numberOfLines={1}>
              👁️ Visão Psi
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setActiveTab('git')}
            className={`flex-1 py-2.5 rounded-full items-center justify-center ${
              activeTab === 'git' ? 'bg-[#1B4332] shadow-sm' : 'bg-transparent'
            }`}
          >
            <Text className={`font-sans font-bold text-[11.5px] ${
              activeTab === 'git' ? 'text-white' : 'text-[#475569]'
            }`} numberOfLines={1}>
              🐙 Git ({recentCommits.length})
            </Text>
          </TouchableOpacity>
        </View>

        {/* SEARCH BAR */}
        <View className="bg-white border border-[#e2e8f0] rounded-full px-4 py-2.5 flex-row items-center gap-2 mb-3 shadow-xs">
          <Feather name="search" size={17} color="#94a3b8" />
          <TextInput
            value={searchQuery}
            onChangeText={(txt) => {
              setSearchQuery(txt);
              setPsiPreviewPage(1);
            }}
            placeholder={
              activeTab === 'cataloged'
                ? 'Buscar por título, resumo ou escopo...'
                : activeTab === 'psi-preview'
                  ? 'Buscar na visão do psicólogo...'
                  : 'Buscar nos commits do repositório...'
            }
            placeholderTextColor="#94a3b8"
            autoCorrect={true}
            spellCheck={true}
            autoCapitalize="sentences"
            className="flex-1 font-sans text-[13.5px] text-[#1e293b]"
          />
          {searchQuery ? (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Feather name="x-circle" size={16} color="#94a3b8" />
            </TouchableOpacity>
          ) : null}
        </View>

        {/* CATEGORY DROPDOWN (NATIVO - SEM SCROLL HORIZONTAL) */}
        {activeTab === 'cataloged' && categories.length > 2 && (
          <View className="mb-4">
            <NativeSelectMenu
              title="Filtrar por Categoria"
              options={categories.map(cat => ({
                label: getCategoryOptionLabel(cat),
                value: cat,
              }))}
              selectedValue={categoryFilter}
              onSelect={(val) => setCategoryFilter(val)}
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
                  paddingVertical: 10,
                  shadowColor: '#000',
                  shadowOffset: { width: 0, height: 1 },
                  shadowOpacity: 0.03,
                  shadowRadius: 3,
                  elevation: 1,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                  <Feather name="tag" size={15} color="#1B4332" />
                  <Text style={{ fontFamily: 'Inter_500Medium', color: '#64748b', fontSize: 12 }}>
                    Categoria:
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
                    {getCategoryOptionLabel(categoryFilter)}
                  </Text>
                </View>
                <Feather name="chevron-down" size={16} color="#1B4332" />
              </View>
            </NativeSelectMenu>
          </View>
        )}

        {/* CONTEÚDO DA ABA 1: ALTERAÇÕES CATALOGADAS */}
        {activeTab === 'cataloged' && (
          <View className="gap-3">
            {filteredChanges.length === 0 ? (
              <View className="bg-white rounded-[20px] p-8 items-center justify-center border border-[#e2e8f0]">
                <Feather name="file-text" size={36} color="#cbd5e1" />
                <Text className="font-title text-[#475569] text-[16px] mt-2">Nenhuma alteração encontrada</Text>
              </View>
            ) : (
              filteredChanges.map((item: any) => {
                const isPublished = item.publishedToPsi === true || item.publishedToPsi === 'true';
                const isAutoMonday = !isPublished && Boolean(item.willAutoPublishMonday);
                const isCancelled = !isPublished && item.autoPublishReason === 'cancelled';
                const dateDisplay = item.date ? new Date(item.date).toLocaleDateString('pt-BR') : 'Data não informada';

                const rawMon = item.scheduledMondayDate || item.scheduledMonday || item.scheduledFriday;
                let mondayShort = 'Segunda';
                if (rawMon) {
                  const dMon = new Date(rawMon);
                  if (!isNaN(dMon.getTime())) {
                    mondayShort = `Seg ${dMon.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}`;
                  }
                }

                const canCancel = isPublished || isAutoMonday;

                return (
                  <View 
                    key={item.id} 
                    className={`bg-white rounded-[20px] border p-4 shadow-xs ${
                      isAutoMonday ? 'border-[#bae6fd]' : 'border-[#e2e8f0]'
                    }`}
                    style={isAutoMonday ? { borderLeftWidth: 4, borderLeftColor: '#0284c7' } : undefined}
                  >
                    {/* Header do Card */}
                    <View className="flex-row items-center justify-between gap-2 mb-2">
                      <View className="flex-row items-center gap-1.5 flex-wrap flex-1">
                        <View className="bg-[#f1f5f9] px-2.5 py-0.5 rounded-full">
                          <Text className="font-sans font-bold text-[#475569] text-[10px]">
                            {dateDisplay}
                          </Text>
                        </View>
                        {item.category ? (
                          <View 
                            className="px-2.5 py-0.5 rounded-full"
                            style={{ backgroundColor: `${item.badgeColor || '#10b981'}15` }}
                          >
                            <Text 
                              className="font-sans font-bold text-[10px]"
                              style={{ color: item.badgeColor || '#10b981' }}
                            >
                              {item.category}
                            </Text>
                          </View>
                        ) : null}

                        {isPublished ? (
                          <View className="bg-[#ecfdf5] border border-[#a7f3d0] px-2 py-0.5 rounded-full">
                            <Text className="font-sans font-bold text-[#047857] text-[10px]">
                              ✅ Autorizada ({mondayShort})
                            </Text>
                          </View>
                        ) : isAutoMonday ? (
                          <View className="bg-[#e0f2fe] border border-[#bae6fd] px-2 py-0.5 rounded-full">
                            <Text className="font-sans font-bold text-[#0369a1] text-[10px]">
                              🤖 Vai Auto ({mondayShort})
                            </Text>
                          </View>
                        ) : isCancelled ? (
                          <View className="bg-[#f1f5f9] border border-[#cbd5e1] px-2 py-0.5 rounded-full">
                            <Text className="font-sans font-bold text-[#475569] text-[10px]">
                              ⏸️ Envio Cancelado
                            </Text>
                          </View>
                        ) : (
                          <View className="bg-[#fffbeb] border border-[#fde68a] px-2 py-0.5 rounded-full">
                            <Text className="font-sans font-bold text-[#b45309] text-[10px]">
                              ⛔ Não vai auto
                            </Text>
                          </View>
                        )}
                      </View>

                      {/* Botão Cancelar (se vai auto/já autorizada) ou Autorizar (se não vai) */}
                      <TouchableOpacity
                        onPress={() => handleTogglePsiVisibility(item, canCancel ? 'cancel' : 'authorize')}
                        className={`flex-row items-center gap-1 px-2.5 py-1 rounded-full border ${
                          canCancel
                            ? 'bg-[#fff1f2] border-[#fecaca]'
                            : 'bg-[#f0fdf4] border-[#bbf7d0]'
                        }`}
                        activeOpacity={0.7}
                      >
                        <Feather
                          name={canCancel ? 'x-circle' : 'send'}
                          size={11}
                          color={canCancel ? '#b91c1c' : '#15803d'}
                        />
                        <Text className={`font-sans font-bold text-[10px] ${
                          canCancel ? 'text-[#b91c1c]' : 'text-[#15803d]'
                        }`}>
                          {canCancel ? 'Cancelar Envio' : 'Autorizar (Seg)'}
                        </Text>
                      </TouchableOpacity>
                    </View>

                    {/* Título & Resumo */}
                    <Text className="font-title text-[#1B4332] text-[16px] mb-1 leading-snug">
                      {item.title}
                    </Text>

                    {item.summary ? (
                      <Text className="font-sans text-[#475569] text-[13px] leading-relaxed mb-2.5">
                        {item.summary}
                      </Text>
                    ) : null}

                    {/* Impacto */}
                    {item.impact ? (
                      <View className="bg-[#f0fdf4] border border-[#bbf7d0] p-2.5 rounded-xl mb-2 flex-row items-start gap-2">
                        <Text className="text-[12px]">💡</Text>
                        <Text className="font-sans text-[#166534] text-[12px] leading-snug flex-1">
                          <Text className="font-bold">Impacto:</Text> {item.impact}
                        </Text>
                      </View>
                    ) : null}

                    {/* Arquivos afetados */}
                    {item.files && item.files.length > 0 ? (
                      <View className="flex-row items-center gap-1.5 mt-1">
                        <Feather name="file" size={11} color="#94a3b8" />
                        <Text className="font-sans text-[#94a3b8] text-[11px]">
                          {item.files.length} {item.files.length === 1 ? 'arquivo alterado' : 'arquivos alterados'}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                );
              })
            )}
          </View>
        )}

        {/* CONTEÚDO DA ABA 2: PRÉVIA NO PAINEL DO PSICÓLOGO (ESPELHO DE novidades.tsx) */}
        {activeTab === 'psi-preview' && (() => {
          const filteredEditions = psiEditions
            .map((ed: any) => {
              const q = searchQuery.trim().toLowerCase();
              const matching = (ed.items || []).filter((it: any) => {
                if (!q) return true;
                return `${it.title || ''} ${it.summary || ''} ${it.category || ''} ${it.impactBadge || ''}`
                  .toLowerCase()
                  .includes(q);
              });
              return { ...ed, filteredItems: matching };
            })
            .filter((ed: any) => ed.filteredItems.length > 0);

          const totalEdPages = filteredEditions.length;
          const safeEdPage = totalEdPages > 0 ? Math.min(Math.max(1, psiPreviewPage), totalEdPages) : 1;
          const currentEd = totalEdPages > 0 ? filteredEditions[safeEdPage - 1] : null;

          const getPreviewTheme = (cat?: string) => {
            const c = (cat || '').toLowerCase();
            if (c.includes('fórum') || c.includes('forum') || c.includes('comunidade')) {
              return { bg: '#f0fdf4', color: '#166534', border: '#bbf7d0' };
            }
            if (c.includes('consultório') || c.includes('consultorio') || c.includes('gestão') || c.includes('gestao')) {
              return { bg: '#f5f3ff', color: '#6d28d9', border: '#ddd6fe' };
            }
            if (c.includes('perfil') || c.includes('paciente')) {
              return { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' };
            }
            return { bg: '#f0fdf4', color: '#166534', border: '#bbf7d0' };
          };

          return (
            <View className="gap-4">
              <LinearGradient
                colors={['#1B4332', '#2D6A4F']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={{ borderRadius: 20, padding: 18 }}
              >
                <View className="flex-row items-center gap-2 flex-wrap mb-2">
                  <View className="bg-[#FFEE8C]/20 border border-[#FFEE8C]/40 px-2.5 py-0.5 rounded-full">
                    <Text className="font-sans font-bold text-[#FFEE8C] text-[10px] uppercase">
                      👁️ Visão do Psicólogo
                    </Text>
                  </View>
                  <View className="bg-white/15 border border-white/25 px-2.5 py-0.5 rounded-full">
                    <Text className="font-sans font-bold text-white text-[10px]">
                      📅 Toda Segunda-feira
                    </Text>
                  </View>
                </View>
                <Text className="font-title text-white text-[20px]">Melhorias da Plataforma 🚀</Text>
                <Text className="font-sans text-white/85 text-[12px] mt-1 leading-snug">
                  Prévia exata de como aparece para os psicólogos. Itens 🤖 Automático sobem às 07h30 da segunda.
                </Text>
              </LinearGradient>

              {!currentEd ? (
                <View className="bg-white rounded-[20px] p-8 items-center justify-center border border-[#e2e8f0]">
                  <Feather name="eye-off" size={34} color="#cbd5e1" />
                  <Text className="font-title text-[#475569] text-[15px] mt-2">
                    Nenhuma edição na prévia
                  </Text>
                </View>
              ) : (
                <View className="bg-white rounded-[20px] border border-[#e2e8f0] p-4 shadow-xs">
                  <View className="flex-row items-center justify-between flex-wrap gap-2 pb-3 mb-3 border-b border-[#f1f5f9]">
                    <View className="flex-row items-center gap-1.5 flex-wrap">
                      <View className="bg-[#f0fdf4] border border-[#bbf7d0] px-2.5 py-1 rounded-full">
                        <Text className="font-sans font-bold text-[#166534] text-[10.5px]">
                          📅 Segunda-feira
                        </Text>
                      </View>
                      <View className="bg-[#f8fafc] border border-[#e2e8f0] px-2.5 py-1 rounded-full">
                        <Text className="font-sans font-bold text-[#475569] text-[10.5px]">
                          ✨ {currentEd.filteredItems.length} melhorias
                        </Text>
                      </View>
                      <View className={`px-2.5 py-1 rounded-full border ${
                        currentEd.isUpcoming ? 'bg-[#e0f2fe] border-[#bae6fd]' : 'bg-[#ecfdf5] border-[#a7f3d0]'
                      }`}>
                        <Text className={`font-sans font-bold text-[10px] ${
                          currentEd.isUpcoming ? 'text-[#0369a1]' : 'text-[#047857]'
                        }`}>
                          {currentEd.isUpcoming ? '🗓️ Próxima Seg' : '👁️ Já Visível'}
                        </Text>
                      </View>
                    </View>
                    <Text className="font-sans font-semibold text-[#64748b] text-[11px]">
                      {currentEd.formattedDate}
                    </Text>
                  </View>

                  <Text className="font-title text-[#0f172a] text-[18px] mb-1">
                    Compilado de Ajustes da Semana 🚀
                  </Text>
                  <Text className="font-sans text-[#64748b] text-[12.5px] leading-snug mb-3.5">
                    Confira os aprimoramentos e novos recursos liberados nesta segunda-feira para apoiar o seu consultório e sua rotina na Yelo:
                  </Text>

                  <View className="gap-2.5">
                    {currentEd.filteredItems.map((it: any) => {
                      const theme = getPreviewTheme(it.category);
                      const isAuto = it.sourceType === 'auto';
                      return (
                        <View
                          key={it.id}
                          className="bg-[#f8fafc] border border-[#e2e8f0] rounded-[14px] p-3.5"
                          style={isAuto ? { borderLeftWidth: 3.5, borderLeftColor: '#0284c7' } : undefined}
                        >
                          <View className="flex-row items-center justify-between flex-wrap gap-1.5 mb-2">
                            <View className="flex-row items-center gap-1.5 flex-wrap flex-1">
                              <View
                                style={{ backgroundColor: theme.bg, borderColor: theme.border, borderWidth: 1 }}
                                className="px-2.5 py-0.5 rounded-full"
                              >
                                <Text style={{ color: theme.color }} className="font-sans font-bold text-[10px]">
                                  {it.category || 'Novidades'}
                                </Text>
                              </View>
                              {it.impactBadge ? (
                                <View className="bg-[#fffbeb] border border-[#fde68a] px-2.5 py-0.5 rounded-full">
                                  <Text className="font-sans font-bold text-[#b45309] text-[10px]">
                                    {it.impactBadge}
                                  </Text>
                                </View>
                              ) : null}
                              <View className={`px-2 py-0.5 rounded-full border ${
                                isAuto ? 'bg-[#e0f2fe] border-[#bae6fd]' : 'bg-[#dcfce7] border-[#86efac]'
                              }`}>
                                <Text className={`font-sans font-bold text-[9.5px] ${
                                  isAuto ? 'text-[#0369a1]' : 'text-[#166534]'
                                }`}>
                                  {isAuto ? '🤖 Auto' : '✅ Autorizada'}
                                </Text>
                              </View>
                            </View>

                            <TouchableOpacity
                              onPress={() => handleTogglePsiVisibility(it, 'cancel')}
                              className="bg-[#fff1f2] border border-[#fecaca] px-2.5 py-0.5 rounded-full"
                            >
                              <Text className="font-sans font-bold text-[#b91c1c] text-[10px]">Cancelar</Text>
                            </TouchableOpacity>
                          </View>

                          <Text className="font-sans font-bold text-[#1e293b] text-[14px] mb-1">
                            {it.title}
                          </Text>
                          <Text className="font-sans text-[#475569] text-[12.5px] leading-relaxed">
                            {it.summary}
                          </Text>
                        </View>
                      );
                    })}
                  </View>

                  {totalEdPages > 1 && (
                    <View className="flex-row items-center justify-between pt-4 mt-4 border-t border-[#f1f5f9]">
                      <TouchableOpacity
                        disabled={safeEdPage <= 1}
                        onPress={() => setPsiPreviewPage(p => Math.max(1, p - 1))}
                        className={`px-3 py-1.5 rounded-full border ${
                          safeEdPage <= 1 ? 'border-[#e2e8f0] opacity-40' : 'border-[#1B4332] bg-[#f8fafc]'
                        }`}
                      >
                        <Text className="font-sans font-bold text-[#1B4332] text-[11px]">← Mais recente</Text>
                      </TouchableOpacity>

                      <Text className="font-sans font-semibold text-[#64748b] text-[11px]">
                        Edição {safeEdPage} de {totalEdPages}
                      </Text>

                      <TouchableOpacity
                        disabled={safeEdPage >= totalEdPages}
                        onPress={() => setPsiPreviewPage(p => Math.min(totalEdPages, p + 1))}
                        className={`px-3 py-1.5 rounded-full border ${
                          safeEdPage >= totalEdPages ? 'border-[#e2e8f0] opacity-40' : 'border-[#1B4332] bg-[#f8fafc]'
                        }`}
                      >
                        <Text className="font-sans font-bold text-[#1B4332] text-[11px]">Mais antiga →</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              )}
            </View>
          );
        })()}

        {/* CONTEÚDO DA ABA 3: COMMITS DO GIT */}
        {activeTab === 'git' && (
          <View className="gap-2.5">
            {filteredCommits.length === 0 ? (
              <View className="bg-white rounded-[20px] p-8 items-center justify-center border border-[#e2e8f0]">
                <Feather name="git-commit" size={36} color="#cbd5e1" />
                <Text className="font-title text-[#475569] text-[16px] mt-2">Nenhum commit recente</Text>
              </View>
            ) : (
              filteredCommits.map((c: any, idx: number) => {
                const dateDisplay = c.date ? new Date(c.date).toLocaleDateString('pt-BR') : '';

                return (
                  <View 
                    key={c.hash || idx}
                    className="bg-white rounded-[16px] border border-[#e2e8f0] p-3.5 shadow-xs"
                  >
                    <View className="flex-row items-center justify-between mb-1.5">
                      <View className="bg-[#f1f5f9] px-2.5 py-0.5 rounded-md self-start border border-[#cbd5e1]">
                        <Text className="font-mono text-[#0f172a] font-bold text-[11px]">
                          {c.hash}
                        </Text>
                      </View>

                      <Text className="font-sans text-[11px] text-[#94a3b8]">
                        {dateDisplay} • {c.author}
                      </Text>
                    </View>

                    <Text className="font-sans font-semibold text-[#1e293b] text-[13px] leading-snug">
                      {c.message}
                    </Text>
                  </View>
                );
              })
            )}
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

