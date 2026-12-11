import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  ArrowRight,
  ClipboardCheck,
  ClipboardList,
  FileText,
  Info,
  Layers,
  LayoutDashboard,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  Table2,
  UserCircle,
  Wallet,
  X,
} from 'lucide-react';
import { NotificationBell } from '@/src/components/NotificationBell';
import { TierBadgeIcon } from '@/src/components/TierBadgeIcon';
import { UpgradePassModal } from '@/src/components/UpgradePassModal';
import { APP_VERSION } from '@/src/config/appInfo';
import {
  formatIdrCurrency,
  getNextUpgradeTier,
  getPlanDurationPrice,
  PLAN_DEFINITIONS,
  type PaidPlanTier,
} from '@/src/config/plans';
import { useTheme } from '@/src/contexts/ThemeContext';
import { useAuth } from '@/src/features/auth/AuthContext';
import {
  markAllNotificationsRead,
  markNotificationRead,
  subscribeUserNotifications,
} from '@/src/services/notificationService';
import { subscribePendingRecapShareCount } from '@/src/services/recapService';
import type { AppNotification } from '@/src/types/notification';
import {
  initNotificationSoundUnlock,
  isNotificationSoundEnabled,
  playNotificationSound,
  setNotificationSoundEnabled,
} from '@/src/utils/notificationSound';

interface AppLayoutProps {
  children: ReactNode;
}

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/forms', label: 'Formulir Saya', icon: FileText, end: false },
  { to: '/take-items', label: 'Item', icon: Layers, end: false },
  { to: '/sheets', label: 'Sheet', icon: Table2, end: false },
  { to: '/submitted', label: 'Formulir Diisi', icon: ClipboardCheck, end: false },
  { to: '/recap', label: 'Rekapitulasi', icon: ClipboardList, end: false },
  { to: '/finance', label: 'Keuangan', icon: Wallet, end: false },
  { to: '/account', label: 'Akun', icon: UserCircle, end: false },
  { to: '/about', label: 'Tentang Forbuz', icon: Info, end: true },
] as const;

