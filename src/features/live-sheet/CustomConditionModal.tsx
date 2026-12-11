import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Loader2,
  Pencil,
  Plus,
  Settings2,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CustomConditionDefinition,
  CustomConditionTone,
  SubmissionRecord,
} from '@/src/types/form';
import {
  CUSTOM_CONDITION_DESCRIPTION_MAX,
  CUSTOM_CONDITION_LABEL_MAX,
  CUSTOM_CONDITION_MAX_ITEMS,
  CUSTOM_CONDITION_NOTE_MAX,
  CUSTOM_CONDITION_TONE_META,
  CUSTOM_CONDITION_TONES,
  createCustomConditionId,
  getCustomConditionToneMeta,
} from '@/src/utils/customCondition';

export type CustomConditionModalMode = 'apply' | 'manage';

interface CustomConditionModalProps {
  open: boolean;
  mode: CustomConditionModalMode;
  onChangeMode: (nextMode: CustomConditionModalMode) => void;
  conditions: CustomConditionDefinition[];
  isBatchGroup?: boolean;
  targetSubmission?: SubmissionRecord | null;
  bulkSubmissions?: SubmissionRecord[];
  conditionUsageCountMap?: Map<string, number>;
  saving?: boolean;
  error?: string | null;
  allowManage?: boolean;
  onSaveDefinitions?: (
    nextConditions: CustomConditionDefinition[],
  ) => Promise<CustomConditionDefinition[]>;
  onApplyCondition: (input: {
    conditionId: string | null;
    note: string;
  }) => Promise<void>;
  onClose: () => void;
}

