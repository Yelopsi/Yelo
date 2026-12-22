import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Platform,
  StyleSheet,
  ScrollView,
  Animated,
} from 'react-native';
import YeloScrollView from '../../components/YeloScrollView';
import { Feather } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import api from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import {
  refreshUnreadAnnouncementsCount,
  setUnreadAnnouncementsCount,
} from '../../utils/announcementsBadge';
import { requestOpenWhatsappFeedbackModal } from '../../utils/whatsappFeedbackEvents';

const BOTTOM_NAV_CLEARANCE = Platform.OS === 'ios' ? 102 : 96;
const AVISOS_UPDATE_PILL_EXPIRES_MS = new Date('2026-12-15T23:59:59-03:00').getTime();
const AVISOS_UPDATE_PILL_DISMISS_KEY = 'yelo_avisos_cleanup_pill_dismissed_2026_12';

type AvisoCategory = 'financeiro' | 'interacao' | 'novidade' | 'comunicado';

interface Announcement {
  id: number;
  title: string;
  content: string;
  author?: string;
  createdAt: string;
  read?: boolean;
  psychologistId?: number | null;
  category?: AvisoCategory;
  priority?: number;
}

interface ParsedAvisoTarget {
  type: 'forum' | 'novidades' | 'meu_perfil' | 'pacientes' | 'assinatura' | 'historico_contatos' | 'none';
  forumPostId?: number;
  commentId?: number;
  linkLabel?: string;
  isButton?: boolean;
}

