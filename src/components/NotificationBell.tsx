import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  CheckCheck,
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  HardDrive,
  Layers,
  Target,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AppNotification,
  NotificationCategory,
} from '@/src/types/notification';

interface NotificationBellProps {
  notifications: AppNotification[];
  unreadCount: number;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  align?: 'left' | 'right';
}

function getCategoryIcon(category: NotificationCategory) {
  switch (category) {
    case 'approvement':
      return ClipboardCheck;
    case 'recap':
      return ClipboardList;
    case 'team':
      return Users;
    case 'take_item':
      return Layers;
    case 'submission_target':
      return Target;
    case 'billing':
      return CreditCard;
    case 'system':
      return HardDrive;
    default:
      return Bell;
  }
}

function formatRelativeNotificationTime(item: AppNotification): string {
  const date =
    item.createdAt && typeof item.createdAt.toDate === 'function'
      ? item.createdAt.toDate()
      : null;
  if (!date) return '';

  const diffMs = Date.now() - date.getTime();
  if (diffMs < 60_000) return 'Baru saja';
  const diffMins = Math.floor(diffMs / 60_000);
  if (diffMins < 60) return `${diffMins} mnt lalu`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours} jam lalu`;

  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
  }).format(date);
}

export function NotificationBell({
  notifications,
  unreadCount,
  soundEnabled,
  onToggleSound,
  onMarkRead,
  onMarkAllRead,
  align = 'right',
}: NotificationBellProps) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'denied'
  );
  const containerRef = useRef<HTMLDivElement | null>(null);

  const handleRequestPermission = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const res = await Notification.requestPermission();
      setNotificationPermission(res);
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (containerRef.current && target && !containerRef.current.contains(target)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const visibleItems = useMemo(() => {
    if (filter === 'unread') {
      return notifications.filter((n) => !n.isRead);
    }
    return notifications;
  }, [filter, notifications]);

  const handleSelectItem = (item: AppNotification) => {
    if (!item.isRead) {
      onMarkRead(item.id);
    }
    setOpen(false);
    const target =
      item.link && item.link.startsWith('/') && !item.link.startsWith('//')
        ? item.link
        : '/';
    navigate(target);
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={
          unreadCount > 0
            ? `Notifikasi (${unreadCount} belum dibaca)`
            : 'Notifikasi'
        }
        aria-expanded={open}
        className={`relative p-2 rounded-lg transition-colors cursor-pointer ${
          open
            ? 'bg-brand-50 text-brand-700'
            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
        }`}
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-brand-600 text-white text-[10px] font-semibold leading-none flex items-center justify-center tabular-nums">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Daftar notifikasi"
          className={`absolute top-full mt-2 z-50 w-80 sm:w-96 max-w-[calc(100vw-2rem)] bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden ${
            align === 'left' ? 'left-0' : 'right-0'
          }`}
        >
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">Notifikasi</h2>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700 cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>Tandai dibaca</span>
                </button>
              )}
              <button
                type="button"
                onClick={onToggleSound}
                aria-label={
                  soundEnabled
                    ? 'Matikan suara notifikasi'
                    : 'Aktifkan suara notifikasi'
                }
                title={
                  soundEnabled
                    ? 'Matikan suara notifikasi'
                    : 'Aktifkan suara notifikasi'
                }
                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
              >
                {soundEnabled ? (
                  <Volume2 className="w-3.5 h-3.5" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                )}
              </button>
            </div>
          </div>

          {notificationPermission === 'default' && (
            <div className="px-4 py-2 bg-brand-50/70 border-b border-brand-100 flex items-center justify-between gap-2">
              <p className="text-[11px] text-brand-900">Aktifkan izin notifikasi agar muncul di layar HP.</p>
              <button
                type="button"
                onClick={handleRequestPermission}
                className="px-2 py-1 bg-brand-600 hover:bg-brand-700 text-white text-[11px] font-semibold rounded-md transition-colors shrink-0 cursor-pointer"
              >
                Aktifkan
              </button>
            </div>
          )}

          <div className="px-4 py-2 border-b border-slate-100 flex items-center gap-4 text-xs">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`font-medium pb-0.5 border-b-2 transition-colors cursor-pointer ${
                filter === 'all'
                  ? 'text-brand-700 border-brand-600'
                  : 'text-slate-500 border-transparent hover:text-slate-800'
              }`}
            >
              Semua
            </button>
            <button
              type="button"
              onClick={() => setFilter('unread')}
              className={`font-medium pb-0.5 border-b-2 transition-colors cursor-pointer ${
                filter === 'unread'
                  ? 'text-brand-700 border-brand-600'
                  : 'text-slate-500 border-transparent hover:text-slate-800'
              }`}
            >
              Belum dibaca{unreadCount > 0 ? ` (${unreadCount})` : ''}
            </button>
          </div>

          {visibleItems.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-slate-500">
              {filter === 'unread'
                ? 'Tidak ada notifikasi yang belum dibaca.'
                : 'Belum ada notifikasi.'}
            </div>
          ) : (
            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
              {visibleItems.map((item) => {
                const Icon = getCategoryIcon(item.category);
                const timeLabel = formatRelativeNotificationTime(item);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectItem(item)}
                    className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors cursor-pointer ${
                      item.isRead
                        ? 'bg-white hover:bg-slate-50'
                        : 'bg-brand-50/40 hover:bg-brand-50/70'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 mt-0.5 shrink-0 ${
                        item.isRead ? 'text-slate-400' : 'text-brand-600'
                      }`}
                    />
                    <div className="flex-1 min-w-0 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <p
                          className={`text-xs truncate ${
                            item.isRead
                              ? 'font-medium text-slate-700'
                              : 'font-semibold text-slate-900'
                          }`}
                        >
                          {item.title}
                        </p>
                        {timeLabel && (
                          <span className="text-[11px] text-slate-400 shrink-0 tabular-nums">
                            {timeLabel}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                        {item.message}
                      </p>
                    </div>
                    {!item.isRead && (
                      <span
                        aria-hidden="true"
                        className="w-2 h-2 rounded-full bg-brand-600 mt-1.5 shrink-0"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
