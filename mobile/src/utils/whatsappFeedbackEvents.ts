type OpenModalOptions = {
  force?: boolean;
};

type OpenModalListener = (options?: OpenModalOptions) => void;
type SubmittedListener = () => void;

const openListeners = new Set<OpenModalListener>();
const submittedListeners = new Set<SubmittedListener>();

/**
 * Solicita a abertura/verificação do modal automático de feedback de contatos no WhatsApp.
 * Quando `force: true`, ignora o adiamento local de 24h.
 */
export function requestOpenWhatsappFeedbackModal(options?: OpenModalOptions) {
  openListeners.forEach((listener) => {
    try {
      listener(options);
    } catch {
      // Falha silenciosa para não bloquear outros listeners
    }
  });
}

export function subscribeOpenWhatsappFeedbackModal(listener: OpenModalListener): () => void {
  openListeners.add(listener);
  return () => {
    openListeners.delete(listener);
  };
}

/**
 * Notifica telas (ex: Histórico de Contatos) que um feedback foi salvo via modal.
 */
export function emitWhatsappFeedbackSubmitted() {
  submittedListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Falha silenciosa
    }
  });
}

export function subscribeWhatsappFeedbackSubmitted(listener: SubmittedListener): () => void {
  submittedListeners.add(listener);
  return () => {
    submittedListeners.delete(listener);
  };
}
