import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckSquare, Loader2, Share2, Square, Trash2, X } from 'lucide-react';
import {
  subscribeJoinedTeamConnections,
  subscribeMyTeamConnections,
} from '@/src/services/teamService';
import {
  revokeRecapShare,
  shareRecapToPartners,
} from '@/src/services/recapService';
import type {
  PartnerOption,
  RecapRecord,
  RecapShareRecord,
} from '@/src/types/recap';
import type { TeamConnection } from '@/src/types/user';

interface ShareRecapModalProps {
  recap: RecapRecord;
  ownerId: string;
  ownerName: string;
  existingShares: RecapShareRecord[];
  onClose: () => void;
}

export function ShareRecapModal({
  recap,
  ownerId,
  ownerName,
  existingShares,
  onClose,
}: ShareRecapModalProps) {
  const [myConnections, setMyConnections] = useState<TeamConnection[]>([]);
  const [joinedConnections, setJoinedConnections] = useState<TeamConnection[]>([]);
  const [loadingPartners, setLoadingPartners] = useState(true);
  const [selectedPartnerIds, setSelectedPartnerIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [revokingShareId, setRevokingShareId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    let loadedMy = false;
    let loadedJoined = false;

    const markReady = () => {
      if (loadedMy && loadedJoined) {
        setLoadingPartners(false);
      }
    };

    const unsubMy = subscribeMyTeamConnections(ownerId, (conns) => {
      setMyConnections(conns);
      loadedMy = true;
      markReady();
    });

    const unsubJoined = subscribeJoinedTeamConnections(ownerId, (conns) => {
      setJoinedConnections(conns);
      loadedJoined = true;
      markReady();
    });

    return () => {
      unsubMy();
      unsubJoined();
    };
  }, [ownerId]);

  const partnerOptions = useMemo<PartnerOption[]>(() => {
    const map = new Map<string, PartnerOption>();

    for (const conn of myConnections) {
      if (conn.relationType !== 'partner') continue;
      if (!map.has(conn.memberId)) {
        map.set(conn.memberId, {
          partnerId: conn.memberId,
          partnerName: conn.memberName || conn.teamName || 'Partner',
          partnerEmail: conn.memberUsername ? `@${conn.memberUsername}` : '',
          connectionId: conn.connectionId,
        });
      }
    }

    for (const conn of joinedConnections) {
      if (conn.relationType !== 'partner') continue;
      if (!map.has(conn.inviterId)) {
        map.set(conn.inviterId, {
          partnerId: conn.inviterId,
          partnerName: conn.inviterName || 'Partner',
          partnerEmail: '',
          connectionId: conn.connectionId,
        });
      }
    }

    return Array.from(map.values()).sort((a, b) =>
      a.partnerName.localeCompare(b.partnerName, 'id'),
    );
  }, [joinedConnections, myConnections]);

  const shareByPartnerId = useMemo(
    () => new Map(existingShares.map((s) => [s.partnerId, s])),
    [existingShares],
  );

  const togglePartner = (partnerId: string) => {
    setFeedback(null);
    setSelectedPartnerIds((prev) =>
      prev.includes(partnerId)
        ? prev.filter((id) => id !== partnerId)
        : [...prev, partnerId],
    );
  };

  const handleShareSubmit = async () => {
    if (selectedPartnerIds.length === 0 || submitting) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const chosen = partnerOptions.filter((p) =>
        selectedPartnerIds.includes(p.partnerId),
      );
      await shareRecapToPartners({
        recap,
        ownerName,
        partners: chosen,
        existingShares,
      });
      setSelectedPartnerIds([]);
      setFeedback({
        type: 'success',
        message: 'Notifikasi konfirmasi rekap berhasil dikirim ke partner.',
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message:
          error instanceof Error ? error.message : 'Gagal membagikan rekap.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevoke = async (shareId: string) => {
    if (revokingShareId) return;
    setRevokingShareId(shareId);
    setFeedback(null);
    try {
      await revokeRecapShare(shareId);
    } catch (error) {
      setFeedback({
        type: 'error',
        message:
          error instanceof Error ? error.message : 'Gagal mencabut akses rekap.',
      });
    } finally {
      setRevokingShareId(null);
    }
  };

  const statusLabel = (status: RecapShareRecord['status']) => {
    if (status === 'accepted') return 'Diterima';
    if (status === 'declined') return 'Ditolak';
    return 'Menunggu konfirmasi';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 bg-white rounded-2xl shadow-xl max-w-md w-full p-6 border border-slate-200 max-h-[90vh] flex flex-col">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-900">
              Bagikan ke Partner
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {recap.title}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal bagikan"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-4">
          {loadingPartners ? (
            <div className="flex justify-center py-8">
              <Loader2 className="w-5 h-5 text-brand-600 animate-spin" />
            </div>
          ) : partnerOptions.length === 0 ? (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-center space-y-2">
              <p className="text-sm text-slate-600">
                Belum ada Partner/Tim aktif yang terhubung.
              </p>
              <Link
                to="/account"
                onClick={onClose}
                className="inline-block text-xs font-semibold text-brand-600 hover:text-brand-700"
              >
                Kelola Partner di Akun
              </Link>
            </div>
          ) : (
            <div className="space-y-2">
              {partnerOptions.map((partner) => {
                const existing = shareByPartnerId.get(partner.partnerId);
                const isAlreadyShared =
                  existing && existing.status !== 'declined';
                const isSelected = selectedPartnerIds.includes(
                  partner.partnerId,
                );

                return (
                  <div
                    key={partner.partnerId}
                    className={`p-3 rounded-xl border transition-colors flex items-center justify-between gap-3 ${
                      isAlreadyShared
                        ? 'bg-slate-50 border-slate-200'
                        : isSelected
                          ? 'bg-brand-50 border-brand-200'
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {isAlreadyShared ? (
                      <>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            {partner.partnerName}
                          </p>
                          <p className="text-xs text-slate-500">
                            {partner.partnerEmail
                              ? `${partner.partnerEmail} · `
                              : ''}
                            {statusLabel(existing.status)}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={revokingShareId === existing.id}
                          onClick={() => void handleRevoke(existing.id)}
                          title="Cabut akses"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer shrink-0"
                        >
                          {revokingShareId === existing.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                          <span>Cabut</span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => togglePartner(partner.partnerId)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        {isSelected ? (
                          <CheckSquare className="w-5 h-5 text-brand-600 shrink-0" />
                        ) : (
                          <Square className="w-5 h-5 text-slate-400 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            {partner.partnerName}
                          </p>
                          <p className="text-xs text-slate-500 truncate">
                            {existing?.status === 'declined'
                              ? 'Pernah menolak · Bagikan ulang'
                              : partner.partnerEmail || 'Partner/Tim'}
                          </p>
                        </div>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {feedback && (
            <div
              role="status"
              className={`p-3 rounded-lg border text-xs ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              {feedback.message}
            </div>
          )}
        </div>

        <div className="mt-5 pt-4 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            Tutup
          </button>
          {partnerOptions.length > 0 && (
            <button
              type="button"
              disabled={submitting || selectedPartnerIds.length === 0}
              onClick={() => void handleShareSubmit()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Share2 className="w-4 h-4" />
              )}
              <span>Bagikan</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
