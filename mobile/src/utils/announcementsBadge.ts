import api from '../services/api';

type UnreadListener = (count: number) => void;

let currentUnreadCount = 0;
const listeners = new Set<UnreadListener>();
let inFlightRefresh: Promise<number> | null = null;

function notifyAll() {
  listeners.forEach((listener) => {
    try {
      listener(currentUnreadCount);
    } catch {
      // Ignora listener inválido
    }
  });
}

export function getUnreadAnnouncementsCount(): number {
  return currentUnreadCount;
}

export function setUnreadAnnouncementsCount(count: number): void {
  const normalized = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  if (normalized !== currentUnreadCount) {
    currentUnreadCount = normalized;
    notifyAll();
  }
}

export function subscribeUnreadAnnouncements(listener: UnreadListener): () => void {
  listeners.add(listener);
  listener(currentUnreadCount);
  return () => {
    listeners.delete(listener);
  };
}

export async function refreshUnreadAnnouncementsCount(): Promise<number> {
  if (inFlightRefresh) {
    return inFlightRefresh;
  }

  inFlightRefresh = (async () => {
    try {
      const res = await api.get(`/api/psychologists/me/announcements?t=${Date.now()}`);
      if (Array.isArray(res.data)) {
        const unread = res.data.filter((a: any) => !a?.read).length;
        setUnreadAnnouncementsCount(unread);
        return unread;
      }
    } catch {
      // Silencioso em falhas transitórias
    } finally {
      inFlightRefresh = null;
    }
    return currentUnreadCount;
  })();

  return inFlightRefresh;
}
