import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  TextInput,
  Platform,
  Alert,
  ActivityIndicator,
  RefreshControl,
  Image,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Keyboard,
  Pressable,
  Animated,
  Easing,
} from 'react-native';
import YeloScrollView from '../../components/YeloScrollView';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import api, { getBaseUrl } from '../../services/api';
import YeloToast from '../../components/YeloToast';
import YeloRichEditor, { YeloRichEditorRef } from '../../components/YeloRichEditor';
import NativeTimePicker from '../../components/NativeTimePicker';
import { Calendar, LocaleConfig } from 'react-native-calendars';
import { WebView } from 'react-native-webview';

if (!LocaleConfig.locales['pt-br']) {
  LocaleConfig.locales['pt-br'] = {
    monthNames: [
      'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
      'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
    ],
    monthNamesShort: [
      'Jan.', 'Fev.', 'Mar.', 'Abr.', 'Mai.', 'Jun.',
      'Jul.', 'Ago.', 'Set.', 'Out.', 'Nov.', 'Dez.',
    ],
    dayNames: [
      'Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira',
      'Quinta-feira', 'Sexta-feira', 'Sábado',
    ],
    dayNamesShort: ['Dom.', 'Seg.', 'Ter.', 'Qua.', 'Qui.', 'Sex.', 'Sáb.'],
    today: 'Hoje',
  };
}
LocaleConfig.defaultLocale = 'pt-br';

const ARTICLES_LIMIT = 3;

const FALLBACK_SUGESTOES = [
  'Relacionamentos e Afeto',
  'Carreira e Trabalho',
  'Ansiedade e Estresse',
  'Autoestima e Autoconhecimento',
  'Depressão e Desânimo',
  'Luto e Traumas',
];

interface Post {
  id: number;
  titulo: string;
  conteudo: string;
  imagem_url?: string | null;
  curtidas?: number;
  status?: 'published' | 'draft' | 'scheduled';
  scheduledFor?: string | null;
  scheduled_for?: string | null;
  createdAt?: string;
  created_at?: string;
  slug?: string;
}