export default function AvisosScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { showToast } = useToast();

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [avisos, setAvisos] = useState<Announcement[]>([]);
  const [filter, setFilter] = useState<'all' | 'unread' | 'personal' | 'comunicados'>('all');
  const [visibleCount, setVisibleCount] = useState(10);
  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>({});
  const [markingAll, setMarkingAll] = useState(false);
  const [showUpdatePill, setShowUpdatePill] = useState(false);
  const floatAnim = useRef(new Animated.Value(0)).current;

  // Mapas de posts do fórum para substituir o texto genérico pelo início real do post publicado
  const [forumPostsById, setForumPostsById] = useState<Record<number, any>>({});
  const [forumPostsByTitle, setForumPostsByTitle] = useState<Record<string, any>>({});

  const cleanHtmlToText = (html?: string) => {
    if (!html) return '';
    return html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n')
      .replace(/<[^>]*>?/gm, '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&quot;/gi, '"')
      .replace(/&amp;/gi, '&')
      .replace(/&#39;/gi, "'")
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  };

  const makeExcerpt = (raw?: string, maxLen = 180) => {
    const clean = cleanHtmlToText(raw).replace(/\s+/g, ' ').trim();
    if (!clean) return '';
    return clean.length > maxLen ? `${clean.substring(0, maxLen).trim()}...` : clean;
  };

  const fetchAnnouncements = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) setIsRefreshing(true);
      else setIsLoading(true);

      const [avisosRes, forumRes] = await Promise.all([
        api.get(`/api/psychologists/me/announcements?t=${Date.now()}`).catch(() => ({ data: [] })),
        api.get('/api/forum/posts?limit=100&page=1').catch(() => ({ data: [] })),
      ]);

      const rawAvisos: Announcement[] = Array.isArray(avisosRes.data) ? avisosRes.data : [];
      const rawForum: any[] = Array.isArray(forumRes.data)
        ? forumRes.data
        : Array.isArray(forumRes.data?.posts)
          ? forumRes.data.posts
          : [];

      const fById: Record<number, any> = {};
      const fByTitle: Record<string, any> = {};
      rawForum.forEach((p) => {
        if (p?.id) fById[Number(p.id)] = p;
        const t = String(p?.title || p?.titulo || '').trim().toLowerCase();
        if (t) fByTitle[t] = p;
      });

      // Busca complementar caso algum aviso referencie um postId do fórum que não veio na página 1
      const missingForumIds = new Set<number>();
      rawAvisos.forEach((a) => {
        const m =
          (a.content || '').match(/data-post-id="(\d+)"/) ||
          (a.content || '').match(/postId=(\d+)/);
        if (m && m[1]) {
          const pid = Number(m[1]);
          if (pid && !fById[pid]) missingForumIds.add(pid);
        }
      });

      if (missingForumIds.size > 0) {
        const extraPosts = await Promise.all(
          Array.from(missingForumIds)
            .slice(0, 15)
            .map((pid) =>
              api
                .get(`/api/forum/posts/${pid}`)
                .then((r) => r.data)
                .catch(() => null)
            )
        );
        extraPosts.forEach((p) => {
          if (p?.id) {
            fById[Number(p.id)] = p;
            const t = String(p.title || p.titulo || '').trim().toLowerCase();
            if (t) fByTitle[t] = p;
          }
        });
      }

      setForumPostsById(fById);
      setForumPostsByTitle(fByTitle);
      setAvisos(rawAvisos);
      setUnreadAnnouncementsCount(rawAvisos.filter((a) => !a.read).length);
    } catch (e) {
      console.warn('Erro ao carregar avisos:', e);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchAnnouncements(false);
    }, [fetchAnnouncements])
  );

  useEffect(() => {
    let mounted = true;
    let loopAnim: Animated.CompositeAnimation | null = null;

    const checkUpdatePill = async () => {
      if (Date.now() > AVISOS_UPDATE_PILL_EXPIRES_MS) return;
      let dismissed = false;
      try {
        if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
          dismissed = localStorage.getItem(AVISOS_UPDATE_PILL_DISMISS_KEY) === '1';
        } else {
          dismissed = (await SecureStore.getItemAsync(AVISOS_UPDATE_PILL_DISMISS_KEY)) === '1';
        }
      } catch {}

      if (!mounted || dismissed) return;
      setShowUpdatePill(true);

      loopAnim = Animated.loop(
        Animated.sequence([
          Animated.timing(floatAnim, {
            toValue: -4,
            duration: 1500,
            useNativeDriver: true,
          }),
          Animated.timing(floatAnim, {
            toValue: 0,
            duration: 1500,
            useNativeDriver: true,
          }),
        ])
      );
      loopAnim.start();
    };

    checkUpdatePill();
    return () => {
      mounted = false;
      if (loopAnim) loopAnim.stop();
    };
  }, [floatAnim]);

  const handleDismissUpdatePill = async () => {
    setShowUpdatePill(false);
    try {
      if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
        localStorage.setItem(AVISOS_UPDATE_PILL_DISMISS_KEY, '1');
      } else {
        await SecureStore.setItemAsync(AVISOS_UPDATE_PILL_DISMISS_KEY, '1');
      }
    } catch {}
  };

  const handleMarkAsRead = async (avisoId: number) => {
    try {
      setAvisos((prev) => {
        const next = prev.map((a) => (a.id === avisoId ? { ...a, read: true } : a));
        setUnreadAnnouncementsCount(next.filter((a) => !a.read).length);
        return next;
      });
      await api.post(`/api/psychologists/me/announcements/${avisoId}/read`);
      refreshUnreadAnnouncementsCount();
    } catch (e) {
      console.warn('Erro ao marcar aviso como lido:', e);
    }
  };

  const handleMarkAllAsRead = async () => {
    const unreadList = avisos.filter((a) => !a.read);
    if (unreadList.length === 0 || markingAll) return;

    const unreadIds = new Set(unreadList.map((a) => a.id));
    try {
      setMarkingAll(true);
      setAvisos((prev) => prev.map((a) => ({ ...a, read: true })));
      setUnreadAnnouncementsCount(0);

      await api.post('/api/psychologists/me/announcements/read-all', {
        avisoIds: Array.from(unreadIds),
      });
      showToast('Todos os avisos foram marcados como lidos.', 'success');
      refreshUnreadAnnouncementsCount();
    } catch (e) {
      setAvisos((prev) => {
        const reverted = prev.map((a) => (unreadIds.has(a.id) ? { ...a, read: false } : a));
        setUnreadAnnouncementsCount(reverted.filter((a) => !a.read).length);
        return reverted;
      });
      showToast('Não foi possível marcar os avisos como lidos.', 'error');
      console.warn('Erro ao marcar todos como lidos:', e);
    } finally {
      setMarkingAll(false);
    }
  };

  // Classifica categoria visual e ícone exatamente como em psi_avisos.html
  const resolveAvisoCategory = (aviso: Announcement) => {
    const lowerTitle = (aviso.title || '').toLowerCase();
    const lowerAuthor = (aviso.author || '').toLowerCase();
    let category: AvisoCategory | undefined = aviso.category;

    if (!category) {
      if (
        lowerAuthor.includes('financeiro') ||
        lowerTitle.includes('assinatura') ||
        lowerTitle.includes('vence') ||
        lowerTitle.includes('fatura') ||
        lowerTitle.includes('pagamento') ||
        lowerTitle.includes('instabilidade') ||
        lowerTitle.includes('manutenção') ||
        lowerTitle.includes('importante') ||
        lowerTitle.includes('urgente')
      ) {
        category = 'financeiro';
      } else if (
        aviso.psychologistId ||
        lowerAuthor.includes('moderadora') ||
        lowerAuthor.includes('comunidade') ||
        lowerTitle.includes('resposta') ||
        lowerTitle.includes('comentário') ||
        lowerTitle.includes('discussão') ||
        lowerTitle.includes('tópico')
      ) {
        category = 'interacao';
      } else if (
        lowerTitle.includes('novidade') ||
        lowerTitle.includes('lançamento') ||
        lowerTitle.includes('compilado') ||
        lowerTitle.includes('ajustes') ||
        lowerTitle.includes('melhorias')
      ) {
        category = 'novidade';
      } else {
        category = 'comunicado';
      }
    }

    const isBilling =
      lowerAuthor.includes('financeiro') ||
      lowerTitle.includes('assinatura') ||
      lowerTitle.includes('vence') ||
      lowerTitle.includes('fatura') ||
      lowerTitle.includes('pagamento');

    if (category === 'financeiro') {
      return {
        category,
        emoji: '⚠️',
        bg: '#FFFBEB',
        badgeBg: '#FEF3C7',
        badgeBorder: '#FDE68A',
        badgeTextColor: '#B45309',
        label: isBilling ? 'Financeiro' : 'Importante',
        urgent: true,
        isBilling,
      };
    }

    if (category === 'interacao') {
      return {
        category,
        emoji: '💬',
        bg: '#E0F2FE',
        badgeBg: '#E0F2FE',
        badgeBorder: '#BAE6FD',
        badgeTextColor: '#0284C7',
        label: 'Para você',
        urgent: false,
        isBilling: false,
      };
    }

    if (category === 'novidade') {
      return {
        category,
        emoji: '🚀',
        bg: '#ECFDF5',
        badgeBg: '#DCFCE7',
        badgeBorder: '#BBF7D0',
        badgeTextColor: '#15803D',
        label: 'Novidade',
        urgent: false,
        isBilling: false,
      };
    }

    return {
      category: 'comunicado' as AvisoCategory,
      emoji: '📢',
      bg: '#F3E8FF',
      badgeBg: '#F3E8FF',
      badgeBorder: '#E9D5FF',
      badgeTextColor: '#7E22CE',
      label: 'Comunicado',
      urgent: false,
      isBilling: false,
    };
  };

  // Extrai destino de redirecionamento e link do aviso (idêntico à lógica de psi_avisos.html)
  const parseAvisoTarget = (aviso: Announcement): ParsedAvisoTarget => {
    const content = aviso.content || '';
    const lowerTitle = (aviso.title || '').toLowerCase();
    const catCfg = resolveAvisoCategory(aviso);

    // 0. Destino direto para Meu Perfil ou Agenda / Pacientes
    if (content.includes('psi_meu_perfil.html')) {
      return {
        type: 'meu_perfil',
        linkLabel: 'Enviar Vídeo no Meu Perfil ➔',
        isButton: true,
      };
    }

    if (content.includes('psi_pacientes.html')) {
      return {
        type: 'pacientes',
        linkLabel: 'Configurar Horários na Agenda ➔',
        isButton: true,
      };
    }

    if (
      content.includes('psi_historico_contatos.html') ||
      lowerTitle.includes('confirme o retorno')
    ) {
      return {
        type: 'historico_contatos',
        linkLabel: 'Confirmar Retorno do Contato ➔',
        isButton: true,
      };
    }

    if (catCfg.isBilling) {
      return {
        type: 'assinatura',
        linkLabel: 'Ver Minha Assinatura ➔',
        isButton: true,
      };
    }

    // 1. Edição semanal / Novidades
    if (
      content.includes('psi_novidades.html') ||
      lowerTitle.includes('compilado') ||
      lowerTitle.includes('novidade')
    ) {
      return {
        type: 'novidades',
        linkLabel: 'Ver Compilado da Semana ➔',
        isButton: true,
      };
    }

    // 2. Post ou Comentário do Fórum
    const postMatch =
      content.match(/data-post-id="(\d+)"/) || content.match(/postId=(\d+)/);
    const commentMatch =
      content.match(/data-comment-id="(\d+)"/) || content.match(/commentId=(\d+)/);

    if (postMatch && postMatch[1]) {
      const labelMatch = content.match(
        /<a[^>]*class="[^"]*aviso-link-direto[^"]*"[^>]*>([\s\S]*?)<\/a>/i
      );
      const rawLabel = labelMatch ? cleanHtmlToText(labelMatch[1]) : '';
      return {
        type: 'forum',
        forumPostId: Number(postMatch[1]),
        commentId: commentMatch && commentMatch[1] ? Number(commentMatch[1]) : undefined,
        linkLabel: rawLabel || 'Clique aqui para acessar o tópico',
      };
    }

    // Fallback de Fórum por título
    if (
      lowerTitle.includes('fórum') ||
      lowerTitle.includes('tópico') ||
      lowerTitle.includes('comentário') ||
      lowerTitle.includes('resposta')
    ) {
      const extractedTitle = (aviso.title || '')
        .replace(/^Novo Tópico no Fórum:\s*/i, '')
        .trim()
        .toLowerCase();
      const matchedPost = extractedTitle ? forumPostsByTitle[extractedTitle] : null;
      return {
        type: 'forum',
        forumPostId: matchedPost?.id ? Number(matchedPost.id) : undefined,
        linkLabel: 'Clique aqui para acessar o tópico',
      };
    }

    return { type: 'none' };
  };

  // Monta o texto do aviso substituindo "Ei! Acabamos de publicar..." pelo início do texto postado
  const getDisplayBodyText = (aviso: Announcement, target: ParsedAvisoTarget): string => {
    const userName = user?.nome ? user.nome.split(' ')[0] : 'Psi';
    let rawContent = (aviso.content || '').replace(/\[nome\]/g, userName);

    // Remove o elemento <a> ou <button> de link direto do corpo textual (pois é renderizado como componente clicável abaixo)
    rawContent = rawContent
      .replace(/<button[^>]*class="[^"]*aviso-link-direto[^"]*"[^>]*>[\s\S]*?<\/button>/gi, '')
      .replace(/<a[^>]*class="[^"]*aviso-link-direto[^"]*"[^>]*>[\s\S]*?<\/a>\.?/gi, '');

    let bodyText = cleanHtmlToText(rawContent);

    if (/acabamos de publicar/i.test(bodyText)) {
      let postExcerpt = '';

      if (target.type === 'forum') {
        const forumPost =
          (target.forumPostId && forumPostsById[target.forumPostId]) ||
          forumPostsByTitle[
            (aviso.title || '')
              .replace(/^Novo Tópico no Fórum:\s*/i, '')
              .trim()
              .toLowerCase()
          ];
        if (forumPost) {
          postExcerpt = makeExcerpt(forumPost.content || forumPost.conteudo);
        }
      }

      if (postExcerpt) {
        bodyText = `"${postExcerpt}"`;
      } else {
        const fallbackTitle = (aviso.title || '')
          .replace(/^Novo Tópico no Fórum:\s*/i, '')
          .trim();
        bodyText = fallbackTitle ? `"${fallbackTitle}"` : '';
      }
    }

    return bodyText;
  };

  const navigateToTarget = (aviso: Announcement, target: ParsedAvisoTarget) => {
    if (!aviso.read) {
      handleMarkAsRead(aviso.id);
    }

    if (target.type === 'meu_perfil') {
      router.navigate('/(tabs)/meu_perfil');
      return true;
    }

    if (target.type === 'pacientes') {
      router.navigate('/(tabs)/pacientes' as any);
      return true;
    }

    if (target.type === 'historico_contatos') {
      router.navigate('/(tabs)/historico_contatos' as any);
      setTimeout(() => {
        requestOpenWhatsappFeedbackModal({ force: true });
      }, 250);
      return true;
    }

    if (target.type === 'assinatura') {
      router.navigate('/(tabs)/assinatura' as any);
      return true;
    }

    if (target.type === 'novidades') {
      router.navigate('/(tabs)/novidades');
      return true;
    }

    if (target.type === 'forum') {
      if (target.forumPostId) {
        router.navigate({
          pathname: '/(tabs)/forum',
          params: {
            postId: String(target.forumPostId),
            ...(target.commentId ? { commentId: String(target.commentId) } : {}),
            t: String(Date.now()),
          },
        } as any);
      } else {
        router.navigate('/(tabs)/forum');
      }
      return true;
    }

    return false;
  };

  const handleCardPress = (aviso: Announcement, target: ParsedAvisoTarget) => {
    if (!aviso.read) {
      handleMarkAsRead(aviso.id);
    }

    const isExpanded = !!expandedIds[aviso.id];

    // Se já estiver expandido e possuir destino (post do fórum, artigo do blog ou novidades), redireciona ao post (igual ao psi_avisos.html)
    if (isExpanded && target.type !== 'none') {
      navigateToTarget(aviso, target);
      return;
    }

    setExpandedIds((prev) => ({
      ...prev,
      [aviso.id]: !prev[aviso.id],
    }));
  };

  const formatDateFull = (isoString: string) => {
    if (!isoString) return '';
    try {
      return new Date(isoString).toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      });
    } catch {
      return '';
    }
  };

  const filteredAvisos = avisos.filter((a) => {
    if (filter === 'unread') return !a.read;
    const catCfg = resolveAvisoCategory(a);
    if (filter === 'personal') {
      return !!a.psychologistId || catCfg.category === 'financeiro' || catCfg.category === 'interacao';
    }
    if (filter === 'comunicados') {
      return !a.psychologistId && (catCfg.category === 'comunicado' || catCfg.category === 'novidade');
    }
    return true;
  });

  const visibleAvisos = filteredAvisos.slice(0, visibleCount);
  const hasMore = filteredAvisos.length > visibleCount;

  return (
    <View style={styles.screen}>
      <YeloScrollView
        style={{ flex: 1 }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 14,
          paddingBottom: BOTTOM_NAV_CLEARANCE + 30,
        }}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => fetchAnnouncements(true)}
            tintColor="#1B4332"
          />
        }
      >
        {/* BOTÃO VOLTAR */}
        <View style={styles.topBackRow}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={styles.backBtn}
            activeOpacity={0.7}
          >
            <Feather name="arrow-left" size={14} color="#1B4332" />
            <Text style={styles.backBtnText}>Voltar</Text>
          </TouchableOpacity>
        </View>

        {/* BANNER PRINCIPAL (.main-header de psi_avisos.html) */}
        <View style={styles.mainHeader}>
          <Text style={styles.mainHeaderTitle}>Avisos & Comunicados 🔔</Text>
          <Text style={styles.mainHeaderSubtitle}>
            Fique por dentro das atualizações, avisos importantes e novidades da plataforma.
          </Text>
        </View>

        {/* PÍLULA FLUTUANTE TEMPORÁRIA (1 SEMANA) */}
        {showUpdatePill && (
          <Animated.View
            style={[
              styles.floatingPill,
              { transform: [{ translateY: floatAnim }] },
            ]}
          >
            <Feather name="bell" size={14} color="#15803D" style={{ marginRight: 7, flexShrink: 0 }} />
            <Text style={styles.floatingPillText}>
              Mural atualizado: removemos avisos de posts do blog e tópicos gerais para destacar só o que importa.
            </Text>
            <TouchableOpacity
              onPress={handleDismissUpdatePill}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Fechar aviso de atualização"
              style={styles.floatingPillClose}
            >
              <Feather name="x" size={14} color="#15803D" />
            </TouchableOpacity>
          </Animated.View>
        )}

        {/* FILTROS (.avisos-filters de psi_avisos.html) */}
        <View style={styles.filtersContainer}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filtersScroll}
          >
            <TouchableOpacity
              onPress={() => {
                setFilter('all');
                setVisibleCount(10);
              }}
              style={[
                styles.filterBtn,
                filter === 'all' && styles.filterBtnActive,
              ]}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.filterBtnText,
                  filter === 'all' && styles.filterBtnTextActive,
                ]}
              >
                Todos
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                setFilter('unread');
                setVisibleCount(10);
              }}
              style={[
                styles.filterBtn,
                filter === 'unread' && styles.filterBtnActive,
              ]}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.filterBtnText,
                  filter === 'unread' && styles.filterBtnTextActive,
                ]}
              >
                Não lidos
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                setFilter('personal');
                setVisibleCount(10);
              }}
              style={[
                styles.filterBtn,
                filter === 'personal' && styles.filterBtnActive,
              ]}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.filterBtnText,
                  filter === 'personal' && styles.filterBtnTextActive,
                ]}
              >
                Para você
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                setFilter('comunicados');
                setVisibleCount(10);
              }}
              style={[
                styles.filterBtn,
                filter === 'comunicados' && styles.filterBtnActive,
              ]}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.filterBtnText,
                  filter === 'comunicados' && styles.filterBtnTextActive,
                ]}
              >
                Comunicados
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </View>

        {/* AÇÃO DE TOPO (#btn-marcar-todos-lidos) */}
        <View style={styles.actionsTop}>
          <TouchableOpacity
            onPress={handleMarkAllAsRead}
            disabled={markingAll}
            activeOpacity={0.7}
          >
            <Text style={styles.markAllBtnText}>
              {markingAll ? 'Marcando...' : 'Marcar todos como lidos'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* LISTA DE AVISOS (#avisos-feed-container) */}
        {isLoading ? (
          <View style={styles.loaderBox}>
            <ActivityIndicator size="large" color="#1B4332" />
          </View>
        ) : visibleAvisos.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyStateIcon}>✨</Text>
            <Text style={styles.emptyStateText}>
              Nenhum aviso por aqui. Tudo em ordem!
            </Text>
          </View>
        ) : (
          <View style={styles.feedList}>
            {visibleAvisos.map((aviso) => {
              const isUnread = !aviso.read;
              const isExpanded = !!expandedIds[aviso.id];
              const catCfg = resolveAvisoCategory(aviso);
              const target = parseAvisoTarget(aviso);
              const bodyText = getDisplayBodyText(aviso, target);
              const dateStr = formatDateFull(aviso.createdAt);

              return (
                <TouchableOpacity
                  key={aviso.id}
                  activeOpacity={0.88}
                  onPress={() => handleCardPress(aviso, target)}
                  style={[
                    styles.feedItem,
                    isUnread && styles.feedItemUnread,
                    isUnread && catCfg.urgent && styles.feedItemUrgent,
                  ]}
                >
                  {/* SETA INDICADORA (▼ / ▲) */}
                  <Text
                    style={[
                      styles.chevronArrow,
                      isExpanded && styles.chevronArrowExpanded,
                    ]}
                  >
                    {isExpanded ? '▲' : '▼'}
                  </Text>

                  {/* CABEÇALHO DO CARD (.aviso-feed-header) */}
                  <View style={styles.feedHeader}>
                    <View
                      style={[
                        styles.iconWrapper,
                        { backgroundColor: catCfg.bg },
                      ]}
                    >
                      <Text style={styles.iconEmoji}>{catCfg.emoji}</Text>
                    </View>

                    <View style={styles.titleGroup}>
                      <View style={styles.titleRow}>
                        <Text
                          style={[
                            styles.avisoTitle,
                            isUnread && styles.avisoTitleUnread,
                            isUnread && catCfg.urgent && styles.avisoTitleUrgent,
                          ]}
                          numberOfLines={isExpanded ? undefined : 1}
                        >
                          {aviso.title}
                        </Text>

                        <View
                          style={[
                            styles.personalBadge,
                            {
                              backgroundColor: catCfg.badgeBg,
                              borderColor: catCfg.badgeBorder,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.personalBadgeText,
                              { color: catCfg.badgeTextColor },
                            ]}
                          >
                            {catCfg.label}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.metaWrap}>
                        <Text style={styles.avisoMeta}>
                          Enviado por {aviso.author || 'Equipe Yelo'} em {dateStr}
                        </Text>
                        {isUnread && (
                          <View style={styles.clickHintBadge}>
                            <Text style={styles.clickHintText}>
                              🔔 Clique para ler
                            </Text>
                          </View>
                        )}
                      </View>
                    </View>
                  </View>

                  {/* CONTEÚDO EXPANDIDO (.aviso-full-content) */}
                  {isExpanded && (
                    <View style={styles.fullContent}>
                      {bodyText.length > 0 && (
                        <Text style={styles.fullContentText}>{bodyText}</Text>
                      )}

                      {target.type !== 'none' && target.linkLabel && (
                        <TouchableOpacity
                          activeOpacity={0.75}
                          onPress={() => navigateToTarget(aviso, target)}
                          style={
                            target.isButton
                              ? styles.directButton
                              : styles.directLinkTouch
                          }
                        >
                          <Text
                            style={
                              target.isButton
                                ? styles.directButtonText
                                : styles.directLinkText
                            }
                          >
                            {target.linkLabel}
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}

            {hasMore && (
              <TouchableOpacity
                onPress={() => setVisibleCount((prev) => prev + 10)}
                style={styles.loadMoreBtn}
                activeOpacity={0.8}
              >
                <Text style={styles.loadMoreBtnText}>Ver mais antigos</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </YeloScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  topBackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    gap: 5,
  },
  backBtnText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 13,
    color: '#1B4332',
  },
  mainHeader: {
    backgroundColor: '#1B4332',
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
  },
  mainHeaderTitle: {
    fontFamily: 'Fraunces_700Bold',
    fontSize: 24,
    color: '#FFFFFF',
    marginBottom: 6,
  },
  mainHeaderSubtitle: {
    fontFamily: 'Inter_400Regular',
    fontSize: 14.5,
    color: 'rgba(255,255,255,0.88)',
    lineHeight: 21,
  },
  floatingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: '#DCFCE7',
    borderWidth: 1,
    borderColor: '#86EFAC',
    borderRadius: 20,
    paddingVertical: 8,
    paddingHorizontal: 14,
    marginBottom: 16,
    maxWidth: '100%',
    shadowColor: '#16A34A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 3,
  },
  floatingPillText: {
    fontFamily: 'Inter_700Bold',
    fontSize: 12.5,
    color: '#15803D',
    lineHeight: 17,
    flexShrink: 1,
  },
  floatingPillClose: {
    marginLeft: 8,
    padding: 2,
    opacity: 0.75,
    flexShrink: 0,
  },
  filtersContainer: {
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingBottom: 12,
    marginBottom: 12,
  },
  filtersScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  filterBtn: {
    backgroundColor: '#F8F9FA',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    paddingVertical: 7,
    paddingHorizontal: 16,
    borderRadius: 50,
  },
  filterBtnActive: {
    backgroundColor: '#1B4332',
    borderColor: '#1B4332',
  },
  filterBtnText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 13.5,
    color: '#495057',
  },
  filterBtnTextActive: {
    fontFamily: 'Inter_700Bold',
    color: '#FFFFFF',
  },
  actionsTop: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginBottom: 15,
  },
  markAllBtnText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14,
    color: '#1B4332',
    textDecorationLine: 'underline',
  },
  loaderBox: {
    paddingVertical: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyState: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 16,
    padding: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyStateIcon: {
    fontSize: 28,
    marginBottom: 8,
  },
  emptyStateText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
  },
  feedList: {
    gap: 12,
  },
  feedItem: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    padding: 15,
    position: 'relative',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 6,
    elevation: 1,
  },
  feedItemUnread: {
    backgroundColor: '#F0FDF4',
    borderColor: '#86EFAC',
    borderLeftWidth: 5,
    borderLeftColor: '#16A34A',
  },
  feedItemUrgent: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FCD34D',
    borderLeftWidth: 5,
    borderLeftColor: '#D97706',
  },
  chevronArrow: {
    position: 'absolute',
    right: 14,
    top: 18,
    fontSize: 11,
    color: '#64748B',
    zIndex: 2,
  },
  chevronArrowExpanded: {
    color: '#1B4332',
  },
  feedHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingRight: 26,
  },
  iconWrapper: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconEmoji: {
    fontSize: 17,
  },
  titleGroup: {
    flex: 1,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  avisoTitle: {
    flex: 1,
    fontFamily: 'Inter_600SemiBold',
    fontSize: 15.5,
    color: '#1E293B',
    lineHeight: 21,
  },
  avisoTitleUnread: {
    fontFamily: 'Inter_700Bold',
    color: '#1B4332',
  },
  avisoTitleUrgent: {
    color: '#92400E',
  },
  personalBadge: {
    backgroundColor: '#E0F2FE',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
  },
  personalBadgeText: {
    fontFamily: 'Inter_700Bold',
    fontSize: 11,
    color: '#0284C7',
  },
  metaWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  avisoMeta: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    color: '#64748B',
    lineHeight: 18,
  },
  clickHintBadge: {
    backgroundColor: '#DCFCE7',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
  },
  clickHintText: {
    fontFamily: 'Inter_700Bold',
    fontSize: 11.5,
    color: '#16A34A',
  },
  fullContent: {
    marginTop: 15,
    paddingTop: 15,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  fullContentText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 15,
    color: '#334155',
    lineHeight: 23,
  },
  directLinkTouch: {
    marginTop: 12,
    alignSelf: 'flex-start',
    paddingVertical: 2,
  },
  directLinkText: {
    fontFamily: 'Inter_700Bold',
    fontSize: 14.5,
    color: '#1B4332',
    textDecorationLine: 'underline',
  },
  directButton: {
    marginTop: 12,
    alignSelf: 'flex-start',
    backgroundColor: '#1B4332',
    paddingVertical: 9,
    paddingHorizontal: 20,
    borderRadius: 50,
    shadowColor: '#1B4332',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 2,
  },
  directButtonText: {
    fontFamily: 'Inter_700Bold',
    fontSize: 13.5,
    color: '#FFEE8C',
  },
  loadMoreBtn: {
    marginTop: 12,
    alignSelf: 'center',
    paddingVertical: 10,
    paddingHorizontal: 25,
    borderRadius: 50,
    borderWidth: 2,
    borderColor: '#1B4332',
    backgroundColor: 'transparent',
  },
  loadMoreBtnText: {
    fontFamily: 'Inter_700Bold',
    fontSize: 14,
    color: '#1B4332',
  },
});
