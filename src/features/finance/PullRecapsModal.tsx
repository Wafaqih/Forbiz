import { useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowDownToLine,
  Calculator,
  ChevronRight,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import type { RecapRecord, RecapShareRecord } from '@/src/types/recap';
import { formatRecapConditionFilterSummary } from '@/src/utils/customCondition';
import { formatIndonesianDateTime } from '@/src/utils/date';
import { useModalFocusTrap } from '@/src/utils/useModalFocusTrap';

interface PullRecapsModalProps {
  availableRecaps: RecapRecord[];
  availableShares: RecapShareRecord[];
  onClose: () => void;
  onPullSelected: (recapIds: string[], shareIds: string[]) => Promise<void>;
}

export function PullRecapsModal({
  availableRecaps,
  availableShares,
  onClose,
  onPullSelected,
}: PullRecapsModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRecapIds, setSelectedRecapIds] = useState<string[]>([]);
  const [selectedShareIds, setSelectedShareIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useModalFocusTrap(true, modalRef, () => {
    if (!submitting) onClose();
  });

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredRecaps = useMemo(() => {
    if (!normalizedQuery) return availableRecaps;
    return availableRecaps.filter((r) =>
      r.title.toLowerCase().includes(normalizedQuery),
    );
  }, [availableRecaps, normalizedQuery]);

  const filteredShares = useMemo(() => {
    if (!normalizedQuery) return availableShares;
    return availableShares.filter(
      (s) =>
        s.recapTitle.toLowerCase().includes(normalizedQuery) ||
        s.ownerName.toLowerCase().includes(normalizedQuery),
    );
  }, [availableShares, normalizedQuery]);

  const totalAvailable = availableRecaps.length + availableShares.length;
  const totalSelected = selectedRecapIds.length + selectedShareIds.length;
  const filteredTotalCount = filteredRecaps.length + filteredShares.length;
  const allFilteredSelected =
    filteredTotalCount > 0 &&
    filteredRecaps.every((r) => selectedRecapIds.includes(r.id)) &&
    filteredShares.every((s) => selectedShareIds.includes(s.id));

  const toggleRecap = (recapId: string) => {
    setSelectedRecapIds((prev) =>
      prev.includes(recapId)
        ? prev.filter((id) => id !== recapId)
        : [...prev, recapId],
    );
  };

  const toggleShare = (shareId: string) => {
    setSelectedShareIds((prev) =>
      prev.includes(shareId)
        ? prev.filter((id) => id !== shareId)
        : [...prev, shareId],
    );
  };

  const handleToggleAllFiltered = () => {
    if (allFilteredSelected) {
      const fRecapSet = new Set(filteredRecaps.map((r) => r.id));
      const fShareSet = new Set(filteredShares.map((s) => s.id));
      setSelectedRecapIds((prev) => prev.filter((id) => !fRecapSet.has(id)));
      setSelectedShareIds((prev) => prev.filter((id) => !fShareSet.has(id)));
    } else {
      setSelectedRecapIds((prev) =>
        Array.from(new Set([...prev, ...filteredRecaps.map((r) => r.id)])),
      );
      setSelectedShareIds((prev) =>
        Array.from(new Set([...prev, ...filteredShares.map((s) => s.id)])),
      );
    }
  };

  const handleConfirmPull = async () => {
    if (totalSelected === 0 || submitting) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await onPullSelected(selectedRecapIds, selectedShareIds);
      onClose();
    } catch (error) {
      setErrorMsg(
        error instanceof Error
          ? error.message
          : 'Gagal menarik rekapitulasi ke Keuangan.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[2px] fb-modal-backdrop">
      <div
        className="fixed inset-0"
        onClick={() => {
          if (!submitting) onClose();
        }}
        aria-hidden="true"
      />
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="relative z-10 bg-white rounded-3xl shadow-xl max-w-2xl w-full border border-slate-200/80 max-h-[85vh] flex flex-col overflow-hidden outline-none fb-modal-panel"
      >
        <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-slate-100 flex items-start justify-between gap-4 shrink-0">
          <div className="flex items-start gap-3.5 min-w-0">
            <span className="w-10 h-10 rounded-2xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
              <ArrowDownToLine className="w-4.5 h-4.5" />
            </span>
            <div className="min-w-0">
              <h2 id={titleId} className="text-lg font-bold text-slate-900">
                Tarik dari Rekapitulasi
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                Pilih rekapan yang membutuhkan pengaturan fee dan pencatatan pembayaran.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Tutup modal"
            className="inline-flex items-center justify-center min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-4">
          {totalAvailable === 0 ? (
            <div className="text-center py-8 space-y-3">
              <div className="w-12 h-12 bg-slate-100 text-slate-500 rounded-2xl flex items-center justify-center mx-auto">
                <Calculator className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-slate-900">
                  Tidak ada rekap tersisa untuk ditarik
                </h3>
                <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
                  Semua rekap yang ada sudah masuk ke Keuangan atau Anda belum membuat rekapitulasi.
                </p>
              </div>
              <Link
                to="/recap"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 min-h-11 sm:min-h-9 px-5 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full transition-all active:scale-[0.98]"
              >
                <span>Buka Rekapitulasi</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari judul rekap atau nama pembuat..."
                    aria-label="Cari rekap untuk ditarik"
                    className="w-full min-h-10 pl-10 pr-3.5 py-2 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-2xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-500"
                  />
                </div>
                {filteredTotalCount > 0 && (
                  <button
                    type="button"
                    onClick={handleToggleAllFiltered}
                    className="min-h-10 sm:min-h-9 px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-full transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
                  >
                    {allFilteredSelected ? 'Batal Pilih Semua' : 'Pilih Semua'}
                  </button>
                )}
              </div>

              {filteredTotalCount === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6">
                  Tidak ada rekap yang cocok dengan kata kunci tersebut.
                </p>
              ) : (
                <div className="space-y-5">
                  {filteredRecaps.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-xs font-semibold text-slate-600">
                        Rekap Saya ({filteredRecaps.length})
                      </h3>
                      <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-2xl overflow-hidden">
                        {filteredRecaps.map((recap) => {
                          const checked = selectedRecapIds.includes(recap.id);
                          const isQuota = recap.summaryData?.recapBasis === 'quota';
                          const condLabelMap = new Map<string, string>();
                          for (const s of recap.summaryData?.submissions ?? []) {
                            if (s.customConditionId && s.customConditionLabel) {
                              condLabelMap.set(
                                s.customConditionId,
                                s.customConditionLabel,
                              );
                            }
                          }
                          const condFilterText = formatRecapConditionFilterSummary(
                            recap.summaryData?.conditionFilter,
                            condLabelMap,
                          );
                          return (
                            <label
                              key={recap.id}
                              className={`flex items-start gap-3 p-3.5 cursor-pointer transition-colors ${
                                checked ? 'bg-brand-50/40' : 'bg-white hover:bg-slate-50'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleRecap(recap.id)}
                                className="mt-0.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-semibold text-slate-900 truncate">
                                  {recap.title}
                                </p>
                                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                                  {recap.summaryData?.totalForms ?? 0} Formulir ·{' '}
                                  {isQuota
                                    ? `${recap.summaryData?.totalQuota ?? 0} Kuota`
                                    : `${recap.summaryData?.totalSubmissions ?? 0} Jawaban`}{' '}
                                  · {formatIndonesianDateTime(recap.createdAt)}
                                  {condFilterText ? ` · ${condFilterText}` : ''}
                                </p>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {filteredShares.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-xs font-semibold text-slate-600">
                        Rekap Dibagikan ({filteredShares.length})
                      </h3>
                      <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-2xl overflow-hidden">
                        {filteredShares.map((share) => {
                          const checked = selectedShareIds.includes(share.id);
                          return (
                            <label
                              key={share.id}
                              className={`flex items-start gap-3 p-3.5 cursor-pointer transition-colors ${
                                checked ? 'bg-brand-50/40' : 'bg-white hover:bg-slate-50'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleShare(share.id)}
                                className="mt-0.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-semibold text-slate-900 truncate">
                                  {share.recapTitle}
                                </p>
                                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                                  Dari {share.ownerName} · {share.totalForms} Formulir ·{' '}
                                  {share.totalSubmissions} Jawaban ·{' '}
                                  {formatIndonesianDateTime(
                                    share.recapCreatedAt ?? share.createdAt,
                                  )}
                                </p>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 p-3.5 bg-red-50 border border-red-200 rounded-2xl text-xs text-red-700"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        <div className="px-5 sm:px-6 py-4 border-t border-slate-100 flex items-center justify-between gap-3 bg-slate-50 shrink-0">
          <span className="text-xs text-slate-500 tabular-nums">
            {totalSelected > 0
              ? `${totalSelected} rekap dipilih`
              : 'Pilih rekap untuk ditarik'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="min-h-11 sm:min-h-9 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-full transition-colors cursor-pointer disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={totalSelected === 0 || submitting}
              onClick={() => void handleConfirmPull()}
              className="inline-flex items-center gap-1.5 min-h-11 sm:min-h-9 px-5 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap"
            >
              {submitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ArrowDownToLine className="w-3.5 h-3.5" />
              )}
              <span>Tarik ke Keuangan</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
