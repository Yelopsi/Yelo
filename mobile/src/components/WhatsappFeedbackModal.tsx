import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as SecureStore from 'expo-secure-store';
import api from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { refreshUnreadAnnouncementsCount } from '../utils/announcementsBadge';
import { syncWhatsappFeedbackNotifications } from '../services/sessionNotifications';
import {
  emitWhatsappFeedbackSubmitted,
  subscribeOpenWhatsappFeedbackModal,
} from '../utils/whatsappFeedbackEvents';

const WPP_SNOOZE_KEY = 'yelo_wpp_feedback_adiado_ate';
const NEG_SNOOZE_KEY = 'yelo_negotiation_adiado_ate';
const SNOOZE_DURATION_MS = 24 * 60 * 60 * 1000;
const AUTO_CHECK_THROTTLE_MS = 5 * 60 * 1000;

type ModalMode = 'initial' | 'negotiation';
type ItemStep = 'step1' | 'step2' | 'step3' | 'answered';

interface PendingContactItem {
  id: number | string;
  guestName?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

async function getSnoozeUntil(key: string): Promise<number> {
  if (Platform.OS === 'web') return 0;
  try {
    const raw = await SecureStore.getItemAsync(key);
    const parsed = raw ? parseInt(raw, 10) : 0;
    return Number.isFinite(parsed) ? parsed : 0;
  } catch {
    return 0;
  }
}

async function setSnoozeUntil(key: string, timestampMs: number): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await SecureStore.setItemAsync(key, String(timestampMs));
  } catch {
    // Falha silenciosa
  }
}

function getDisplayName(rawName: string | null | undefined, index: number, total: number): string {
  const cleaned = String(rawName || '').trim();
  const lower = cleaned.toLowerCase();
  const isGeneric =
    !cleaned || lower === 'um paciente' || lower === 'visitante' || lower === 'paciente';
  if (isGeneric) {
    return total > 1 ? `Paciente Encaminhado #${index + 1}` : 'Paciente Encaminhado';
  }
  return cleaned;
}

function formatDateBr(value?: string): string {
  if (!value) return '';
  try {
    return new Date(value).toLocaleDateString('pt-BR');
  } catch {
    return '';
  }
}

