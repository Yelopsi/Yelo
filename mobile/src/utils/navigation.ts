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
 * Volta na pilha quando há histórico; caso contrário navega para a página inicial (/).
 * Evita telas sem saída quando abertas por Redirect, router.replace() ou deep link.
 */
export function goBackOrHome(router: NavRouter): void {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace('/');
  }
}
