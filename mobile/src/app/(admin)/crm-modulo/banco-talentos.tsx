import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  Linking,
  Alert,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as SecureStore from 'expo-secure-store';
import api, { getBaseUrl } from '../../../services/api';

type TalentStatus = 'novo' | 'em_analise' | 'contatado' | 'arquivado';

interface TalentEntry {
  id: number;
  nome: string;
  email: string;
  telefone?: string | null;
  area: string;
  perfilUrl: string;
  resumo?: string | null;
  source?: string;
  status: TalentStatus;
  adminNotes?: string | null;
  resumeFileName?: string | null;
  resumeSize?: number | null;
  hasResume?: boolean;
  createdAt?: string;
}

const STATUS_META: Record<TalentStatus, { label: string; bg: string; color: string; border: string }> = {
  novo: { label: 'Novo', bg: '#dbeafe', color: '#1d4ed8', border: '#2563eb' },
  em_analise: { label: 'Em análise', bg: '#fef3c7', color: '#b45309', border: '#d97706' },
  contatado: { label: 'Contatado', bg: '#dcfce7', color: '#15803d', border: '#16a34a' },
  arquivado: { label: 'Arquivado', bg: '#f1f5f9', color: '#475569', border: '#94a3b8' },
};

const FILTER_PILLS: Array<{ key: string; label: string }> = [
  { key: 'all', label: 'Todos' },
  { key: 'novo', label: 'Novos' },
  { key: 'em_analise', label: 'Em análise' },
  { key: 'contatado', label: 'Contatados' },
  { key: 'arquivado', label: 'Arquivados' },
];

function formatDate(iso?: string): string {
  if (!iso) return 'Data não informada';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Data não informada';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function buildWhatsappUrl(phone?: string | null): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 10) return '';
  const normalized = digits.startsWith('55') && digits.length >= 12 ? digits : `55${digits}`;
  return `https://wa.me/${normalized}`;
}

