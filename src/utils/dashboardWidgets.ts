const EARNINGS_WIDGET_KEY_PREFIX = 'forbiz:dashboard-earnings-widget:';
const DASHBOARD_WIDGET_EVENT = 'forbiz:dashboard-widgets-changed';

function getStorageKey(uid: string): string {
  return `${EARNINGS_WIDGET_KEY_PREFIX}${uid}`;
}

export function getDashboardEarningsWidgetEnabled(uid: string | null | undefined): boolean {
  if (typeof window === 'undefined' || !uid) return false;
  try {
    return window.localStorage.getItem(getStorageKey(uid)) === '1';
  } catch {
    return false;
  }
}

export function setDashboardEarningsWidgetEnabled(
  uid: string | null | undefined,
  enabled: boolean,
): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.setItem(getStorageKey(uid), enabled ? '1' : '0');
    window.dispatchEvent(
      new CustomEvent(DASHBOARD_WIDGET_EVENT, {
        detail: { uid, earningsEnabled: enabled },
      }),
    );
  } catch {
    // ignore storage errors
  }
}

export function subscribeDashboardEarningsWidgetEnabled(
  uid: string | null | undefined,
  onChange: (enabled: boolean) => void,
): () => void {
  onChange(getDashboardEarningsWidgetEnabled(uid));
  if (typeof window === 'undefined' || !uid) {
    return () => {};
  }

  const key = getStorageKey(uid);
  const handleStorage = (event: StorageEvent) => {
    if (event.key === key) {
      onChange(event.newValue === '1');
    }
  };
  const handleCustomEvent = (event: Event) => {
    const detail = (event as CustomEvent<{ uid?: string; earningsEnabled?: boolean }>).detail;
    if (!detail?.uid || detail.uid === uid) {
      onChange(getDashboardEarningsWidgetEnabled(uid));
    }
  };

  window.addEventListener('storage', handleStorage);
  window.addEventListener(DASHBOARD_WIDGET_EVENT, handleCustomEvent);

  return () => {
    window.removeEventListener('storage', handleStorage);
    window.removeEventListener(DASHBOARD_WIDGET_EVENT, handleCustomEvent);
  };
}
