import { useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  Copy,
  CreditCard,
  ExternalLink,
  Loader2,
  Lock,
  MessageCircle,
  Send,
  X,
} from 'lucide-react';
import { AccountRoleBadge } from '@/src/components/AccountRoleBadge';
import {
  maskAccountHolder,
  type PaymentInfo,
  type PublicUserProfile,
  type TeamConnection,
  type TeamInvite,
} from '@/src/types/user';
import { formatIndonesianDate } from '@/src/utils/date';
import { useModalFocusTrap } from '@/src/utils/useModalFocusTrap';
import { buildTelegramUrl, buildWhatsappUrl } from '@/src/utils/validation';

interface ConnectionDetailModalProps {
  selectedConnection: TeamConnection | null;
  selectedJoinedConnection: TeamConnection | null;
  inspectedPublicProfile: PublicUserProfile | null;
  loadingInspectedProfile: boolean;
  memberPayments: Record<string, PaymentInfo | null>;
  pendingPartnerInviteByUid: Map<string, TeamInvite>;
  canManagePartners: boolean;
  activeTab: 'member' | 'partner' | 'incoming' | 'joined';
  modalError: string | null;
  busyActionId: string | null;
  copiedPaymentUid: string | null;
  confirmPromoteId: string | null;
  confirmDemoteId: string | null;
  confirmRemoveId: string | null;
  onSetConfirmPromoteId: (id: string | null) => void;
  onSetConfirmDemoteId: (id: string | null) => void;
  onSetConfirmRemoveId: (id: string | null) => void;
  onClose: () => void;
  onCopyPayment: (uid: string, info: PaymentInfo) => Promise<void>;
  onRevokeInvite: (inviteId: string) => Promise<void>;
  onPromoteToPartner: (conn: TeamConnection) => Promise<void>;
  onDemotePartner: (connectionId: string) => Promise<void>;
  onRemoveConnection: (connectionId: string) => Promise<void>;
}