export default function AdminBancoTalentosScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const [entries, setEntries] = useState<TalentEntry[]>([]);
  const [summary, setSummary] = useState({ total: 0, novo: 0, em_analise: 0, contatado: 0, arquivado: 0 });
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [notesDraft, setNotesDraft] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingId, setSavingId] = useState<number | null>(null);

  const fetchEntries = useCallback(async (isManualRefresh = false, overrideStatus?: string, overrideSearch?: string) => {
    try {
      if (!isManualRefresh) setLoading(true);
      const params: Record<string, string> = {};
      const activeStatus = overrideStatus ?? statusFilter;
      const activeSearch = (overrideSearch ?? searchTerm).trim();
      if (activeStatus !== 'all') params.status = activeStatus;
      if (activeSearch) params.search = activeSearch;

      const res = await api.get('/api/admin/banco-talentos', { params });
      const list: TalentEntry[] = Array.isArray(res.data?.entries) ? res.data.entries : [];
      setEntries(list);
      if (res.data?.summary) {
        setSummary(res.data.summary);
      }
      const nextNotes: Record<number, string> = {};
      list.forEach((item) => {
        nextNotes[item.id] = item.adminNotes || '';
      });
      setNotesDraft(nextNotes);
    } catch (error: any) {
      Alert.alert('Erro', error?.response?.data?.error || 'Não foi possível carregar o Banco de Talentos.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [statusFilter, searchTerm]);

  useEffect(() => {
    fetchEntries();
  }, [statusFilter]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchEntries(true);
  }, [fetchEntries]);

  const handleUpdateStatus = async (id: number, newStatus: TalentStatus) => {
    try {
      setSavingId(id);
      await api.put(`/api/admin/banco-talentos/${id}`, { status: newStatus });
      await fetchEntries(true);
    } catch (error: any) {
      Alert.alert('Erro', error?.response?.data?.error || 'Não foi possível atualizar o status.');
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveNotes = async (id: number) => {
    try {
      setSavingId(id);
      await api.put(`/api/admin/banco-talentos/${id}`, { adminNotes: notesDraft[id] || '' });
      Alert.alert('Salvo', 'Nota interna atualizada com sucesso.');
      await fetchEntries(true);
    } catch (error: any) {
      Alert.alert('Erro', error?.response?.data?.error || 'Não foi possível salvar a nota.');
    } finally {
      setSavingId(null);
    }
  };

  const formatSize = (bytes?: number | null) => {
    const n = Number(bytes) || 0;
    if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`;
    if (n >= 1024) return `${Math.round(n / 1024)} KB`;
    return '';
  };

  const handleOpenResume = async (entry: TalentEntry) => {
    try {
      setSavingId(entry.id);
      const token = await SecureStore.getItemAsync('Yelo_token');
      const safeName = String(entry.resumeFileName || `curriculo-${entry.id}.pdf`).replace(/[^a-zA-Z0-9._-]/g, '_');
      const fileUri = `${FileSystem.cacheDirectory}${safeName}`;
      const downloadUrl = `${getBaseUrl()}/api/admin/banco-talentos/${entry.id}/curriculo`;

      const result = await FileSystem.downloadAsync(downloadUrl, fileUri, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (result.status !== 200) {
        throw new Error('Não foi possível baixar o currículo PDF.');
      }

      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(result.uri, {
          mimeType: 'application/pdf',
          UTI: 'com.adobe.pdf',
          dialogTitle: safeName,
        });
      } else {
        Alert.alert('Currículo salvo', `Arquivo baixado em: ${safeName}`);
      }
    } catch (error: any) {
      Alert.alert('Erro', error?.message || 'Não foi possível abrir o currículo em PDF.');
    } finally {
      setSavingId(null);
    }
  };

  const handleDelete = (entry: TalentEntry) => {
    Alert.alert(
      'Excluir cadastro',
      `Deseja remover "${entry.nome}" do Banco de Talentos?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: async () => {
            try {
              setSavingId(entry.id);
              await api.delete(`/api/admin/banco-talentos/${entry.id}`);
              await fetchEntries(true);
            } catch (error: any) {
              Alert.alert('Erro', error?.response?.data?.error || 'Não foi possível excluir o cadastro.');
            } finally {
              setSavingId(null);
            }
          },
        },
      ]
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#f8fafc' }}>
      <StatusBar style="light" />
      <LinearGradient
        colors={['#1B4332', '#0f2b20']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ paddingTop: insets.top + 12, paddingHorizontal: 18, paddingBottom: 20 }}
      >
        <TouchableOpacity
          activeOpacity={0.75}
          onPress={() => router.back()}
          style={{
            alignSelf: 'flex-start',
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: 'rgba(255,255,255,0.16)',
            paddingHorizontal: 12,
            paddingVertical: 6,
            borderRadius: 999,
            marginBottom: 12,
          }}
        >
          <Feather name="arrow-left" size={16} color="#FFFFFF" />
          <Text className="font-sans font-bold text-white text-[13px] ml-[6px]">Voltar ao CRM</Text>
        </TouchableOpacity>
        <Text className="font-title text-white text-[26px] font-bold mb-[4px]">Banco de Talentos</Text>
        <Text className="font-sans text-[13px]" style={{ color: 'rgba(255,255,255,0.82)' }}>
          Profissionais cadastrados para futuras oportunidades na Yelo.
        </Text>
      </LinearGradient>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#1B4332" />}
        showsVerticalScrollIndicator={false}
      >
        {/* KPIs */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
          {[
            { label: 'Total', value: summary.total, color: '#1B4332' },
            { label: 'Novos', value: summary.novo, color: '#2563eb' },
            { label: 'Em análise', value: summary.em_analise, color: '#d97706' },
            { label: 'Contatados', value: summary.contatado, color: '#16a34a' },
          ].map((kpi) => (
            <View
              key={kpi.label}
              style={{
                flexBasis: '48%',
                flexGrow: 1,
                backgroundColor: '#FFFFFF',
                borderRadius: 14,
                borderWidth: 1,
                borderColor: '#e2e8f0',
                paddingVertical: 12,
                paddingHorizontal: 14,
              }}
            >
              <Text className="font-sans font-bold text-[11px] uppercase text-[#64748b]">{kpi.label}</Text>
              <Text className="font-title text-[24px] font-bold mt-[2px]" style={{ color: kpi.color }}>
                {kpi.value}
              </Text>
            </View>
          ))}
        </View>

        {/* Busca */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: '#FFFFFF',
            borderRadius: 12,
            borderWidth: 1,
            borderColor: '#cbd5e1',
            paddingHorizontal: 12,
            marginBottom: 12,
          }}
        >
          <Feather name="search" size={16} color="#64748b" />
          <TextInput
            value={searchTerm}
            onChangeText={setSearchTerm}
            onSubmitEditing={() => fetchEntries(false, statusFilter, searchTerm)}
            placeholder="Buscar por nome, e-mail ou área..."
            placeholderTextColor="#94a3b8"
            returnKeyType="search"
            style={{ flex: 1, paddingVertical: 10, paddingHorizontal: 8, fontSize: 14, color: '#0f172a' }}
          />
          {searchTerm.length > 0 && (
            <TouchableOpacity
              onPress={() => {
                setSearchTerm('');
                fetchEntries(false, statusFilter, '');
              }}
            >
              <Feather name="x" size={16} color="#64748b" />
            </TouchableOpacity>
          )}
        </View>

        {/* Pills de status */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }} contentContainerStyle={{ gap: 8 }}>
          {FILTER_PILLS.map((pill) => {
            const active = statusFilter === pill.key;
            return (
              <TouchableOpacity
                key={pill.key}
                activeOpacity={0.8}
                onPress={() => setStatusFilter(pill.key)}
                style={{
                  backgroundColor: active ? '#1B4332' : '#FFFFFF',
                  borderWidth: 1,
                  borderColor: active ? '#1B4332' : '#e2e8f0',
                  borderRadius: 999,
                  paddingHorizontal: 14,
                  paddingVertical: 8,
                }}
              >
                <Text className="font-sans font-bold text-[12px]" style={{ color: active ? '#FFFFFF' : '#475569' }}>
                  {pill.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {loading ? (
          <View style={{ paddingVertical: 48, alignItems: 'center' }}>
            <ActivityIndicator size="large" color="#1B4332" />
            <Text className="font-sans text-[#64748b] text-[13px] mt-[10px]">Carregando cadastros...</Text>
          </View>
        ) : entries.length === 0 ? (
          <View className="bg-white border border-dashed border-[#cbd5e1] rounded-[16px] p-[28px] items-center">
            <Feather name="briefcase" size={28} color="#94a3b8" />
            <Text className="font-sans text-[#64748b] text-[14px] text-center mt-[10px]">
              Nenhum cadastro encontrado com os filtros atuais.
            </Text>
          </View>
        ) : (
          <View style={{ gap: 14 }}>
            {entries.map((entry) => {
              const meta = STATUS_META[entry.status] || STATUS_META.novo;
              const waUrl = buildWhatsappUrl(entry.telefone);
              const isBusy = savingId === entry.id;

              return (
                <View
                  key={entry.id}
                  style={{
                    backgroundColor: '#FFFFFF',
                    borderRadius: 16,
                    borderWidth: 1,
                    borderColor: '#e2e8f0',
                    borderLeftWidth: 4,
                    borderLeftColor: meta.border,
                    padding: 16,
                    gap: 10,
                  }}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <Text className="font-sans font-bold text-[#0f172a] text-[16px] mb-[6px]">
                        {entry.nome}
                      </Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                        <View style={{ backgroundColor: meta.bg, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 }}>
                          <Text className="font-sans font-bold text-[11px]" style={{ color: meta.color }}>
                            {meta.label}
                          </Text>
                        </View>
                        <View style={{ backgroundColor: '#e8f5ee', borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 }}>
                          <Text className="font-sans font-bold text-[11px] text-[#1B4332]">
                            {entry.area}
                          </Text>
                        </View>
                        <View style={{ backgroundColor: '#f1f5f9', borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 }}>
                          <Text className="font-sans font-bold text-[11px] text-[#475569]">
                            {entry.source === 'app' ? 'App' : 'Web'}
                          </Text>
                        </View>
                      </View>
                    </View>
                    <Text className="font-sans text-[11px] text-[#64748b]">{formatDate(entry.createdAt)}</Text>
                  </View>

                  {entry.resumo ? (
                    <View className="bg-[#f8fafc] border border-[#e2e8f0] rounded-[10px] p-[10px]">
                      <Text className="font-sans text-[13px] leading-[19px] text-[#334155]">
                        {entry.resumo}
                      </Text>
                    </View>
                  ) : null}

                  {/* Ações rápidas */}
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {entry.hasResume && (
                      <TouchableOpacity
                        activeOpacity={0.85}
                        disabled={isBusy}
                        onPress={() => handleOpenResume(entry)}
                        style={{ backgroundColor: '#fef3c7', borderColor: '#fcd34d', borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, flexDirection: 'row', alignItems: 'center', gap: 5 }}
                      >
                        <Feather name="file-text" size={13} color="#92400e" />
                        <Text className="font-sans font-bold text-[12px] text-[#92400e]">
                          {`Currículo PDF${formatSize(entry.resumeSize) ? ` (${formatSize(entry.resumeSize)})` : ''}`}
                        </Text>
                      </TouchableOpacity>
                    )}
                    {/^https?:\/\//i.test(entry.perfilUrl || '') && (
                      <TouchableOpacity
                        activeOpacity={0.85}
                        onPress={() => Linking.openURL(entry.perfilUrl).catch(() => {})}
                        style={{ backgroundColor: '#1B4332', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, flexDirection: 'row', alignItems: 'center', gap: 5 }}
                      >
                        <Feather name="external-link" size={13} color="#FFFFFF" />
                        <Text className="font-sans font-bold text-[12px] text-white">LinkedIn / Portfólio</Text>
                      </TouchableOpacity>
                    )}
                    {waUrl ? (
                      <TouchableOpacity
                        activeOpacity={0.85}
                        onPress={() => Linking.openURL(waUrl).catch(() => {})}
                        style={{ backgroundColor: '#ecfdf5', borderColor: '#86efac', borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, flexDirection: 'row', alignItems: 'center', gap: 5 }}
                      >
                        <Feather name="message-circle" size={13} color="#15803d" />
                        <Text className="font-sans font-bold text-[12px] text-[#15803d]">WhatsApp</Text>
                      </TouchableOpacity>
                    ) : null}
                    {entry.email ? (
                      <TouchableOpacity
                        activeOpacity={0.85}
                        onPress={() => Linking.openURL(`mailto:${entry.email}`).catch(() => {})}
                        style={{ backgroundColor: '#f8fafc', borderColor: '#cbd5e1', borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, flexDirection: 'row', alignItems: 'center', gap: 5 }}
                      >
                        <Feather name="mail" size={13} color="#334155" />
                        <Text className="font-sans font-bold text-[12px] text-[#334155]">E-mail</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>

                  {/* Seletor rápido de status */}
                  <View style={{ borderTopWidth: 1, borderTopColor: '#f1f5f9', paddingTop: 10 }}>
                    <Text className="font-sans font-bold text-[11px] uppercase text-[#64748b] mb-[6px]">Status</Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {(['novo', 'em_analise', 'contatado', 'arquivado'] as TalentStatus[]).map((st) => {
                        const selected = entry.status === st;
                        const stMeta = STATUS_META[st];
                        return (
                          <TouchableOpacity
                            key={st}
                            disabled={isBusy || selected}
                            onPress={() => handleUpdateStatus(entry.id, st)}
                            style={{
                              backgroundColor: selected ? stMeta.bg : '#f8fafc',
                              borderWidth: 1,
                              borderColor: selected ? stMeta.border : '#e2e8f0',
                              borderRadius: 999,
                              paddingHorizontal: 10,
                              paddingVertical: 5,
                            }}
                          >
                            <Text
                              className="font-sans font-bold text-[11px]"
                              style={{ color: selected ? stMeta.color : '#64748b' }}
                            >
                              {stMeta.label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>

                  {/* Notas internas */}
                  <View style={{ gap: 6 }}>
                    <Text className="font-sans font-bold text-[11px] uppercase text-[#64748b]">Notas internas</Text>
                    <TextInput
                      value={notesDraft[entry.id] ?? ''}
                      onChangeText={(txt) => setNotesDraft((prev) => ({ ...prev, [entry.id]: txt }))}
                      placeholder="Ex: Perfil interessante para futura vaga..."
                      placeholderTextColor="#94a3b8"
                      multiline
                      style={{
                        backgroundColor: '#f8fafc',
                        borderWidth: 1,
                        borderColor: '#cbd5e1',
                        borderRadius: 10,
                        paddingHorizontal: 10,
                        paddingVertical: 8,
                        fontSize: 13,
                        color: '#1e293b',
                        minHeight: 42,
                      }}
                    />
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                      <TouchableOpacity
                        disabled={isBusy}
                        activeOpacity={0.85}
                        onPress={() => handleSaveNotes(entry.id)}
                        style={{ flex: 1, backgroundColor: '#1B4332', borderRadius: 10, paddingVertical: 10, alignItems: 'center' }}
                      >
                        <Text className="font-sans font-bold text-[13px] text-white">
                          {isBusy ? 'Salvando...' : 'Salvar nota'}
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        disabled={isBusy}
                        activeOpacity={0.85}
                        onPress={() => handleDelete(entry)}
                        style={{ backgroundColor: '#fef2f2', borderColor: '#fecaca', borderWidth: 1, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10, alignItems: 'center' }}
                      >
                        <Text className="font-sans font-bold text-[13px] text-[#b91c1c]">Excluir</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
    </View>
  );
}
