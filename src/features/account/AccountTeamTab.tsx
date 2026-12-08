import { useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  AlertCircle,
  Check,
  ChevronRight,
  Copy,
  Link2,
  Loader2,
  Mail,
  Power,
  QrCode,
  RefreshCw,
  UserPlus,
  Users,
} from 'lucide-react';
import { AccountRoleBadge } from '@/src/components/AccountRoleBadge';
import { QrCodeModal } from '@/src/components/QrCodeModal';
import type { PaidPlanTier, PaygItemId } from '@/src/config/plans';
import type {
  TeamConnection,
  TeamInvite,
  TeamInviteMode,
} from '@/src/types/user';
import { buildShareUrl } from '@/src/utils/shareUrl';

export type AccountTeamTabId = 'member' | 'partner' | 'incoming' | 'joined';

interface AccountTeamTabProps {
  isCreator: boolean;
  isCreatorOrAgency: boolean;
  profileEmail: string;
  maxMembers: number | null;
  maxPartners: number | null;
  activeTab: AccountTeamTabId;
  onSelectTab: (tab: AccountTeamTabId) => void;
  teamLoading: boolean;
  teamLoadError: string | null;
  onRetryTeamLoad: () => void;
  myConnections: TeamConnection[];
  partnerConnections: TeamConnection[];
  memberOnlyConnections: TeamConnection[];
  joinedConnections: TeamConnection[];
  visibleConnections: TeamConnection[];
  incomingInvites: TeamInvite[];
  pendingSentInvites: TeamInvite[];
  activeLinkInvite: TeamInvite | null;
  inviteMode: TeamInviteMode;
  inviteEmail: string;
  inviting: boolean;
  linkActionBusy: 'activate' | 'disable' | 'regenerate' | null;
  inviteFeedback: { type: 'error'; message: string } | null;
  incomingError: string | null;
  teamActionError: string | null;
  copiedInviteId: string | null;
  busyActionId: string | null;
  onInviteModeChange: (mode: TeamInviteMode) => void;
  onInviteEmailChange: (val: string) => void;
  onCreateInvite: (e: FormEvent) => Promise<void>;
  onActivateLinkInvite: () => Promise<void>;
  onDisableLinkInvite: () => Promise<void>;
  onRegenerateLinkInvite: () => Promise<void>;
  onCopyInviteLink: (inv: TeamInvite) => Promise<void>;
  onRevokeInvite: (inviteId: string) => Promise<void>;
  onAcceptInvite: (inv: TeamInvite) => Promise<void>;
  onDeclineInvite: (inviteId: string) => Promise<void>;
  onOpenConnectionDetail: (connectionId: string) => void;
  onOpenJoinedConnectionDetail: (connectionId: string) => void;
  onRemoveConnection: (connectionId: string) => Promise<void>;
  onOpenUpgradeModal: (
    reason?: string,
    tier?: PaidPlanTier,
    options?: { tab?: 'pass' | 'payg'; paygItem?: PaygItemId },
  ) => void;
}

