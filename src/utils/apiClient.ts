import type { Unsubscribe } from '@/src/types/timestamp';

const SESSION_TOKEN_STORAGE_KEY = 'forbiz_session_token';
let inMemorySessionToken: string | null = null;
let activeSessionIdentity: string | null = null;
const sessionListeners = new Set<() => void>();
const unauthorizedListeners = new Set<() => void>();

export function setClientSessionToken(token: string | null): void {
  const normalized = token?.trim() || null;
  inMemorySessionToken = normalized;
  if (typeof window === 'undefined') return;
  try {
    if (normalized) {
      window.localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, normalized);
    } else {
      window.localStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted iframe modes; inMemorySessionToken stays active
  }
}

export function getClientSessionToken(): string | null {
  if (inMemorySessionToken) return inMemorySessionToken;
  if (typeof window === 'undefined') return null;
  try {
    const stored = window.localStorage.getItem(SESSION_TOKEN_STORAGE_KEY)?.trim() || null;
    if (stored) {
      inMemorySessionToken = stored;
    }
    return stored;
  } catch {
    return inMemorySessionToken;
  }
}

export function buildSessionHeaders(
  extra?: Record<string, string>,
): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
    ...(extra ?? {}),
  };
  const token = getClientSessionToken();
  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer fbz:${token}`;
  }
  return headers;
}

export function subscribeUnauthorizedSession(listener: () => void): Unsubscribe {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

export function notifyUnauthorizedSession(): void {
  setClientSessionToken(null);
  for (const listener of Array.from(unauthorizedListeners)) {
    listener();
  }
}

export function setActiveSessionIdentity(uid: string | null): void {
  const normalized = uid?.trim() || null;
  if (activeSessionIdentity === normalized) return;
  activeSessionIdentity = normalized;
  for (const listener of Array.from(sessionListeners)) {
    listener();
  }
}

export function getActiveSessionIdentity(): string | null {
  return activeSessionIdentity;
}

export function subscribeAuthSessionChange(listener: () => void): Unsubscribe {
  sessionListeners.add(listener);
  return () => {
    sessionListeners.delete(listener);
  };
}

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, message: string, code = 'API_ERROR') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export function isPermissionDeniedError(error: unknown): boolean {
  if (error instanceof ApiError) {
    return error.status === 403 || error.code === 'PERMISSION_DENIED';
  }
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = String((error as { code: unknown }).code);
    return code === 'PERMISSION_DENIED' || code === 'permission-denied';
  }
  return false;
}

export interface ApiFetchOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  authMode?: 'required' | 'optional' | 'none';
  timeoutMs?: number;
}

export async function apiFetch<T>(
  url: string,
  options: ApiFetchOptions = {},
): Promise<T> {
  const {
    method = 'GET',
    body,
    authMode = 'required',
    timeoutMs = 30000,
  } = options;

  const isTransientError = (error: ApiError) =>
    error.status === 0 ||
    error.status === 408 ||
    error.status === 502 ||
    error.status === 503 ||
    error.status === 504 ||
    (error.status === 500 && error.code === 'GATEWAY_ERROR');

  const executeOnce = async (): Promise<T> => {
    const headers = buildSessionHeaders(
      body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    );

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);

    let response: Response;
    try {
      response = await fetch(url, {
        method,
        headers,
        credentials: 'include',
        body: body !== undefined ? JSON.stringify(body) : undefined,
        cache: 'no-store',
        signal: controller.signal,
      });
    } catch (error) {
      window.clearTimeout(timer);
      if (error instanceof DOMException && error.name === 'AbortError') {
        throw new ApiError(
          408,
          'Permintaan ke server melebihi batas waktu. Periksa koneksi internet Anda dan coba lagi.',
          'TIMEOUT',
        );
      }
      throw new ApiError(
        0,
        'Tidak dapat terhubung ke server. Periksa koneksi internet Anda.',
        'NETWORK_ERROR',
      );
    } finally {
      window.clearTimeout(timer);
    }

    const text = await response.text().catch(() => '');
    let parsed: Record<string, unknown> = {};
    let jsonValid = false;
    if (text.trim()) {
      try {
        const raw = JSON.parse(text) as unknown;
        if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
          parsed = raw as Record<string, unknown>;
          jsonValid = true;
        }
      } catch {
        // Non-JSON response
      }
    }

    if (!response.ok) {
      const message =
        typeof parsed.error === 'string' && parsed.error.trim()
          ? parsed.error
          : `Permintaan gagal (${response.status}).`;
      const code =
        typeof parsed.code === 'string' && parsed.code.trim()
          ? parsed.code
          : response.status === 403
            ? 'PERMISSION_DENIED'
            : response.status === 401
              ? 'UNAUTHENTICATED'
              : response.status === 404
                ? 'NOT_FOUND'
                : response.status === 500 && !jsonValid
                  ? 'GATEWAY_ERROR'
                  : 'API_ERROR';
      if (response.status === 401 && authMode === 'required') {
        notifyUnauthorizedSession();
      }
      throw new ApiError(response.status, message, code);
    }

    if (text.trim() && !jsonValid) {
      throw new ApiError(
        502,
        'Sesi halaman perlu dimuat ulang. Silakan refresh browser Anda dan coba lagi.',
        'INVALID_RESPONSE',
      );
    }

    return parsed as T;
  };

  const retryDelaysMs = [700, 1600];
  let attempt = 0;
  while (true) {
    try {
      return await executeOnce();
    } catch (error) {
      if (
        method === 'GET' &&
        error instanceof ApiError &&
        isTransientError(error) &&
        attempt < retryDelaysMs.length
      ) {
        const delay = retryDelaysMs[attempt] ?? 1000;
        attempt += 1;
        await new Promise((resolve) => window.setTimeout(resolve, delay));
        continue;
      }
      throw error;
    }
  }
}

type TopicListener = () => void;
const topicListeners = new Map<string, Set<TopicListener>>();

export function subscribeTopic(topic: string, listener: TopicListener): Unsubscribe {
  let set = topicListeners.get(topic);
  if (!set) {
    set = new Set();
    topicListeners.set(topic, set);
  }
  set.add(listener);
  return () => {
    const existing = topicListeners.get(topic);
    if (!existing) return;
    existing.delete(listener);
    if (existing.size === 0) {
      topicListeners.delete(topic);
    }
  };
}

export function notifyTopic(...topics: string[]): void {
  const unique = Array.from(new Set(topics.filter(Boolean)));
  for (const topic of unique) {
    const listeners = topicListeners.get(topic);
    if (!listeners) continue;
    for (const listener of Array.from(listeners)) {
      listener();
    }
  }
}

export function createPollingSubscription<T>(
  topics: string | string[],
  fetcher: () => Promise<T>,
  onData: (data: T) => void,
  onError?: (error: unknown) => void,
  intervalMs = 5000,
): Unsubscribe {
  const topicList = Array.isArray(topics) ? topics : [topics];
  let disposed = false;
  let inFlight = false;
  let pendingRefresh = false;
  let consecutiveErrors = 0;
  let retryTimer: number | null = null;
  const retryDelaysMs = [1500, 3000, 6000, 10000];

  const isTransientApiError = (error: unknown): boolean =>
    error instanceof ApiError &&
    (error.status === 0 ||
      error.status === 408 ||
      error.status === 502 ||
      error.status === 503);

  const runFetch = async () => {
    if (disposed) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return;
    }
    if (inFlight) {
      pendingRefresh = true;
      return;
    }
    inFlight = true;
    try {
      const data = await fetcher();
      consecutiveErrors = 0;
      if (!disposed) {
        onData(data);
      }
    } catch (error) {
      if (!disposed) {
        consecutiveErrors += 1;
        const transient = isTransientApiError(error);
        if (onError) {
          if (!transient || consecutiveErrors > retryDelaysMs.length) {
            onError(error);
          }
        } else if (
          error instanceof ApiError &&
          error.status === 401
        ) {
          return;
        } else if (!transient) {
          console.error('Polling subscription error:', error);
        } else if (consecutiveErrors === retryDelaysMs.length + 1) {
          console.warn('Polling subscription temporarily unreachable:', error);
        }
        if (
          transient &&
          consecutiveErrors <= retryDelaysMs.length &&
          retryTimer === null
        ) {
          const delay = retryDelaysMs[consecutiveErrors - 1] ?? 3000;
          retryTimer = window.setTimeout(() => {
            retryTimer = null;
            if (!disposed) {
              void runFetch();
            }
          }, delay);
        }
      }
    } finally {
      inFlight = false;
      if (pendingRefresh && !disposed) {
        pendingRefresh = false;
        void runFetch();
      }
    }
  };

  void runFetch();

  const timer = window.setInterval(() => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      return;
    }
    void runFetch();
  }, intervalMs);

  const handleVisibility = () => {
    if (document.visibilityState === 'visible' && !disposed) {
      void runFetch();
    }
  };

  const handleOnline = () => {
    if (!disposed) {
      consecutiveErrors = 0;
      void runFetch();
    }
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibility);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('online', handleOnline);
  }

  const unsubTopics = topicList.map((t) =>
    subscribeTopic(t, () => {
      if (!disposed) {
        void runFetch();
      }
    }),
  );

  return () => {
    disposed = true;
    window.clearInterval(timer);
    if (retryTimer !== null) {
      window.clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibility);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', handleOnline);
    }
    for (const unsub of unsubTopics) {
      unsub();
    }
  };
}

interface SseRegEntry {
  topic: string;
  shareToken?: string;
  allowGuest?: boolean;
  count: number;
}

const sseEntries = new Map<string, SseRegEntry>();
const SSE_RETRY_DELAYS_MS = [1000, 2000, 5000, 10_000];
let sseSyncTimer: number | null = null;
let sseReconnectTimer: number | null = null;
let sseAbortController: AbortController | null = null;
let sseActiveKey = '';
let sseRetryStep = 0;
let sseForceTokenRefresh = false;
let sseNeedsCatchupRefresh = false;
let sseListenersInstalled = false;

function getSseEntryKey(topic: string, shareToken?: string): string {
  return `${topic}::${shareToken ?? ''}`;
}

function stopActiveSseStream(): void {
  if (sseReconnectTimer !== null) {
    window.clearTimeout(sseReconnectTimer);
    sseReconnectTimer = null;
  }
  if (sseAbortController) {
    sseAbortController.abort();
    sseAbortController = null;
  }
  sseActiveKey = '';
}

function buildDesiredSseSubs(): Array<{
  topic: string;
  shareToken?: string;
  allowGuest?: boolean;
}> {
  return Array.from(sseEntries.values())
    .map((entry) => ({
      topic: entry.topic,
      ...(entry.shareToken ? { shareToken: entry.shareToken } : {}),
      ...(entry.allowGuest ? { allowGuest: true } : {}),
    }))
    .sort((a, b) => {
      const ka = getSseEntryKey(a.topic, a.shareToken);
      const kb = getSseEntryKey(b.topic, b.shareToken);
      return ka.localeCompare(kb);
    });
}

function scheduleSseReconnect(): void {
  if (sseEntries.size === 0) return;
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
    return;
  }
  if (sseReconnectTimer !== null) return;

  const delay =
    SSE_RETRY_DELAYS_MS[Math.min(sseRetryStep, SSE_RETRY_DELAYS_MS.length - 1)];
  sseRetryStep = Math.min(sseRetryStep + 1, SSE_RETRY_DELAYS_MS.length - 1);

  sseReconnectTimer = window.setTimeout(() => {
    sseReconnectTimer = null;
    void connectSharedSseStream();
  }, delay);
}

function dispatchSseFrame(rawFrame: string): void {
  if (!rawFrame.trim()) return;
  let eventName = 'message';
  const dataLines: string[] = [];

  for (const rawLine of rawFrame.split(/\r?\n/)) {
    if (!rawLine || rawLine.startsWith(':')) continue;
    if (rawLine.startsWith('event:')) {
      eventName = rawLine.slice('event:'.length).trim();
    } else if (rawLine.startsWith('data:')) {
      dataLines.push(rawLine.slice('data:'.length).trimStart());
    }
  }

  if (eventName === 'connected') {
    sseRetryStep = 0;
    if (sseNeedsCatchupRefresh) {
      sseNeedsCatchupRefresh = false;
      const topics = Array.from(new Set(Array.from(sseEntries.values()).map((e) => e.topic)));
      if (topics.length > 0) {
        notifyTopic(...topics);
      }
    }
    return;
  }

  if (eventName === 'topic' && dataLines.length > 0) {
    try {
      const payload = JSON.parse(dataLines.join('\n')) as { topic?: unknown };
      if (typeof payload.topic === 'string' && payload.topic) {
        notifyTopic(payload.topic);
      }
    } catch {
      // Ignore malformed SSE payload
    }
  }
}

async function connectSharedSseStream(): Promise<void> {
  if (typeof window === 'undefined') return;
  if (sseEntries.size === 0) {
    stopActiveSseStream();
    sseNeedsCatchupRefresh = false;
    return;
  }
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
    stopActiveSseStream();
    sseNeedsCatchupRefresh = true;
    return;
  }

  const subscriptions = buildDesiredSseSubs();
  const sessionUid = getActiveSessionIdentity();
  const hasGuestTopic = subscriptions.some((s) => s.allowGuest);
  if (!sessionUid && !hasGuestTopic) {
    stopActiveSseStream();
    return;
  }
  const authIdentity = sessionUid ?? 'guest';
  const desiredKey = `${authIdentity}|${subscriptions
    .map((s) => getSseEntryKey(s.topic, s.shareToken))
    .join(',')}`;

  if (desiredKey === sseActiveKey && sseAbortController) {
    return;
  }

  stopActiveSseStream();
  const controller = new AbortController();
  sseAbortController = controller;
  sseActiveKey = desiredKey;

  try {
    const headers = buildSessionHeaders({
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    });
    sseForceTokenRefresh = false;

    const response = await fetch('/api/realtime/stream', {
      method: 'POST',
      headers,
      credentials: 'include',
      body: JSON.stringify({
        subscriptions: subscriptions.map((s) => ({
          topic: s.topic,
          ...(s.shareToken ? { shareToken: s.shareToken } : {}),
        })),
      }),
      cache: 'no-store',
      signal: controller.signal,
    });

    if (controller.signal.aborted) return;

    if (!response.ok || !response.body) {
      if (response.status === 401) {
        sseForceTokenRefresh = true;
      }
      if (sseAbortController === controller) {
        sseAbortController = null;
        sseActiveKey = '';
      }
      if (response.status === 400 || response.status === 403) {
        return;
      }
      sseNeedsCatchupRefresh = true;
      scheduleSseReconnect();
      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (!controller.signal.aborted) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const parts = buffer.split(/\r?\n\r?\n/);
      buffer = parts.pop() ?? '';
      for (const frame of parts) {
        dispatchSseFrame(frame);
      }
    }

    if (!controller.signal.aborted && sseAbortController === controller) {
      sseAbortController = null;
      sseActiveKey = '';
      sseNeedsCatchupRefresh = true;
      scheduleSseReconnect();
    }
  } catch (error) {
    if (
      controller.signal.aborted ||
      (error instanceof DOMException && error.name === 'AbortError')
    ) {
      return;
    }
    if (sseAbortController === controller) {
      sseAbortController = null;
      sseActiveKey = '';
      sseNeedsCatchupRefresh = true;
      scheduleSseReconnect();
    }
  }
}

function scheduleSseSync(): void {
  if (typeof window === 'undefined') return;
  ensureGlobalSseListeners();
  if (sseSyncTimer !== null) {
    window.clearTimeout(sseSyncTimer);
  }
  sseSyncTimer = window.setTimeout(() => {
    sseSyncTimer = null;
    void connectSharedSseStream();
  }, 25);
}

function ensureGlobalSseListeners(): void {
  if (sseListenersInstalled || typeof window === 'undefined') return;
  sseListenersInstalled = true;

  subscribeAuthSessionChange(() => {
    if (sseEntries.size > 0) {
      sseNeedsCatchupRefresh = true;
      scheduleSseSync();
    }
  });

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (sseEntries.size === 0) return;
      if (document.visibilityState === 'hidden') {
        stopActiveSseStream();
        sseNeedsCatchupRefresh = true;
      } else {
        scheduleSseSync();
      }
    });
  }
}

function registerSseTopics(
  topics: string[],
  shareToken?: string,
  allowGuest?: boolean,
): Unsubscribe {
  const keys: string[] = [];
  for (const topic of topics) {
    const key = getSseEntryKey(topic, shareToken);
    keys.push(key);
    const existing = sseEntries.get(key);
    if (existing) {
      existing.count += 1;
      if (allowGuest) {
        existing.allowGuest = true;
      }
    } else {
      sseEntries.set(key, { topic, shareToken, allowGuest, count: 1 });
    }
  }

  scheduleSseSync();

  return () => {
    for (const key of keys) {
      const existing = sseEntries.get(key);
      if (!existing) continue;
      existing.count -= 1;
      if (existing.count <= 0) {
        sseEntries.delete(key);
      }
    }
    scheduleSseSync();
  };
}

export interface RealtimeSubscriptionOptions {
  shareToken?: string;
  allowGuest?: boolean;
  fallbackIntervalMs?: number;
}

export function createRealtimeSubscription<T>(
  topics: string | string[],
  fetcher: () => Promise<T>,
  onData: (data: T) => void,
  onError?: (error: unknown) => void,
  options: RealtimeSubscriptionOptions = {},
): Unsubscribe {
  const topicList = Array.isArray(topics) ? topics : [topics];
  const fallbackIntervalMs = options.fallbackIntervalMs ?? 25_000;
  let disposed = false;
  let inFlight = false;
  let pendingRefresh = false;
  let consecutiveErrors = 0;
  let retryTimer: number | null = null;
  const retryDelaysMs = [1500, 3000, 6000, 10000];

  const isTransientApiError = (error: unknown): boolean =>
    error instanceof ApiError &&
    (error.status === 0 ||
      error.status === 408 ||
      error.status === 502 ||
      error.status === 503 ||
      error.status === 504 ||
      (error.status === 500 && error.code === 'GATEWAY_ERROR'));

  const runFetch = async () => {
    if (disposed) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return;
    }
    if (inFlight) {
      pendingRefresh = true;
      return;
    }
    inFlight = true;
    try {
      const data = await fetcher();
      consecutiveErrors = 0;
      if (!disposed) {
        onData(data);
      }
    } catch (error) {
      if (!disposed) {
        consecutiveErrors += 1;
        const transient = isTransientApiError(error);
        if (onError) {
          if (!transient || consecutiveErrors > retryDelaysMs.length) {
            onError(error);
          }
        } else if (
          error instanceof ApiError &&
          error.status === 401
        ) {
          return;
        } else if (!transient) {
          console.error('Realtime subscription error:', error);
        } else if (consecutiveErrors === retryDelaysMs.length + 1) {
          console.warn('Realtime subscription temporarily unreachable:', error);
        }
        if (
          transient &&
          consecutiveErrors <= retryDelaysMs.length &&
          retryTimer === null
        ) {
          const delay = retryDelaysMs[consecutiveErrors - 1] ?? 3000;
          retryTimer = window.setTimeout(() => {
            retryTimer = null;
            if (!disposed) {
              void runFetch();
            }
          }, delay);
        }
      }
    } finally {
      inFlight = false;
      if (pendingRefresh && !disposed) {
        pendingRefresh = false;
        void runFetch();
      }
    }
  };

  void runFetch();

  const timer = window.setInterval(() => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      return;
    }
    void runFetch();
  }, fallbackIntervalMs);

  const handleVisibility = () => {
    if (document.visibilityState === 'visible' && !disposed) {
      void runFetch();
    }
  };

  const handleOnline = () => {
    if (!disposed) {
      consecutiveErrors = 0;
      void runFetch();
    }
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibility);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('online', handleOnline);
  }

  const unsubTopics = topicList.map((t) =>
    subscribeTopic(t, () => {
      if (!disposed) {
        void runFetch();
      }
    }),
  );

  const unsubSse = registerSseTopics(
    topicList,
    options.shareToken,
    options.allowGuest,
  );

  return () => {
    disposed = true;
    window.clearInterval(timer);
    if (retryTimer !== null) {
      window.clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibility);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', handleOnline);
    }
    unsubSse();
    for (const unsub of unsubTopics) {
      unsub();
    }
  };
}