export function ConnectionDetailModal({
  selectedConnection,
  selectedJoinedConnection,
  inspectedPublicProfile,
  loadingInspectedProfile,
  memberPayments,
  pendingPartnerInviteByUid,
  canManagePartners,
  activeTab,
  modalError,
  busyActionId,
  copiedPaymentUid,
  confirmPromoteId,
  confirmDemoteId,
  confirmRemoveId,
  onSetConfirmPromoteId,
  onSetConfirmDemoteId,
  onSetConfirmRemoveId,
  onClose,
  onCopyPayment,
  onRevokeInvite,
  onPromoteToPartner,
  onDemotePartner,
  onRemoveConnection,
}: ConnectionDetailModalProps) {
  const isOpen = Boolean(selectedConnection || selectedJoinedConnection);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useModalFocusTrap(isOpen, dialogRef, onClose);

  if (!isOpen) return null;

  const isOwned = Boolean(selectedConnection);
  const conn = (selectedConnection ?? selectedJoinedConnection)!;
  const targetUid = isOwned ? conn.memberId : conn.inviterId;
  const displayName = isOwned ? conn.memberName || conn.teamName : conn.inviterName;
  const payment =
    inspectedPublicProfile?.payment ??
    (isOwned ? memberPayments[conn.memberId] : null) ??
    null;
  const pendingPartnerInvite =
    isOwned && activeTab === 'member' && conn.relationType === 'member'
      ? pendingPartnerInviteByUid.get(conn.memberId)
      : undefined;
  const canPromote =
    isOwned &&
    canManagePartners &&
    activeTab === 'member' &&
    conn.relationType === 'member' &&
    !pendingPartnerInvite;
  const canDemote =
    isOwned &&
    activeTab === 'partner' &&
    conn.relationType === 'partner' &&
    conn.memberAccountType !== 'creator';

  const waContact = inspectedPublicProfile?.contact?.whatsapp ?? '';
  const tgContact = inspectedPublicProfile?.contact?.telegram ?? '';
  const waContactUrl = waContact ? buildWhatsappUrl(waContact) : '';
  const tgContactUrl = tgContact ? buildTelegramUrl(tgContact) : '';
  const targetUsername =
    inspectedPublicProfile?.username || conn.memberUsername || '';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="connection-detail-title"
      className="fixed inset-0 z-50 flex items-stretch sm:items-center justify-center p-0 sm:p-4 bg-slate-900/45 backdrop-blur-[2px] fb-modal-backdrop"
    >
      <div
        className="fixed inset-0"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        ref={dialogRef}
        tabIndex={-1}
        className="relative z-10 w-full sm:max-w-md bg-white border-0 sm:border sm:border-slate-200 rounded-none sm:rounded-3xl shadow-xl overflow-hidden h-dvh sm:h-auto sm:max-h-[90dvh] flex flex-col focus:outline-none fb-modal-panel"
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <h2
              id="connection-detail-title"
              className="text-base font-bold text-slate-900 truncate"
            >
              {displayName}
            </h2>
            <AccountRoleBadge
              accountType={
                inspectedPublicProfile?.accountType ??
                (isOwned ? conn.memberAccountType : 'creator')
              }
            />
            {conn.relationType === 'partner' && (
              <span className="inline-flex items-center px-2.5 py-0.5 text-xs font-medium text-brand-700 bg-brand-50 border border-brand-200 rounded-full shrink-0">
                Partner
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup detail koneksi"
            className="inline-flex items-center justify-center min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-full transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-5">
          {modalError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{modalError}</span>
            </div>
          )}

          {/* Info Kontak */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-slate-500">
              Informasi Kontak
            </h3>
            {loadingInspectedProfile ? (
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl flex items-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Memuat kontak...</span>
              </div>
            ) : inspectedPublicProfile && inspectedPublicProfile.contact === null ? (
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl flex items-center gap-2 text-xs text-slate-600">
                <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>Informasi kontak bersifat privat</span>
              </div>
            ) : (
              <dl className="divide-y divide-slate-100 border border-slate-200 rounded-2xl text-xs">
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-slate-500 shrink-0 flex items-center gap-1.5">
                    <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                    WhatsApp
                  </dt>
                  <dd className="font-medium text-slate-900 truncate">
                    {waContact ? (
                      waContactUrl ? (
                        <a
                          href={waContactUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-brand-700 hover:underline"
                        >
                          <span>{waContact}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        waContact
                      )
                    ) : (
                      <span className="text-slate-400">Belum diisi</span>
                    )}
                  </dd>
                </div>
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-slate-500 shrink-0 flex items-center gap-1.5">
                    <Send className="w-3.5 h-3.5 text-sky-600" />
                    Telegram
                  </dt>
                  <dd className="font-medium text-slate-900 truncate">
                    {tgContact ? (
                      tgContactUrl ? (
                        <a
                          href={tgContactUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-brand-700 hover:underline"
                        >
                          <span>@{tgContact}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        `@${tgContact}`
                      )
                    ) : (
                      <span className="text-slate-400">Belum diisi</span>
                    )}
                  </dd>
                </div>
              </dl>
            )}
          </div>

          {/* Info Pembayaran */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-slate-500">
              Informasi Pembayaran
            </h3>
            {payment ? (
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                    <CreditCard className="w-4 h-4 text-brand-600 shrink-0" />
                    <span>{payment.providerName}</span>
                  </div>
                  <p className="text-sm font-['Inter',ui-sans-serif,system-ui,sans-serif] font-semibold tabular-nums text-slate-800">
                    {payment.accountNumber}
                  </p>
                  <p className="text-xs text-slate-500 truncate">
                    a.n. {maskAccountHolder(payment.accountHolder)}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void onCopyPayment(targetUid, payment)}
                  aria-label="Salin nomor rekening pembayaran"
                  className="inline-flex items-center justify-center gap-1 px-3.5 min-h-10 sm:min-h-8 text-xs font-semibold text-brand-700 bg-white hover:bg-brand-50 border border-slate-200 rounded-full transition-colors cursor-pointer shrink-0"
                >
                  {copiedPaymentUid === targetUid ? (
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
              </div>
            ) : inspectedPublicProfile?.paymentVisibility === 'private' ? (
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl flex items-center gap-2 text-xs text-slate-600">
                <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>Informasi pembayaran bersifat privat</span>
              </div>
            ) : (
              <p className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-500">
                Belum mengisi informasi pembayaran
              </p>
            )}
          </div>

          {/* Info Lainnya */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-slate-500">
              Info Lainnya
            </h3>
            <dl className="divide-y divide-slate-100 border border-slate-200 rounded-2xl text-xs">
              {targetUsername && (
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-slate-500 shrink-0">Username</dt>
                  <dd className="font-mono font-medium text-slate-900 truncate">
                    @{targetUsername}
                  </dd>
                </div>
              )}
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <dt className="text-slate-500 shrink-0">Status</dt>
                <dd className="font-medium text-slate-900">
                  {conn.relationType === 'partner' ? 'Partner/Tim' : 'Anggota'}
                </dd>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <dt className="text-slate-500 shrink-0">Terhubung</dt>
                <dd className="font-medium text-slate-900 tabular-nums">
                  {formatIndonesianDate(conn.createdAt)}
                </dd>
              </div>
              {inspectedPublicProfile?.otherInfo?.createdAt && (
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-slate-500 shrink-0">Bergabung Forbuz</dt>
                  <dd className="font-medium text-slate-900 tabular-nums">
                    {formatIndonesianDate(inspectedPublicProfile.otherInfo.createdAt)}
                  </dd>
                </div>
              )}
            </dl>

            {targetUsername && (
              <Link
                to={`/u/${targetUsername}`}
                onClick={onClose}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:underline pt-1 min-h-9"
              >
                <span>Buka halaman profil lengkap</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>
        </div>

        {/* Footer Aksi */}
        <div className="px-4 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50/70 space-y-2.5 shrink-0">
          {pendingPartnerInvite && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-amber-800">
                Menunggu konfirmasi Partner
              </span>
              <button
                type="button"
                disabled={busyActionId === pendingPartnerInvite.id}
                onClick={() => void onRevokeInvite(pendingPartnerInvite.id)}
                className="text-xs font-medium text-red-700 hover:underline cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0 min-h-9 px-2"
              >
                Batalkan
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2">
            {canPromote &&
              (confirmPromoteId === conn.connectionId ? (
                <div className="flex flex-wrap items-center justify-end gap-2 w-full sm:w-auto">
                  <span className="text-xs text-brand-700 mr-auto sm:mr-1">
                    Jadikan Partner?
                  </span>
                  <button
                    type="button"
                    disabled={busyActionId === conn.connectionId}
                    onClick={() => onSetConfirmPromoteId(null)}
                    className="px-4 min-h-10 sm:min-h-9 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-full cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={busyActionId === conn.connectionId}
                    onClick={() => void onPromoteToPartner(conn)}
                    className="inline-flex items-center gap-1.5 px-4 min-h-10 sm:min-h-9 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {busyActionId === conn.connectionId && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    )}
                    Ya, Jadikan Partner
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onSetConfirmRemoveId(null);
                    onSetConfirmPromoteId(conn.connectionId);
                  }}
                  className="px-4 min-h-11 sm:min-h-9 text-xs font-semibold text-brand-700 bg-white hover:bg-brand-50 border border-brand-200 rounded-full transition-colors cursor-pointer"
                >
                  Jadikan Partner
                </button>
              ))}

            {canDemote ? (
              confirmDemoteId === conn.connectionId ? (
                <div className="flex flex-wrap items-center justify-end gap-2 w-full sm:w-auto">
                  <span className="text-xs text-red-700 mr-auto sm:mr-1">
                    Lepas status Partner?
                  </span>
                  <button
                    type="button"
                    disabled={busyActionId === conn.connectionId}
                    onClick={() => onSetConfirmDemoteId(null)}
                    className="px-4 min-h-10 sm:min-h-9 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-full cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={busyActionId === conn.connectionId}
                    onClick={() => void onDemotePartner(conn.connectionId)}
                    className="inline-flex items-center gap-1.5 px-4 min-h-10 sm:min-h-9 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-full cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {busyActionId === conn.connectionId && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    )}
                    Ya, Lepas Partner
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onSetConfirmDemoteId(conn.connectionId)}
                  className="px-4 min-h-11 sm:min-h-9 text-xs font-medium text-red-700 bg-white hover:bg-red-50 border border-slate-200 hover:border-red-200 rounded-full transition-colors cursor-pointer"
                >
                  Lepas Partner
                </button>
              )
            ) : confirmRemoveId === conn.connectionId ? (
              <div className="flex flex-wrap items-center justify-end gap-2 w-full sm:w-auto">
                <span className="text-xs text-red-700 mr-auto sm:mr-1">
                  {isOwned ? 'Keluarkan dari tim?' : 'Keluar dari tim?'}
                </span>
                <button
                  type="button"
                  disabled={busyActionId === conn.connectionId}
                  onClick={() => onSetConfirmRemoveId(null)}
                  className="px-4 min-h-10 sm:min-h-9 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-full cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={busyActionId === conn.connectionId}
                  onClick={() => void onRemoveConnection(conn.connectionId)}
                  className="inline-flex items-center gap-1.5 px-4 min-h-10 sm:min-h-9 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-full cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {busyActionId === conn.connectionId && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  )}
                  Ya, {isOwned ? 'Keluarkan' : 'Keluar'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onSetConfirmPromoteId(null);
                  onSetConfirmRemoveId(conn.connectionId);
                }}
                className="px-4 min-h-11 sm:min-h-9 text-xs font-medium text-red-700 bg-white hover:bg-red-50 border border-slate-200 hover:border-red-200 rounded-full transition-colors cursor-pointer"
              >
                {isOwned ? 'Keluarkan' : 'Keluar'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