export function AccountTeamTab({
  isCreator,
  isCreatorOrAgency,
  profileEmail,
  maxMembers,
  maxPartners,
  activeTab,
  onSelectTab,
  teamLoading,
  teamLoadError,
  onRetryTeamLoad,
  myConnections,
  partnerConnections,
  memberOnlyConnections,
  joinedConnections,
  visibleConnections,
  incomingInvites,
  pendingSentInvites,
  activeLinkInvite,
  inviteMode,
  inviteEmail,
  inviting,
  linkActionBusy,
  inviteFeedback,
  incomingError,
  teamActionError,
  copiedInviteId,
  busyActionId,
  onInviteModeChange,
  onInviteEmailChange,
  onCreateInvite,
  onActivateLinkInvite,
  onDisableLinkInvite,
  onRegenerateLinkInvite,
  onCopyInviteLink,
  onRevokeInvite,
  onAcceptInvite,
  onDeclineInvite,
  onOpenConnectionDetail,
  onOpenJoinedConnectionDetail,
  onRemoveConnection,
  onOpenUpgradeModal,
}: AccountTeamTabProps) {
  const [inviteQrOpen, setInviteQrOpen] = useState(false);

  const tabs: { id: AccountTeamTabId; label: string }[] = [
    { id: 'member', label: `Anggota (${myConnections.length})` },
    { id: 'partner', label: `Partner/Tim (${partnerConnections.length})` },
    {
      id: 'incoming',
      label:
        incomingInvites.length > 0
          ? `Undangan Masuk (${incomingInvites.length})`
          : 'Undangan Masuk',
    },
    { id: 'joined', label: `Terhubung (${joinedConnections.length})` },
  ];

  const handleTabKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const idx = tabs.findIndex((t) => t.id === activeTab);
    if (idx === -1) return;
    let nextIdx = -1;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = tabs.length - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      const nextTab = tabs[nextIdx];
      onSelectTab(nextTab.id);
      document.getElementById(`team-subtab-${nextTab.id}`)?.focus();
    }
  };

  return (
    <div
      id="account-panel-tim"
      role="tabpanel"
      aria-labelledby="account-tab-tim"
      className="space-y-6 fb-panel-enter"
    >
      <section className="fb-finance-surface border border-slate-200/80 rounded-3xl overflow-hidden">
        <div className="px-5 sm:px-6 py-5 border-b border-slate-200/80 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Tim &amp; Undangan
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {isCreator
                  ? 'Kelola Anggota dan Partner/Tim Anda, atau terima undangan dari Kreator lain.'
                  : `Undang hingga ${maxMembers ?? 10} Anggota & ${maxPartners ?? 2} Partner/Tim, atau terima undangan sebagai Anggota maupun Partner/Tim.`}
              </p>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Kategori tim dan undangan"
            onKeyDown={handleTabKeyDown}
            className="inline-flex items-center p-1 bg-slate-100 border border-slate-200/80 rounded-full overflow-x-auto max-w-full"
          >
            {tabs.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`team-subtab-${tab.id}`}
                  type="button"
                  role="tab"
                  tabIndex={selected ? 0 : -1}
                  aria-selected={selected}
                  onClick={() => onSelectTab(tab.id)}
                  className={`px-3.5 min-h-10 sm:min-h-8 text-xs sm:text-sm rounded-full transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                    selected
                      ? 'bg-white text-brand-700 font-semibold shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 font-medium'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-6">
          {teamLoadError && (
            <div
              role="alert"
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{teamLoadError}</span>
              </div>
              <button
                type="button"
                onClick={onRetryTeamLoad}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 min-h-9 text-xs font-semibold text-red-700 bg-white hover:bg-red-100/70 border border-red-200 rounded-full cursor-pointer shrink-0 self-start sm:self-auto"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Coba Lagi
              </button>
            </div>
          )}

          {teamActionError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{teamActionError}</span>
            </div>
          )}

          {/* Member & Partner Tab Content */}
          {(activeTab === 'member' || activeTab === 'partner') && (
            <>
              {activeTab === 'partner' && maxPartners === 0 ? (
                <div className="p-4 sm:p-5 bg-slate-50/70 border border-slate-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Kuota Partner/Tim pada akun Anda belum tersedia. Aktifkan paket atau tambah Slot Partner lewat Ketengan untuk mengundang Partner/Tim.
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenUpgradeModal(
                        'Mengundang Partner/Tim memerlukan kuota Partner aktif atau Slot Partner Ketengan.',
                        'pic',
                        { tab: 'payg', paygItem: 'extra_partners_3' },
                      )
                    }
                    className="inline-flex items-center justify-center px-5 min-h-11 sm:min-h-9 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full shadow-xs cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
                  >
                    Aktifkan Paket / Ketengan
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={(e) => void onCreateInvite(e)}
                  className="p-4 sm:p-5 bg-slate-50/70 rounded-2xl border border-slate-200/80 space-y-3.5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-slate-800">
                        {activeTab === 'partner'
                          ? 'Undang Partner / Tim Baru'
                          : 'Undang Anggota Baru'}
                      </span>
                      {activeTab === 'member' && maxMembers !== null && (
                        <span className="text-[11px] font-['Inter',ui-sans-serif,system-ui,sans-serif] text-slate-500 tabular-nums">
                          · {memberOnlyConnections.length}/{maxMembers} kuota anggota
                        </span>
                      )}
                      {activeTab === 'partner' && maxPartners !== null && (
                        <span className="text-[11px] font-['Inter',ui-sans-serif,system-ui,sans-serif] text-slate-500 tabular-nums">
                          · {partnerConnections.length}/{maxPartners} kuota partner
                        </span>
                      )}
                    </div>

                    {/* Unified segmented control */}
                    <div
                      role="group"
                      aria-label="Metode undangan"
                      className="grid grid-cols-2 sm:inline-flex items-center p-1 bg-slate-100 border border-slate-200 rounded-full self-start w-full sm:w-auto"
                    >
                      <button
                        type="button"
                        aria-pressed={inviteMode === 'email'}
                        onClick={() => onInviteModeChange('email')}
                        className={`inline-flex items-center justify-center gap-1.5 px-3 min-h-10 sm:min-h-8 text-xs font-medium rounded-full transition-colors cursor-pointer whitespace-nowrap ${
                          inviteMode === 'email'
                            ? 'bg-white text-slate-900 shadow-xs font-semibold'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Mail className="w-3.5 h-3.5" />
                        Email / Username
                      </button>
                      <button
                        type="button"
                        aria-pressed={inviteMode === 'link'}
                        onClick={() => onInviteModeChange('link')}
                        className={`inline-flex items-center justify-center gap-1.5 px-3 min-h-10 sm:min-h-8 text-xs font-medium rounded-full transition-colors cursor-pointer whitespace-nowrap ${
                          inviteMode === 'link'
                            ? 'bg-white text-slate-900 shadow-xs font-semibold'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        Tautan Undangan
                      </button>
                    </div>
                  </div>

                  {inviteMode === 'email' ? (
                    <>
                      <input
                        type="text"
                        required
                        value={inviteEmail}
                        onChange={(e) => onInviteEmailChange(e.target.value)}
                        placeholder="nama@email.com atau @username"
                        aria-label="Email atau username tujuan"
                        className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-brand-500"
                      />

                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <span className="text-xs text-slate-500">
                          {activeTab === 'partner'
                            ? 'Masukkan email akun atau @username tujuan. Undangan dikirim ke notifikasi target.'
                            : 'Khusus pengguna non-Kreator. Masukkan email atau @username tujuan; undangan dikirim ke notifikasi target.'}
                        </span>

                        <button
                          type="submit"
                          disabled={inviting}
                          className="inline-flex items-center justify-center gap-1.5 px-5 min-h-11 sm:min-h-9 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 disabled:cursor-not-allowed rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap shrink-0 self-stretch sm:self-auto"
                        >
                          {inviting ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <UserPlus className="w-3.5 h-3.5" />
                          )}
                          Kirim Undangan
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="space-y-3 pt-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-2 text-xs">
                          <span
                            className={`w-2 h-2 rounded-full ${
                              activeLinkInvite?.status === 'pending'
                                ? 'bg-emerald-500'
                                : 'bg-slate-300'
                            }`}
                          />
                          <span className="font-medium text-slate-700">
                            {!activeLinkInvite
                              ? 'Tautan belum diaktifkan'
                              : activeLinkInvite.status === 'pending'
                                ? 'Tautan Aktif'
                                : 'Tautan Nonaktif'}
                          </span>
                        </div>
                        <span className="text-xs text-slate-500">
                          {activeTab === 'partner'
                            ? 'Satu tautan berlaku untuk undangan Partner/Tim.'
                            : 'Satu tautan berlaku untuk undangan Anggota non-Kreator.'}
                        </span>
                      </div>

                      {activeLinkInvite && (
                        <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-2xl px-3.5 py-1.5">
                          <span
                            className={`flex-1 min-w-0 truncate font-mono text-xs ${
                              activeLinkInvite.status === 'pending'
                                ? 'text-slate-700'
                                : 'text-slate-400'
                            }`}
                          >
                            {buildShareUrl(`/invite/${activeLinkInvite.inviteToken}`)}
                          </span>
                          <button
                            type="button"
                            disabled={activeLinkInvite.status !== 'pending'}
                            onClick={() => void onCopyInviteLink(activeLinkInvite)}
                            className="inline-flex items-center justify-center gap-1 px-3 min-h-10 sm:min-h-8 text-xs font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100 disabled:opacity-40 disabled:cursor-not-allowed rounded-full cursor-pointer shrink-0"
                          >
                            {copiedInviteId === activeLinkInvite.id ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                                Tersalin
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                Salin
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={activeLinkInvite.status !== 'pending'}
                            onClick={() => setInviteQrOpen(true)}
                            title="QR Code Undangan"
                            aria-label="QR Code tautan undangan tim"
                            className="inline-flex items-center justify-center px-2.5 min-h-10 sm:min-h-8 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 disabled:opacity-40 disabled:cursor-not-allowed rounded-full cursor-pointer shrink-0"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {activeLinkInvite && (
                          <button
                            type="button"
                            disabled={linkActionBusy !== null}
                            onClick={() => void onRegenerateLinkInvite()}
                            className="inline-flex items-center justify-center gap-1.5 px-4 min-h-11 sm:min-h-9 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-60 disabled:cursor-not-allowed rounded-full transition-colors cursor-pointer whitespace-nowrap"
                          >
                            {linkActionBusy === 'regenerate' ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <RefreshCw className="w-3.5 h-3.5" />
                            )}
                            Perbarui
                          </button>
                        )}

                        {activeLinkInvite?.status === 'pending' ? (
                          <button
                            type="button"
                            disabled={linkActionBusy !== null}
                            onClick={() => void onDisableLinkInvite()}
                            className="inline-flex items-center justify-center gap-1.5 px-4 min-h-11 sm:min-h-9 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-red-50 hover:text-red-700 hover:border-red-200 disabled:opacity-60 disabled:cursor-not-allowed rounded-full transition-colors cursor-pointer whitespace-nowrap"
                          >
                            {linkActionBusy === 'disable' ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Power className="w-3.5 h-3.5" />
                            )}
                            Nonaktifkan
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={linkActionBusy !== null}
                            onClick={() => void onActivateLinkInvite()}
                            className="inline-flex items-center justify-center gap-1.5 px-5 min-h-11 sm:min-h-9 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 disabled:cursor-not-allowed rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap"
                          >
                            {linkActionBusy === 'activate' ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Power className="w-3.5 h-3.5" />
                            )}
                            Aktifkan
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {inviteFeedback && (
                    <p role="alert" className="text-xs text-red-600">
                      {inviteFeedback.message}
                    </p>
                  )}
                </form>
              )}

              {/* Active Connections List */}
              {teamLoading ? (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                  {[1, 2, 3].map((idx) => (
                    <div
                      key={idx}
                      className="px-4 py-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3">
                        <div className="h-4 w-5 bg-slate-100 rounded animate-pulse" />
                        <div className="h-4 w-36 bg-slate-100 rounded animate-pulse" />
                      </div>
                      <div className="h-4 w-4 bg-slate-100 rounded animate-pulse" />
                    </div>
                  ))}
                </div>
              ) : visibleConnections.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                    <Users className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-medium text-slate-700">
                    {activeTab === 'partner'
                      ? 'Belum ada Partner/Tim yang terhubung'
                      : 'Belum ada Anggota yang terhubung'}
                  </p>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto">
                    {activeTab === 'partner'
                      ? 'Partner/Tim dapat membantu mengelola rekapitulasi dan komponen Pilih Tim.'
                      : 'Kirim undangan di atas. Anggota yang menyetujui akan tampil di daftar ini.'}
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                  {visibleConnections.map((conn, index) => (
                    <button
                      key={conn.connectionId}
                      type="button"
                      onClick={() => onOpenConnectionDetail(conn.connectionId)}
                      className="w-full px-4 py-3.5 min-h-12 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-xs font-['Inter',ui-sans-serif,system-ui,sans-serif] font-semibold text-slate-400 tabular-nums shrink-0 min-w-[1.5rem]">
                          {index + 1}.
                        </span>
                        <span className="text-sm font-medium text-slate-900 truncate">
                          {conn.memberName || conn.teamName}
                        </span>
                        <AccountRoleBadge accountType={conn.memberAccountType} />
                        {activeTab === 'member' &&
                          conn.relationType === 'partner' && (
                            <span className="text-xs font-medium text-brand-700 shrink-0">
                              · Partner
                            </span>
                          )}
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>
                  ))}
                </div>
              )}

              {/* Pending Sent Invites */}
              {pendingSentInvites.length > 0 && (
                <div className="space-y-2.5 pt-1">
                  <p className="text-xs font-medium text-slate-500 tabular-nums">
                    Undangan Aktif ({pendingSentInvites.length})
                  </p>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                    {pendingSentInvites.map((inv) => (
                      <div
                        key={inv.id}
                        className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 truncate">
                            {inv.inviteMode === 'email'
                              ? inv.targetName || inv.targetEmail || 'Undangan Akun'
                              : 'Tautan Undangan'}
                          </p>
                          <p className="text-xs text-slate-500">
                            {inv.targetUid
                              ? 'Undangan Akun · Terkirim ke notifikasi & menu Akun'
                              : 'Undangan Email · Khusus email tujuan'}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => void onCopyInviteLink(inv)}
                            className="inline-flex items-center justify-center gap-1 px-3.5 min-h-10 sm:min-h-8 text-xs font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100 rounded-full cursor-pointer whitespace-nowrap"
                          >
                            {copiedInviteId === inv.id ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                                Tersalin
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                Salin Tautan
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={busyActionId === inv.id}
                            onClick={() => void onRevokeInvite(inv.id)}
                            className="inline-flex items-center justify-center px-3.5 min-h-10 sm:min-h-8 text-xs font-medium text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-full cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                          >
                            Batalkan
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {/* Incoming Invitations */}
          {activeTab === 'incoming' && (
            <>
              {incomingError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700"
                >
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{incomingError}</span>
                </div>
              )}

              {teamLoading ? (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                  {[1, 2].map((idx) => (
                    <div
                      key={idx}
                      className="p-4 flex items-center justify-between gap-3"
                    >
                      <div className="space-y-2 flex-1">
                        <div className="h-4 w-56 bg-slate-100 rounded animate-pulse" />
                        <div className="h-3 w-40 bg-slate-100 rounded animate-pulse" />
                      </div>
                      <div className="h-9 w-24 bg-slate-100 rounded-full animate-pulse shrink-0" />
                    </div>
                  ))}
                </div>
              ) : incomingInvites.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                    <Mail className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-medium text-slate-700">
                    Tidak ada undangan tim yang menunggu konfirmasi
                  </p>
                  {!profileEmail && (
                    <p className="text-xs text-slate-500">
                      Tambahkan email di tab Profil atau kaitkan Google untuk menerima undangan via email.
                    </p>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                  {incomingInvites.map((inv) => {
                    const blockedAsCreator =
                      inv.relationType === 'member' && isCreatorOrAgency;
                    const ineligibleNote = blockedAsCreator
                      ? 'Khusus pengguna non-Kreator.'
                      : null;
                    const isPartnerUpgrade =
                      inv.relationType === 'partner' &&
                      joinedConnections.some(
                        (c) =>
                          c.inviterId === inv.inviterId &&
                          c.relationType === 'member',
                      );

                    return (
                      <div
                        key={inv.id}
                        className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900">
                            {isPartnerUpgrade
                              ? `${inv.inviterName} meminta konfirmasi Anda menjadi Partner/Tim`
                              : `${inv.inviterName} mengundang Anda sebagai ${
                                  inv.relationType === 'partner'
                                    ? 'Partner/Tim'
                                    : 'Anggota'
                                }`}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {ineligibleNote ??
                              (isPartnerUpgrade
                                ? 'Anda akan mendapat akses pada komponen Pilih Tim dan Rekapitulasi.'
                                : 'Info pembayaran Anda akan terlihat oleh pengundang setelah disetujui.')}
                          </p>
                        </div>

                        <div className="flex items-center justify-end gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={busyActionId === inv.id}
                            onClick={() => void onDeclineInvite(inv.id)}
                            className="px-4 min-h-11 sm:min-h-9 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-full cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            Tolak
                          </button>
                          <button
                            type="button"
                            disabled={
                              busyActionId === inv.id || Boolean(ineligibleNote)
                            }
                            onClick={() => void onAcceptInvite(inv)}
                            className="inline-flex items-center justify-center gap-1.5 px-4 min-h-11 sm:min-h-9 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-full shadow-xs cursor-pointer"
                          >
                            {busyActionId === inv.id && (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            )}
                            Terima
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {/* Joined Connections */}
          {activeTab === 'joined' && (
            <>
              {teamLoading ? (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                  {[1, 2].map((idx) => (
                    <div
                      key={idx}
                      className="p-4 flex items-center justify-between gap-3"
                    >
                      <div className="space-y-2 flex-1">
                        <div className="h-4 w-40 bg-slate-100 rounded animate-pulse" />
                        <div className="h-3 w-28 bg-slate-100 rounded animate-pulse" />
                      </div>
                      <div className="h-9 w-16 bg-slate-100 rounded-full animate-pulse shrink-0" />
                    </div>
                  ))}
                </div>
              ) : joinedConnections.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                    <Users className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-medium text-slate-700">
                    Anda belum terhubung dengan Kreator mana pun
                  </p>
                  <p className="text-xs text-slate-500">
                    Undangan yang Anda setujui akan muncul di daftar ini.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                  {joinedConnections.map((conn) => (
                    <div
                      key={conn.connectionId}
                      className="p-4 flex items-center justify-between gap-3"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onOpenJoinedConnectionDetail(conn.connectionId)
                        }
                        className="min-w-0 flex-1 text-left hover:opacity-80 transition-opacity cursor-pointer min-h-11 flex flex-col justify-center"
                      >
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {conn.inviterName}
                        </p>
                        <p className="text-xs text-slate-500">
                          {conn.relationType === 'partner'
                            ? 'Partner/Tim'
                            : 'Anggota Tim'}{' '}
                          · Lihat kontak &amp; profil
                        </p>
                      </button>

                      <button
                        type="button"
                        disabled={busyActionId === conn.connectionId}
                        onClick={() => void onRemoveConnection(conn.connectionId)}
                        className="px-4 min-h-11 sm:min-h-9 text-xs font-medium text-red-700 hover:bg-red-50 border border-slate-200 hover:border-red-200 rounded-full transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                      >
                        Keluar
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </section>

      <QrCodeModal
        target={
          inviteQrOpen &&
          activeLinkInvite &&
          activeLinkInvite.status === 'pending'
            ? {
                url: buildShareUrl(`/invite/${activeLinkInvite.inviteToken}`),
                title:
                  activeTab === 'partner'
                    ? 'Undangan Partner / Tim'
                    : 'Undangan Anggota Tim',
                category: 'Undangan Tim Forbuz',
                subtitle: 'Scan untuk langsung bergabung ke tim.',
                fileName:
                  activeTab === 'partner'
                    ? 'undangan-partner-forbuz'
                    : 'undangan-anggota-forbuz',
              }
            : null
        }
        onClose={() => setInviteQrOpen(false)}
      />
    </div>
  );
}
