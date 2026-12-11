import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Alert, AlertButton, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import YeloToast, { ToastType } from '../components/YeloToast';

export interface ToastContextData {
  showToast: (message: string, type?: ToastType, duration?: number) => void;
  hideToast: () => void;
}

const ToastContext = createContext<ToastContextData>({
  showToast: () => {},
  hideToast: () => {},
});

let globalShowToastFn: ((message: string, type?: ToastType, duration?: number) => void) | null = null;

export function showGlobalToast(message: string, type: ToastType = 'success', duration = 3500) {
  if (globalShowToastFn) {
    globalShowToastFn(message, type, duration);
  }
}

const GENERIC_TITLES = new Set([
  'sucesso',
  'atualizado',
  'erro',
  'aviso',
  'atenção',
  'atencao',
  'ops',
  'ops!',
  'alerta',
  'notificação',
  'notificacao',
  'favoritos',
  'dados',
]);

export function inferToastType(title?: string, message?: string): ToastType {
  const combined = `${title || ''} ${message || ''}`.toLowerCase();
  if (/erro|falha|inválid|invalid|incorret|bloquead|não foi poss|nao foi poss|impossível|excedid/.test(combined)) {
    return 'error';
  }
  if (/adicionad|atualizad|salvo|enviado|ativad|excluíd|desativad|sucesso|copiado|pronto|vinculad/.test(combined)) {
    return 'success';
  }
  if (/aviso|atenç|atencao|suporte|link|indispon|em breve|verifique|preencha|selecione|digite/.test(combined)) {
    return 'info';
  }
  if (/erro|falha/.test((title || '').toLowerCase())) return 'error';
  if (/sucesso/.test((title || '').toLowerCase())) return 'success';
  return 'info';
}

export function formatAlertToToastMessage(title?: string, message?: string): string {
  const t = String(title || '').trim();
  const m = String(message || '').trim();
  if (!m) return t;
  if (!t || GENERIC_TITLES.has(t.toLowerCase())) return m;
  if (m.toLowerCase().startsWith(t.toLowerCase())) return m;
  return `${t}: ${m}`;
}

export function shouldInterceptAlertAsToast(buttons?: AlertButton[]): boolean {
  if (!buttons || buttons.length === 0) return true;
  if (buttons.length === 1) {
    const onlyBtn = buttons[0];
    if (!onlyBtn || (typeof onlyBtn.onPress !== 'function' && onlyBtn.style !== 'destructive')) {
      return true;
    }
  }
  return false;
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const [message, setMessage] = useState<string | null>(null);
  const [type, setType] = useState<ToastType>('success');
  const [duration, setDuration] = useState<number>(3500);
  const [toastKey, setToastKey] = useState<number>(0);

  const showToast = useCallback((msg: string, toastType: ToastType = 'success', toastDuration = 3500) => {
    const cleanMsg = String(msg || '').trim();
    if (!cleanMsg) return;
    setType(toastType);
    setDuration(toastDuration);
    setMessage(cleanMsg);
    setToastKey((prev) => prev + 1);
  }, []);

  const hideToast = useCallback(() => {
    setMessage(null);
  }, []);

  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;

  useEffect(() => {
    globalShowToastFn = (msg, toastType = 'success', toastDuration = 3500) => {
      showToastRef.current(msg, toastType, toastDuration);
    };
    return () => {
      globalShowToastFn = null;
    };
  }, []);

  // Intercepta globalmente alertas simples (informativos) no app para exibir como pílula de baixo para cima,
  // mantendo diálogos de confirmação / múltipla escolha nativos.
  useEffect(() => {
    const originalAlert = Alert.alert.bind(Alert);
    const patchedAlert = (
      title: string,
      alertMessage?: string,
      buttons?: AlertButton[],
      options?: any
    ) => {
      if (shouldInterceptAlertAsToast(buttons)) {
        const text = formatAlertToToastMessage(title, alertMessage);
        const inferredType = inferToastType(title, alertMessage);
        showToastRef.current(text, inferredType, inferredType === 'error' ? 4000 : 3500);
        return;
      }
      originalAlert(title, alertMessage, buttons, options);
    };

    (Alert as any).alert = patchedAlert;
    return () => {
      (Alert as any).alert = originalAlert;
    };
  }, []);

  const bottomOffset = Math.max(insets.bottom, Platform.OS === 'ios' ? 24 : 16) + 78;

  return (
    <ToastContext.Provider value={{ showToast, hideToast }}>
      {children}
      <YeloToast
        message={message}
        type={type}
        duration={duration}
        toastKey={toastKey}
        bottomOffset={bottomOffset}
        onDismiss={hideToast}
      />
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
