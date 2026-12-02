import type { ComponentProps } from 'react';
import type { Stack, Tabs } from 'expo-router';

type StackScreenOptions = Exclude<
  ComponentProps<typeof Stack>['screenOptions'],
  ((...args: any[]) => any) | undefined
>;

type TabScreenOptions = Exclude<
  ComponentProps<typeof Tabs>['screenOptions'],
  ((...args: any[]) => any) | undefined
>;

/**
 * Navegação hierárquica padrão em todo o app (estilo Nubank / Notion / Airbnb).
 * - iOS: transição nativa horizontal com parallax e gesto interativo pela borda esquerda.
 * - Android: `ios_from_right` para deslize horizontal consistente em vez do pop vertical padrão.
 */
export const APP_STACK_PUSH_OPTIONS: StackScreenOptions = {
  headerShown: false,
  animation: 'ios_from_right',
  gestureEnabled: true,
  animationTypeForReplace: 'push',
  contentStyle: { backgroundColor: '#ffffff' },
};

/**
 * Troca suave entre áreas principais / abas públicas e transição entre público e painel logado.
 * Evita deslize lateral da barra inferior e mantém a navegação entre pilares fluida.
 */
export const APP_ROOT_FADE_OPTIONS: StackScreenOptions = {
  headerShown: false,
  animation: 'fade',
  animationDuration: 180,
  animationTypeForReplace: 'push',
  gestureEnabled: false,
  contentStyle: { backgroundColor: '#ffffff' },
};

/**
 * Entrada vertical para fluxos focados (ex.: tela de login) com fechamento por gesto vertical.
 */
export const APP_AUTH_ENTRY_OPTIONS: StackScreenOptions = {
  headerShown: false,
  animation: 'slide_from_bottom',
  animationDuration: 280,
  gestureEnabled: true,
  gestureDirection: 'vertical',
  animationMatchesGesture: true,
  animationTypeForReplace: 'pop',
  contentStyle: { backgroundColor: '#ffffff' },
};

/**
 * Fluxos em etapas guiadas (questionários) que sobem de baixo sem fechamento acidental por gesto.
 */
export const APP_FLOW_SHEET_OPTIONS: StackScreenOptions = {
  headerShown: false,
  animation: 'slide_from_bottom',
  animationDuration: 280,
  gestureEnabled: false,
  contentStyle: { backgroundColor: '#ffffff' },
};

/**
 * Transição sutil de troca de abas na barra inferior (Psicólogo, Admin e Paciente).
 */
export const APP_TAB_BAR_TRANSITION: Pick<TabScreenOptions, 'animation' | 'transitionSpec'> = {
  animation: 'fade',
  transitionSpec: {
    animation: 'timing',
    config: { duration: 160 },
  },
};
