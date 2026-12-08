import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Copy,
  ExternalLink,
  FileEdit,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { LinkifiedText } from '@/src/components/LinkifiedText';
import type {
  ApprovementRole,
  FormQuestion,
  PageBreakMode,
  PageBreakSettings,
  StageGateCondition,
  TakeItemList,
} from '@/src/types/form';
import { APPROVEMENT_ROLE_LABELS } from '@/src/utils/approvement';
import { formatIndonesianDateTime } from '@/src/utils/date';
import { compressImageFileToDataUrl } from '@/src/utils/imageCompression';

interface PageBreakEditorProps {
  question: FormQuestion;
  disabled: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  takeItemLists?: TakeItemList[];
  onCreateTakeItemList?: (
    stageTitle: string,
  ) => Promise<{ listId: string; listTitle: string } | null>;
  onChange: (updated: FormQuestion) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
}

const DEFAULT_PAGE_BREAK_SETTINGS: PageBreakSettings = {
  mode: 'pagination',
  nextButtonLabel: 'Berikutnya',
};

const GATE_OPTIONS: Array<{ value: StageGateCondition; label: string }> = [
  { value: 'approved', label: 'Halaman sebelumnya disetujui' },
  { value: 'submitted', label: 'Halaman sebelumnya dikirim' },
  { value: 'none', label: 'Tanpa syarat' },
];

const APPROVEMENT_ROLES: ApprovementRole[] = ['owner', 'partner', 'client'];

function isoToLocalInputValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`;
}

function localInputValueToIso(val: string): string | null {
  if (!val.trim()) return null;
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

function formatStageScheduleChip(
  openAt?: string | null,
  closeAt?: string | null,
): string {
  const openMs = openAt ? Date.parse(openAt) : Number.NaN;
  const closeMs = closeAt ? Date.parse(closeAt) : Number.NaN;
  const hasOpen = Number.isFinite(openMs);
  const hasClose = Number.isFinite(closeMs);
  if (hasOpen && hasClose) {
    return `${formatIndonesianDateTime(new Date(openMs))} – ${formatIndonesianDateTime(new Date(closeMs))}`;
  }
  if (hasOpen) {
    return `Mulai ${formatIndonesianDateTime(new Date(openMs))}`;
  }
  if (hasClose) {
    return `Hingga ${formatIndonesianDateTime(new Date(closeMs))}`;
  }
  return '';
}

function generateLocalStageId(): string {
  return `stg_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-6)}`;
}

export function PageBreakEditor({
  question,
  disabled,
  canMoveUp,
  canMoveDown,
  takeItemLists = [],
  onCreateTakeItemList,
  onChange,
  onDuplicate,
  onDelete,
  onMoveUp,
  onMoveDown,
}: PageBreakEditorProps) {
  const settings: PageBreakSettings = {
    ...DEFAULT_PAGE_BREAK_SETTINGS,
    ...(question.pageBreakSettings ?? {}),
  };

  const isStageMode = settings.mode === 'stage';
  const gateCondition: StageGateCondition = settings.gateCondition ?? 'approved';
  const approvementEnabled = Boolean(settings.approvementEnabled);
  const approvementRoles: ApprovementRole[] =
    settings.approvementRoles && settings.approvementRoles.length > 0
      ? settings.approvementRoles
      : ['owner'];
  const stageBannerUrl = typeof settings.bannerUrl === 'string' ? settings.bannerUrl : '';

  const [activeModal, setActiveModal] = useState<
    'item' | 'schedule' | 'approvement' | 'edit-answers' | null
  >(null);
  const [showBannerPlaceholder, setShowBannerPlaceholder] = useState<boolean>(
    Boolean(stageBannerUrl),
  );
  const [bannerBusy, setBannerBusy] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const bannerFileInputRef = useRef<HTMLInputElement>(null);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);

  // Take Item creation state
  const [creatingTakeItem, setCreatingTakeItem] = useState(false);
  const [takeItemError, setTakeItemError] = useState<string | null>(null);

  // Schedule modal drafts
  const [scheduleOpenInput, setScheduleOpenInput] = useState('');
  const [scheduleCloseInput, setScheduleCloseInput] = useState('');
  const [scheduleError, setScheduleError] = useState<string | null>(null);

  // Approvement + gate modal drafts
  const [approvementEnabledDraft, setApprovementEnabledDraft] = useState(false);
  const [approvementRolesDraft, setApprovementRolesDraft] = useState<ApprovementRole[]>([
    'owner',
  ]);
  const [gateConditionDraft, setGateConditionDraft] =
    useState<StageGateCondition>('approved');
  const [approvementError, setApprovementError] = useState<string | null>(null);

  // Edit answers modal draft
  const [allowEditAnswersDraft, setAllowEditAnswersDraft] = useState(false);

  useEffect(() => {
    if (stageBannerUrl) {
      setShowBannerPlaceholder(true);
    }
  }, [stageBannerUrl]);

  useEffect(() => {
    const el = descriptionRef.current;
    if (el) {
      el.style.height = 'auto';
      el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
    }
  }, [question.description]);

  const updateSettings = (patch: Partial<PageBreakSettings>, nextTitle?: string) => {
    const merged: PageBreakSettings = {
      ...settings,
      ...patch,
    };
    onChange({
      ...question,
      required: false,
      ...(nextTitle !== undefined ? { title: nextTitle } : {}),
      pageBreakSettings: merged,
    });
  };

  const handleModeChange = (nextMode: PageBreakMode) => {
    if (nextMode === settings.mode) return;
    if (nextMode === 'stage') {
      const currentTitle = question.title.trim();
      const nextTitle =
        !currentTitle || currentTitle === 'Tahap Baru' ? 'Halaman Baru' : question.title;
      const nextApprovementEnabled = settings.approvementEnabled ?? true;
      updateSettings(
        {
          mode: 'stage',
          stageId: settings.stageId || generateLocalStageId(),
          gateCondition:
            settings.gateCondition ?? (nextApprovementEnabled ? 'approved' : 'submitted'),
          approvementEnabled: nextApprovementEnabled,
          approvementRoles:
            settings.approvementRoles && settings.approvementRoles.length > 0
              ? settings.approvementRoles
              : ['owner'],
          openAt: settings.openAt ?? null,
          closeAt: settings.closeAt ?? null,
          nextButtonLabel:
            !settings.nextButtonLabel || settings.nextButtonLabel === 'Berikutnya'
              ? 'Kirim Halaman'
              : settings.nextButtonLabel,
          takeItemListId: settings.takeItemListId ?? null,
          takeItemListTitle: settings.takeItemListTitle ?? null,
          allowEditAnswers: Boolean(settings.allowEditAnswers),
          bannerUrl: stageBannerUrl,
        },
        nextTitle,
      );
    } else {
      const currentTitle = question.title.trim();
      const nextTitle =
        !currentTitle || currentTitle === 'Tahap Baru' ? 'Halaman Baru' : question.title;
      updateSettings(
        {
          mode: 'pagination',
          nextButtonLabel:
            !settings.nextButtonLabel ||
            settings.nextButtonLabel === 'Kirim Halaman' ||
            settings.nextButtonLabel === 'Kirim Tahap'
              ? 'Berikutnya'
              : settings.nextButtonLabel,
        },
        nextTitle,
      );
    }
  };

  const openScheduleModal = () => {
    setScheduleOpenInput(isoToLocalInputValue(settings.openAt));
    setScheduleCloseInput(isoToLocalInputValue(settings.closeAt));
    setScheduleError(null);
    setActiveModal('schedule');
  };

  const handleSaveSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    if (disabled) return;
    const openIso = localInputValueToIso(scheduleOpenInput);
    const closeIso = localInputValueToIso(scheduleCloseInput);
    if (openIso && closeIso && Date.parse(closeIso) <= Date.parse(openIso)) {
      setScheduleError('Waktu selesai harus lebih lambat dari waktu mulai.');
      return;
    }
    updateSettings({ openAt: openIso, closeAt: closeIso });
    setActiveModal(null);
  };

  const handleClearSchedule = () => {
    if (disabled) return;
    updateSettings({ openAt: null, closeAt: null });
    setScheduleOpenInput('');
    setScheduleCloseInput('');
    setActiveModal(null);
  };

  const openApprovementModal = () => {
    const enabled = Boolean(settings.approvementEnabled);
    setApprovementEnabledDraft(enabled);
    setApprovementRolesDraft(
      approvementRoles.length > 0 ? approvementRoles : ['owner'],
    );
    setGateConditionDraft(
      !enabled && gateCondition === 'approved' ? 'submitted' : gateCondition,
    );
    setApprovementError(null);
    setActiveModal('approvement');
  };

  const handleToggleRoleDraft = (role: ApprovementRole) => {
    setApprovementError(null);
    setApprovementRolesDraft((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role],
    );
  };

  const handleSaveApprovement = (e: React.FormEvent) => {
    e.preventDefault();
    if (disabled) return;
    if (approvementEnabledDraft && approvementRolesDraft.length === 0) {
      setApprovementError(
        'Pilih minimal satu peran yang berhak melakukan Review & Approval.',
      );
      return;
    }
    const resolvedGate: StageGateCondition =
      !approvementEnabledDraft && gateConditionDraft === 'approved'
        ? 'submitted'
        : gateConditionDraft;

    updateSettings({
      approvementEnabled: approvementEnabledDraft,
      approvementRoles:
        approvementRolesDraft.length > 0 ? approvementRolesDraft : ['owner'],
      gateCondition: resolvedGate,
    });
    setActiveModal(null);
  };

  const openEditAnswersModal = () => {
    setAllowEditAnswersDraft(Boolean(settings.allowEditAnswers));
    setActiveModal('edit-answers');
  };

  const handleSaveEditAnswers = (e: React.FormEvent) => {
    e.preventDefault();
    if (disabled) return;
    updateSettings({ allowEditAnswers: allowEditAnswersDraft });
    setActiveModal(null);
  };

  const handleCreateTakeItem = async () => {
    if (disabled || creatingTakeItem || !onCreateTakeItemList) return;
    setCreatingTakeItem(true);
    setTakeItemError(null);
    try {
      const created = await onCreateTakeItemList(question.title.trim() || 'Halaman');
      if (created) {
        updateSettings({
          takeItemListId: created.listId,
          takeItemListTitle: created.listTitle,
        });
      }
    } catch (err) {
      setTakeItemError(
        err instanceof Error ? err.message : 'Gagal membuat daftar item baru.',
      );
    } finally {
      setCreatingTakeItem(false);
    }
  };

  const hasItem = Boolean(settings.takeItemListId);
  const scheduleChip = formatStageScheduleChip(settings.openAt, settings.closeAt);
  const hasSchedule = Boolean(scheduleChip);
  const roleLabels = approvementRoles
    .map((r) => APPROVEMENT_ROLE_LABELS[r])
    .filter(Boolean)
    .join(', ');
  const hasApprovementChip = approvementEnabled || gateCondition === 'none';
  const hasEditAnswers = Boolean(settings.allowEditAnswers);
  const resolvedTakeItemTitle =
    takeItemLists.find((l) => l.id === settings.takeItemListId)?.title ||
    settings.takeItemListTitle ||
    'Item aktif';

  return (
    <>
      <div
        className={`fb-finance-surface rounded-3xl p-5 sm:p-6 transition-colors border ${
          isStageMode
            ? 'border-brand-300 dark:border-brand-700/70'
            : 'border-slate-200/80 dark:border-slate-800'
        }`}
      >
        <div className="flex items-start gap-2.5">
          {!disabled && (
            <div className="flex flex-col items-center shrink-0 pt-1">
              <button
                type="button"
                disabled={!canMoveUp}
                onClick={onMoveUp}
                title="Pindah ke atas"
                aria-label="Pindah ke atas"
                className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg disabled:opacity-25 disabled:pointer-events-none transition-colors cursor-pointer"
              >
                <ChevronUp className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={!canMoveDown}
                onClick={onMoveDown}
                title="Pindah ke bawah"
                aria-label="Pindah ke bawah"
                className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg disabled:opacity-25 disabled:pointer-events-none transition-colors cursor-pointer"
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="flex-1 min-w-0 space-y-4">
            {/* Top Bar: Switcher + Stage Setting Icons */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div
                role="radiogroup"
                aria-label="Mode Halaman Baru"
                className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shrink-0"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={!isStageMode}
                  disabled={disabled}
                  onClick={() => handleModeChange('pagination')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                    !isStageMode
                      ? 'bg-white dark:bg-slate-900 text-brand-600 dark:text-brand-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  Halaman Biasa
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={isStageMode}
                  disabled={disabled}
                  onClick={() => handleModeChange('stage')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                    isStageMode
                      ? 'bg-white dark:bg-slate-900 text-brand-600 dark:text-brand-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  Halaman Submit
                </button>
              </div>

              {isStageMode && (
                <div className="flex flex-wrap items-center gap-2">
                  {/* Take Item */}
                  <button
                    type="button"
                    onClick={() => {
                      setTakeItemError(null);
                      setActiveModal('item');
                    }}
                    aria-label="Take Item Halaman"
                    title={
                      hasItem
                        ? `Take Item: ${resolvedTakeItemTitle}`
                        : 'Take Item Halaman'
                    }
                    className={
                      hasItem
                        ? 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-xl transition-colors cursor-pointer max-w-[180px]'
                        : 'inline-flex items-center justify-center p-2 text-slate-500 bg-slate-50 hover:bg-slate-100 hover:text-slate-700 border border-slate-200 rounded-xl transition-colors cursor-pointer'
                    }
                  >
                    <Layers
                      className={`w-4 h-4 shrink-0 ${hasItem ? 'text-brand-600' : ''}`}
                    />
                    {hasItem && <span className="truncate">{resolvedTakeItemTitle}</span>}
                  </button>

                  {/* Jadwal Pengisian */}
                  <button
                    type="button"
                    onClick={openScheduleModal}
                    aria-label="Jadwal Pengisian Halaman"
                    title={
                      hasSchedule ? `Jadwal: ${scheduleChip}` : 'Jadwal Pengisian Halaman'
                    }
                    className={
                      hasSchedule
                        ? 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-xl transition-colors cursor-pointer max-w-[240px]'
                        : 'inline-flex items-center justify-center p-2 text-slate-500 bg-slate-50 hover:bg-slate-100 hover:text-slate-700 border border-slate-200 rounded-xl transition-colors cursor-pointer'
                    }
                  >
                    <Calendar
                      className={`w-4 h-4 shrink-0 ${
                        hasSchedule ? 'text-brand-600' : ''
                      }`}
                    />
                    {hasSchedule && (
                      <span className="truncate font-mono tabular-nums">
                        {scheduleChip}
                      </span>
                    )}
                  </button>

                  {/* Review & Approval + Syarat */}
                  <button
                    type="button"
                    onClick={openApprovementModal}
                    aria-label="Review & Approval Halaman"
                    title={
                      approvementEnabled
                        ? `Review & Approval: ${roleLabels || 'Aktif'} · Syarat: ${GATE_OPTIONS.find((g) => g.value === gateCondition)?.label ?? ''}`
                        : `Review & Approval (Nonaktif) · Syarat: ${GATE_OPTIONS.find((g) => g.value === gateCondition)?.label ?? ''}`
                    }
                    className={
                      hasApprovementChip
                        ? 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-xl transition-colors cursor-pointer max-w-[220px]'
                        : 'inline-flex items-center justify-center p-2 text-slate-500 bg-slate-50 hover:bg-slate-100 hover:text-slate-700 border border-slate-200 rounded-xl transition-colors cursor-pointer'
                    }
                  >
                    <ClipboardCheck
                      className={`w-4 h-4 shrink-0 ${
                        hasApprovementChip ? 'text-brand-600' : ''
                      }`}
                    />
                    {hasApprovementChip && (
                      <span className="truncate">
                        {approvementEnabled
                          ? roleLabels || 'Review & Approval'
                          : 'Tanpa syarat'}
                      </span>
                    )}
                  </button>

                  {/* Edit Jawaban */}
                  <button
                    type="button"
                    onClick={openEditAnswersModal}
                    aria-label="Edit Jawaban Halaman"
                    title={
                      hasEditAnswers ? 'Edit Jawaban: Diizinkan' : 'Edit Jawaban Halaman'
                    }
                    className={
                      hasEditAnswers
                        ? 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-xl transition-colors cursor-pointer'
                        : 'inline-flex items-center justify-center p-2 text-slate-500 bg-slate-50 hover:bg-slate-100 hover:text-slate-700 border border-slate-200 rounded-xl transition-colors cursor-pointer'
                    }
                  >
                    <FileEdit
                      className={`w-4 h-4 shrink-0 ${
                        hasEditAnswers ? 'text-brand-600' : ''
                      }`}
                    />
                    {hasEditAnswers && (
                      <span className="whitespace-nowrap">Edit Jawaban</span>
                    )}
                  </button>

                  {/* Banner */}
                  <button
                    type="button"
                    onClick={() => setShowBannerPlaceholder((prev) => !prev)}
                    aria-label="Banner Halaman"
                    title={
                      showBannerPlaceholder || stageBannerUrl
                        ? 'Sembunyikan Banner'
                        : 'Tambahkan Banner'
                    }
                    className={`inline-flex items-center justify-center p-2 rounded-xl border transition-colors cursor-pointer ${
                      showBannerPlaceholder || stageBannerUrl
                        ? 'bg-brand-50 text-brand-700 border-brand-200 hover:bg-brand-100'
                        : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100 hover:text-slate-700'
                    }`}
                  >
                    <ImageIcon className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            {/* Banner Section (Stage Mode) */}
            {isStageMode && (showBannerPlaceholder || stageBannerUrl) && (
              <div>
                <input
                  ref={bannerFileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/jpg,image/webp,image/gif"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file || disabled) return;
                    setBannerBusy(true);
                    setBannerError(null);
                    try {
                      const compressed = await compressImageFileToDataUrl(file);
                      updateSettings({ bannerUrl: compressed });
                    } catch (err) {
                      setBannerError(
                        err instanceof Error ? err.message : 'Gagal mengunggah banner.',
                      );
                    } finally {
                      setBannerBusy(false);
                      if (bannerFileInputRef.current) {
                        bannerFileInputRef.current.value = '';
                      }
                    }
                  }}
                  className="hidden"
                />

                {stageBannerUrl ? (
                  <div className="relative group rounded-2xl overflow-hidden border border-slate-200/80 bg-slate-100 h-36 sm:h-44">
                    <img
                      src={stageBannerUrl}
                      alt="Banner Halaman"
                      className="w-full h-full object-cover"
                    />
                    {!disabled && (
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-3">
                        <button
                          type="button"
                          disabled={bannerBusy}
                          onClick={() => bannerFileInputRef.current?.click()}
                          className="px-3.5 py-1.5 text-xs font-semibold text-white bg-white/25 hover:bg-white/40 backdrop-blur-md rounded-full transition-colors cursor-pointer"
                        >
                          Ubah Banner
                        </button>
                        <button
                          type="button"
                          disabled={bannerBusy}
                          onClick={() => {
                            setShowBannerPlaceholder(false);
                            updateSettings({ bannerUrl: '' });
                          }}
                          className="px-3.5 py-1.5 text-xs font-semibold text-white bg-red-600/80 hover:bg-red-600 rounded-full transition-colors cursor-pointer"
                        >
                          Hapus
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  !disabled && (
                    <div className="relative border-2 border-dashed border-slate-300 hover:border-brand-500 rounded-2xl bg-slate-50/70 hover:bg-brand-50/30 transition-colors p-5 text-center">
                      <button
                        type="button"
                        onClick={() => setShowBannerPlaceholder(false)}
                        aria-label="Tutup Banner"
                        className="absolute top-2.5 right-2.5 p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={bannerBusy}
                        onClick={() => bannerFileInputRef.current?.click()}
                        className="flex flex-col items-center justify-center gap-1.5 mx-auto cursor-pointer text-slate-600 w-full"
                      >
                        {bannerBusy ? (
                          <Loader2 className="w-7 h-7 text-brand-600 animate-spin" />
                        ) : (
                          <ImageIcon className="w-7 h-7 text-slate-400" />
                        )}
                        <span className="text-sm font-semibold text-slate-800">
                          Tambahkan Banner Halaman
                        </span>
                        <span className="text-xs text-brand-600 font-medium">
                          Klik untuk unggah gambar
                        </span>
                        <span className="text-[11px] text-slate-500 bg-white px-3 py-1 rounded-full border border-slate-200 mt-1">
                          1200 x 300 px (Rasio 4:1) · Maks 10MB
                        </span>
                      </button>
                    </div>
                  )
                )}

                {bannerError && (
                  <p role="alert" className="mt-1.5 text-xs text-red-600">
                    {bannerError}
                  </p>
                )}
              </div>
            )}

            {/* Title & Instruction */}
            <div className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  {isStageMode ? 'Judul Halaman' : 'Judul Halaman (opsional)'}
                </label>
                <input
                  type="text"
                  disabled={disabled}
                  maxLength={150}
                  value={question.title}
                  onChange={(e) =>
                    onChange({
                      ...question,
                      required: false,
                      title: e.target.value,
                    })
                  }
                  placeholder={
                    isStageMode
                      ? 'Contoh: Halaman 2 — Laporan Pekerjaan'
                      : 'Contoh: Halaman 2 — Detail Tambahan'
                  }
                  className="w-full text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 bg-transparent border-b border-slate-200 dark:border-slate-700 pb-2 focus:outline-none focus:border-brand-600 disabled:opacity-70"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  {isStageMode
                    ? 'Instruksi Halaman (opsional)'
                    : 'Keterangan Halaman (opsional)'}
                </label>
                <textarea
                  ref={descriptionRef}
                  rows={2}
                  disabled={disabled}
                  maxLength={500}
                  value={question.description}
                  onChange={(e) => {
                    onChange({
                      ...question,
                      required: false,
                      description: e.target.value,
                    });
                    const el = e.target;
                    el.style.height = 'auto';
                    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
                  }}
                  placeholder={
                    isStageMode
                      ? 'Jelaskan apa yang perlu dikerjakan responden pada halaman ini'
                      : 'Petunjuk singkat di bagian atas halaman baru'
                  }
                  className="w-full text-sm text-slate-700 dark:text-slate-200 bg-transparent border-b border-slate-200 dark:border-slate-700 pb-2 resize-none focus:outline-none focus:border-brand-600 disabled:opacity-70 overflow-y-auto"
                />
              </div>
            </div>

            {/* Footer: Concise Submit Button Label + Card Actions */}
            <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 flex-1 min-w-[200px] max-w-xs">
                <label className="text-xs font-medium text-slate-500 whitespace-nowrap shrink-0">
                  Tombol kirim
                </label>
                <input
                  type="text"
                  disabled={disabled}
                  maxLength={60}
                  value={
                    settings.nextButtonLabel ??
                    (isStageMode ? 'Kirim Halaman' : 'Berikutnya')
                  }
                  onChange={(e) => updateSettings({ nextButtonLabel: e.target.value })}
                  placeholder={isStageMode ? 'Kirim Halaman' : 'Berikutnya'}
                  className="w-full px-3 py-1.5 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl focus:outline-none focus:border-brand-600 disabled:opacity-70"
                />
              </div>

              {!disabled && (
                <div className="flex items-center gap-1 shrink-0 ml-auto">
                  <button
                    type="button"
                    onClick={onDuplicate}
                    title="Gandakan Halaman Baru"
                    aria-label="Gandakan Halaman Baru"
                    className="p-2 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
                  >
                    <Copy className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={onDelete}
                    title="Hapus Halaman Baru"
                    aria-label="Hapus Halaman Baru"
                    className="p-2 text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-xl transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Modal: Take Item Halaman */}
      {activeModal === 'item' && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/45 backdrop-blur-[2px] fb-modal-backdrop">
          <div
            className="fixed inset-0"
            onClick={() => setActiveModal(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 bg-white rounded-t-[20px] sm:rounded-3xl shadow-[0_16px_48px_rgba(20,35,65,0.16)] max-w-sm w-full max-h-[90dvh] overflow-y-auto p-6 border border-slate-200 space-y-4 fb-modal-panel">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900">Take Item Halaman</h2>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                aria-label="Tutup pengaturan item"
                className="min-w-9 min-h-9 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <select
                disabled={disabled || creatingTakeItem}
                value={settings.takeItemListId ?? ''}
                aria-label="Pilih daftar item halaman"
                onChange={(e) => {
                  const selectedId = e.target.value || null;
                  const matched = takeItemLists.find((l) => l.id === selectedId);
                  setTakeItemError(null);
                  updateSettings({
                    takeItemListId: selectedId,
                    takeItemListTitle: matched?.title ?? null,
                  });
                }}
                className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-brand-600 cursor-pointer disabled:opacity-70"
              >
                <option value="">Tidak menggunakan Item</option>
                {takeItemLists.map((list) => (
                  <option key={list.id} value={list.id}>
                    {list.title}
                  </option>
                ))}
              </select>

              {!disabled && !settings.takeItemListId && onCreateTakeItemList && (
                <button
                  type="button"
                  disabled={creatingTakeItem}
                  onClick={() => void handleCreateTakeItem()}
                  className="w-full inline-flex items-center justify-center gap-1.5 min-h-10 px-4 py-2 text-xs font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-full transition-colors cursor-pointer disabled:opacity-60"
                >
                  {creatingTakeItem ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Plus className="w-3.5 h-3.5" />
                  )}
                  Buat Item Baru
                </button>
              )}

              {settings.takeItemListId && (
                <Link
                  to={`/take-items/${settings.takeItemListId}/edit`}
                  onClick={() => setActiveModal(null)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700"
                >
                  Kelola Daftar Item
                  <ExternalLink className="w-3.5 h-3.5" />
                </Link>
              )}

              {takeItemError && (
                <p role="alert" className="text-xs text-red-600">
                  {takeItemError}
                </p>
              )}
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="min-h-10 px-5 py-2 text-xs font-semibold bg-slate-900 text-white rounded-full hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Jadwal Pengisian Tahap */}
      {activeModal === 'schedule' && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/45 backdrop-blur-[2px] fb-modal-backdrop">
          <div
            className="fixed inset-0"
            onClick={() => setActiveModal(null)}
            aria-hidden="true"
          />
          <form
            onSubmit={handleSaveSchedule}
            className="relative z-10 bg-white rounded-t-[20px] sm:rounded-3xl shadow-[0_16px_48px_rgba(20,35,65,0.16)] max-w-sm w-full max-h-[90dvh] overflow-y-auto p-6 border border-slate-200 space-y-4 fb-modal-panel"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900">Jadwal Pengisian</h2>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                aria-label="Tutup jadwal pengisian"
                className="min-w-9 min-h-9 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Waktu Mulai
                </label>
                <input
                  type="datetime-local"
                  disabled={disabled}
                  value={scheduleOpenInput}
                  onChange={(e) => {
                    setScheduleOpenInput(e.target.value);
                    setScheduleError(null);
                  }}
                  className="w-full px-3.5 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-600 disabled:opacity-70"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Waktu Selesai
                </label>
                <input
                  type="datetime-local"
                  disabled={disabled}
                  value={scheduleCloseInput}
                  onChange={(e) => {
                    setScheduleCloseInput(e.target.value);
                    setScheduleError(null);
                  }}
                  className="w-full px-3.5 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-600 disabled:opacity-70"
                />
              </div>

              {scheduleError && (
                <p role="alert" className="text-xs text-red-600">
                  {scheduleError}
                </p>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              {(settings.openAt || settings.closeAt) && !disabled ? (
                <button
                  type="button"
                  onClick={handleClearSchedule}
                  className="min-h-9 px-3.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 rounded-full transition-colors cursor-pointer"
                >
                  Hapus Jadwal
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveModal(null)}
                  className="min-h-10 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-full transition-colors cursor-pointer"
                >
                  Batal
                </button>
                {!disabled && (
                  <button
                    type="submit"
                    className="min-h-10 px-5 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer"
                  >
                    Simpan
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Review & Approval + Syarat Tahap */}
      {activeModal === 'approvement' && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/45 backdrop-blur-[2px] fb-modal-backdrop">
          <div
            className="fixed inset-0"
            onClick={() => setActiveModal(null)}
            aria-hidden="true"
          />
          <form
            onSubmit={handleSaveApprovement}
            className="relative z-10 bg-white rounded-t-[20px] sm:rounded-3xl shadow-[0_16px_48px_rgba(20,35,65,0.16)] max-w-sm w-full max-h-[90dvh] overflow-y-auto p-6 border border-slate-200 space-y-4 fb-modal-panel"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900">Review &amp; Approval</h2>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                aria-label="Tutup pengaturan review & approval"
                className="min-w-9 min-h-9 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              <label className="flex items-center justify-between gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-2xl cursor-pointer">
                <span className="text-sm font-medium text-slate-900">
                  Aktifkan Review &amp; Approval
                </span>
                <input
                  type="checkbox"
                  disabled={disabled}
                  checked={approvementEnabledDraft}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setApprovementEnabledDraft(checked);
                    setApprovementError(null);
                    if (checked && approvementRolesDraft.length === 0) {
                      setApprovementRolesDraft(['owner']);
                    }
                    if (!checked && gateConditionDraft === 'approved') {
                      setGateConditionDraft('submitted');
                    }
                  }}
                  className="w-4 h-4 accent-brand-600 rounded cursor-pointer"
                />
              </label>

              {approvementEnabledDraft && (
                <div className="space-y-2">
                  <p className="text-xs font-medium text-slate-700">
                    Peran yang boleh review
                  </p>
                  <div className="space-y-1.5">
                    {APPROVEMENT_ROLES.map((role) => (
                      <label
                        key={role}
                        className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl cursor-pointer hover:bg-slate-50"
                      >
                        <span className="text-sm text-slate-800">
                          {APPROVEMENT_ROLE_LABELS[role]}
                        </span>
                        <input
                          type="checkbox"
                          disabled={disabled}
                          checked={approvementRolesDraft.includes(role)}
                          onChange={() => handleToggleRoleDraft(role)}
                          className="w-4 h-4 accent-brand-600 rounded cursor-pointer"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-700">
                  Syarat Membuka Halaman Ini
                </p>
                <div className="space-y-1.5">
                  {GATE_OPTIONS.map((opt) => {
                    const isOptionDisabled =
                      disabled || (opt.value === 'approved' && !approvementEnabledDraft);
                    const checked = gateConditionDraft === opt.value;
                    return (
                      <label
                        key={opt.value}
                        className={`flex items-center justify-between gap-2 px-3.5 py-2.5 border rounded-xl transition-colors ${
                          isOptionDisabled
                            ? 'bg-slate-50 border-slate-200 text-slate-400 cursor-not-allowed opacity-60'
                            : checked
                              ? 'bg-brand-50/70 border-brand-300 text-slate-900 cursor-pointer'
                              : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50 cursor-pointer'
                        }`}
                      >
                        <span className="text-sm">{opt.label}</span>
                        <input
                          type="radio"
                          name={`stage-gate-${question.id}`}
                          disabled={isOptionDisabled}
                          checked={checked}
                          onChange={() => setGateConditionDraft(opt.value)}
                          className="w-4 h-4 accent-brand-600 cursor-pointer disabled:cursor-not-allowed"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>

              {approvementError && (
                <p role="alert" className="text-xs text-red-600">
                  {approvementError}
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="min-h-10 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-full transition-colors cursor-pointer"
              >
                Batal
              </button>
              {!disabled && (
                <button
                  type="submit"
                  className="min-h-10 px-5 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer"
                >
                  Simpan
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {/* Modal: Edit Jawaban Tahap */}
      {activeModal === 'edit-answers' && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/45 backdrop-blur-[2px] fb-modal-backdrop">
          <div
            className="fixed inset-0"
            onClick={() => setActiveModal(null)}
            aria-hidden="true"
          />
          <form
            onSubmit={handleSaveEditAnswers}
            className="relative z-10 bg-white rounded-t-[20px] sm:rounded-3xl shadow-[0_16px_48px_rgba(20,35,65,0.16)] max-w-sm w-full max-h-[90dvh] overflow-y-auto p-6 border border-slate-200 space-y-4 fb-modal-panel"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900">
                Pengaturan Edit Jawaban
              </h2>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                aria-label="Tutup pengaturan edit jawaban"
                className="min-w-9 min-h-9 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <label className="flex items-center justify-between gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-2xl cursor-pointer">
                <div>
                  <span className="block text-sm font-medium text-slate-900">
                    Izinkan Responden Mengedit Jawaban
                  </span>
                  <span className="block text-xs text-slate-500 mt-0.5">
                    Responden dapat memperbarui jawaban halaman ini setelah dikirim.
                  </span>
                </div>
                <input
                  type="checkbox"
                  disabled={disabled}
                  checked={allowEditAnswersDraft}
                  onChange={(e) => setAllowEditAnswersDraft(e.target.checked)}
                  className="w-4 h-4 accent-brand-600 rounded cursor-pointer shrink-0"
                />
              </label>

              {approvementEnabled && allowEditAnswersDraft && (
                <p className="text-xs text-slate-500 px-1">
                  Saat Review &amp; Approval aktif, perubahan jawaban hanya dibuka ketika status halaman Perlu Revisi.
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="min-h-10 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-full transition-colors cursor-pointer"
              >
                Batal
              </button>
              {!disabled && (
                <button
                  type="submit"
                  className="min-h-10 px-5 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer"
                >
                  Simpan
                </button>
              )}
            </div>
          </form>
        </div>
      )}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Shared Page / Stage Stepper Header & Banner (Preview & Fill)               */
/* -------------------------------------------------------------------------- */

export interface PageStepMeta {
  pageIndex: number;
  title: string;
  description?: string;
  bannerUrl?: string;
  mode: PageBreakMode;
  gateCondition?: StageGateCondition;
  locked?: boolean;
  completed?: boolean;
  statusTone?: 'success' | 'warning' | 'danger' | 'neutral';
  statusLabel?: string;
}

interface PageStepNavigatorProps {
  pages: PageStepMeta[];
  currentPageIndex: number;
  allowStepClick?: boolean;
  onSelectPage?: (index: number) => void;
}

export function PageStepNavigator({
  pages,
  currentPageIndex,
  allowStepClick = false,
  onSelectPage,
}: PageStepNavigatorProps) {
  if (pages.length <= 1) return null;

  const hasStages = pages.some((p) => p.mode === 'stage');
  const activePage = pages[currentPageIndex] ?? pages[0];
  const progressPercent = Math.round(((currentPageIndex + 1) / pages.length) * 100);
  const hasStageBanner = Boolean(activePage.bannerUrl?.trim());
  const showActiveInfoBlock =
    (hasStages || currentPageIndex > 0) &&
    Boolean(
      activePage.title.trim() ||
        activePage.description?.trim() ||
        hasStageBanner,
    );

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <span className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
          {`Halaman ${currentPageIndex + 1} dari ${pages.length}`}
        </span>
        <div className="flex items-center gap-2">
          {activePage.statusLabel && (
            <span
              className={`px-2 py-0.5 rounded-md text-[11px] font-medium ${
                activePage.statusTone === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                  : activePage.statusTone === 'warning'
                    ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                    : activePage.statusTone === 'danger'
                      ? 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {activePage.statusLabel}
            </span>
          )}
          <span className="font-mono tabular-nums">{progressPercent}%</span>
        </div>
      </div>

      {/* Progress bar */}
      <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
        <div
          className="h-full bg-brand-600 transition-all duration-200"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {/* Step selector strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
        {pages.map((page, idx) => {
          const isCurrent = idx === currentPageIndex;
          const isClickable = allowStepClick && !page.locked && Boolean(onSelectPage);
          const stepTitle = page.title.trim() || `Halaman ${idx + 1}`;

          return (
            <button
              key={`${page.pageIndex}-${stepTitle}`}
              type="button"
              disabled={!isClickable}
              onClick={() => isClickable && onSelectPage?.(idx)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                isCurrent
                  ? 'bg-brand-50 dark:bg-brand-950/40 border-brand-300 dark:border-brand-700 text-brand-700 dark:text-brand-300'
                  : page.locked
                    ? 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                    : page.statusTone === 'success'
                      ? 'bg-emerald-50/70 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300 hover:border-emerald-300 cursor-pointer'
                      : page.statusTone === 'warning'
                        ? 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800/70 text-amber-700 dark:text-amber-300 hover:border-amber-300 cursor-pointer'
                        : page.statusTone === 'danger'
                          ? 'bg-red-50/70 dark:bg-red-950/20 border-red-200 dark:border-red-800/70 text-red-700 dark:text-red-300 hover:border-red-300 cursor-pointer'
                          : isClickable
                            ? 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300 cursor-pointer'
                            : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 cursor-default'
              }`}
            >
              {page.locked ? (
                <Lock className="w-3 h-3 shrink-0" />
              ) : page.statusTone === 'success' || page.completed ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : page.statusTone === 'warning' ? (
                <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              ) : page.statusTone === 'danger' ? (
                <AlertCircle className="w-3.5 h-3.5 text-red-600 dark:text-red-400 shrink-0" />
              ) : null}
              <span className="font-mono tabular-nums">{idx + 1}.</span>
              <span className="max-w-[160px] truncate">{stepTitle}</span>
            </button>
          );
        })}
      </div>

      {/* Current Page/Stage Banner, Title & Description */}
      {showActiveInfoBlock && (
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
          {hasStageBanner && (
            <div className="w-full h-36 sm:h-44 rounded-xl overflow-hidden border border-slate-200/80 dark:border-slate-700 bg-slate-100">
              <img
                src={activePage.bannerUrl}
                alt={activePage.title.trim() || 'Banner Halaman'}
                className="w-full h-full object-cover"
              />
            </div>
          )}
          {(activePage.title.trim() || activePage.description?.trim()) && (
            <div className="space-y-1">
              {activePage.title.trim() && (
                <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                  {activePage.title}
                </h2>
              )}
              {activePage.description?.trim() && (
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 whitespace-pre-line leading-relaxed">
                  <LinkifiedText text={activePage.description} />
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
