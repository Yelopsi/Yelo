type NavRouter = {
  canGoBack: () => boolean;
  back: () => void;
  replace: (href: any) => void;
  dismissTo?: (href: any) => void;
  dismissAll?: () => void;
};

export type RootNavigationLike = {
  isReady?: () => boolean;
  getRootState?: () => any;
  dispatch: (action: any) => void;
};

let explicitLogoutPending = false;
let explicitLogoutTimer: ReturnType<typeof setTimeout> | null = null;

export function isExplicitLogoutInProgress(): boolean {
  return explicitLogoutPending;
}

export function clearExplicitLogoutFlag(): void {
  explicitLogoutPending = false;
  if (explicitLogoutTimer) {
    clearTimeout(explicitLogoutTimer);
    explicitLogoutTimer = null;
  }
}

function findRootLayoutStackState(state: any): { key: string; routes?: Array<{ name?: string }> } | null {
  if (!state || typeof state !== 'object') return null;
  if (
    state.type === 'stack' &&
    Array.isArray(state.routeNames) &&
    state.routeNames.includes('index') &&
    (state.routeNames.includes('(tabs)') ||
      state.routeNames.includes('(admin)') ||
      state.routeNames.includes('(paciente)'))
  ) {
    return state;
  }
  if (Array.isArray(state.routes)) {
    for (const route of state.routes) {
      const found = findRootLayoutStackState(route?.state);
      if (found) return found;
    }
  }
  return null;
}

/**
 * Sai de qualquer grupo autenticado ((tabs), (admin), (paciente)) para a rota raiz "index".
 * Evita usar "/" por string porque o Expo Router resolve "/" para o index do próprio grupo.
 */
export function navigateToRootHome(
  router: Pick<NavRouter, 'replace' | 'dismissTo' | 'dismissAll'>,
  rootNavigation?: RootNavigationLike | null
): void {
  const rootState =
    rootNavigation && (typeof rootNavigation.isReady !== 'function' || rootNavigation.isReady())
      ? rootNavigation.getRootState?.()
      : null;
  const rootStackState = findRootLayoutStackState(rootState);

  if (rootNavigation && rootStackState?.key) {
    rootNavigation.dispatch({
      type: 'POP_TO',
      payload: { name: 'index' },
      target: rootStackState.key,
    });
    return;
  }

  if (typeof router.dismissAll === 'function') {
    try {
      router.dismissAll();
    } catch {
      // ignora quando a pilha já está na raiz
    }
  }
  if (typeof router.dismissTo === 'function') {
    router.dismissTo('/' as any);
  } else {
    router.replace('/' as any);
  }
}

/**
 * Navega para a página inicial raiz antes de limpar a sessão em memória,
 * evitando desmontar o navegador de abas simultaneamente à transição de saída.
 */
export async function logoutToHome(
  signOut: () => Promise<void>,
  router: Pick<NavRouter, 'replace' | 'dismissTo' | 'dismissAll'>,
  rootNavigation?: RootNavigationLike | null
): Promise<void> {
  explicitLogoutPending = true;
  if (explicitLogoutTimer) {
    clearTimeout(explicitLogoutTimer);
  }
  explicitLogoutTimer = setTimeout(() => {
    explicitLogoutPending = false;
    explicitLogoutTimer = null;
  }, 1500);

  navigateToRootHome(router, rootNavigation);

  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      setTimeout(resolve, 180);
    });
  });

  await signOut();
}

/**
 * Resolve a rota do painel correspondente ao tipo de usuário autenticado.
 */
export function getDashboardRoute(
  user?: { type?: string } | null
): '/(admin)' | '/(paciente)' | '/(tabs)' {
  if (user?.type === 'admin') return '/(admin)';
  if (user?.type === 'patient') return '/(paciente)';
  return '/(tabs)';
}

/**
 * Normaliza pathname removendo barra final (exceto na raiz "/").
 */
export function normalizeRoutePath(pathname?: string | null): string {
  if (!pathname || pathname === '/index') return '/';
  if (pathname.length > 1 && pathname.endsWith('/')) {
    return pathname.slice(0, -1);
  }
  return pathname;
}

/**
 * Troca entre abas principais públicas sem empilhar histórico duplicado nem deslizar a barra.
 */
export function navigatePublicRootTab(
  router: Pick<NavRouter, 'replace'>,
  currentPathname: string | null | undefined,
  targetRoute: '/' | '/perguntas' | '/sobre_psis'
): void {
  if (normalizeRoutePath(currentPathname) === targetRoute) return;
  router.replace(targetRoute as any);
}

/**
 * Volta na pilha quando há histórico; caso contrário navega para a rota fallback (padrão "/").
 * Evita telas sem saída quando abertas por Redirect, router.replace() ou deep link.
 */
export function goBackOrHome(router: NavRouter, fallbackRoute: any = '/'): void {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace(fallbackRoute);
  }
}
