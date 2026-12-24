import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Image,
  Modal,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import YeloScrollView from '../components/YeloScrollView';
import PublicBottomNav from '../components/PublicBottomNav';
import PublicHeader from '../components/PublicHeader';
import api from '../services/api';

const TOPIC_CHIPS = [
  { key: 'ansiedade', label: 'Ansiedade' },
  { key: 'relacionamento', label: 'Relacionamentos' },
  { key: 'terapia', label: 'Terapia' },
  { key: 'autoestima', label: 'Autoestima' },
  { key: 'depressao', label: 'Depressão' },
  { key: 'familia', label: 'Família' },
  { key: 'luto', label: 'Luto' },
  { key: 'estresse', label: 'Estresse' },
];

const QUESTION_LIMIT = 380;
const ANSWER_LIMIT = 420;

function normalizeText(value: string) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export default function PerguntasScreen() {
  const router = useRouter();
  const [isScrolled, setIsScrolled] = useState(false);
  const [questionsList, setQuestionsList] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Busca, filtros e ordenação
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTopic, setActiveTopic] = useState('');
  const [sortBy, setSortBy] = useState<'recentes' | 'respondidas'>('recentes');
  const [expandedQuestionIds, setExpandedQuestionIds] = useState<Record<string, boolean>>({});
  const [expandedAnswerIds, setExpandedAnswerIds] = useState<Record<string, boolean>>({});
  const [expandedAllAnswers, setExpandedAllAnswers] = useState<Record<string, boolean>>({});

  // Modal de envio de pergunta
  const [askModalVisible, setAskModalVisible] = useState(false);
  const [question, setQuestion] = useState('');
  const [wantsEmail, setWantsEmail] = useState(false);
  const [notifyEmail, setNotifyEmail] = useState('');
  const [rulesOpen, setRulesOpen] = useState(false);
  const [sending, setSending] = useState(false);

  // Modal PLG pós-envio
  const [plgModalVisible, setPlgModalVisible] = useState(false);

  const fetchQuestions = async () => {
    try {
      const res = await api.get('/api/qna/public');
      setQuestionsList(Array.isArray(res.data) ? res.data : []);
    } catch (error) {
      console.log('Erro ao buscar perguntas:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchQuestions();
  }, []);

  const totalAnswers = useMemo(
    () =>
      questionsList.reduce(
        (acc, q) => acc + (Array.isArray(q?.answers) ? q.answers.length : 0),
        0
      ),
    [questionsList]
  );

  const filteredQuestions = useMemo(() => {
    const needle = normalizeText(searchQuery || activeTopic);
    let list = questionsList.slice();

    if (needle) {
      list = list.filter((q) => {
        const parts: string[] = [q?.title || '', q?.content || q?.conteudo || ''];
        if (Array.isArray(q?.answers)) {
          q.answers.forEach((a: any) => {
            parts.push(a?.content || a?.conteudo || '');
            if (a?.psychologist?.nome) parts.push(a.psychologist.nome);
          });
        }
        return normalizeText(parts.join(' ')).includes(needle);
      });
    }

    if (sortBy === 'respondidas') {
      list.sort((a, b) => {
        const diff = (b?.answers?.length || 0) - (a?.answers?.length || 0);
        if (diff !== 0) return diff;
        return new Date(b?.createdAt || 0).getTime() - new Date(a?.createdAt || 0).getTime();
      });
    } else {
      list.sort(
        (a, b) => new Date(b?.createdAt || 0).getTime() - new Date(a?.createdAt || 0).getTime()
      );
    }

    return list;
  }, [questionsList, searchQuery, activeTopic, sortBy]);

  const handleToggleTopic = (key: string, label: string) => {
    if (activeTopic === key) {
      setActiveTopic('');
      setSearchQuery('');
    } else {
      setActiveTopic(key);
      setSearchQuery(label);
    }
  };

  const handleClearFilters = () => {
    setActiveTopic('');
    setSearchQuery('');
  };

  const handleSubmit = async () => {
    const trimmed = question.trim();
    if (trimmed.length < 50 || sending) return;

    let cleanEmail: string | null = null;
    if (wantsEmail) {
      cleanEmail = notifyEmail.trim();
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        Alert.alert('E-mail inválido', 'Informe um e-mail válido ou desmarque a opção de aviso.');
        return;
      }
    }

    setSending(true);
    try {
      await api.post('/api/qna/ask', {
        conteudo: trimmed,
        content: trimmed,
        titulo: 'Dúvida da Comunidade',
        title: 'Dúvida da Comunidade',
        notify_email: cleanEmail,
      });
      setAskModalVisible(false);
      setQuestion('');
      setWantsEmail(false);
      setNotifyEmail('');
      setPlgModalVisible(true);
      fetchQuestions();
    } catch {
      Alert.alert('Erro', 'Não foi possível enviar a pergunta. Tente novamente mais tarde.');
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={styles.root}>
      <SafeAreaView
        style={[styles.safe, { backgroundColor: isScrolled ? '#FFFFFF' : '#1B4332' }]}
        edges={['top']}
      >
        <PublicHeader isScrolled={isScrolled} />

        <YeloScrollView
          refreshColor="#1B4332"
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          onScroll={(e) => setIsScrolled(e.nativeEvent.contentOffset.y > 20)}
          scrollEventThrottle={16}
          onRefreshAction={fetchQuestions}
        >
          {/* HERO VERDE YELO */}
          <LinearGradient
            colors={['#1B4332', '#2D6A4F']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.hero}
          >
            <View style={styles.eyebrow}>
              <Text style={styles.eyebrowText}>100% Gratuito • CRP Ativo • Anônimo</Text>
            </View>

            <Text style={styles.heroTitle}>Perguntas e Respostas</Text>
            <Text style={styles.heroSub}>
              Tire suas dúvidas sobre saúde mental com psicólogos verificados da Yelo em um espaço seguro e gratuito.
            </Text>

            <View style={styles.statsRow}>
              <View style={styles.statPill}>
                <Text style={styles.statVal}>{questionsList.length || 53}</Text>
                <Text style={styles.statLbl}>Perguntas</Text>
              </View>
              <View style={styles.statPill}>
                <Text style={styles.statVal}>{totalAnswers || 218}</Text>
                <Text style={styles.statLbl}>Respostas</Text>
              </View>
              <View style={styles.statPill}>
                <Text style={styles.statVal}>{'< 48h'}</Text>
                <Text style={styles.statLbl}>Tempo médio</Text>
              </View>
            </View>

            <View style={styles.searchWrap}>
              <Feather name="search" size={18} color="#475569" style={styles.searchIcon} />
              <TextInput
                value={searchQuery}
                onChangeText={(txt) => {
                  setSearchQuery(txt);
                  if (activeTopic) setActiveTopic('');
                }}
                placeholder="Busque por temas, perguntas ou respostas..."
                placeholderTextColor="#64748B"
                autoCorrect
                spellCheck
                style={styles.searchInput}
              />
              {(searchQuery.length > 0 || activeTopic.length > 0) && (
                <TouchableOpacity
                  onPress={handleClearFilters}
                  style={styles.searchClearBtn}
                  activeOpacity={0.75}
                >
                  <Feather name="x" size={15} color="#334155" />
                </TouchableOpacity>
              )}
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsScroll}
            >
              {TOPIC_CHIPS.map((chip) => {
                const isActive = activeTopic === chip.key;
                return (
                  <TouchableOpacity
                    key={chip.key}
                    onPress={() => handleToggleTopic(chip.key, chip.label)}
                    activeOpacity={0.8}
                    style={[styles.chip, isActive && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, isActive && styles.chipTextActive]}>
                      {chip.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </LinearGradient>

          <View style={styles.body}>
            {/* CARD DE INPUT EM DESTAQUE NA PRIMEIRA DOBRA */}
            <TouchableOpacity
              onPress={() => setAskModalVisible(true)}
              activeOpacity={0.9}
              style={styles.askPreviewCard}
            >
              <View style={styles.askPreviewBadge}>
                <Text style={styles.askPreviewBadgeText}>🔒 100% Anônimo e Gratuito</Text>
              </View>
              <Text style={styles.askPreviewTitle}>Qual é a sua dúvida hoje?</Text>
              <View style={styles.askPreviewInput}>
                <Text style={styles.askPreviewPlaceholder}>
                  Escreva o que você está sentindo ou sua dúvida...
                </Text>
              </View>
              <View style={styles.askPreviewFooter}>
                <Text style={styles.askPreviewHint}>Respondida por psicólogos com CRP</Text>
                <View style={styles.askPreviewBtn}>
                  <Text style={styles.askPreviewBtnText}>Perguntar</Text>
                </View>
              </View>
            </TouchableOpacity>

            {/* ABAS DE ORDENAÇÃO + CONTADOR */}
            <View style={styles.toolbar}>
              <View style={styles.sortTabs}>
                <TouchableOpacity
                  onPress={() => setSortBy('recentes')}
                  activeOpacity={0.8}
                  style={[styles.sortTab, sortBy === 'recentes' && styles.sortTabActive]}
                >
                  <Text style={[styles.sortTabText, sortBy === 'recentes' && styles.sortTabTextActive]}>
                    Mais recentes
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setSortBy('respondidas')}
                  activeOpacity={0.8}
                  style={[styles.sortTab, sortBy === 'respondidas' && styles.sortTabActive]}
                >
                  <Text style={[styles.sortTabText, sortBy === 'respondidas' && styles.sortTabTextActive]}>
                    Mais respondidas
                  </Text>
                </TouchableOpacity>
              </View>
              <Text style={styles.resultsText}>
                {filteredQuestions.length}{' '}
                {filteredQuestions.length === 1 ? 'pergunta' : 'perguntas'}
              </Text>
            </View>

            {/* LISTA DE PERGUNTAS */}
            {loading ? (
              <ActivityIndicator size="large" color="#1B4332" style={{ marginTop: 32 }} />
            ) : filteredQuestions.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>Nenhuma pergunta encontrada</Text>
                <Text style={styles.emptySub}>
                  Tente outro termo de busca ou envie sua dúvida anonimamente para os psicólogos.
                </Text>
                {(searchQuery || activeTopic) ? (
                  <TouchableOpacity onPress={handleClearFilters} style={styles.emptyResetBtn}>
                    <Text style={styles.emptyResetText}>Limpar filtros</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : (
              filteredQuestions.map((item, index) => {
                const qKey = String(item.id || index);
                const answersArr = Array.isArray(item.answers)
                  ? item.answers
                      .slice()
                      .sort(
                        (a: any, b: any) =>
                          new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
                      )
                  : [];
                const qFull = String(item.content || item.conteudo || '');
                const qIsLong = qFull.length > QUESTION_LIMIT;
                const qExpanded = !!expandedQuestionIds[qKey];
                const qDisplay =
                  qIsLong && !qExpanded ? `${qFull.substring(0, QUESTION_LIMIT)}...` : qFull;
                const showAllAnswers = !!expandedAllAnswers[qKey];
                const answersToRender = showAllAnswers ? answersArr : answersArr.slice(0, 1);

                return (
                  <React.Fragment key={qKey}>
                    <View style={styles.card}>
                      <View style={styles.cardMetaRow}>
                        <View style={styles.anonTag}>
                          <Text style={styles.anonTagText}>Dúvida anônima</Text>
                        </View>
                        <View
                          style={[
                            styles.answersBadge,
                            answersArr.length === 0 && styles.answersBadgeWaiting,
                          ]}
                        >
                          <Text
                            style={[
                              styles.answersBadgeText,
                              answersArr.length === 0 && styles.answersBadgeTextWaiting,
                            ]}
                          >
                            {answersArr.length === 0
                              ? '⏳ Aguardando resposta'
                              : answersArr.length === 1
                              ? '1 resposta de psicólogo'
                              : `${answersArr.length} respostas de psicólogos`}
                          </Text>
                        </View>
                      </View>

                      <Text style={styles.cardTitle}>
                        {item.title || (qFull ? qFull.substring(0, 60) + (qFull.length > 60 ? '...' : '') : 'Dúvida da Comunidade')}
                      </Text>

                      <Text style={styles.cardBody}>{qDisplay}</Text>
                      {qIsLong && (
                        <TouchableOpacity
                          onPress={() =>
                            setExpandedQuestionIds((prev) => ({ ...prev, [qKey]: !prev[qKey] }))
                          }
                          activeOpacity={0.7}
                          style={styles.readMoreBtn}
                        >
                          <Text style={styles.readMoreText}>
                            {qExpanded ? 'Mostrar menos' : 'Ler mais'}
                          </Text>
                        </TouchableOpacity>
                      )}

                      {answersArr.length === 0 ? (
                        <View style={styles.waitingBox}>
                          <Text style={styles.waitingText}>
                            ⏳ Aguardando resposta de um psicólogo verificado...
                          </Text>
                        </View>
                      ) : (
                        <View style={styles.answersWrap}>
                          {answersToRender.map((answer: any, ansIdx: number) => {
                            const aKey = `${qKey}-${answer.id || ansIdx}`;
                            const aFull = String(answer.content || answer.conteudo || '');
                            const aIsLong = aFull.length > ANSWER_LIMIT;
                            const aExpanded = !!expandedAnswerIds[aKey];
                            const aDisplay =
                              aIsLong && !aExpanded
                                ? `${aFull.substring(0, ANSWER_LIMIT)}...`
                                : aFull;
                            const psi = answer.psychologist;

                            return (
                              <View key={aKey} style={styles.answerBox}>
                                {psi && (
                                  <View style={styles.psiHeader}>
                                    <Image
                                      source={{
                                        uri:
                                          psi.fotoUrl ||
                                          'https://placehold.co/88x88/1B4332/FFEE8C?text=Psi',
                                      }}
                                      style={styles.psiPhoto}
                                    />
                                    <View style={styles.psiInfo}>
                                      <Text style={styles.psiName} numberOfLines={1}>
                                        {psi.nome || 'Psicólogo Verificado'}
                                      </Text>
                                      <Text style={styles.psiCrp}>
                                        <Text style={styles.verifiedCheck}>✓ </Text>
                                        CRP {psi.crp || 'ativo'}
                                      </Text>
                                    </View>
                                    {psi.slug ? (
                                      <TouchableOpacity
                                        onPress={() => router.push(`/${psi.slug}` as any)}
                                        activeOpacity={0.85}
                                        style={styles.btnPerfil}
                                      >
                                        <Text style={styles.btnPerfilText}>Ver perfil</Text>
                                      </TouchableOpacity>
                                    ) : null}
                                  </View>
                                )}

                                <Text style={styles.answerText}>{aDisplay}</Text>
                                {aIsLong && (
                                  <TouchableOpacity
                                    onPress={() =>
                                      setExpandedAnswerIds((prev) => ({
                                        ...prev,
                                        [aKey]: !prev[aKey],
                                      }))
                                    }
                                    activeOpacity={0.7}
                                    style={styles.readMoreBtn}
                                  >
                                    <Text style={styles.readMoreText}>
                                      {aExpanded ? 'Mostrar menos' : 'Ler mais'}
                                    </Text>
                                  </TouchableOpacity>
                                )}
                              </View>
                            );
                          })}

                          {answersArr.length > 1 && (
                            <TouchableOpacity
                              onPress={() =>
                                setExpandedAllAnswers((prev) => ({
                                  ...prev,
                                  [qKey]: !prev[qKey],
                                }))
                              }
                              activeOpacity={0.8}
                              style={styles.seeAllBtn}
                            >
                              <Text style={styles.seeAllText}>
                                {showAllAnswers
                                  ? 'Mostrar apenas a mais recente'
                                  : `Ver todas as ${answersArr.length} respostas`}
                              </Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      )}
                    </View>

                    {/* BANNER PLG INTERCALADO APÓS A 3ª PERGUNTA */}
                    {index === 2 && filteredQuestions.length >= 3 && (
                      <View style={styles.inlineCta}>
                        <Text style={styles.inlineCtaTitle}>
                          Quer conversar com um psicólogo sobre o seu momento?
                        </Text>
                        <Text style={styles.inlineCtaSub}>
                          Responda um questionário rápido e descubra profissionais compatíveis com o que você busca.
                        </Text>
                        <TouchableOpacity
                          onPress={() => router.push('/questionario' as any)}
                          activeOpacity={0.88}
                          style={styles.inlineCtaBtn}
                        >
                          <Text style={styles.inlineCtaBtnText}>Encontrar meu psicólogo →</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </View>
        </YeloScrollView>

        {/* MODAL: FAZER PERGUNTA ANÔNIMA */}
        <Modal
          visible={askModalVisible}
          transparent
          animationType="slide"
          onRequestClose={() => setAskModalVisible(false)}
        >
          <KeyboardAvoidingView
            style={styles.sheetBackdrop}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setAskModalVisible(false)}
            />
            <View style={styles.sheetCard}>
              <View style={styles.sheetHandle} />
              <View style={styles.sheetHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.sheetTitle}>Faça sua pergunta</Text>
                  <Text style={styles.sheetSub}>
                    100% anônima, enviada para psicólogos verificados da comunidade.
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => setAskModalVisible(false)}
                  style={styles.sheetCloseBtn}
                  activeOpacity={0.75}
                >
                  <Feather name="x" size={18} color="#475569" />
                </TouchableOpacity>
              </View>

              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                <TextInput
                  multiline
                  textAlignVertical="top"
                  value={question}
                  onChangeText={setQuestion}
                  placeholder="Escreva aqui sua dúvida com clareza... (mínimo 50 caracteres)"
                  placeholderTextColor="#64748B"
                  autoCorrect
                  spellCheck
                  autoCapitalize="sentences"
                  style={styles.textarea}
                />

                <View style={styles.charRow}>
                  <Text style={styles.charError}>
                    {question.length > 0 && question.length < 50
                      ? `Faltam ${50 - question.length} caracteres`
                      : ''}
                  </Text>
                  <Text
                    style={[
                      styles.charCount,
                      question.length >= 50 && { color: '#1B4332', fontWeight: '700' },
                    ]}
                  >
                    {question.length}/50 caracteres
                  </Text>
                </View>

                <TouchableOpacity
                  onPress={() => setWantsEmail((v) => !v)}
                  activeOpacity={0.8}
                  style={styles.checkRow}
                >
                  <View style={[styles.checkbox, wantsEmail && styles.checkboxOn]}>
                    {wantsEmail && <Feather name="check" size={12} color="#FFFFFF" />}
                  </View>
                  <Text style={styles.checkLabel}>
                    Me avise por e-mail quando responderem (opcional)
                  </Text>
                </TouchableOpacity>

                {wantsEmail && (
                  <TextInput
                    value={notifyEmail}
                    onChangeText={setNotifyEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    placeholder="Seu melhor e-mail"
                    placeholderTextColor="#64748B"
                    style={styles.emailInput}
                  />
                )}

                <TouchableOpacity
                  onPress={() => setRulesOpen((v) => !v)}
                  activeOpacity={0.8}
                  style={styles.rulesBox}
                >
                  <View style={styles.rulesHeader}>
                    <Text style={styles.rulesTitle}>Regras, sigilo e cuidados</Text>
                    <Feather
                      name={rulesOpen ? 'chevron-up' : 'chevron-down'}
                      size={16}
                      color="#1B4332"
                    />
                  </View>
                  {rulesOpen && (
                    <View style={styles.rulesList}>
                      <Text style={styles.rulesItem}>
                        • <Text style={{ fontWeight: '700' }}>100% anônimo:</Text> publicada sem identificar você.
                      </Text>
                      <Text style={styles.rulesItem}>
                        • <Text style={{ fontWeight: '700' }}>Seja objetivo:</Text> dúvidas claras recebem melhores respostas.
                      </Text>
                      <Text style={styles.rulesItem}>
                        • <Text style={{ fontWeight: '700' }}>Caráter informativo:</Text> não substitui acompanhamento clínico.
                      </Text>
                      <Text style={styles.rulesItem}>
                        • <Text style={{ fontWeight: '700' }}>Restrições:</Text> sem dados pessoais, segundas opiniões ou dosagens de remédios.
                      </Text>
                    </View>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  disabled={question.trim().length < 50 || sending}
                  onPress={handleSubmit}
                  activeOpacity={0.85}
                  style={[
                    styles.submitBtn,
                    question.trim().length < 50 && styles.submitBtnDisabled,
                  ]}
                >
                  {sending ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.submitBtnText}>Enviar pergunta anônima</Text>
                  )}
                </TouchableOpacity>
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </Modal>

        {/* MODAL PLG PÓS-ENVIO */}
        <Modal
          visible={plgModalVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setPlgModalVisible(false)}
        >
          <View style={styles.plgBackdrop}>
            <View style={styles.plgCard}>
              <View style={styles.plgIcon}>
                <Text style={{ fontSize: 28 }}>✨</Text>
              </View>
              <Text style={styles.plgTitle}>Pergunta enviada!</Text>
              <Text style={styles.plgSub}>
                Sua dúvida já foi encaminhada para nossa comunidade de psicólogos verificados.{'\n\n'}
                Enquanto aguarda a resposta, que tal descobrir qual profissional é o{' '}
                <Text style={{ fontWeight: '700' }}>match ideal</Text> para o seu momento?
              </Text>
              <TouchableOpacity
                onPress={() => {
                  setPlgModalVisible(false);
                  router.push('/questionario' as any);
                }}
                activeOpacity={0.88}
                style={styles.plgPrimaryBtn}
              >
                <Text style={styles.plgPrimaryText}>Encontrar meu psicólogo agora</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setPlgModalVisible(false)} activeOpacity={0.7}>
                <Text style={styles.plgSecondaryText}>Voltar para as perguntas</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        <PublicBottomNav />
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#1B4332' },
  safe: { flex: 1 },
  scroll: { flex: 1, backgroundColor: '#FDFAF6' },
  scrollContent: { paddingBottom: 110 },
  hero: {
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 22,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  eyebrow: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255, 238, 140, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255, 238, 140, 0.38)',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
    marginBottom: 12,
  },
  eyebrowText: {
    color: '#FFEE8C',
    fontSize: 11.5,
    fontWeight: '700',
  },
  heroTitle: {
    fontFamily: 'Fraunces_700Bold',
    fontSize: 30,
    lineHeight: 35,
    color: '#FFFFFF',
    marginBottom: 8,
  },
  heroSub: {
    fontSize: 14.5,
    lineHeight: 21,
    color: 'rgba(255,255,255,0.9)',
    marginBottom: 16,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  statPill: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.13)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  statVal: {
    color: '#FFEE8C',
    fontSize: 15,
    fontWeight: '800',
  },
  statLbl: {
    color: 'rgba(255,255,255,0.88)',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 1,
  },
  searchWrap: {
    position: 'relative',
    justifyContent: 'center',
    marginBottom: 12,
  },
  searchIcon: {
    position: 'absolute',
    left: 14,
    zIndex: 2,
  },
  searchInput: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingLeft: 42,
    paddingRight: 42,
    height: 48,
    fontSize: 15,
    color: '#0F172A',
  },
  searchClearBtn: {
    position: 'absolute',
    right: 12,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipsScroll: {
    gap: 8,
    paddingRight: 8,
  },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  chipActive: {
    backgroundColor: '#FFEE8C',
    borderColor: '#FFEE8C',
  },
  chipText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '600',
  },
  chipTextActive: {
    color: '#1B4332',
    fontWeight: '700',
  },
  body: {
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  askPreviewCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#C7E2D4',
    borderRadius: 20,
    padding: 16,
    marginBottom: 16,
    shadowColor: '#1B4332',
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 3,
  },
  askPreviewBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
    marginBottom: 8,
  },
  askPreviewBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#166534',
    textTransform: 'uppercase',
  },
  askPreviewTitle: {
    fontFamily: 'Fraunces_700Bold',
    fontSize: 19,
    color: '#1B4332',
    marginBottom: 10,
  },
  askPreviewInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    marginBottom: 10,
  },
  askPreviewPlaceholder: {
    fontSize: 14,
    color: '#64748B',
  },
  askPreviewFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  askPreviewHint: {
    fontSize: 12,
    color: '#475569',
    fontWeight: '600',
    flex: 1,
  },
  askPreviewBtn: {
    backgroundColor: '#1B4332',
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  askPreviewBtnText: {
    color: '#FFEE8C',
    fontSize: 13,
    fontWeight: '800',
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
    gap: 8,
  },
  sortTabs: {
    flexDirection: 'row',
    backgroundColor: '#EFEAE0',
    borderRadius: 999,
    padding: 3,
  },
  sortTab: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  sortTabActive: {
    backgroundColor: '#FFFFFF',
  },
  sortTabText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#475569',
  },
  sortTabTextActive: {
    color: '#1B4332',
  },
  resultsText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#64748B',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E9E4DA',
    borderRadius: 18,
    padding: 18,
    marginBottom: 14,
  },
  cardMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
    marginBottom: 10,
  },
  anonTag: {
    backgroundColor: '#F4F1EA',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  anonTagText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#475569',
  },
  answersBadge: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  answersBadgeWaiting: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  answersBadgeText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#166534',
  },
  answersBadgeTextWaiting: {
    color: '#92400E',
  },
  cardTitle: {
    fontFamily: 'Fraunces_700Bold',
    fontSize: 19,
    lineHeight: 25,
    color: '#1B4332',
    marginBottom: 8,
  },
  cardBody: {
    fontSize: 15,
    lineHeight: 23,
    color: '#334155',
  },
  readMoreBtn: {
    alignSelf: 'flex-start',
    marginTop: 6,
  },
  readMoreText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#1B4332',
    textDecorationLine: 'underline',
  },
  waitingBox: {
    marginTop: 14,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 12,
    padding: 12,
  },
  waitingText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#92400E',
  },
  answersWrap: {
    marginTop: 14,
    gap: 10,
  },
  answerBox: {
    backgroundColor: '#F8FAF7',
    borderWidth: 1,
    borderColor: '#E2ECE5',
    borderLeftWidth: 4,
    borderLeftColor: '#1B4332',
    borderRadius: 14,
    padding: 14,
  },
  psiHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
  },
  psiPhoto: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  psiInfo: {
    flex: 1,
    minWidth: 0,
  },
  psiName: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#1B4332',
  },
  psiCrp: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
    marginTop: 1,
  },
  verifiedCheck: {
    color: '#15803D',
    fontWeight: '800',
  },
  btnPerfil: {
    backgroundColor: '#1B4332',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  btnPerfilText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  answerText: {
    fontSize: 14.5,
    lineHeight: 22,
    color: '#1E293B',
  },
  seeAllBtn: {
    alignSelf: 'flex-start',
    backgroundColor: '#E8F5EC',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  seeAllText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#1B4332',
  },
  inlineCta: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#CBE4D3',
    borderRadius: 18,
    padding: 18,
    marginBottom: 14,
  },
  inlineCtaTitle: {
    fontFamily: 'Fraunces_700Bold',
    fontSize: 18,
    lineHeight: 23,
    color: '#1B4332',
    marginBottom: 6,
  },
  inlineCtaSub: {
    fontSize: 13.5,
    lineHeight: 20,
    color: '#334155',
    marginBottom: 14,
  },
  inlineCtaBtn: {
    backgroundColor: '#1B4332',
    borderRadius: 999,
    paddingVertical: 12,
    alignItems: 'center',
  },
  inlineCtaBtnText: {
    color: '#FFEE8C',
    fontSize: 14,
    fontWeight: '700',
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#CBD5E1',
    borderRadius: 16,
    padding: 28,
    alignItems: 'center',
  },
  emptyTitle: {
    fontFamily: 'Fraunces_700Bold',
    fontSize: 18,
    color: '#1B4332',
    marginBottom: 6,
  },
  emptySub: {
    fontSize: 14,
    color: '#475569',
    textAlign: 'center',
    lineHeight: 20,
  },
  emptyResetBtn: {
    marginTop: 14,
    borderWidth: 1.5,
    borderColor: '#1B4332',
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 8,
  },
  emptyResetText: {
    color: '#1B4332',
    fontWeight: '700',
    fontSize: 13.5,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.56)',
    justifyContent: 'flex-end',
  },
  sheetCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: Platform.OS === 'ios' ? 32 : 20,
    maxHeight: '88%',
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
    marginBottom: 14,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 14,
  },
  sheetTitle: {
    fontFamily: 'Fraunces_700Bold',
    fontSize: 21,
    color: '#1B4332',
    marginBottom: 2,
  },
  sheetSub: {
    fontSize: 13,
    color: '#64748B',
    lineHeight: 18,
  },
  sheetCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  textarea: {
    minHeight: 120,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 14,
    padding: 14,
    fontSize: 15,
    color: '#0F172A',
    lineHeight: 22,
  },
  charRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  charError: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#DC2626',
  },
  charCount: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#64748B',
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: '#94A3B8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: {
    backgroundColor: '#1B4332',
    borderColor: '#1B4332',
  },
  checkLabel: {
    flex: 1,
    fontSize: 13,
    color: '#334155',
    fontWeight: '600',
  },
  emailInput: {
    marginTop: 8,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14.5,
    color: '#0F172A',
  },
  rulesBox: {
    marginTop: 12,
    backgroundColor: '#F8FAF7',
    borderWidth: 1,
    borderColor: '#DFEAE2',
    borderRadius: 12,
    padding: 12,
  },
  rulesHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rulesTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1B4332',
  },
  rulesList: {
    marginTop: 8,
    gap: 5,
  },
  rulesItem: {
    fontSize: 12.5,
    lineHeight: 18,
    color: '#334155',
  },
  submitBtn: {
    marginTop: 16,
    backgroundColor: '#1B4332',
    borderRadius: 999,
    paddingVertical: 14,
    alignItems: 'center',
  },
  submitBtnDisabled: {
    backgroundColor: '#CBD5E1',
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  plgBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.58)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  plgCard: {
    backgroundColor: '#FDFAF6',
    borderRadius: 24,
    padding: 28,
    width: '100%',
    maxWidth: 420,
    alignItems: 'center',
  },
  plgIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#FFEE8C',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  plgTitle: {
    fontFamily: 'Fraunces_700Bold',
    fontSize: 24,
    color: '#1B4332',
    marginBottom: 10,
    textAlign: 'center',
  },
  plgSub: {
    fontSize: 15,
    lineHeight: 22,
    color: '#475569',
    textAlign: 'center',
    marginBottom: 22,
  },
  plgPrimaryBtn: {
    width: '100%',
    backgroundColor: '#1B4332',
    borderRadius: 999,
    paddingVertical: 14,
    alignItems: 'center',
    marginBottom: 12,
  },
  plgPrimaryText: {
    color: '#FFFFFF',
    fontSize: 15.5,
    fontWeight: '700',
  },
  plgSecondaryText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#64748B',
    textDecorationLine: 'underline',
  },
});