export function AppLayout({ children }: AppLayoutProps) {
  const { profile, entitlement } = useAuth();
  const { theme, setTheme, savingTheme } = useTheme();
  const location = useLocation();
  const remainingPassDays =
    entitlement.isActivePass &&
    !entitlement.isPermanent &&
    entitlement.planExpiresAtMs
      ? Math.max(
          0,
          Math.ceil(
            (entitlement.planExpiresAtMs - Date.now()) / (24 * 60 * 60 * 1000),
          ),
        )
      : null;
  const isExpiringSoon = Boolean(remainingPassDays !== null && remainingPassDays <= 5);
  const showSidebarUpgradeCard = Boolean(
    profile &&
      location.pathname !== '/account' &&
      (!entitlement.isActivePass || isExpiringSoon),
  );
  const recommendedTier: PaidPlanTier =
    isExpiringSoon && entitlement.effectiveTier !== 'starter'
      ? entitlement.effectiveTier
      : getNextUpgradeTier(entitlement.effectiveTier);
  const recommendedPlan = PLAN_DEFINITIONS[recommendedTier];
  const availableCreditIdr = Math.max(0, entitlement.availableCreditIdr ?? 0);
  const reservedCreditIdr = Math.max(0, entitlement.reservedCreditIdr ?? 0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('forbuz_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [pendingRecapCount, setPendingRecapCount] = useState(0);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() =>
    isNotificationSoundEnabled(),
  );
  const seenNotificationIdsRef = useRef<Set<string>>(new Set());
  const notificationsInitializedRef = useRef(false);
  const soundEnabledRef = useRef(soundEnabled);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    initNotificationSoundUnlock();
  }, []);

  useEffect(() => {
    seenNotificationIdsRef.current.clear();
    notificationsInitializedRef.current = false;

    if (!profile?.uid) {
      setPendingRecapCount(0);
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    const unsubRecap = subscribePendingRecapShareCount(
      profile.uid,
      setPendingRecapCount,
    );
    const unsubNotif = subscribeUserNotifications(profile.uid, (payload) => {
      if (!notificationsInitializedRef.current) {
        notificationsInitializedRef.current = true;
        for (const item of payload.notifications) {
          seenNotificationIdsRef.current.add(item.id);
        }
      } else {
        let hasNewUnread = false;
        const newlyReceived: AppNotification[] = [];
        for (const item of payload.notifications) {
          if (!seenNotificationIdsRef.current.has(item.id)) {
            seenNotificationIdsRef.current.add(item.id);
            if (!item.isRead) {
              hasNewUnread = true;
              newlyReceived.push(item);
            }
          }
        }
        if (hasNewUnread) {
          if (soundEnabledRef.current) {
            void playNotificationSound();
          }
          if (
            typeof window !== 'undefined' &&
            'Notification' in window &&
            Notification.permission === 'granted'
          ) {
            for (const item of newlyReceived) {
              try {
                new Notification(item.title || 'Forbuz', {
                  body: item.message,
                  icon: '/assets/logo/Forbuz-logo-new.png',
                });
              } catch {
                // Ignore notification errors
              }
            }
          }
        }
      }
      setNotifications(payload.notifications);
      setUnreadCount(payload.unreadCount);
    });
    return () => {
      unsubRecap();
      unsubNotif();
    };
  }, [profile?.uid]);

  const handleToggleNotificationSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    setNotificationSoundEnabled(next);
    if (next) {
      void playNotificationSound();
    }
  };

  const handleToggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    void setTheme(next);
  };

  const handleToggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('forbuz_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const isWideSheetRoute =
    /^\/forms\/[^/]+\/sheet$/.test(location.pathname) ||
    /^\/take-items\/[^/]+\/sheet$/.test(location.pathname);

  const handleMarkNotificationRead = (notificationId: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === notificationId ? { ...n, isRead: true } : n)),
    );
    setUnreadCount((prev) => Math.max(0, prev - 1));
    void markNotificationRead(notificationId).catch(() => {});
  };

  const handleMarkAllNotificationsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
    void markAllNotificationsRead().catch(() => {});
  };

  const renderNavLinks = (onNavigate?: () => void, collapsed = false) => (
    <nav aria-label="Navigasi utama" className="space-y-1">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const baseLabel =
          item.to === '/account' && !profile ? 'Masuk' : item.label;
        const label =
          item.to === '/recap' && pendingRecapCount > 0
            ? `${baseLabel} (${pendingRecapCount})`
            : baseLabel;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            title={collapsed ? label : undefined}
            aria-label={collapsed ? label : undefined}
            className={({ isActive }) =>
              `relative flex items-center text-sm font-medium rounded-xl transition-colors whitespace-nowrap ${
                collapsed ? 'justify-center px-2 py-2.5' : 'gap-3 px-3 py-2.5'
              } ${
                isActive
                  ? 'bg-brand-50 text-brand-700'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`
            }
          >
            <Icon className="w-4 h-4 shrink-0" />
            {!collapsed && <span>{label}</span>}
            {collapsed && item.to === '/recap' && pendingRecapCount > 0 && (
              <span
                aria-hidden="true"
                className="absolute top-1.5 right-2 w-2 h-2 rounded-full bg-brand-600"
              />
            )}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row overflow-x-clip">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:flex md:flex-col md:shrink-0 bg-white border-r border-slate-200 py-6 justify-between transition-[width] duration-200 ease-out motion-reduce:transition-none ${
          sidebarCollapsed ? 'md:w-[72px] px-2.5' : 'md:w-60 px-4'
        }`}
      >
        <div>
          {sidebarCollapsed ? (
            <div className="mb-6 flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={handleToggleSidebarCollapsed}
                title="Perluas sidebar"
                aria-label="Perluas sidebar"
                aria-expanded={false}
                className="min-w-10 min-h-10 inline-flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="px-2 mb-8 flex items-center justify-between gap-2">
              <Link to="/" className="flex items-center min-w-0">
                <img
                  src="/assets/logo/Forbuz-logo-new.png"
                  alt="Forbuz"
                  className="h-8 w-auto object-contain"
                />
              </Link>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={handleToggleTheme}
                  disabled={savingTheme}
                  title={theme === 'dark' ? 'Mode terang (aktif: gelap)' : 'Mode gelap (aktif: terang)'}
                  aria-label="Ganti tema tampilan"
                  className="min-w-9 min-h-9 inline-flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {theme === 'dark' ? (
                    <Sun className="w-4 h-4 text-amber-500" />
                  ) : (
                    <Moon className="w-4 h-4 text-slate-600" />
                  )}
                </button>
                {profile && (
                  <NotificationBell
                    notifications={notifications}
                    unreadCount={unreadCount}
                    soundEnabled={soundEnabled}
                    onToggleSound={handleToggleNotificationSound}
                    onMarkRead={handleMarkNotificationRead}
                    onMarkAllRead={handleMarkAllNotificationsRead}
                    align="left"
                  />
                )}
                <button
                  type="button"
                  onClick={handleToggleSidebarCollapsed}
                  title="Ciutkan sidebar"
                  aria-label="Ciutkan sidebar"
                  aria-expanded={true}
                  className="min-w-9 min-h-9 inline-flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                >
                  <PanelLeftClose className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
          {renderNavLinks(undefined, sidebarCollapsed)}
        </div>

        <div className="mt-6 space-y-4">
          {sidebarCollapsed ? (
            <div className="flex flex-col items-center gap-1.5 pt-3 border-t border-slate-100">
              {showSidebarUpgradeCard && (
                <button
                  type="button"
                  onClick={() => setUpgradeModalOpen(true)}
                  title={isExpiringSoon ? 'Perpanjang Paket' : `Aktifkan ${recommendedPlan.name}`}
                  aria-label={isExpiringSoon ? 'Perpanjang Paket' : `Aktifkan ${recommendedPlan.name}`}
                  className="min-w-10 min-h-10 inline-flex items-center justify-center rounded-xl bg-blue-50/80 border border-blue-100 hover:bg-blue-100/70 transition-colors cursor-pointer"
                >
                  <TierBadgeIcon tier={recommendedTier} className="w-5 h-5" />
                </button>
              )}
              <button
                type="button"
                onClick={handleToggleTheme}
                disabled={savingTheme}
                title={theme === 'dark' ? 'Mode terang (aktif: gelap)' : 'Mode gelap (aktif: terang)'}
                aria-label="Ganti tema tampilan"
                className="min-w-10 min-h-10 inline-flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {theme === 'dark' ? (
                  <Sun className="w-4 h-4 text-amber-500" />
                ) : (
                  <Moon className="w-4 h-4 text-slate-600" />
                )}
              </button>
              {profile && (
                <NotificationBell
                  notifications={notifications}
                  unreadCount={unreadCount}
                  soundEnabled={soundEnabled}
                  onToggleSound={handleToggleNotificationSound}
                  onMarkRead={handleMarkNotificationRead}
                  onMarkAllRead={handleMarkAllNotificationsRead}
                  align="left"
                />
              )}
              <div
                className="pt-1 text-[11px] text-slate-400 font-mono tabular-nums"
                title={`Forbuz - Versi ${APP_VERSION}`}
              >
                v{APP_VERSION}
              </div>
            </div>
          ) : (
            <>
              {showSidebarUpgradeCard && (
                <div className="p-4 rounded-2xl bg-blue-50/70 border border-blue-100 flex flex-col gap-2.5">
                <div className="flex items-center gap-2">
                  <TierBadgeIcon tier={recommendedTier} className="w-5 h-5 shrink-0" />
                  <span className="text-xs font-bold text-slate-900">
                    {isExpiringSoon
                      ? remainingPassDays === 0
                        ? 'Paket Berakhir Hari Ini'
                        : `Paket Berakhir ${remainingPassDays} Hari Lagi`
                      : entitlement.isExpired
                        ? 'Paket Anda Berakhir'
                        : `Mulai ${recommendedPlan.name}`}
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed tabular-nums">
                  {isExpiringSoon
                    ? `${PLAN_DEFINITIONS[entitlement.effectiveTier].name} segera berakhir. Perpanjang agar fitur tetap aktif.`
                    : entitlement.limits.maxFormsTotal !== null
                      ? entitlement.effectiveTier === 'starter'
                        ? `Kuota formulir bulan ini ${entitlement.formsCreatedThisMonth ?? 0}/${entitlement.limits.maxFormsTotal} · Mulai ${formatIdrCurrency(getPlanDurationPrice(recommendedTier, 30, Boolean(entitlement.isFirstTimeBuyer)))}/30 hr`
                        : `Kuota formulir ${entitlement.formsCreatedTotal}/${entitlement.limits.maxFormsTotal} · Mulai ${formatIdrCurrency(getPlanDurationPrice(recommendedTier, 30, Boolean(entitlement.isFirstTimeBuyer)))}/30 hr`
                      : `Mulai ${formatIdrCurrency(getPlanDurationPrice(recommendedTier, 30, Boolean(entitlement.isFirstTimeBuyer)))} untuk 30 hari.`}
                </p>
                {!entitlement.isPermanent && (
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-blue-200/70 text-xs">
                    <span className="text-slate-600">Kredit Saldo</span>
                    <span className="text-right font-mono tabular-nums">
                      <span
                        className={`font-bold ${
                          availableCreditIdr > 0 ? 'text-brand-700' : 'text-slate-900'
                        }`}
                      >
                        {formatIdrCurrency(availableCreditIdr)}
                      </span>
                      {reservedCreditIdr > 0 && (
                        <span className="block text-[11px] font-normal text-amber-700">
                          {formatIdrCurrency(reservedCreditIdr)} pending
                        </span>
                      )}
                    </span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setUpgradeModalOpen(true)}
                  className="mt-0.5 w-full min-h-9 py-2 px-3 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-xl transition-colors flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <span>{isExpiringSoon ? 'Perpanjang Paket' : 'Aktifkan Paket'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              )}
              <div className="px-3 pt-3 border-t border-slate-100 text-xs text-slate-500 tabular-nums">
                Forbuz - Versi {APP_VERSION}
              </div>
            </>
          )}
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <header className="md:hidden sticky top-0 z-30 flex items-center justify-between px-4 h-14 bg-white border-b border-slate-200">
        <Link to="/" className="flex items-center">
          <img
            src="/assets/logo/Forbuz-logo-new.png"
            alt="Forbuz"
            className="h-7 w-auto object-contain"
          />
        </Link>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleToggleTheme}
            disabled={savingTheme}
            title={theme === 'dark' ? 'Mode terang (aktif: gelap)' : 'Mode gelap (aktif: terang)'}
            aria-label="Ganti tema tampilan"
            className="min-w-11 min-h-11 inline-flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-500" />
            ) : (
              <Moon className="w-4 h-4 text-slate-600" />
            )}
          </button>
          {profile && (
            <NotificationBell
              notifications={notifications}
              unreadCount={unreadCount}
              soundEnabled={soundEnabled}
              onToggleSound={handleToggleNotificationSound}
              onMarkRead={handleMarkNotificationRead}
              onMarkAllRead={handleMarkAllNotificationsRead}
              align="right"
            />
          )}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Buka menu navigasi"
            className="min-w-11 min-h-11 inline-flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Mobile Drawer */}
      <div
        className={`md:hidden fixed inset-0 z-40 flex transition-opacity duration-300 ease-in-out motion-reduce:transition-none ${
          mobileMenuOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        aria-hidden={!mobileMenuOpen}
      >
        <div
          className={`fixed inset-0 bg-slate-900/30 transition-opacity duration-300 ease-in-out motion-reduce:transition-none ${
            mobileMenuOpen ? 'opacity-100' : 'opacity-0'
          }`}
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
        <div
          className={`relative z-50 w-64 max-w-[80vw] bg-white h-full border-r border-slate-200 px-4 py-5 flex flex-col justify-between overflow-y-auto transform transition-transform duration-300 ease-in-out motion-reduce:transition-none ${
            mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div>
            <div className="flex items-center justify-between px-2 mb-6">
              <Link
                to="/"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center"
              >
                <img
                  src="/assets/logo/Forbuz-logo-new.png"
                  alt="Forbuz"
                  className="h-7 w-auto object-contain"
                />
              </Link>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Tutup menu navigasi"
                className="min-w-11 min-h-11 inline-flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderNavLinks(() => setMobileMenuOpen(false))}
          </div>
          <div className="mt-6 px-3 pt-3 border-t border-slate-100 text-xs text-slate-500 tabular-nums">
            Forbuz - Versi {APP_VERSION}
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1 min-w-0 flex flex-col">
        <div
          className={
            isWideSheetRoute
              ? 'w-full min-w-0 max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 py-8'
              : 'w-full min-w-0 flex-1 flex flex-col px-4 sm:px-8 py-6 sm:py-8'
          }
        >
          {children}
        </div>
      </main>

      <UpgradePassModal
        open={upgradeModalOpen}
        initialTier={recommendedTier}
        onClose={() => setUpgradeModalOpen(false)}
      />
    </div>
  );
}