export default function BlogScreen() {
  const router = useRouter();
  const formScrollRef = useRef<any>(null);
  const editorRef = useRef<YeloRichEditorRef>(null);
  const contentInputRef = useRef<any>(null);
  const selectionRef = useRef<{ start: number; end: number }>({ start: 0, end: 0 });

  // Estados da Listagem
  const [posts, setPosts] = useState<Post[]>([]);
  const [sugestoes, setSugestoes] = useState<string[]>(FALLBACK_SUGESTOES.slice(0, 3));
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  // Estados do Modal de Criação / Edição
  const [modalVisible, setModalVisible] = useState(false);
  const [editingPostId, setEditingPostId] = useState<number | null>(null);
  const [editingPostStatus, setEditingPostStatus] = useState<'published' | 'scheduled' | 'draft' | null>(null);
  const [modalActionTitle, setModalActionTitle] = useState<string>('Novo Post');
  const [publishingPostId, setPublishingPostId] = useState<number | null>(null);
  const [activeFilter, setActiveFilter] = useState<'all' | 'published' | 'scheduled' | 'draft'>('all');
  const [publishMode, setPublishMode] = useState<'now' | 'scheduled' | 'draft'>('now');
  const [scheduleYmd, setScheduleYmd] = useState<string>('');
  const [scheduleTime, setScheduleTime] = useState<string>('09:00');
  const [activeQuickSlot, setActiveQuickSlot] = useState<string | null>(null);
  const [showDatePickerModal, setShowDatePickerModal] = useState(false);
  const [quota, setQuota] = useState<{
    loaded: boolean;
    canPublishToday: boolean;
    nextPublishDateBr: string | null;
    draftCount: number;
    scheduledCount: number;
    publishedCount: number;
    totalCount: number;
    scheduledDates: string[];
  }>({
    loaded: false,
    canPublishToday: true,
    nextPublishDateBr: null,
    draftCount: 0,
    scheduledCount: 0,
    publishedCount: 0,
    totalCount: 0,
    scheduledDates: [],
  });
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [imageName, setImageName] = useState<string | null>(null);
  const [existingImageUrl, setExistingImageUrl] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isOptimizing, setIsOptimizing] = useState(false);

  // Estados de Formatação do Conteúdo
  const [currentHeader, setCurrentHeader] = useState<'Normal' | 'Título 2' | 'Título 3'>('Normal');
  const [showHeaderOptions, setShowHeaderOptions] = useState(false);

  // Estado do Modal de Preview / Visualização
  const [previewPost, setPreviewPost] = useState<Post | null>(null);

  // Toast flutuante de feedback no estilo WhatsApp
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = (message: string) => {
    setToastMessage(message);
  };

  // Animação fluida sincronizada com a curva nativa do teclado do iOS (mesmo padrão do modal Novo Paciente)
  const BOTTOM_SHEET_PADDING = Platform.OS === 'ios' ? 24 : 16;
  const sheetBottomAnim = useRef(new Animated.Value(BOTTOM_SHEET_PADDING)).current;

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const subShow = Keyboard.addListener(showEvent, (e) => {
      const kbHeight = e.endCoordinates?.height || 300;
      const targetPadding = Platform.OS === 'ios' ? kbHeight : 16;
      Animated.timing(sheetBottomAnim, {
        toValue: targetPadding,
        duration: Platform.OS === 'ios' ? (e.duration || 250) : 180,
        easing: Easing.bezier(0.33, 1, 0.68, 1),
        useNativeDriver: false,
      }).start();
    });

    const subHide = Keyboard.addListener(hideEvent, (e) => {
      Animated.timing(sheetBottomAnim, {
        toValue: BOTTOM_SHEET_PADDING,
        duration: Platform.OS === 'ios' ? (e?.duration || 250) : 180,
        easing: Easing.bezier(0.33, 1, 0.68, 1),
        useNativeDriver: false,
      }).start();
    });

    return () => {
      subShow.remove();
      subHide.remove();
    };
  }, [sheetBottomAnim]);

  // Helper para limpar HTML e manter quebras de linha
  const stripHtml = (html?: string) => {
    if (!html) return '';
    return html
      .replace(/<br\s*[\/]?>/gi, '\n')
      .replace(/<\/p>/gi, '\n\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .trim();
  };

  // Helper para resolver URL da imagem
  const resolveImageUrl = (path?: string | null) => {
    if (!path) return null;
    if (path.startsWith('http')) return path;
    const base = getBaseUrl();
    const clean = path.startsWith('/') ? path : `/${path}`;
    return `${base}${clean}`;
  };

  // Helpers de data BRT para agendamento
  const getBrtYmd = (dateInput: Date | string = new Date()) => {
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (Number.isNaN(d.getTime())) return '';
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(d);
    } catch {
      return d.toISOString().slice(0, 10);
    }
  };

  const addDaysBrtYmd = (days = 1) => {
    const base = getBrtYmd(new Date());
    const [y, m, d] = base.split('-').map(Number);
    const target = new Date(Date.UTC(y, m - 1, d + days, 12, 0, 0));
    return getBrtYmd(target);
  };

  const getNextMondayBrtYmd = () => {
    const base = getBrtYmd(new Date());
    const [y, m, d] = base.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    const day = dt.getUTCDay();
    const diff = day === 1 ? 7 : ((8 - day) % 7 || 7);
    dt.setUTCDate(dt.getUTCDate() + diff);
    return getBrtYmd(dt);
  };

  const formatScheduleBr = (ymd?: string, hm = '09:00') => {
    if (!ymd || !ymd.includes('-')) return '';
    const [y, m, d] = ymd.split('-');
    return `${d}/${m}/${y} às ${hm || '09:00'}`;
  };

  const formatScheduleShortBr = (ymd?: string, hm = '09:00') => {
    if (!ymd || !ymd.includes('-')) return '';
    const [, m, d] = ymd.split('-');
    return `${d}/${m} às ${hm || '09:00'}`;
  };

  const formatYmdSlash = (ymd?: string) => {
    if (!ymd || !ymd.includes('-')) return '--/--/----';
    const [y, m, d] = ymd.split('-');
    return `${d}/${m}/${y}`;
  };

  const getPostScheduleIso = (post?: Post | null) => post?.scheduledFor || post?.scheduled_for || null;

  const formatPostScheduleLabel = (post?: Post | null) => {
    const raw = getPostScheduleIso(post);
    if (!raw) return quota.nextPublishDateBr || 'amanhã';
    const dt = new Date(raw);
    if (Number.isNaN(dt.getTime())) return quota.nextPublishDateBr || 'amanhã';
    const ymd = getBrtYmd(dt);
    const hm = dt.toLocaleTimeString('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    return formatScheduleBr(ymd, hm);
  };

  // Helper para data formatada por extenso em português
  const formatDate = (dateStr?: string) => {
    if (!dateStr) return '';
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
    } catch {
      return dateStr;
    }
  };

  // Aplicação instantânea de formatação de texto WYSIWYG
  const applyFormat = (format: string) => {
    editorRef.current?.applyFormat(format);
  };

  // Carregar sugestões de temas da plataforma
  const fetchSugestoes = async () => {
    try {
      const res = await api.get('/api/psychologists/me/stats?period=last90days');
      if (res.data?.topDemands && Array.isArray(res.data.topDemands) && res.data.topDemands.length > 0) {
        const top = res.data.topDemands
          .map((item: any) => item.name || item.topic || item)
          .filter(Boolean)
          .slice(0, 3);
        if (top.length > 0) {
          setSugestoes(top);
          return;
        }
      }
    } catch (e) {
      console.log('Usando sugestões padrão de temas:', e);
    }
    setSugestoes(FALLBACK_SUGESTOES.slice(0, 3));
  };

  // Carregar cota diária editorial (1 post por dia + contadores reais por status)
  const fetchQuota = async () => {
    try {
      const res = await api.get('/api/psychologists/me/posts/quota');
      if (res.data) {
        const draftCount = Number(res.data.draftCount || 0);
        setQuota({
          loaded: true,
          canPublishToday: res.data.canPublishToday !== false,
          nextPublishDateBr: res.data.nextPublishDateBr || null,
          draftCount,
          scheduledCount: Number(res.data.scheduledCount || 0),
          publishedCount: Number(res.data.publishedCount || 0),
          totalCount: Number(res.data.totalCount || 0),
          scheduledDates: Array.isArray(res.data.scheduledDates) ? res.data.scheduledDates : [],
        });
        if (draftCount === 0) {
          setActiveFilter((prev) => (prev === 'draft' ? 'all' : prev));
        }
      }
    } catch (_) {}
  };

  // Carregar posts paginados
  const fetchPosts = async (
    page = 1,
    append = false,
    filterOverride?: 'all' | 'published' | 'scheduled' | 'draft'
  ) => {
    try {
      if (!append) setIsLoading(true);
      else setIsLoadingMore(true);

      const filterToUse = filterOverride || activeFilter;
      const statusParam = filterToUse && filterToUse !== 'all' ? `&status=${encodeURIComponent(filterToUse)}` : '';
      const res = await api.get(`/api/psychologists/me/posts?page=${page}&limit=${ARTICLES_LIMIT}${statusParam}`);
      const data: Post[] = Array.isArray(res.data) ? res.data : [];

      setHasMore(data.length === ARTICLES_LIMIT);
      setCurrentPage(page);

      if (append) {
        setPosts(prev => [...prev, ...data]);
      } else {
        setPosts(data);
      }
    } catch (e) {
      console.error('Erro ao carregar posts:', e);
      if (!append) {
        Alert.alert('Erro', 'Não foi possível carregar seus posts. Puxe para atualizar.');
      }
    } finally {
      setIsLoading(false);
      setIsLoadingMore(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchPosts(1, false, 'all');
    fetchQuota();
    fetchSugestoes();
  }, []);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchPosts(1, false, activeFilter);
    fetchQuota();
    fetchSugestoes();
  }, [activeFilter]);

  const handleSelectFilter = (nextFilter: 'all' | 'published' | 'scheduled' | 'draft') => {
    setActiveFilter(nextFilter);
    setCurrentPage(1);
    fetchPosts(1, false, nextFilter);
  };

  const handleLoadMore = () => {
    if (!isLoadingMore && hasMore) {
      fetchPosts(currentPage + 1, true, activeFilter);
    }
  };

  // Abrir Modal para Novo Post
  const handleOpenNewPost = (suggestedTitle?: string, forceSchedule = false) => {
    setEditingPostId(null);
    setEditingPostStatus(null);
    setModalActionTitle('Novo Post');
    setPublishMode(forceSchedule || !quota.canPublishToday ? 'scheduled' : 'now');
    setScheduleYmd(addDaysBrtYmd(1));
    setScheduleTime('09:00');
    setActiveQuickSlot('tomorrow-09');
    setTitle(suggestedTitle || '');
    setContent('');
    setImageUri(null);
    setImageName(null);
    setExistingImageUrl(null);
    setShowHeaderOptions(false);
    setCurrentHeader('Normal');
    selectionRef.current = { start: 0, end: 0 };
    setModalVisible(true);
    setTimeout(() => {
      editorRef.current?.setContent('');
    }, 50);
  };

  // Abrir Modal para Edição ou Reagendamento
  const handleOpenEditPost = (post: Post, forceScheduleMode = false) => {
    const status = (post.status || 'published') as 'published' | 'scheduled' | 'draft';
    const isScheduled = status === 'scheduled';
    const isDraft = status === 'draft';
    setEditingPostId(post.id);
    setEditingPostStatus(status);
    setModalActionTitle(
      forceScheduleMode ? (isScheduled ? 'Reagendar Post' : 'Agendar Post') : 'Editar Post'
    );

    const rawSched = getPostScheduleIso(post);
    if (isScheduled && rawSched && !Number.isNaN(new Date(rawSched).getTime())) {
      const dt = new Date(rawSched);
      setScheduleYmd(getBrtYmd(dt));
      setScheduleTime(
        dt.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hour12: false })
      );
    } else {
      setScheduleYmd(addDaysBrtYmd(1));
      setScheduleTime('09:00');
    }
    setActiveQuickSlot(null);

    if (forceScheduleMode || isScheduled) {
      setPublishMode('scheduled');
    } else if (isDraft) {
      setPublishMode(quota.canPublishToday ? 'now' : 'draft');
    } else {
      setPublishMode('now');
    }

    setTitle(post.titulo || '');
    setContent(post.conteudo || '');
    setImageUri(null);
    setImageName(null);
    setExistingImageUrl(post.imagem_url || null);
    setShowHeaderOptions(false);
    setCurrentHeader('Normal');
    selectionRef.current = { start: 0, end: 0 };
    setModalVisible(true);
    setTimeout(() => {
      editorRef.current?.setContent(post.conteudo || '');
    }, 50);
  };

  // Selecionar imagem da galeria
  const handlePickImage = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.8,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        setImageUri(asset.uri);
        setImageName(asset.fileName || 'imagem_capa.jpg');
        setExistingImageUrl(null);
      }
    } catch (err) {
      Alert.alert('Erro', 'Não foi possível acessar a galeria de fotos.');
    }
  };

  // Remover imagem selecionada
  const handleRemoveImage = () => {
    setImageUri(null);
    setImageName(null);
    setExistingImageUrl(null);
  };

  // Otimizar com IA (Revisar Ortografia e Gramática)
  const handleOptimizeAI = async () => {
    const currentContent = editorRef.current?.getHtml() || content;
    const plainText = stripHtml(currentContent);
    if (plainText.length < 30) {
      Alert.alert(
        'Aviso',
        'Escreva pelo menos um rascunho de post (mínimo de 30 caracteres) para a IA poder revisar.'
      );
      return;
    }

    try {
      setIsOptimizing(true);
      const res = await api.post('/api/psychologists/me/optimize-article', {
        title: title.trim(),
        content: currentContent.trim(),
      });

      if (res.data) {
        if (res.data.titulo) setTitle(res.data.titulo);
        if (res.data.conteudo) {
          setContent(res.data.conteudo);
          editorRef.current?.setContent(res.data.conteudo);
        }
        showToast('Post revisado com sucesso pela Inteligência Artificial! ✨');
      }
    } catch (e: any) {
      Alert.alert('Erro', e.response?.data?.error || 'Erro ao revisar post com IA.');
    } finally {
      setIsOptimizing(false);
    }
  };

  const getScheduleValidation = () => {
    const ymd = scheduleYmd;
    const hm = scheduleTime || '09:00';
    if (!ymd) {
      return { valid: false, level: 'error' as const, message: 'Selecione uma data para agendar a publicação.' };
    }
    const targetIso = `${ymd}T${hm}:00-03:00`;
    const targetMs = new Date(targetIso).getTime();
    if (Number.isNaN(targetMs) || targetMs <= Date.now()) {
      return { valid: false, level: 'error' as const, message: 'Escolha uma data e horário futuros (Horário de Brasília).' };
    }
    const todayYmd = getBrtYmd(new Date());
    if (!quota.canPublishToday && ymd <= todayYmd) {
      return {
        valid: false,
        level: 'warning' as const,
        message: '⚠️ Sua cota diária de hoje já foi usada. Escolha a partir de amanhã para publicar.',
      };
    }

    const editingPost = posts.find((p) => p.id === editingPostId);
    const editingPostYmd =
      editingPost?.status === 'scheduled' && getPostScheduleIso(editingPost)
        ? getBrtYmd(getPostScheduleIso(editingPost) as string)
        : null;

    const conflictPost = posts.find((p) => {
      if (p.id === editingPostId || p.status !== 'scheduled') return false;
      const raw = getPostScheduleIso(p);
      return raw ? getBrtYmd(raw) === ymd : false;
    });
    const hasQuotaConflict = quota.scheduledDates.includes(ymd) && ymd !== editingPostYmd;

    if (conflictPost || hasQuotaConflict) {
      const brDate = formatYmdSlash(ymd);
      return {
        valid: true,
        level: 'warning' as const,
        message: conflictPost
          ? `⚠️ Você já tem o post "${conflictPost.titulo}" agendado para ${brDate}. Como o limite é 1 post/dia, escolha outra data.`
          : `⚠️ Você já tem outro post agendado para ${brDate}. Como o limite é 1 post/dia, escolha outra data.`,
      };
    }

    return {
      valid: true,
      level: 'ok' as const,
      message: `✅ Tudo certo! O post entrará no ar automaticamente em ${formatScheduleBr(ymd, hm)} (Horário de Brasília).`,
    };
  };

  // Salvar Post (Criação, Agendamento ou Atualização)
  const handleSavePost = async () => {
    if (!title.trim()) {
      Alert.alert('Aviso', 'Por favor, informe o título do post.');
      return;
    }
    const finalContent = editorRef.current?.getHtml() || content;
    const plain = stripHtml(finalContent);
    if (!plain) {
      Alert.alert('Aviso', 'Por favor, escreva o conteúdo do post.');
      return;
    }
    if (!editingPostId && plain.length < 300) {
      Alert.alert('Conteúdo muito curto', `Escreva pelo menos 300 caracteres para publicar um artigo completo no blog (atual: ${plain.length}).`);
      return;
    }

    const effectiveMode =
      editingPostStatus === 'published'
        ? 'now'
        : !quota.canPublishToday && publishMode === 'now'
          ? 'scheduled'
          : publishMode;

    if (editingPostStatus !== 'published' && effectiveMode === 'scheduled') {
      const check = getScheduleValidation();
      if (!check.valid) {
        Alert.alert('Data inválida', check.message);
        return;
      }
    }

    try {
      setIsSubmitting(true);

      const formData = new FormData();
      formData.append('titulo', title.trim());
      formData.append('conteudo', finalContent.trim());
      if (editingPostStatus !== 'published') {
        formData.append('desired_mode', effectiveMode);
        if (effectiveMode === 'scheduled' && scheduleYmd) {
          formData.append('scheduled_for', new Date(`${scheduleYmd}T${scheduleTime || '09:00'}:00-03:00`).toISOString());
        }
      }

      if (imageUri) {
        const filename = imageName || imageUri.split('/').pop() || 'capa.jpg';
        const match = /\.(\w+)$/.exec(filename);
        const ext = match ? match[1].toLowerCase() : 'jpg';
        const type = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';

        formData.append('imagem', {
          uri: imageUri,
          name: filename,
          type: type,
        } as any);
      } else if (existingImageUrl) {
        formData.append('imagem_url', existingImageUrl);
      } else {
        formData.append('imagem_url', '');
      }

      let targetFilterAfterSave = activeFilter;

      if (editingPostId) {
        const putRes = await api.put(`/api/psychologists/me/posts/${editingPostId}`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        const updatedStatus = putRes.data?.post?.status;
        if (updatedStatus === 'scheduled') {
          showToast(`🗓️ Post agendado para ${formatScheduleShortBr(scheduleYmd, scheduleTime)}!`);
          targetFilterAfterSave = 'scheduled';
          setActiveFilter('scheduled');
        } else if (updatedStatus === 'published' && editingPostStatus !== 'published') {
          showToast('🚀 Post publicado com sucesso no Blog Yelo!');
        } else {
          showToast('Seu post foi atualizado com sucesso! 🎉');
        }
      } else {
        const postRes = await api.post('/api/psychologists/me/posts', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        if (postRes.data?.scheduled || postRes.data?.status === 'scheduled') {
          showToast(`🗓️ Post agendado para ${formatScheduleShortBr(scheduleYmd, scheduleTime)}!`);
          targetFilterAfterSave = 'scheduled';
          setActiveFilter('scheduled');
        } else {
          showToast('Post publicado com sucesso no Blog Yelo! 🚀');
        }
      }

      setModalVisible(false);
      fetchPosts(1, false, targetFilterAfterSave);
      fetchQuota();
    } catch (e: any) {
      if (!e?.response) {
        Alert.alert(
          'Falha de conexão',
          'Não foi possível enviar seu post agora. Verifique sua internet ou tente uma imagem menor (JPG/PNG) e toque em salvar novamente — seu texto foi mantido.'
        );
      } else {
        Alert.alert('Erro', e.response?.data?.error || 'Não foi possível salvar o post.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Publicar manualmente um Rascunho Salvo
  const handlePublishDraft = (post: Post) => {
    if (!quota.canPublishToday) {
      Alert.alert(
        'Limite diário atingido',
        `Você já publicou seu artigo de hoje. Acesse novamente a partir de ${quota.nextPublishDateBr || 'amanhã'} para publicar este post.`
      );
      return;
    }

    Alert.alert(
      'Publicar Post Agora',
      `Deseja publicar o artigo "${post.titulo}" no Blog Yelo agora?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Publicar agora',
          onPress: async () => {
            try {
              setPublishingPostId(post.id);
              await api.post(`/api/psychologists/me/posts/${post.id}/publish`);
              showToast('Post publicado com sucesso no Blog Yelo! 🚀');
              setPreviewPost(null);
              fetchPosts(1, false);
              fetchQuota();
            } catch (e: any) {
              Alert.alert('Erro', e.response?.data?.error || 'Não foi possível publicar o post.');
              fetchQuota();
            } finally {
              setPublishingPostId(null);
            }
          },
        },
      ]
    );
  };

  // Excluir Post com Confirmação
  const handleDeletePost = (post: Post) => {
    Alert.alert(
      'Excluir Post',
      `Tem certeza que deseja apagar o post "${post.titulo}"?\nEssa ação não pode ser desfeita.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: async () => {
            try {
              const res = await api.delete(`/api/psychologists/me/posts/${post.id}`);
              if (res.data?.pointsDeducted) {
                showToast(`Post excluído. Você perdeu ${res.data.pointsDeducted} XP.`);
              } else {
                showToast('Post excluído com sucesso.');
              }
              fetchPosts(1, false);
              fetchQuota();
            } catch (e: any) {
              Alert.alert('Erro', e.response?.data?.error || 'Erro ao excluir post.');
            }
          },
        },
      ]
    );
  };

  return (
    <View style={styles.container}>
      <YeloScrollView
        style={{ flex: 1 }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 120 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#1B4332']} />
        }
      >
        {/* HERO HEADER */}
        <View style={styles.heroCard}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
            <TouchableOpacity
              onPress={() => router.back()}
              style={styles.backButton}
              activeOpacity={0.8}
            >
              <Feather name="arrow-left" size={20} color="#ffffff" />
            </TouchableOpacity>

            <View style={styles.heroBadge}>
              <Text style={{ fontSize: 13 }}>🌿</Text>
              <Text style={styles.heroBadgeText}>Produção de Conteúdo & Artigos</Text>
            </View>
          </View>

          <Text style={styles.heroTitle}>Meus Posts ✍️</Text>
          <Text style={styles.heroSubtitle}>
            Compartilhe suas ideias e reflexões clínicas! Posts autênticos geram identificação, autoridade e confiança para novos pacientes.
          </Text>
        </View>

        {/* WIDGET: TEMAS EM ALTA */}
        <View style={styles.widgetTemas}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
            <View style={styles.iconBoxAmber}>
              <Text style={{ fontSize: 18 }}>💡</Text>
            </View>
            <Text style={styles.widgetTemasTitle}>Temas em Alta</Text>
          </View>

          <Text style={styles.widgetTemasSubtitle}>
            Inspire-se nos assuntos mais buscados pelos pacientes na plataforma para criar seu próximo post.
          </Text>

          <View style={styles.sugestoesGrid}>
            {sugestoes.map((tema, idx) => (
              <TouchableOpacity
                key={idx}
                onPress={() => handleOpenNewPost(tema)}
                style={styles.sugestaoPill}
                activeOpacity={0.75}
              >
                <Text style={styles.sugestaoPillText}>✍️ {tema}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* SEÇÃO: SEUS POSTS */}
        <View style={{ marginHorizontal: 20 }}>
          <View style={styles.sectionHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={styles.iconBoxGreen}>
                <Text style={{ fontSize: 18 }}>📚</Text>
              </View>
              <Text style={styles.sectionTitle}>Seus Posts</Text>
            </View>

            <TouchableOpacity
              onPress={() => handleOpenNewPost()}
              style={styles.btnNovoPost}
              activeOpacity={0.85}
            >
              <Text style={styles.btnNovoPostPlus}>+</Text>
              <Text style={styles.btnNovoPostText}>Escrever Novo Post</Text>
            </TouchableOpacity>
          </View>

          {/* FILTROS SEGMENTADOS ESTILO APP */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterTrack}
            style={{ marginBottom: 16 }}
          >
            {(
              [
                { key: 'all', label: 'Todos', count: quota.loaded ? quota.totalCount : posts.length },
                {
                  key: 'published',
                  label: 'Publicados',
                  count: quota.loaded
                    ? quota.publishedCount
                    : posts.filter((p) => p.status !== 'draft' && p.status !== 'scheduled').length,
                },
                {
                  key: 'scheduled',
                  label: '🗓️ Agendados',
                  count: quota.loaded
                    ? quota.scheduledCount
                    : posts.filter((p) => p.status === 'scheduled').length,
                },
                ...(quota.draftCount > 0 || posts.some((p) => p.status === 'draft')
                  ? [
                      {
                        key: 'draft' as const,
                        label: 'Rascunhos',
                        count: quota.loaded ? quota.draftCount : posts.filter((p) => p.status === 'draft').length,
                      },
                    ]
                  : []),
              ] as const
            ).map((tab) => {
              const isActive = activeFilter === tab.key;
              return (
                <TouchableOpacity
                  key={tab.key}
                  onPress={() => handleSelectFilter(tab.key)}
                  activeOpacity={0.85}
                  style={[styles.filterPill, isActive && styles.filterPillActive]}
                >
                  <Text style={[styles.filterPillText, isActive && styles.filterPillTextActive]} numberOfLines={1}>
                    {tab.label}
                  </Text>
                  <View style={[styles.filterCountBadge, isActive && styles.filterCountBadgeActive]}>
                    <Text style={[styles.filterCountText, isActive && styles.filterCountTextActive]}>
                      {tab.count}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* LISTA DE POSTS */}
          {isLoading && !refreshing ? (
            <View style={styles.loaderBox}>
              <ActivityIndicator size="large" color="#1B4332" />
              <Text style={styles.loaderText}>Carregando seus posts...</Text>
            </View>
          ) : posts.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={{ fontSize: 44, marginBottom: 12 }}>
                {activeFilter === 'scheduled' ? '🗓️' : '📝'}
              </Text>
              <Text style={styles.emptyTitle}>
                {activeFilter === 'scheduled'
                  ? 'Nenhum post agendado ainda.'
                  : activeFilter === 'draft'
                    ? 'Nenhum rascunho salvo.'
                    : 'Você ainda não tem posts publicados.'}
              </Text>
              <Text style={styles.emptySubtitle}>
                {activeFilter === 'scheduled'
                  ? 'Programe seus próximos artigos com antecedência para manter seu blog ativo todos os dias.'
                  : 'Compartilhar ideias e reflexões ajuda visitantes a conhecerem como você pensa e trabalha.'}
              </Text>
              <TouchableOpacity
                onPress={() => handleOpenNewPost(undefined, activeFilter === 'scheduled')}
                style={styles.btnEmptyCreate}
                activeOpacity={0.85}
              >
                <Text style={styles.btnEmptyCreateText}>
                  {activeFilter === 'scheduled' ? '🗓️ Agendar Primeiro Post' : '+ Escrever Primeiro Post'}
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            posts.map(post => {
              const fullImageUrl = resolveImageUrl(post.imagem_url);
              const isScheduled = post.status === 'scheduled';
              const isDraftOnly = post.status === 'draft';
              const isUnpublished = isDraftOnly || isScheduled;
              const nextBr = quota.nextPublishDateBr || 'amanhã';
              const scheduledLabel = formatPostScheduleLabel(post);
              const dataFormatada = formatDate(post.createdAt || post.created_at);
              const excerpt = stripHtml(post.conteudo);

              return (
                <TouchableOpacity
                  key={post.id}
                  onPress={() => setPreviewPost(post)}
                  activeOpacity={0.92}
                  style={styles.postCard}
                >
                  {isScheduled ? (
                    <View style={styles.scheduledPill}>
                      <Text style={styles.scheduledPillText}>
                        🗓️ Agendado para {scheduledLabel}
                      </Text>
                    </View>
                  ) : isDraftOnly ? (
                    <View style={quota.canPublishToday ? styles.draftReadyPill : styles.scheduledPill}>
                      <Text style={quota.canPublishToday ? styles.draftReadyPillText : styles.scheduledPillText}>
                        {quota.canPublishToday
                          ? '📝 Rascunho salvo • Pronto para publicar'
                          : `📝 Salvo como rascunho • Libera em ${nextBr}`}
                      </Text>
                    </View>
                  ) : null}

                  {/* Capa do Post (se houver) */}
                  {fullImageUrl ? (
                    <View style={styles.postImageWrapper}>
                      <Image
                        source={{ uri: fullImageUrl }}
                        style={styles.postImage}
                        resizeMode="cover"
                      />
                    </View>
                  ) : null}

                  {/* Título */}
                  <Text style={styles.postTitle}>{post.titulo}</Text>

                  {/* Resumo do Conteúdo */}
                  {excerpt ? (
                    <Text style={styles.postExcerpt} numberOfLines={3}>
                      {excerpt}
                    </Text>
                  ) : null}

                  {/* Metadados: Data e Curtidas */}
                  <View style={styles.postMetaRow}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                      <Text style={styles.postDate}>
                        {isScheduled
                          ? `⏰ Publicação automática em ${scheduledLabel}`
                          : isDraftOnly
                            ? (quota.canPublishToday
                                ? '✨ Disponível para publicação hoje'
                                : `⏳ Aguardando sua publicação a partir de ${nextBr}`)
                            : `📅 ${dataFormatada}`}
                      </Text>
                    </View>
                    {!isUnpublished && (
                      <View style={styles.postLikes}>
                        <Feather name="heart" size={14} color="#e63946" />
                        <Text style={styles.postLikesText}>{post.curtidas || 0}</Text>
                      </View>
                    )}
                  </View>

                  {/* Grupo de Ações: Publicar, Reagendar/Agendar, Editar e Excluir */}
                  <View style={styles.postActionsGroup}>
                    {isUnpublished && (
                      <TouchableOpacity
                        onPress={() => handlePublishDraft(post)}
                        disabled={publishingPostId === post.id}
                        style={quota.canPublishToday ? styles.btnAcaoPublicar : styles.btnAcaoPublicarLocked}
                        activeOpacity={0.85}
                      >
                        {publishingPostId === post.id ? (
                          <ActivityIndicator size="small" color="#ffffff" />
                        ) : (
                          <Text
                            numberOfLines={1}
                            style={quota.canPublishToday ? styles.btnAcaoPublicarText : styles.btnAcaoPublicarLockedText}
                          >
                            {quota.canPublishToday ? '🚀 Publicar agora' : `⏳ Libera em ${nextBr}`}
                          </Text>
                        )}
                      </TouchableOpacity>
                    )}

                    {isUnpublished && (
                      <TouchableOpacity
                        onPress={() => handleOpenEditPost(post, true)}
                        style={styles.btnAcaoReagendar}
                        activeOpacity={0.8}
                      >
                        <Text numberOfLines={1} style={styles.btnAcaoReagendarText}>
                          {isScheduled ? '🗓️ Reagendar' : '🗓️ Agendar'}
                        </Text>
                      </TouchableOpacity>
                    )}

                    <TouchableOpacity
                      onPress={() => handleOpenEditPost(post, false)}
                      style={styles.btnAcaoEditar}
                      activeOpacity={0.8}
                    >
                      <Feather name="edit-2" size={13} color="#166534" />
                      <Text numberOfLines={1} style={styles.btnAcaoEditarText}>Editar</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => handleDeletePost(post)}
                      style={styles.btnAcaoExcluir}
                      activeOpacity={0.8}
                    >
                      <Feather name="trash-2" size={13} color="#b91c1c" />
                      <Text numberOfLines={1} style={styles.btnAcaoExcluirText}>Excluir</Text>
                    </TouchableOpacity>
                  </View>
                </TouchableOpacity>
              );
            })
          )}

          {/* BOTÃO MOSTRAR MAIS */}
          {hasMore && !isLoading && (
            <View style={{ alignItems: 'center', marginTop: 12, marginBottom: 20 }}>
              <TouchableOpacity
                onPress={handleLoadMore}
                disabled={isLoadingMore}
                style={styles.btnLoadMore}
                activeOpacity={0.8}
              >
                {isLoadingMore ? (
                  <ActivityIndicator size="small" color="#1B4332" />
                ) : (
                  <Text style={styles.btnLoadMoreText}>Mostrar mais</Text>
                )}
              </TouchableOpacity>
            </View>
          )}
        </View>
      </YeloScrollView>

      {/* MODAL: NOVO / EDITAR POST (BOTTOM SHEET YELO COM ANIMAÇÃO NATIVA DE TECLADO) */}
      <Modal
        visible={modalVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => {
          Keyboard.dismiss();
          setModalVisible(false);
        }}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => {
              Keyboard.dismiss();
              setModalVisible(false);
            }}
          />
          <Animated.View
            style={[
              styles.bottomSheetCard,
              { paddingBottom: sheetBottomAnim }
            ]}
          >
            {/* Header do Modal */}
            <Pressable onPress={() => Keyboard.dismiss()} style={styles.modalHeader}>
              <View style={styles.sheetDragHandle} />
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingBottom: 10 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                  <View style={styles.modalIconBox}>
                    <Text style={{ fontSize: 18 }}>📝</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.modalHeaderTitle}>{modalActionTitle}</Text>
                    <Text style={styles.modalHeaderSubtitle} numberOfLines={1}>
                      Compartilhe com naturalidade sua visão clínica.
                    </Text>
                  </View>
                </View>

                <TouchableOpacity
                  onPress={() => {
                    Keyboard.dismiss();
                    setModalVisible(false);
                  }}
                  style={styles.modalCloseButton}
                  activeOpacity={0.7}
                >
                  <Feather name="x" size={18} color="#666666" />
                </TouchableOpacity>
              </View>
            </Pressable>

            {/* Scroll do Formulário com altura responsiva */}
            <ScrollView
              ref={formScrollRef}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="interactive"
              showsVerticalScrollIndicator={false}
              style={{ flexGrow: 0, flexShrink: 1 }}
              contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: 14 }}
            >

              {/* Campo: Título do Post */}
              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>TÍTULO DO POST *</Text>
                <TextInput
                  value={title}
                  onChangeText={setTitle}
                  maxLength={50}
                  placeholder="Ex: A importância da terapia..."
                  placeholderTextColor="#9ca3af"
                  autoCorrect={true}
                  spellCheck={true}
                  autoCapitalize="sentences"
                  style={styles.inputTextInput}
                />
                <Text
                  style={[
                    styles.charCounter,
                    title.length >= 50 ? { color: '#e63946', fontWeight: 'bold' } : {},
                  ]}
                >
                  {title.length}/50 caracteres
                </Text>
              </View>

              {/* Campo: Capa do Post */}
              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>CAPA DO POST</Text>
                {imageUri || existingImageUrl ? (
                  <View style={styles.imageSelectedBox}>
                    <Image
                      source={{ uri: imageUri || resolveImageUrl(existingImageUrl) || '' }}
                      style={styles.imagePreviewThumb}
                      resizeMode="cover"
                    />
                    <View style={{ flex: 1, marginHorizontal: 10 }}>
                      <Text style={styles.imageSelectedName} numberOfLines={1}>
                        {imageName || (imageUri ? 'Nova imagem selecionada' : 'Capa atual do post')}
                      </Text>
                      <TouchableOpacity onPress={handlePickImage} activeOpacity={0.7}>
                        <Text style={styles.imageChangeText}>Alterar foto</Text>
                      </TouchableOpacity>
                    </View>
                    <TouchableOpacity
                      onPress={handleRemoveImage}
                      style={styles.imageRemoveBtn}
                      activeOpacity={0.7}
                    >
                      <Feather name="trash-2" size={16} color="#d32f2f" />
                    </TouchableOpacity>
                  </View>
                ) : (
                  <TouchableOpacity
                    onPress={handlePickImage}
                    style={styles.imageUploadPlaceholder}
                    activeOpacity={0.75}
                  >
                    <Feather name="paperclip" size={16} color="#6b7280" />
                    <Text style={styles.imageUploadText}>
                      Nenhuma imagem selecionada...
                    </Text>
                  </TouchableOpacity>
                )}
              </View>

              {/* Campo: Conteúdo com Barra de Formatação na PARTE SUPERIOR */}
              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>CONTEÚDO *</Text>

                {/* Caixa Unificada do Editor */}
                <View style={styles.editorBoxContainer}>
                  {/* Barra de Ferramentas de Formatação (PARTE SUPERIOR) */}
                  <View style={styles.editorToolbarTop}>
                    {/* Seletor Normal / Título */}
                    <TouchableOpacity
                      onPress={() => setShowHeaderOptions(prev => !prev)}
                      style={styles.toolbarDropdown}
                      activeOpacity={0.7}
                    >
                      <Text style={styles.toolbarDropdownText}>{currentHeader}</Text>
                      <Feather name="chevron-down" size={12} color="#4b5563" style={{ marginLeft: 2 }} />
                    </TouchableOpacity>

                    <View style={styles.toolbarDivider} />

                    {/* B (Negrito) */}
                    <TouchableOpacity
                      onPress={() => applyFormat('bold')}
                      style={styles.toolbarBtn}
                      activeOpacity={0.6}
                    >
                      <Text style={styles.toolbarBoldText}>B</Text>
                    </TouchableOpacity>

                    {/* I (Itálico) */}
                    <TouchableOpacity
                      onPress={() => applyFormat('italic')}
                      style={styles.toolbarBtn}
                      activeOpacity={0.6}
                    >
                      <Text style={styles.toolbarItalicText}>I</Text>
                    </TouchableOpacity>

                    {/* U (Sublinhado) */}
                    <TouchableOpacity
                      onPress={() => applyFormat('underline')}
                      style={styles.toolbarBtn}
                      activeOpacity={0.6}
                    >
                      <Text style={styles.toolbarUnderlineText}>U</Text>
                    </TouchableOpacity>

                    {/* S (Tachado) */}
                    <TouchableOpacity
                      onPress={() => applyFormat('strike')}
                      style={styles.toolbarBtn}
                      activeOpacity={0.6}
                    >
                      <Text style={styles.toolbarStrikeText}>S</Text>
                    </TouchableOpacity>

                    <View style={styles.toolbarDivider} />

                    {/* Lista Numerada 1. */}
                    <TouchableOpacity
                      onPress={() => applyFormat('number')}
                      style={styles.toolbarBtn}
                      activeOpacity={0.6}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <Text style={{ fontSize: 9, fontWeight: '700', color: '#374151', marginRight: 1 }}>1</Text>
                        <Feather name="list" size={13} color="#374151" />
                      </View>
                    </TouchableOpacity>

                    {/* Lista Marcadores • */}
                    <TouchableOpacity
                      onPress={() => applyFormat('bullet')}
                      style={styles.toolbarBtn}
                      activeOpacity={0.6}
                    >
                      <Feather name="list" size={14} color="#374151" />
                    </TouchableOpacity>

                    <View style={styles.toolbarDivider} />

                    {/* Link */}
                    <TouchableOpacity
                      onPress={() => applyFormat('link')}
                      style={styles.toolbarBtn}
                      activeOpacity={0.6}
                    >
                      <Feather name="link" size={13} color="#374151" />
                    </TouchableOpacity>

                    {/* Limpar Formatação Tx */}
                    <TouchableOpacity
                      onPress={() => applyFormat('clean')}
                      style={styles.toolbarBtn}
                      activeOpacity={0.6}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
                        <Text style={{ fontSize: 13, fontWeight: 'bold', color: '#374151' }}>T</Text>
                        <Text style={{ fontSize: 9, fontWeight: 'bold', color: '#6b7280' }}>x</Text>
                      </View>
                    </TouchableOpacity>
                  </View>

                  {/* Dropdown Menu Flutuante para Seleção de Títulos */}
                  {showHeaderOptions && (
                    <View style={styles.headerDropdownMenu}>
                      <TouchableOpacity
                        onPress={() => {
                          setCurrentHeader('Normal');
                          setShowHeaderOptions(false);
                          applyFormat('clean');
                        }}
                        style={styles.headerDropdownItem}
                      >
                        <Text style={[styles.headerDropdownItemText, currentHeader === 'Normal' && styles.headerDropdownItemActive]}>
                          Normal
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => {
                          setCurrentHeader('Título 2');
                          setShowHeaderOptions(false);
                          applyFormat('h2');
                        }}
                        style={styles.headerDropdownItem}
                      >
                        <Text style={[styles.headerDropdownItemText, currentHeader === 'Título 2' && styles.headerDropdownItemActive, { fontSize: 14, fontWeight: 'bold' }]}>
                          Título 2 (H2)
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => {
                          setCurrentHeader('Título 3');
                          setShowHeaderOptions(false);
                          applyFormat('h3');
                        }}
                        style={styles.headerDropdownItem}
                      >
                        <Text style={[styles.headerDropdownItemText, currentHeader === 'Título 3' && styles.headerDropdownItemActive, { fontSize: 13, fontWeight: '600' }]}>
                          Título 3 (H3)
                        </Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  {/* Editor Rich Text Formatado Visualmente (WYSIWYG sem tags brutas) */}
                  <YeloRichEditor
                    ref={editorRef}
                    initialContent={content}
                    placeholder="Comece a escrever seu post aqui..."
                    onChange={(html) => {
                      setContent(html);
                    }}
                    onFocus={() => {
                      setShowHeaderOptions(false);
                      setTimeout(() => {
                        formScrollRef.current?.scrollToEnd({ animated: true });
                      }, 100);
                    }}
                    minHeight={220}
                  />
                </View>

                {/* Botão IA sem pílula (somente texto + emoji à direita, abaixo do editor) */}
                <View style={styles.aiTextActionRow}>
                  <TouchableOpacity
                    onPress={handleOptimizeAI}
                    disabled={isOptimizing}
                    activeOpacity={0.7}
                    style={styles.aiTextActionBtn}
                  >
                    {isOptimizing ? (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                        <ActivityIndicator size="small" color="#166534" />
                        <Text style={styles.aiTextActionLabel}>Revisando...</Text>
                      </View>
                    ) : (
                      <Text style={styles.aiTextActionLabel}>✨ Revisar Ortografia (IA)</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </View>

              {/* BLOCO: PROGRAMAÇÃO DE PUBLICAÇÃO */}
              {editingPostStatus !== 'published' && (() => {
                const isLegacyDraftEdit = editingPostStatus === 'draft';
                const isScheduleOnlyToday = !quota.canPublishToday && !isLegacyDraftEdit;
                const validation = publishMode === 'scheduled' ? getScheduleValidation() : null;

                return (
                  <View style={styles.publishBox}>
                    <Text style={styles.publishBoxTitle}>
                      {isScheduleOnlyToday ? '🗓️ Agendar publicação automática' : 'Quando publicar?'}
                    </Text>
                    <Text style={styles.publishBoxSub}>
                      {isScheduleOnlyToday
                        ? `Você já publicou hoje (1 post/dia). Escolha abaixo uma data a partir de ${quota.nextPublishDateBr || 'amanhã'} para publicar automaticamente.`
                        : 'Você pode publicar até 1 post por dia. Publique agora ou agende para outra data.'}
                    </Text>

                    {!isScheduleOnlyToday && (
                      <View style={{ gap: 8, marginTop: 10 }}>
                        {quota.canPublishToday && (
                          <TouchableOpacity
                            onPress={() => setPublishMode('now')}
                            activeOpacity={0.85}
                            style={[styles.modeCard, publishMode === 'now' && styles.modeCardActiveNow]}
                          >
                            <Text style={{ fontSize: 18 }}>🚀</Text>
                            <View style={{ flex: 1 }}>
                              <Text style={styles.modeCardTitle}>Publicar agora</Text>
                              <Text style={styles.modeCardSub}>Entra no ar imediatamente</Text>
                            </View>
                          </TouchableOpacity>
                        )}

                        <TouchableOpacity
                          onPress={() => setPublishMode('scheduled')}
                          activeOpacity={0.85}
                          style={[styles.modeCard, publishMode === 'scheduled' && styles.modeCardActiveSched]}
                        >
                          <Text style={{ fontSize: 18 }}>🗓️</Text>
                          <View style={{ flex: 1 }}>
                            <Text
                              style={[
                                styles.modeCardTitle,
                                publishMode === 'scheduled' && { color: '#92400e' },
                              ]}
                            >
                              Agendar data
                            </Text>
                            <Text style={styles.modeCardSub}>Publicação automática</Text>
                          </View>
                        </TouchableOpacity>

                        {isLegacyDraftEdit && (
                          <TouchableOpacity
                            onPress={() => setPublishMode('draft')}
                            activeOpacity={0.85}
                            style={[styles.modeCard, publishMode === 'draft' && styles.modeCardActiveNow]}
                          >
                            <Text style={{ fontSize: 18 }}>📝</Text>
                            <View style={{ flex: 1 }}>
                              <Text style={styles.modeCardTitle}>Manter rascunho</Text>
                              <Text style={styles.modeCardSub}>Salvar alterações sem agendar</Text>
                            </View>
                          </TouchableOpacity>
                        )}
                      </View>
                    )}

                    {(publishMode === 'scheduled' || isScheduleOnlyToday) && (
                      <View style={styles.schedulePanel}>
                        <Text style={styles.quickSlotsLabel}>Sugestões rápidas:</Text>
                        <ScrollView
                          horizontal
                          showsHorizontalScrollIndicator={false}
                          contentContainerStyle={{ gap: 8, paddingVertical: 2 }}
                          style={{ marginBottom: 12 }}
                        >
                          {[
                            { id: 'tomorrow-09', label: 'Amanhã às 09:00', getYmd: () => addDaysBrtYmd(1) },
                            { id: 'plus2-09', label: 'Em 2 dias às 09:00', getYmd: () => addDaysBrtYmd(2) },
                            { id: 'next-mon-09', label: 'Próx. segunda às 09:00', getYmd: () => getNextMondayBrtYmd() },
                          ].map((slot) => {
                            const isSelected = activeQuickSlot === slot.id;
                            return (
                              <TouchableOpacity
                                key={slot.id}
                                onPress={() => {
                                  setScheduleYmd(slot.getYmd());
                                  setScheduleTime('09:00');
                                  setActiveQuickSlot(slot.id);
                                }}
                                activeOpacity={0.8}
                                style={[styles.quickSlotChip, isSelected && styles.quickSlotChipActive]}
                              >
                                <Text style={[styles.quickSlotText, isSelected && styles.quickSlotTextActive]} numberOfLines={1}>
                                  {slot.label}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </ScrollView>

                        {/* DATA E HORÁRIO LADO A LADO */}
                        <View style={styles.scheduleInputsRow}>
                          <View style={{ flex: 1.35, minWidth: 0 }}>
                            <Text style={styles.scheduleFieldLabel} numberOfLines={1}>
                              DATA DA PUBLICAÇÃO *
                            </Text>
                            <TouchableOpacity
                              onPress={() => setShowDatePickerModal(true)}
                              activeOpacity={0.8}
                              style={styles.scheduleDateBtn}
                            >
                              <Feather name="calendar" size={15} color="#1B4332" />
                              <Text style={styles.scheduleDateBtnText} numberOfLines={1}>
                                {formatYmdSlash(scheduleYmd)}
                              </Text>
                            </TouchableOpacity>
                          </View>

                          <View style={{ flex: 0.95, minWidth: 0 }}>
                            <Text style={styles.scheduleFieldLabel} numberOfLines={1}>
                              HORÁRIO (BRT) *
                            </Text>
                            <NativeTimePicker
                              time={scheduleTime}
                              onChangeTime={(hhmm) => {
                                setScheduleTime(hhmm);
                                setActiveQuickSlot(null);
                              }}
                              label=""
                              style={{ width: '100%' }}
                            />
                          </View>
                        </View>

                        {validation && (
                          <View
                            style={[
                              styles.scheduleFeedbackBox,
                              validation.level === 'warning' && styles.scheduleFeedbackWarn,
                              validation.level === 'error' && styles.scheduleFeedbackError,
                            ]}
                          >
                            <Text
                              style={[
                                styles.scheduleFeedbackText,
                                validation.level === 'warning' && { color: '#92400e' },
                                validation.level === 'error' && { color: '#b91c1c' },
                              ]}
                            >
                              {validation.message}
                            </Text>
                          </View>
                        )}
                      </View>
                    )}
                  </View>
                );
              })()}
            </ScrollView>

            {/* Ações do Rodapé: Cancelar + Publicar / Agendar */}
            <View style={styles.modalFooterPinned}>
              <TouchableOpacity
                onPress={() => {
                  Keyboard.dismiss();
                  setModalVisible(false);
                }}
                style={[styles.btnCancelModal, { flex: 1, alignItems: 'center' }]}
                activeOpacity={0.75}
              >
                <Text style={styles.btnCancelModalText} numberOfLines={1}>Cancelar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleSavePost}
                disabled={isSubmitting}
                style={[styles.btnSaveModal, { flex: 1.5, alignItems: 'center' }]}
                activeOpacity={0.85}
              >
                {isSubmitting ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <Text style={styles.btnSaveModalText} numberOfLines={1}>
                    {editingPostStatus === 'published'
                      ? 'Salvar Alterações'
                      : publishMode === 'scheduled' || !quota.canPublishToday
                        ? scheduleYmd
                          ? `🗓️ Agendar (${formatScheduleShortBr(scheduleYmd, scheduleTime)})`
                          : '🗓️ Agendar Post'
                        : publishMode === 'draft'
                          ? '💾 Salvar Rascunho'
                          : '🚀 Publicar Post'}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </Animated.View>
        </View>
      </Modal>

      {/* MODAL: PREVIEW / VISUALIZAÇÃO DO POST COMPLETO */}
      <Modal
        visible={!!previewPost}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setPreviewPost(null)}
      >
        <View style={{ flex: 1, backgroundColor: '#ffffff' }}>
          {/* Header do Preview */}
          <View style={styles.previewHeader}>
            <View style={styles.sheetDragHandle} />
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingBottom: 15 }}>
              <Text style={styles.previewHeaderTitle}>Visualizar Post</Text>
              <TouchableOpacity
                onPress={() => setPreviewPost(null)}
                style={styles.modalCloseButton}
                activeOpacity={0.7}
              >
                <Feather name="x" size={18} color="#666666" />
              </TouchableOpacity>
            </View>
          </View>

          {previewPost && (
            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={{ padding: 22, paddingBottom: 50 }}
              showsVerticalScrollIndicator={false}
            >
              {/* Capa */}
              {previewPost.imagem_url ? (
                <View style={styles.previewImageWrapper}>
                  <Image
                    source={{ uri: resolveImageUrl(previewPost.imagem_url) || '' }}
                    style={styles.previewImage}
                    resizeMode="cover"
                  />
                </View>
              ) : null}

              {/* Título */}
              <Text style={styles.previewTitle}>{previewPost.titulo}</Text>

              {/* Data & Curtidas */}
              <View style={styles.previewMetaRow}>
                <Text style={styles.previewDate}>
                  {previewPost.status === 'scheduled'
                    ? `🗓️ Agendado para ${formatPostScheduleLabel(previewPost)}`
                    : previewPost.status === 'draft'
                      ? (quota.canPublishToday
                          ? '📝 Rascunho salvo • Pronto para publicar hoje'
                          : `📝 Rascunho salvo • Libera em ${quota.nextPublishDateBr || 'amanhã'}`)
                      : `📅 ${formatDate(previewPost.createdAt || previewPost.created_at)}`}
                </Text>
                {!(previewPost.status === 'draft' || previewPost.status === 'scheduled') && (
                  <View style={styles.postLikes}>
                    <Feather name="heart" size={14} color="#e63946" />
                    <Text style={styles.postLikesText}>{previewPost.curtidas || 0} curtidas</Text>
                  </View>
                )}
              </View>

              {/* Conteúdo Completo Formatado (Sem tags visíveis) */}
              <View style={{ minHeight: 220, width: '100%', marginVertical: 10 }}>
                {(() => {
                  const WebViewComp = WebView as any;
                  return (
                    <WebViewComp
                      originWhitelist={['*']}
                      source={{
                        html: `
                          <!DOCTYPE html>
                          <html>
                          <head>
                            <meta charset="utf-8">
                            <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
                            <style>
                              body {
                                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
                                font-size: 15px;
                                line-height: 1.65;
                                color: #333333;
                                margin: 0;
                                padding: 0;
                                background-color: transparent;
                              }
                              h1, h2 { font-size: 1.25rem; color: #1B4332; margin: 16px 0 8px 0; font-weight: 700; }
                              h3, h4 { font-size: 1.1rem; color: #1B4332; margin: 14px 0 6px 0; font-weight: 600; }
                              p { margin: 0 0 12px 0; }
                              ul, ol { margin: 6px 0 12px 0; padding-left: 24px; }
                              li { margin-bottom: 5px; }
                              b, strong { font-weight: 700; color: #111827; }
                              i, em { font-style: italic; }
                              u { text-decoration: underline; }
                              s { text-decoration: line-through; }
                              a { color: #1B4332; text-decoration: underline; }
                              blockquote { border-left: 3px solid #1B4332; margin: 10px 0; padding: 4px 0 4px 14px; color: #4b5563; font-style: italic; background: #f8fafc; }
                            </style>
                          </head>
                          <body>${previewPost.conteudo || ''}</body>
                          </html>
                        `
                      }}
                      scrollEnabled={false}
                      style={{ backgroundColor: 'transparent', minHeight: 320, width: '100%' }}
                    />
                  );
                })()}
              </View>

              {/* Ações Rápidas */}
              {(previewPost.status === 'draft' || previewPost.status === 'scheduled') && (
                <View style={{ marginTop: 24, gap: 10 }}>
                  <TouchableOpacity
                    onPress={() => handlePublishDraft(previewPost)}
                    disabled={publishingPostId === previewPost.id}
                    style={quota.canPublishToday ? styles.btnPreviewPublicar : styles.btnPreviewPublicarLocked}
                    activeOpacity={0.85}
                  >
                    {publishingPostId === previewPost.id ? (
                      <ActivityIndicator size="small" color="#ffffff" />
                    ) : (
                      <Text style={quota.canPublishToday ? styles.btnPreviewPublicarText : styles.btnPreviewPublicarLockedText}>
                        {quota.canPublishToday
                          ? '🚀 Publicar Post Agora no Blog'
                          : `⏳ Disponível para publicar em ${quota.nextPublishDateBr || 'amanhã'}`}
                      </Text>
                    )}
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => {
                      const postToReschedule = previewPost;
                      setPreviewPost(null);
                      handleOpenEditPost(postToReschedule, true);
                    }}
                    style={[styles.btnAcaoReagendar, { paddingVertical: 12, justifyContent: 'center' }]}
                    activeOpacity={0.85}
                  >
                    <Text style={[styles.btnAcaoReagendarText, { fontSize: 13.5 }]}>
                      {previewPost.status === 'scheduled' ? '🗓️ Reagendar Publicação' : '🗓️ Agendar Publicação'}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}

              <View style={{ flexDirection: 'row', gap: 12, marginTop: (previewPost.status === 'draft' || previewPost.status === 'scheduled') ? 12 : 30, borderTopWidth: 1, borderTopColor: '#f0f0f0', paddingTop: 20 }}>
                <TouchableOpacity
                  onPress={() => {
                    const postToEdit = previewPost;
                    setPreviewPost(null);
                    handleOpenEditPost(postToEdit);
                  }}
                  style={styles.btnPreviewEditar}
                  activeOpacity={0.8}
                >
                  <Feather name="edit-2" size={15} color="#166534" />
                  <Text style={styles.btnPreviewEditarText}>Editar este Post</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setPreviewPost(null)}
                  style={styles.btnPreviewFechar}
                  activeOpacity={0.8}
                >
                  <Text style={styles.btnPreviewFecharText}>Fechar</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          )}
        </View>
      </Modal>

      {/* MODAL: SELETOR DE DATA PARA AGENDAMENTO */}
      <Modal
        visible={showDatePickerModal}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setShowDatePickerModal(false)}
      >
        <View style={styles.calendarOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setShowDatePickerModal(false)} />
          <View style={styles.calendarCard}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <View>
                <Text style={{ fontSize: 17, fontWeight: 'bold', color: '#1B4332' }}>Escolher Data</Text>
                <Text style={{ fontSize: 12, color: '#6b7280' }}>Pontos amarelos indicam dias já agendados</Text>
              </View>
              <TouchableOpacity onPress={() => setShowDatePickerModal(false)} style={styles.modalCloseButton}>
                <Feather name="x" size={18} color="#666666" />
              </TouchableOpacity>
            </View>

            <Calendar
              current={scheduleYmd || addDaysBrtYmd(1)}
              minDate={quota.canPublishToday ? getBrtYmd(new Date()) : addDaysBrtYmd(1)}
              markedDates={(() => {
                const marks: Record<string, any> = {};
                quota.scheduledDates.forEach((d) => {
                  marks[d] = { marked: true, dotColor: '#d97706' };
                });
                if (scheduleYmd) {
                  marks[scheduleYmd] = {
                    ...(marks[scheduleYmd] || {}),
                    selected: true,
                    selectedColor: '#1B4332',
                    selectedTextColor: '#ffffff',
                  };
                }
                return marks;
              })()}
              onDayPress={(day: any) => {
                setScheduleYmd(day.dateString);
                setActiveQuickSlot(null);
                setShowDatePickerModal(false);
              }}
              theme={{
                backgroundColor: '#ffffff',
                calendarBackground: '#ffffff',
                selectedDayBackgroundColor: '#1B4332',
                selectedDayTextColor: '#ffffff',
                todayTextColor: '#1B4332',
                dayTextColor: '#1f2937',
                textDisabledColor: '#d1d5db',
                arrowColor: '#1B4332',
                monthTextColor: '#1B4332',
                textMonthFontWeight: '700',
              }}
            />
          </View>
        </View>
      </Modal>

      {/* Notificação Flutuante em Pílula (Estilo WhatsApp) */}
      <YeloToast message={toastMessage} onDismiss={() => setToastMessage(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },

  // HERO HEADER
  heroCard: {
    marginHorizontal: 20,
    marginTop: 16,
    marginBottom: 20,
    backgroundColor: '#1B4332',
    borderRadius: 20,
    padding: 22,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  backButton: {
    width: 36,
    height: 36,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 50,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  heroBadgeText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFEE8C',
  },
  heroTitle: {
    fontSize: 26,
    fontWeight: 'bold',
    color: '#ffffff',
    marginBottom: 8,
  },
  heroSubtitle: {
    fontSize: 13.5,
    color: 'rgba(255, 255, 255, 0.88)',
    lineHeight: 20,
  },

  // WIDGET: TEMAS EM ALTA
  widgetTemas: {
    marginHorizontal: 20,
    marginBottom: 22,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#fef3c7',
    borderRadius: 20,
    padding: 18,
    shadowColor: '#f59e0b',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  iconBoxAmber: {
    width: 38,
    height: 38,
    backgroundColor: '#fef3c7',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  widgetTemasTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#b45309',
  },
  widgetTemasSubtitle: {
    fontSize: 13,
    color: '#92400e',
    lineHeight: 18,
    marginBottom: 14,
  },
  sugestoesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  sugestaoPill: {
    backgroundColor: 'transparent',
    borderWidth: 1.5,
    borderColor: '#d97706',
    borderRadius: 50,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  sugestaoPillText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#b45309',
  },

  // SEÇÃO SEUS POSTS
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  iconBoxGreen: {
    width: 36,
    height: 36,
    backgroundColor: '#e8f5e9',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  sectionTitle: {
    fontSize: 19,
    fontWeight: 'bold',
    color: '#1B4332',
  },
  btnNovoPost: {
    backgroundColor: '#1B4332',
    borderRadius: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 16,
    paddingVertical: 8,
    shadowColor: '#1B4332',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  btnNovoPostPlus: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: 'bold',
    marginTop: -2,
  },
  btnNovoPostText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: 'bold',
  },
  dailyLimitBanner: {
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fde68a',
    borderLeftWidth: 4,
    borderLeftColor: '#d97706',
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
  },
  dailyLimitBannerText: {
    color: '#92400e',
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '500',
  },
  draftReadyBanner: {
    backgroundColor: '#f0fdf4',
    borderWidth: 1,
    borderColor: '#bbf7d0',
    borderLeftWidth: 4,
    borderLeftColor: '#16a34a',
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
  },
  draftReadyBannerText: {
    color: '#166534',
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '500',
  },
  scheduledPill: {
    alignSelf: 'flex-start',
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fde68a',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    marginBottom: 10,
  },
  scheduledPillText: {
    color: '#b45309',
    fontSize: 11.5,
    fontWeight: '700',
  },
  draftReadyPill: {
    alignSelf: 'flex-start',
    backgroundColor: '#f0fdf4',
    borderWidth: 1,
    borderColor: '#bbf7d0',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    marginBottom: 10,
  },
  draftReadyPillText: {
    color: '#166534',
    fontSize: 11.5,
    fontWeight: '700',
  },
  modalScheduleBanner: {
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fde68a',
    borderLeftWidth: 4,
    borderLeftColor: '#d97706',
    borderRadius: 10,
    padding: 11,
    marginBottom: 14,
  },
  modalScheduleBannerText: {
    color: '#92400e',
    fontSize: 12.5,
    lineHeight: 18,
    fontWeight: '500',
  },

  // LOADER E EMPTY STATE
  loaderBox: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#f0f0f0',
    padding: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loaderText: {
    marginTop: 12,
    fontSize: 14,
    color: '#666666',
  },
  emptyBox: {
    backgroundColor: '#ffffff',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#e9ecef',
    padding: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#1B4332',
    textAlign: 'center',
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 13,
    color: '#666666',
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 18,
  },
  btnEmptyCreate: {
    backgroundColor: '#1B4332',
    borderRadius: 50,
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  btnEmptyCreateText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: 'bold',
  },

  // POST CARD
  postCard: {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#e9ecef',
    borderRadius: 18,
    padding: 18,
    marginBottom: 14,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },
  postImageWrapper: {
    width: '100%',
    height: 140,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#f1f5f9',
    marginBottom: 12,
  },
  postImage: {
    width: '100%',
    height: '100%',
  },
  postTitle: {
    fontSize: 17,
    fontWeight: 'bold',
    color: '#1B4332',
    marginBottom: 6,
    lineHeight: 22,
  },
  postExcerpt: {
    fontSize: 13,
    color: '#555555',
    lineHeight: 19,
    marginBottom: 12,
  },
  postMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  postDate: {
    fontSize: 12,
    color: '#777777',
  },
  postLikes: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  postLikesText: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#e63946',
  },
  postActionsGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    paddingTop: 12,
  },
  btnAcaoPublicar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1B4332',
    borderWidth: 1,
    borderColor: '#1B4332',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 50,
  },
  btnAcaoPublicarText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#ffffff',
  },
  btnAcaoPublicarLocked: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fde68a',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 50,
  },
  btnAcaoPublicarLockedText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#92400e',
  },
  btnAcaoEditar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#f0fdf4',
    borderWidth: 1,
    borderColor: '#bbf7d0',
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 50,
  },
  btnAcaoEditarText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#166534',
  },
  btnAcaoExcluir: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: '#fecaca',
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 50,
  },
  btnAcaoExcluirText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#b91c1c',
  },

  // BOTÃO MOSTRAR MAIS
  btnLoadMore: {
    borderWidth: 1.5,
    borderColor: '#1B4332',
    borderRadius: 50,
    paddingHorizontal: 26,
    paddingVertical: 9,
    backgroundColor: 'transparent',
  },
  btnLoadMoreText: {
    color: '#1B4332',
    fontSize: 13.5,
    fontWeight: 'bold',
  },

  // MODAL BOTTOM SHEET (ESTILO NATIVO YELO)
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  bottomSheetCard: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    maxHeight: '94%',
    flexShrink: 1,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: -4 },
    elevation: 8,
  },
  modalHeader: {
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
    paddingTop: 10,
  },
  sheetDragHandle: {
    width: 44,
    height: 4.5,
    borderRadius: 3,
    backgroundColor: '#e5e7eb',
    alignSelf: 'center',
    marginBottom: 10,
  },
  modalIconBox: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#f0fdf4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalHeaderTitle: {
    fontSize: 17,
    fontWeight: 'bold',
    color: '#1B4332',
  },
  modalHeaderSubtitle: {
    fontSize: 11.5,
    color: '#666666',
  },
  modalCloseButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#f3f4f6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  formGroup: {
    marginBottom: 14,
  },
  formLabel: {
    fontSize: 11,
    fontWeight: 'bold',
    color: '#495057',
    marginBottom: 5,
    letterSpacing: 0.5,
  },
  inputTextInput: {
    backgroundColor: '#f9fafb',
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    color: '#1f2937',
  },
  charCounter: {
    fontSize: 11,
    color: '#6b7280',
    textAlign: 'right',
    marginTop: 4,
  },
  imageUploadPlaceholder: {
    backgroundColor: '#f9fafb',
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  imageUploadText: {
    fontSize: 13,
    color: '#6b7280',
    flex: 1,
  },
  imageSelectedBox: {
    backgroundColor: '#f9fafb',
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 12,
    padding: 8,
    flexDirection: 'row',
    alignItems: 'center',
  },
  imagePreviewThumb: {
    width: 44,
    height: 44,
    borderRadius: 8,
    backgroundColor: '#e5e7eb',
  },
  imageSelectedName: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1f2937',
  },
  imageChangeText: {
    fontSize: 11.5,
    color: '#166534',
    fontWeight: '600',
    marginTop: 2,
  },
  imageRemoveBtn: {
    padding: 8,
  },

  // EDITOR NATIVO COM TOOLBAR NO TOPO
  editorBoxContainer: {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 12,
    overflow: 'hidden',
  },
  editorToolbarTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#f9fafb',
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
    paddingHorizontal: 8,
    paddingVertical: 6,
    minHeight: 40,
  },
  toolbarDropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  toolbarDropdownText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#374151',
  },
  toolbarDivider: {
    width: 1,
    height: 16,
    backgroundColor: '#d1d5db',
    marginHorizontal: 3,
  },
  toolbarBtn: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 5,
  },
  toolbarBoldText: {
    fontSize: 14,
    fontWeight: '900',
    color: '#374151',
  },
  toolbarItalicText: {
    fontSize: 14,
    fontWeight: 'bold',
    fontStyle: 'italic',
    color: '#374151',
  },
  toolbarUnderlineText: {
    fontSize: 14,
    fontWeight: 'bold',
    textDecorationLine: 'underline',
    color: '#374151',
  },
  toolbarStrikeText: {
    fontSize: 14,
    fontWeight: 'bold',
    textDecorationLine: 'line-through',
    color: '#374151',
  },
  headerDropdownMenu: {
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
    paddingVertical: 4,
  },
  headerDropdownItem: {
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  headerDropdownItemText: {
    fontSize: 13,
    color: '#374151',
  },
  headerDropdownItemActive: {
    color: '#166534',
    fontWeight: 'bold',
  },
  editorTextInput: {
    backgroundColor: '#ffffff',
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 12,
    fontSize: 14.5,
    color: '#1f2937',
    minHeight: 140,
    lineHeight: 22,
  },

  // FILTROS SEGMENTADOS ESTILO APP
  filterTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f1f3f5',
    padding: 4,
    borderRadius: 999,
    gap: 4,
    minWidth: '100%',
  },
  filterPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: 'transparent',
  },
  filterPillActive: {
    backgroundColor: '#ffffff',
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  filterPillText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#64748b',
  },
  filterPillTextActive: {
    color: '#1B4332',
    fontWeight: '700',
  },
  filterCountBadge: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 9,
    backgroundColor: 'rgba(100,116,139,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterCountBadgeActive: {
    backgroundColor: '#e8f5e9',
  },
  filterCountText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#475569',
  },
  filterCountTextActive: {
    color: '#1B4332',
  },
  btnAcaoReagendar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fde68a',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 50,
  },
  btnAcaoReagendarText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#b45309',
  },
  aiTextActionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 8,
  },
  aiTextActionBtn: {
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
  aiTextActionLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#166534',
  },
  publishBox: {
    backgroundColor: '#fdfaf6',
    borderWidth: 1,
    borderColor: '#e6e2d8',
    borderRadius: 16,
    padding: 14,
    marginBottom: 8,
  },
  publishBoxTitle: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    color: '#1B4332',
    letterSpacing: 0.4,
    marginBottom: 2,
  },
  publishBoxSub: {
    fontSize: 12.5,
    color: '#6b7280',
    lineHeight: 17,
  },
  modeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#e5e7eb',
    backgroundColor: '#ffffff',
  },
  modeCardActiveNow: {
    borderColor: '#1B4332',
    backgroundColor: '#f0fdf4',
  },
  modeCardActiveSched: {
    borderColor: '#d97706',
    backgroundColor: '#fffbeb',
  },
  modeCardTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#1B4332',
  },
  modeCardSub: {
    fontSize: 11.5,
    color: '#6b7280',
    marginTop: 1,
  },
  schedulePanel: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#e5dec9',
  },
  quickSlotsLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#6b7280',
    marginBottom: 6,
  },
  quickSlotChip: {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#fde68a',
    borderRadius: 50,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  quickSlotChipActive: {
    backgroundColor: '#fef3c7',
    borderColor: '#d97706',
  },
  quickSlotText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#92400e',
  },
  quickSlotTextActive: {
    color: '#78350f',
  },
  scheduleInputsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
  },
  scheduleFieldLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#4b5563',
    marginBottom: 5,
    letterSpacing: 0.3,
  },
  scheduleDateBtn: {
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 12,
    paddingHorizontal: 10,
  },
  scheduleDateBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1f2937',
  },
  scheduleFeedbackBox: {
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: '#f0fdf4',
    borderWidth: 1,
    borderColor: '#bbf7d0',
  },
  scheduleFeedbackWarn: {
    backgroundColor: '#fffbeb',
    borderColor: '#fde68a',
  },
  scheduleFeedbackError: {
    backgroundColor: '#fef2f2',
    borderColor: '#fecaca',
  },
  scheduleFeedbackText: {
    fontSize: 12.5,
    lineHeight: 17,
    color: '#166534',
  },
  calendarOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  calendarCard: {
    backgroundColor: '#ffffff',
    borderRadius: 22,
    padding: 18,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },

  // RODAPÉ FIXO NA BASE: LINHA ÚNICA SEM QUEBRA (SEMPRE VISÍVEL)
  modalFooterPinned: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 10,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    backgroundColor: '#ffffff',
    gap: 8,
  },
  btnIaOptimize: {
    backgroundColor: '#dcfce7',
    borderWidth: 1,
    borderColor: '#bbf7d0',
    borderRadius: 50,
    paddingVertical: 9,
    paddingHorizontal: 12,
  },
  btnIaOptimizeText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#166534',
  },
  modalRightButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  btnCancelModal: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 50,
    backgroundColor: '#ffffff',
    borderWidth: 1.5,
    borderColor: '#1B4332',
  },
  btnCancelModalText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#1B4332',
  },
  btnSaveModal: {
    backgroundColor: '#1B4332',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 50,
    shadowColor: '#1B4332',
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  btnSaveModalText: {
    fontSize: 12.5,
    fontWeight: 'bold',
    color: '#ffffff',
  },

  // MODAL PREVIEW
  previewHeader: {
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
    paddingTop: 10,
  },
  previewHeaderTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#1B4332',
  },
  previewImageWrapper: {
    width: '100%',
    height: 190,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#f1f5f9',
    marginBottom: 16,
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  previewTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#1B4332',
    marginBottom: 10,
    lineHeight: 28,
  },
  previewMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 14,
    marginBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  previewDate: {
    fontSize: 13,
    color: '#666666',
  },
  previewContent: {
    fontSize: 15,
    color: '#333333',
    lineHeight: 24,
  },
  btnPreviewEditar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#f0fdf4',
    borderWidth: 1,
    borderColor: '#bbf7d0',
    paddingVertical: 12,
    borderRadius: 50,
  },
  btnPreviewEditarText: {
    fontSize: 13.5,
    fontWeight: 'bold',
    color: '#166534',
  },
  btnPreviewFechar: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f3f4f6',
    paddingVertical: 12,
    borderRadius: 50,
  },
  btnPreviewFecharText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#4b5563',
  },
  btnPreviewPublicar: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1B4332',
    paddingVertical: 13,
    paddingHorizontal: 18,
    borderRadius: 50,
  },
  btnPreviewPublicarText: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#ffffff',
  },
  btnPreviewPublicarLocked: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fde68a',
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: 50,
  },
  btnPreviewPublicarLockedText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#92400e',
  },
});