export default function WhatsappFeedbackModal() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [visible, setVisible] = useState(false);
  const [mode, setMode] = useState<ModalMode>('initial');
  const [items, setItems] = useState<PendingContactItem[]>([]);
  const [steps, setSteps] = useState<Record<string, ItemStep>>({});
  const [answeredMessages, setAnsweredMessages] = useState<Record<string, string>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [allDone, setAllDone] = useState(false);

  const isCheckingRef = useRef(false);
  const lastCheckAtRef = useRef(0);
  const visibleRef = useRef(false);
  visibleRef.current = visible;

  const firstName = user?.nome ? String(user.nome).trim().split(' ')[0] : 'Psicólogo(a)';

  const closeAndReset = useCallback(() => {
    setVisible(false);
    setAllDone(false);
  }, []);

  const checkPending = useCallback(
    async ({ force = false }: { force?: boolean } = {}) => {
      if (!user || isCheckingRef.current) return;
      if (visibleRef.current && !force) return;

      const now = Date.now();
      if (!force && now - lastCheckAtRef.current < AUTO_CHECK_THROTTLE_MS) {
        return;
      }

      isCheckingRef.current = true;
      lastCheckAtRef.current = now;

      try {
        // 1. Checa feedbacks iniciais pendentes
        const wppSnooze = force ? 0 : await getSnoozeUntil(WPP_SNOOZE_KEY);
        let initialPending: PendingContactItem[] = [];

        if (force || now > wppSnooze) {
          const res = await api
            .get('/api/psychologists/me/pending-whatsapp-feedback')
            .catch(() => null);
          if (res?.data?.pending && Array.isArray(res.data.pending)) {
            initialPending = res.data.pending;
          }
        }

        if (initialPending.length > 0) {
          const initialSteps: Record<string, ItemStep> = {};
          initialPending.forEach((it) => {
            initialSteps[String(it.id)] = 'step1';
          });
          setMode('initial');
          setItems(initialPending);
          setSteps(initialSteps);
          setAnsweredMessages({});
          setAllDone(false);
          setVisible(true);
          return;
        }

        // 2. Se não houver inicial pendente, checa negociações > 3 dias
        const negSnooze = force ? 0 : await getSnoozeUntil(NEG_SNOOZE_KEY);
        if (force || now > negSnooze) {
          const resNeg = await api
            .get('/api/psychologists/me/pending-negotiation-feedback')
            .catch(() => null);
          const negPending: PendingContactItem[] =
            resNeg?.data?.pending && Array.isArray(resNeg.data.pending)
              ? resNeg.data.pending
              : [];

          if (negPending.length > 0) {
            const negSteps: Record<string, ItemStep> = {};
            negPending.forEach((it) => {
              negSteps[String(it.id)] = 'step2';
            });
            setMode('negotiation');
            setItems(negPending);
            setSteps(negSteps);
            setAnsweredMessages({});
            setAllDone(false);
            setVisible(true);
            return;
          }
        }

        if (force) {
          showToast('Você não tem contatos pendentes de confirmação no momento.', 'info');
        }
      } catch {
        // Falha silenciosa para não interromper o uso do app
      } finally {
        isCheckingRef.current = false;
      }
    },
    [showToast, user]
  );

  // Checagem inicial após abertura da sessão
  useEffect(() => {
    if (!user) {
      setVisible(false);
      return;
    }

    const timer = setTimeout(() => {
      checkPending({ force: false });
    }, 1500);

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        checkPending({ force: false });
      }
    });

    const openSub = subscribeOpenWhatsappFeedbackModal((options) => {
      checkPending({ force: Boolean(options?.force) });
    });

    return () => {
      clearTimeout(timer);
      appStateSub.remove();
      openSub();
    };
  }, [checkPending, user]);

  const markItemAnswered = useCallback(
    (itemKey: string, message: string) => {
      setSteps((prev) => {
        const next = { ...prev, [itemKey]: 'answered' as ItemStep };
        const finishedAll =
          items.length > 0 && items.every((it) => next[String(it.id)] === 'answered');
        if (finishedAll) {
          setAllDone(true);
          showToast('Feedback salvo com sucesso!', 'success');
          setTimeout(() => {
            closeAndReset();
          }, 1100);
        }
        return next;
      });
      setAnsweredMessages((prev) => ({ ...prev, [itemKey]: message }));
      emitWhatsappFeedbackSubmitted();
      refreshUnreadAnnouncementsCount();
      syncWhatsappFeedbackNotifications().catch(() => {});
    },
    [closeAndReset, items, showToast]
  );

  const submitFeedback = async (
    itemId: number | string,
    contactReceived: boolean,
    dealClosed: string
  ) => {
    const key = String(itemId);
    if (submittingId) return;
    setSubmittingId(key);

    try {
      await api.post('/api/psychologists/me/whatsapp-feedback', {
        clickLogId: itemId,
        contact_received: contactReceived,
        deal_closed: dealClosed,
      });

      const msg =
        dealClosed === 'colleague_inquiry'
          ? 'Obrigado! Identificamos como dúvida de outro psicólogo e protegemos suas métricas.'
          : mode === 'negotiation'
          ? 'Status atualizado com sucesso!'
          : contactReceived
          ? 'Obrigado! Estas informações ajudam a Yelo a melhorar as próximas indicações.'
          : 'Obrigado! Vamos acompanhar esse caso e usar essa informação para melhorar as próximas conexões.';

      markItemAnswered(key, msg);
    } catch {
      showToast('Não foi possível salvar sua resposta agora. Tente novamente.', 'error');
    } finally {
      setSubmittingId(null);
    }
  };

  const handlePostponeNegotiation = async (itemId: number | string) => {
    const key = String(itemId);
    if (submittingId) return;
    setSubmittingId(key);

    try {
      await api.patch('/api/psychologists/me/postpone-negotiation', {
        clickLogId: itemId,
      });
      markItemAnswered(key, 'Adiado! Perguntaremos novamente em 3 dias.');
    } catch {
      showToast('Não foi possível adiar agora. Tente novamente.', 'error');
    } finally {
      setSubmittingId(null);
    }
  };

  const handleSnoozeModal = async () => {
    const until = Date.now() + SNOOZE_DURATION_MS;
    if (mode === 'initial') {
      await setSnoozeUntil(WPP_SNOOZE_KEY, until);
      syncWhatsappFeedbackNotifications({ delaySeconds: 4 * 60 * 60 }).catch(() => {});
    } else {
      await setSnoozeUntil(NEG_SNOOZE_KEY, until);
    }
    closeAndReset();
  };

  if (!user || !visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={handleSnoozeModal}
      statusBarTranslucent
    >
      <View style={styles.overlay}>
        <TouchableOpacity
          style={styles.backdropPress}
          activeOpacity={1}
          onPress={handleSnoozeModal}
        />

        <View style={styles.sheet}>
          <View style={styles.handle} />

          <View style={styles.header}>
            <Text style={styles.title}>
              {mode === 'initial'
                ? `Olá, ${firstName}! 👋`
                : 'Atualização de Contatos ⏳'}
            </Text>
            <Text style={styles.subtitle}>
              {mode === 'initial'
                ? 'Tivemos cliques recentes no seu WhatsApp. Como foi o retorno?'
                : 'Você tem contatos em negociação há alguns dias. Conseguiram iniciar a terapia?'}
            </Text>
          </View>

          {allDone ? (
            <View style={styles.doneBox}>
              <Text style={styles.doneText}>
                {mode === 'initial'
                  ? '🎉 Muito obrigado! Suas respostas ajudam a melhorar suas indicações.'
                  : '🎉 Status atualizado! Muito obrigado.'}
              </Text>
            </View>
          ) : (
            <ScrollView
              style={styles.listScroll}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {items.map((item, idx) => {
                const key = String(item.id);
                const step = steps[key] || (mode === 'initial' ? 'step1' : 'step2');
                const isBusy = submittingId === key;
                const displayName = getDisplayName(item.guestName, idx, items.length);
                const dateStr = formatDateBr(
                  mode === 'initial' ? item.createdAt : item.updatedAt
                );

                return (
                  <View key={key} style={styles.itemCard}>
                    <View style={styles.itemHeader}>
                      <Text style={styles.itemName} numberOfLines={2}>
                        {mode === 'negotiation' ? `👤 ${displayName}` : displayName}
                      </Text>
                      {dateStr ? (
                        <Text style={styles.itemDate}>
                          {mode === 'negotiation' ? `Desde ${dateStr}` : dateStr}
                        </Text>
                      ) : null}
                    </View>

                    {isBusy ? (
                      <View style={styles.busyBox}>
                        <ActivityIndicator size="small" color="#1B4332" />
                        <Text style={styles.busyText}>Salvando resposta...</Text>
                      </View>
                    ) : step === 'answered' ? (
                      <View style={styles.answeredBox}>
                        <Text style={styles.answeredTitle}>✅ Resposta enviada!</Text>
                        <Text style={styles.answeredDesc}>{answeredMessages[key]}</Text>
                      </View>
                    ) : step === 'step1' ? (
                      <View style={styles.optionsCol}>
                        <TouchableOpacity
                          activeOpacity={0.8}
                          style={styles.btnPrimary}
                          onPress={() =>
                            setSteps((prev) => ({ ...prev, [key]: 'step2' }))
                          }
                        >
                          <Text style={styles.btnPrimaryText}>💬 Sim, conversamos</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          activeOpacity={0.8}
                          style={styles.btnOutline}
                          onPress={() => submitFeedback(item.id, false, 'no_contact')}
                        >
                          <Text style={styles.btnOutlineText}>⏳ Ainda não</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          activeOpacity={0.8}
                          style={styles.btnColleague}
                          onPress={() =>
                            submitFeedback(item.id, false, 'colleague_inquiry')
                          }
                        >
                          <Text style={styles.btnColleagueText}>
                            🩺 Outro psicólogo (dúvida sobre a Yelo)
                          </Text>
                        </TouchableOpacity>
                      </View>
                    ) : step === 'step2' ? (
                      <View style={styles.optionsCol}>
                        {mode === 'initial' ? (
                          <Text style={styles.stepPrompt}>Como está esse atendimento?</Text>
                        ) : null}

                        <TouchableOpacity
                          activeOpacity={0.8}
                          style={styles.btnOption}
                          onPress={() => submitFeedback(item.id, true, 'started')}
                        >
                          <Text style={styles.btnOptionText}>✅ Já iniciou a terapia</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          activeOpacity={0.8}
                          style={styles.btnOption}
                          onPress={() =>
                            mode === 'negotiation'
                              ? handlePostponeNegotiation(item.id)
                              : submitFeedback(item.id, true, 'talking')
                          }
                        >
                          <Text style={styles.btnOptionText}>🤝 Estamos negociando</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          activeOpacity={0.8}
                          style={styles.btnOption}
                          onPress={() =>
                            setSteps((prev) => ({ ...prev, [key]: 'step3' }))
                          }
                        >
                          <Text style={styles.btnOptionText}>❌ Decidiu não iniciar</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          activeOpacity={0.8}
                          style={styles.btnOption}
                          onPress={() => submitFeedback(item.id, true, 'ghosted')}
                        >
                          <Text style={styles.btnOptionText}>👻 Parou de responder</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          activeOpacity={0.8}
                          style={styles.btnColleague}
                          onPress={() =>
                            submitFeedback(item.id, false, 'colleague_inquiry')
                          }
                        >
                          <Text style={styles.btnColleagueText}>
                            🩺 Era outro psicólogo (dúvida sobre a Yelo)
                          </Text>
                        </TouchableOpacity>

                        {mode === 'initial' ? (
                          <TouchableOpacity
                            activeOpacity={0.7}
                            style={styles.backBtn}
                            onPress={() =>
                              setSteps((prev) => ({ ...prev, [key]: 'step1' }))
                            }
                          >
                            <Text style={styles.backBtnText}>⬅ Voltar</Text>
                          </TouchableOpacity>
                        ) : null}
                      </View>
                    ) : (
                      <View style={styles.optionsCol}>
                        <Text style={styles.stepPrompt}>Qual foi o motivo principal?</Text>

                        <TouchableOpacity
                          activeOpacity={0.8}
                          style={styles.btnOption}
                          onPress={() =>
                            submitFeedback(item.id, true, 'not_started_price')
                          }
                        >
                          <Text style={styles.btnOptionText}>💰 Preço incompatível</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          activeOpacity={0.8}
                          style={styles.btnOption}
                          onPress={() =>
                            submitFeedback(item.id, true, 'not_started_schedule')
                          }
                        >
                          <Text style={styles.btnOptionText}>⏰ Horário incompatível</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          activeOpacity={0.8}
                          style={styles.btnOption}
                          onPress={() =>
                            submitFeedback(item.id, true, 'not_started_other')
                          }
                        >
                          <Text style={styles.btnOptionText}>🤷‍♂️ Outro motivo</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          activeOpacity={0.7}
                          style={styles.backBtn}
                          onPress={() =>
                            setSteps((prev) => ({ ...prev, [key]: 'step2' }))
                          }
                        >
                          <Text style={styles.backBtnText}>⬅ Voltar</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                );
              })}
            </ScrollView>
          )}

          {!allDone ? (
            <TouchableOpacity
              activeOpacity={0.75}
              style={styles.laterBtn}
              onPress={handleSnoozeModal}
            >
              <Text style={styles.laterBtnText}>Responder Mais Tarde</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'flex-end',
  },
  backdropPress: {
    flex: 1,
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 38 : 26,
    maxHeight: '88%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.16,
    shadowRadius: 16,
    elevation: 18,
  },
  handle: {
    width: 42,
    height: 4.5,
    borderRadius: 99,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 14,
  },
  header: {
    alignItems: 'center',
    marginBottom: 14,
  },
  title: {
    fontFamily: 'Fraunces_700Bold',
    fontSize: 22,
    color: '#1B4332',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13.8,
    color: '#475569',
    textAlign: 'center',
    lineHeight: 20,
    marginTop: 5,
    paddingHorizontal: 4,
  },
  listScroll: {
    maxHeight: 420,
  },
  listContent: {
    paddingBottom: 6,
  },
  itemCard: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 16,
    padding: 15,
    marginBottom: 12,
  },
  itemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 11,
  },
  itemName: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: '#1B4332',
  },
  itemDate: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#64748B',
  },
  optionsCol: {
    gap: 8,
  },
  stepPrompt: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#334155',
    textAlign: 'center',
    marginBottom: 2,
  },
  btnPrimary: {
    backgroundColor: '#1B4332',
    borderRadius: 999,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  btnPrimaryText: {
    color: '#FFFFFF',
    fontSize: 14.2,
    fontWeight: '700',
  },
  btnOutline: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 999,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  btnOutlineText: {
    color: '#475569',
    fontSize: 14.2,
    fontWeight: '700',
  },
  btnOption: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 999,
    paddingVertical: 11.5,
    paddingHorizontal: 16,
  },
  btnOptionText: {
    color: '#1E293B',
    fontSize: 14,
    fontWeight: '600',
  },
  btnColleague: {
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    borderRadius: 999,
    paddingVertical: 11.5,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  btnColleagueText: {
    color: '#3730A3',
    fontSize: 13.5,
    fontWeight: '700',
  },
  backBtn: {
    alignItems: 'center',
    paddingVertical: 6,
    marginTop: 2,
  },
  backBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748B',
  },
  busyBox: {
    paddingVertical: 18,
    alignItems: 'center',
    gap: 8,
  },
  busyText: {
    fontSize: 13,
    color: '#475569',
    fontWeight: '500',
  },
  answeredBox: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: 12,
    padding: 14,
    alignItems: 'center',
  },
  answeredTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#166534',
    marginBottom: 4,
  },
  answeredDesc: {
    fontSize: 12.8,
    color: '#334155',
    textAlign: 'center',
    lineHeight: 18,
  },
  doneBox: {
    paddingVertical: 30,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  doneText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1B4332',
    textAlign: 'center',
    lineHeight: 23,
  },
  laterBtn: {
    marginTop: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 999,
    paddingVertical: 13,
    alignItems: 'center',
  },
  laterBtnText: {
    color: '#475569',
    fontSize: 14,
    fontWeight: '700',
  },
});