export function CustomConditionModal({
  open,
  mode,
  onChangeMode,
  conditions,
  isBatchGroup = false,
  targetSubmission = null,
  bulkSubmissions = [],
  conditionUsageCountMap,
  saving = false,
  error = null,
  allowManage = true,
  onSaveDefinitions,
  onApplyCondition,
  onClose,
}: CustomConditionModalProps) {
  // Apply state
  const [selectedConditionId, setSelectedConditionId] = useState<string | null>(
    null,
  );
  const [note, setNote] = useState('');
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [quickLabel, setQuickLabel] = useState('');
  const [quickTone, setQuickTone] = useState<CustomConditionTone>('blue');
  const [quickSaving, setQuickSaving] = useState(false);

  // Manage presets state
  const [draftList, setDraftList] = useState<CustomConditionDefinition[]>([]);
  const [newLabel, setNewLabel] = useState('');
  const [newTone, setNewTone] = useState<CustomConditionTone>('blue');
  const [newDescription, setNewDescription] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [managingSaving, setManagingSaving] = useState(false);

  const wasOpenRef = useRef(false);
  const lastInitKeyRef = useRef('');

  const isBulk = bulkSubmissions.length > 0 && !targetSubmission;
  const targetInitKey = targetSubmission
    ? `single:${targetSubmission.id}`
    : bulkSubmissions.length > 0
      ? `bulk:${bulkSubmissions.map((s) => s.id).join(',')}`
      : 'manage';

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      lastInitKeyRef.current = '';
      return;
    }

    if (wasOpenRef.current && lastInitKeyRef.current === targetInitKey) {
      return;
    }

    wasOpenRef.current = true;
    lastInitKeyRef.current = targetInitKey;

    setLocalError(null);
    setDraftList(conditions);
    setEditingId(null);
    setNewLabel('');
    setNewTone('blue');
    setNewDescription('');

    if (targetSubmission) {
      setSelectedConditionId(targetSubmission.customConditionId ?? null);
      setNote(targetSubmission.customConditionNote ?? '');
      setQuickCreateOpen(allowManage && conditions.length === 0);
    } else if (bulkSubmissions.length > 0) {
      const firstId = bulkSubmissions[0]?.customConditionId ?? null;
      const allSame = bulkSubmissions.every(
        (s) => (s.customConditionId ?? null) === firstId,
      );
      setSelectedConditionId(allSame ? firstId : null);
      setNote('');
      setQuickCreateOpen(allowManage && conditions.length === 0);
    }
    setQuickLabel('');
    setQuickTone('blue');
  }, [allowManage, bulkSubmissions, conditions, open, targetInitKey, targetSubmission]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving && !managingSaving && !quickSaving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [managingSaving, onClose, open, quickSaving, saving]);

  if (!open) return null;

  const effectiveMode: CustomConditionModalMode = allowManage ? mode : 'apply';
  const isBusy = saving || managingSaving || quickSaving;
  const displayError = localError || error;

  const handleQuickCreateAndSelect = async () => {
    if (!allowManage || !onSaveDefinitions) return;
    const trimmed = quickLabel.trim().replace(/\s+/g, ' ');
    if (!trimmed) {
      setLocalError('Nama kondisi wajib diisi.');
      return;
    }
    if (
      conditions.some(
        (c) => c.label.toLowerCase() === trimmed.toLowerCase(),
      )
    ) {
      setLocalError('Nama kondisi tersebut sudah ada.');
      return;
    }
    if (conditions.length >= CUSTOM_CONDITION_MAX_ITEMS) {
      setLocalError(
        `Maksimal ${CUSTOM_CONDITION_MAX_ITEMS} kondisi kustom per formulir.`,
      );
      return;
    }

    setLocalError(null);
    setQuickSaving(true);
    try {
      const created: CustomConditionDefinition = {
        id: createCustomConditionId(),
        label: trimmed.slice(0, CUSTOM_CONDITION_LABEL_MAX),
        tone: quickTone,
      };
      const savedList = await onSaveDefinitions([...conditions, created]);
      setDraftList(savedList);
      const matched =
        savedList.find(
          (item) => item.label.toLowerCase() === created.label.toLowerCase(),
        ) ?? created;
      setSelectedConditionId(matched.id);
      setQuickLabel('');
      setQuickCreateOpen(false);
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Gagal membuat kondisi baru.',
      );
    } finally {
      setQuickSaving(false);
    }
  };

  const handleAddOrUpdateDraft = () => {
    const trimmed = newLabel.trim().replace(/\s+/g, ' ');
    if (!trimmed) {
      setLocalError('Nama kondisi wajib diisi.');
      return;
    }
    const cleanDesc = newDescription
      .trim()
      .slice(0, CUSTOM_CONDITION_DESCRIPTION_MAX);

    const duplicate = draftList.find(
      (c) =>
        c.id !== editingId && c.label.toLowerCase() === trimmed.toLowerCase(),
    );
    if (duplicate) {
      setLocalError('Nama kondisi tersebut sudah digunakan.');
      return;
    }

    setLocalError(null);
    if (editingId) {
      setDraftList((prev) =>
        prev.map((item) =>
          item.id === editingId
            ? {
                ...item,
                label: trimmed.slice(0, CUSTOM_CONDITION_LABEL_MAX),
                tone: newTone,
                ...(cleanDesc ? { description: cleanDesc } : { description: undefined }),
              }
            : item,
        ),
      );
      setEditingId(null);
    } else {
      if (draftList.length >= CUSTOM_CONDITION_MAX_ITEMS) {
        setLocalError(
          `Maksimal ${CUSTOM_CONDITION_MAX_ITEMS} kondisi kustom per formulir.`,
        );
        return;
      }
      setDraftList((prev) => [
        ...prev,
        {
          id: createCustomConditionId(),
          label: trimmed.slice(0, CUSTOM_CONDITION_LABEL_MAX),
          tone: newTone,
          ...(cleanDesc ? { description: cleanDesc } : {}),
        },
      ]);
    }
    setNewLabel('');
    setNewDescription('');
    setNewTone('blue');
  };

  const handleStartEditDraft = (item: CustomConditionDefinition) => {
    setLocalError(null);
    setEditingId(item.id);
    setNewLabel(item.label);
    setNewTone(item.tone);
    setNewDescription(item.description ?? '');
  };

  const handleRemoveDraft = (id: string) => {
    setLocalError(null);
    setDraftList((prev) => prev.filter((item) => item.id !== id));
    if (editingId === id) {
      setEditingId(null);
      setNewLabel('');
      setNewDescription('');
      setNewTone('blue');
    }
  };

  const handleSaveManage = async () => {
    if (!allowManage || !onSaveDefinitions) return;
    let nextListToSave = draftList;
    const pendingLabel = newLabel.trim().replace(/\s+/g, ' ');

    if (pendingLabel) {
      const cleanDesc = newDescription
        .trim()
        .slice(0, CUSTOM_CONDITION_DESCRIPTION_MAX);
      const duplicate = draftList.find(
        (c) =>
          c.id !== editingId &&
          c.label.toLowerCase() === pendingLabel.toLowerCase(),
      );
      if (duplicate) {
        setLocalError('Nama kondisi tersebut sudah digunakan.');
        return;
      }

      if (editingId) {
        nextListToSave = draftList.map((item) =>
          item.id === editingId
            ? {
                ...item,
                label: pendingLabel.slice(0, CUSTOM_CONDITION_LABEL_MAX),
                tone: newTone,
                ...(cleanDesc
                  ? { description: cleanDesc }
                  : { description: undefined }),
              }
            : item,
        );
      } else {
        if (draftList.length >= CUSTOM_CONDITION_MAX_ITEMS) {
          setLocalError(
            `Maksimal ${CUSTOM_CONDITION_MAX_ITEMS} kondisi kustom per formulir.`,
          );
          return;
        }
        nextListToSave = [
          ...draftList,
          {
            id: createCustomConditionId(),
            label: pendingLabel.slice(0, CUSTOM_CONDITION_LABEL_MAX),
            tone: newTone,
            ...(cleanDesc ? { description: cleanDesc } : {}),
          },
        ];
      }
      setDraftList(nextListToSave);
      setEditingId(null);
      setNewLabel('');
      setNewDescription('');
      setNewTone('blue');
    }

    setLocalError(null);
    setManagingSaving(true);
    try {
      await onSaveDefinitions(nextListToSave);
      if (targetSubmission || bulkSubmissions.length > 0) {
        onChangeMode('apply');
      } else {
        onClose();
      }
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan daftar kondisi kustom.',
      );
    } finally {
      setManagingSaving(false);
    }
  };

  const handleSubmitApply = async () => {
    setLocalError(null);
    try {
      await onApplyCondition({
        conditionId: selectedConditionId,
        note: selectedConditionId ? note.trim() : '',
      });
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Gagal menerapkan kondisi.',
      );
    }
  };

  const hasTargetContext = Boolean(targetSubmission || bulkSubmissions.length > 0);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="custom-condition-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-slate-900/45 backdrop-blur-[2px] fb-modal-backdrop"
    >
      <div
        className="fixed inset-0"
        onClick={() => {
          if (!isBusy) onClose();
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full sm:max-w-lg max-h-[92vh] sm:max-h-[88vh] bg-white border border-slate-200/80 rounded-t-[20px] sm:rounded-[20px] shadow-xl flex flex-col overflow-hidden fb-modal-panel">
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200/80 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2
                id="custom-condition-modal-title"
                className="text-base font-bold text-slate-900"
              >
                {effectiveMode === 'manage'
                  ? 'Kelola Kondisi Kustom'
                  : isBulk
                    ? `Tandai Kondisi (${bulkSubmissions.length} Respons)`
                    : 'Tandai Kondisi Baris'}
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {effectiveMode === 'manage'
                ? isBatchGroup
                  ? 'Daftar kondisi ini berlaku untuk semua sheet dalam grup dan hanya terlihat oleh Anda.'
                  : 'Penanda internal khusus pemilik formulir untuk mengelompokkan kondisi data.'
                : targetSubmission
                  ? `Pengirim: ${targetSubmission.userName}`
                  : `Terapkan kondisi ke ${bulkSubmissions.length} respons terpilih sekaligus.`}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {allowManage && effectiveMode === 'apply' && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setLocalError(null);
                  setDraftList(conditions);
                  onChangeMode('manage');
                }}
                className="inline-flex items-center gap-1.5 min-h-9 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                <Settings2 className="w-3.5 h-3.5" />
                <span>Kelola</span>
              </button>
            )}
            {allowManage && effectiveMode === 'manage' && hasTargetContext && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setLocalError(null);
                  onChangeMode('apply');
                }}
                className="inline-flex items-center gap-1.5 min-h-9 px-2.5 py-1.5 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 rounded-xl transition-colors cursor-pointer"
              >
                <Tag className="w-3.5 h-3.5" />
                <span>Tandai Baris</span>
              </button>
            )}
            <button
              type="button"
              disabled={isBusy}
              onClick={onClose}
              aria-label="Tutup dialog kondisi kustom"
              className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
          {displayError && (
            <div
              role="alert"
              className="px-3.5 py-2.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl"
            >
              {displayError}
            </div>
          )}

          {effectiveMode === 'apply' ? (
            <>
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-700">
                    Pilih Kondisi
                  </label>
                  {allowManage && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setLocalError(null);
                        setQuickCreateOpen((prev) => !prev);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:text-brand-700 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Buat kondisi baru</span>
                    </button>
                  )}
                </div>

                {allowManage && quickCreateOpen && (
                  <div className="p-3.5 rounded-xl bg-slate-50/90 border border-slate-200/90 space-y-3">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="quick-condition-label"
                        className="block text-xs font-medium text-slate-700"
                      >
                        Nama kondisi baru
                      </label>
                      <input
                        id="quick-condition-label"
                        type="text"
                        value={quickLabel}
                        onChange={(e) => setQuickLabel(e.target.value)}
                        maxLength={CUSTOM_CONDITION_LABEL_MAX}
                        placeholder="Misal: Prioritas Cair, Menunggu Revisi Klien..."
                        className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <span className="block text-xs font-medium text-slate-700">
                        Warna penanda
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {CUSTOM_CONDITION_TONES.map((tone) => {
                          const meta = CUSTOM_CONDITION_TONE_META[tone];
                          const isToneSelected = quickTone === tone;
                          return (
                            <button
                              key={tone}
                              type="button"
                              onClick={() => setQuickTone(tone)}
                              aria-label={`Warna ${meta.label}`}
                              aria-pressed={isToneSelected}
                              title={meta.label}
                              className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-all cursor-pointer ${meta.swatchClass} ${
                                isToneSelected
                                  ? 'ring-2 ring-offset-2 ring-brand-600 scale-105'
                                  : 'opacity-80 hover:opacity-100'
                              }`}
                            >
                              {isToneSelected && (
                                <Check className="w-3.5 h-3.5 text-white" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        disabled={quickSaving}
                        onClick={() => setQuickCreateOpen(false)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer"
                      >
                        Tutup
                      </button>
                      <button
                        type="button"
                        disabled={quickSaving || !quickLabel.trim()}
                        onClick={() => void handleQuickCreateAndSelect()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-xl cursor-pointer transition-colors"
                      >
                        {quickSaving && (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        )}
                        <span>Tambah & Pilih</span>
                      </button>
                    </div>
                  </div>
                )}

                {conditions.length === 0 ? (
                  <div className="p-4 rounded-xl border border-dashed border-slate-200 text-center space-y-1">
                    <p className="text-xs font-medium text-slate-700">
                      Belum ada kondisi kustom tersimpan.
                    </p>
                    <p className="text-xs text-slate-500">
                      {allowManage
                        ? 'Buat kondisi pertama Anda di atas untuk mulai menandai baris.'
                        : 'Hanya pemilik formulir yang dapat membuat atau mengedit daftar kondisi.'}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto pr-0.5">
                    {conditions.map((cond) => {
                      const meta = getCustomConditionToneMeta(cond.tone);
                      const isSelected = selectedConditionId === cond.id;
                      return (
                        <button
                          key={cond.id}
                          type="button"
                          onClick={() => setSelectedConditionId(cond.id)}
                          aria-pressed={isSelected}
                          className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer flex items-start justify-between gap-3 ${
                            isSelected
                              ? 'bg-brand-50/70 border-brand-300 ring-1 ring-brand-500/20'
                              : 'bg-white border-slate-200/90 hover:bg-slate-50/80'
                          }`}
                        >
                          <div className="min-w-0 space-y-1">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-medium border rounded-md ${meta.badgeClass}`}
                            >
                              <span
                                aria-hidden="true"
                                className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`}
                              />
                              <span>{cond.label}</span>
                            </span>
                            {cond.description && (
                              <p className="text-xs text-slate-500 line-clamp-2">
                                {cond.description}
                              </p>
                            )}
                          </div>
                          <span
                            aria-hidden="true"
                            className={`mt-0.5 w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                              isSelected
                                ? 'bg-brand-600 border-brand-600 text-white'
                                : 'border-slate-300 bg-white'
                            }`}
                          >
                            {isSelected && <Check className="w-3 h-3" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setSelectedConditionId(null)}
                  aria-pressed={selectedConditionId === null}
                  className={`w-full text-left px-3 py-2.5 rounded-xl border text-xs font-medium transition-all cursor-pointer flex items-center justify-between ${
                    selectedConditionId === null
                      ? 'bg-slate-100 border-slate-300 text-slate-900'
                      : 'bg-white border-slate-200/80 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <span>Tanpa Kondisi (Hapus Penanda)</span>
                  {selectedConditionId === null && (
                    <Check className="w-4 h-4 text-slate-700" />
                  )}
                </button>
              </div>

              {selectedConditionId !== null && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="custom-condition-note"
                      className="text-xs font-semibold text-slate-700"
                    >
                      Catatan Baris (opsional)
                    </label>
                    <span className="text-[11px] font-mono tabular-nums text-slate-400">
                      {note.length}/{CUSTOM_CONDITION_NOTE_MAX}
                    </span>
                  </div>
                  <textarea
                    id="custom-condition-note"
                    rows={3}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    maxLength={CUSTOM_CONDITION_NOTE_MAX}
                    placeholder="Tambahkan keterangan singkat untuk baris ini..."
                    className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-slate-50/80 border border-slate-200/90 rounded-xl focus:outline-none focus:bg-white focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 resize-none"
                  />
                </div>
              )}
            </>
          ) : (
            <>
              {/* Manage Mode: Add / Edit Preset Form */}
              <div className="p-4 rounded-xl bg-slate-50/90 border border-slate-200/90 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-800">
                    {editingId ? 'Ubah Kondisi' : 'Tambah Kondisi Baru'}
                  </p>
                  {editingId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(null);
                        setNewLabel('');
                        setNewDescription('');
                        setNewTone('blue');
                        setLocalError(null);
                      }}
                      className="text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      Batal edit
                    </button>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="manage-condition-label"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Nama Kondisi
                  </label>
                  <input
                    id="manage-condition-label"
                    type="text"
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    maxLength={CUSTOM_CONDITION_LABEL_MAX}
                    placeholder="Contoh: Layak Cair, Tahan Pembayaran, Perlu Konfirmasi"
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="manage-condition-desc"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Keterangan singkat (opsional)
                  </label>
                  <input
                    id="manage-condition-desc"
                    type="text"
                    value={newDescription}
                    onChange={(e) => setNewDescription(e.target.value)}
                    maxLength={CUSTOM_CONDITION_DESCRIPTION_MAX}
                    placeholder="Kapan kondisi ini digunakan..."
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
                  />
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-slate-700">
                    Warna
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {CUSTOM_CONDITION_TONES.map((tone) => {
                      const meta = CUSTOM_CONDITION_TONE_META[tone];
                      const isToneSelected = newTone === tone;
                      return (
                        <button
                          key={tone}
                          type="button"
                          onClick={() => setNewTone(tone)}
                          aria-label={`Warna ${meta.label}`}
                          aria-pressed={isToneSelected}
                          title={meta.label}
                          className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-all cursor-pointer ${meta.swatchClass} ${
                            isToneSelected
                              ? 'ring-2 ring-offset-2 ring-brand-600 scale-105'
                              : 'opacity-80 hover:opacity-100'
                          }`}
                        >
                          {isToneSelected && (
                            <Check className="w-3.5 h-3.5 text-white" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    disabled={!newLabel.trim()}
                    onClick={handleAddOrUpdateDraft}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 disabled:opacity-50 rounded-xl cursor-pointer transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{editingId ? 'Simpan Perubahan' : 'Tambahkan ke Daftar'}</span>
                  </button>
                </div>
              </div>

              {/* Manage Mode: Preset List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700">
                    Daftar Kondisi ({draftList.length}/{CUSTOM_CONDITION_MAX_ITEMS})
                  </span>
                </div>

                {draftList.length === 0 ? (
                  <div className="p-4 rounded-xl border border-dashed border-slate-200 text-center">
                    <p className="text-xs text-slate-500">
                      Belum ada kondisi kustom. Tambahkan kondisi di atas lalu klik Simpan Daftar.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {draftList.map((item) => {
                      const meta = getCustomConditionToneMeta(item.tone);
                      const usedCount = conditionUsageCountMap?.get(item.id) ?? 0;
                      return (
                        <div
                          key={item.id}
                          className="p-3 rounded-xl border border-slate-200/90 bg-white flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-medium border rounded-md ${meta.badgeClass}`}
                              >
                                <span
                                  aria-hidden="true"
                                  className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`}
                                />
                                <span>{item.label}</span>
                              </span>
                              {usedCount > 0 && (
                                <span className="text-[11px] font-mono tabular-nums text-slate-400">
                                  {usedCount} baris
                                </span>
                              )}
                            </div>
                            {item.description && (
                              <p className="text-xs text-slate-500">
                                {item.description}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleStartEditDraft(item)}
                              aria-label={`Edit kondisi ${item.label}`}
                              title="Edit kondisi"
                              className="p-1.5 text-slate-400 hover:text-brand-600 hover:bg-brand-50 rounded-lg transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveDraft(item.id)}
                              aria-label={`Hapus kondisi ${item.label}`}
                              title={
                                usedCount > 0
                                  ? `Hapus kondisi (penanda pada ${usedCount} baris akan dihapus)`
                                  : 'Hapus kondisi'
                              }
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-6 py-4 border-t border-slate-200/80 bg-slate-50/70 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5">
          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            className="min-h-10 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200/90 hover:bg-slate-50 rounded-xl cursor-pointer transition-colors"
          >
            Batal
          </button>

          {effectiveMode === 'apply' ? (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleSubmitApply()}
              className="inline-flex items-center justify-center gap-2 min-h-10 px-4 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-xl shadow-xs cursor-pointer transition-colors"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {selectedConditionId
                  ? isBulk
                    ? `Terapkan ke ${bulkSubmissions.length} Baris`
                    : 'Terapkan Kondisi'
                  : 'Hapus Penanda Kondisi'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleSaveManage()}
              className="inline-flex items-center justify-center gap-2 min-h-10 px-4 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-xl shadow-xs cursor-pointer transition-colors"
            >
              {managingSaving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Simpan Daftar Kondisi</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
