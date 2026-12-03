import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckSquare, Loader2, Share2, Square, Trash2, X } from 'lucide-react';
import {
  deleteFormDistribution,
  distributeForm,
  subscribeFormDistributions,
} from '@/src/services/formBuilderService';
import { subscribeMyTeamConnections } from '@/src/services/teamService';
import type { SharedFormRecord } from '@/src/types/form';
import type { TeamConnection } from '@/src/types/user';

interface ShareFormModalProps {
  formId: string;
  formTitle: string;
  ownerId: string;
  ownerName: string;
  onClose: () => void;
}

export function ShareFormModal({
  formId,
  formTitle,
  ownerId,
  ownerName,
  onClose,
}: ShareFormModalProps) {
  const [connections, setConnections] = useState<TeamConnection[]>([]);
  const [distributions, setDistributions] = useState<SharedFormRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    let loadedConns = false;
    let loadedDists = false;

    const markReady = () => {
      if (loadedConns && loadedDists) {
        setLoading(false);
      }
    };

    const unsubConns = subscribeMyTeamConnections(ownerId, (items) => {
      setConnections(items);
      loadedConns = true;
      markReady();
    });

    const unsubDists = subscribeFormDistributions(formId, (items) => {
      setDistributions(items);
      loadedDists = true;
      markReady();
    });

    return () => {
      unsubConns();
      unsubDists();
    };
  }, [formId, ownerId]);

  const distributionByRecipient = useMemo(
    () => new Map(distributions.map((d) => [d.recipientId, d])),
    [distributions],
  );

  const sortedConnections = useMemo(() => {
    return [...connections].sort((a, b) => {
      if (a.relationType !== b.relationType) {
        return a.relationType === 'partner' ? -1 : 1;
      }
      const nameA = a.memberName || a.teamName || '';
      const nameB = b.memberName || b.teamName || '';
      return nameA.localeCompare(nameB, 'id');
    });
  }, [connections]);

  const unsharedConnections = useMemo(
    () => sortedConnections.filter((c) => !distributionByRecipient.has(c.memberId)),
    [sortedConnections, distributionByRecipient],
  );

  const toggleRecipient = (memberId: string) => {
    setFeedback(null);
    setSelectedIds((prev) =>
      prev.includes(memberId)
        ? prev.filter((id) => id !== memberId)
        : [...prev, memberId],
    );
  };

  const toggleSelectAll = () => {
    setFeedback(null);
    if (selectedIds.length === unsharedConnections.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(unsharedConnections.map((c) => c.memberId));
    }
  };

  const handleShareSubmit = async () => {
    if (selectedIds.length === 0 || submitting) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const recipients = sortedConnections
        .filter((c) => selectedIds.includes(c.memberId))
        .map((c) => ({
          recipientId: c.memberId,
          recipientName: c.memberName || c.teamName || 'Anggota',
          connectionId: c.connectionId,
        }));

      await distributeForm(formId, ownerName, recipients);
      setSelectedIds([]);
      setFeedback({
        type: 'success',
        message: 'Formulir berhasil dibagikan ke dashboard penerima.',
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message:
          error instanceof Error ? error.message : 'Gagal membagikan formulir.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevoke = async (dist: SharedFormRecord) => {
    if (revokingId) return;
    setRevokingId(dist.id);
    setFeedback(null);
    try {
      await deleteFormDistribution(dist.id);
      setDistributions((prev) => prev.filter((d) => d.id !== dist.id));
    } catch (error) {
      setFeedback({
        type: 'error',
        message:
          error instanceof Error ? error.message : 'Gagal mencabut akses formulir.',
      });
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 bg-white rounded-2xl shadow-xl max-w-md w-full p-6 border border-slate-200 max-h-[90vh] flex flex-col">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-900">
              Bagikan Formulir
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {formTitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal bagikan formulir"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-3">
          {loading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="w-5 h-5 text-brand-600 animate-spin" />
            </div>
          ) : sortedConnections.length === 0 ? (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-center space-y-2">
              <p className="text-sm text-slate-600">
                Belum ada Partner atau Anggota tim yang terhubung.
              </p>
              <Link
                to="/account"
                onClick={onClose}
                className="inline-block text-xs font-semibold text-brand-600 hover:text-brand-700"
              >
                Kelola Tim di Akun
              </Link>
            </div>
          ) : (
            <>
              {unsharedConnections.length > 1 && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={toggleSelectAll}
                    className="text-xs font-medium text-brand-600 hover:text-brand-700 cursor-pointer"
                  >
                    {selectedIds.length === unsharedConnections.length
                      ? 'Batal Pilih Semua'
                      : 'Pilih Semua'}
                  </button>
                </div>
              )}

              <div className="space-y-2">
                {sortedConnections.map((conn) => {
                  const existing = distributionByRecipient.get(conn.memberId);
                  const isSelected = selectedIds.includes(conn.memberId);
                  const displayName =
                    conn.memberName || conn.teamName || 'Anggota';
                  const roleSubtitle =
                    conn.relationType === 'partner'
                      ? conn.teamName && conn.teamName !== displayName
                        ? `Partner · ${conn.teamName}`
                        : 'Partner/Tim'
                      : conn.memberUsername
                        ? `Anggota · @${conn.memberUsername}`
                        : 'Anggota';

                  return (
                    <div
                      key={conn.connectionId}
                      className={`p-3 rounded-xl border transition-colors flex items-center justify-between gap-3 ${
                        existing
                          ? 'bg-slate-50 border-slate-200'
                          : isSelected
                            ? 'bg-brand-50 border-brand-200'
                            : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {existing ? (
                        <>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 truncate">
                              {displayName}
                            </p>
                            <p className="text-xs text-slate-500 truncate">
                              {roleSubtitle} · Dibagikan
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={revokingId === existing.id}
                            onClick={() => void handleRevoke(existing)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer shrink-0"
                          >
                            {revokingId === existing.id ? (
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
                          onClick={() => toggleRecipient(conn.memberId)}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          {isSelected ? (
                            <CheckSquare className="w-5 h-5 text-brand-600 shrink-0" />
                          ) : (
                            <Square className="w-5 h-5 text-slate-400 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 truncate">
                              {displayName}
                            </p>
                            <p className="text-xs text-slate-500 truncate">
                              {roleSubtitle}
                            </p>
                          </div>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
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
          {unsharedConnections.length > 0 && (
            <button
              type="button"
              disabled={submitting || selectedIds.length === 0}
              onClick={() => void handleShareSubmit()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Share2 className="w-4 h-4" />
              )}
              <span>Kirim ke Dashboard</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
