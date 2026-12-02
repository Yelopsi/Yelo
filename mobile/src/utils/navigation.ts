type NavRouter = {
  canGoBack: () => boolean;
  back: () => void;
  replace: (href: any) => void;
};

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
