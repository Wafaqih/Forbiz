import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  Layers,
  Plus,
  QrCode,
  RotateCcw,
  Table2,
  Trash2,
} from 'lucide-react';
import { QrCodeModal } from '@/src/components/QrCodeModal';
import { UpgradePassModal } from '@/src/components/UpgradePassModal';
import { getNextUpgradeTier, type PaidPlanTier } from '@/src/config/plans';
import { useAuth } from '@/src/features/auth/AuthContext';
import { AuthFormCard } from '@/src/features/auth/AuthPage';
import {
  addTakeItems,
  deleteTakeItem,
  ownerReleaseTakeItem,
  subscribeTakeItemList,
  subscribeTakeItems,
  TAKE_ITEM_LABEL_MAX_LENGTH,
  TAKE_LIST_DESC_MAX_LENGTH,
  TAKE_LIST_TITLE_MAX_LENGTH,
  updateTakeItemLabel,
  updateTakeItemList,
  updateTakeItemConfig,
} from '@/src/services/takeItemService';
import type { TakeItem, TakeItemList } from '@/src/types/form';
import { buildShareUrl } from '@/src/utils/shareUrl';
import {
  analyzeSheetRows,
  extractItemsFromSheet,
  parseSpreadsheetFile,
  type ParsedSheet,
} from '@/src/utils/spreadsheetImport';

interface ImportDraftState {
  fileName: string;
  sheets: ParsedSheet[];
  sheetIndex: number;
  columnIndex: number;
  skipHeader: boolean;
}

export function TakeItemEditorPage() {
  const { listId } = useParams<{ listId: string }>();
  const { profile, entitlement } = useAuth();
  const navigate = useNavigate();

  const [list, setList] = useState<TakeItemList | null>(null);
  const [listLoaded, setListLoaded] = useState(false);
  const [items, setItems] = useState<TakeItem[]>([]);
  const [itemsLoaded, setItemsLoaded] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [listMode, setListMode] = useState<'exclusive' | 'multi_claim'>('exclusive');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');

  const [newItemLabel, setNewItemLabel] = useState('');
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [importDraft, setImportDraft] = useState<ImportDraftState | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState<string | null>(null);
  const [upgradeInitialTier, setUpgradeInitialTier] =
    useState<PaidPlanTier>('creator');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isLocalDirtyRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);
  const titleRef = useRef(title);
  titleRef.current = title;
  const descriptionRef = useRef(description);
  descriptionRef.current = description;
  const listModeRef = useRef(listMode);
  listModeRef.current = listMode;

  const maxItemsPerList = entitlement.limits.maxItemsPerTakeList;
  const allowImport = entitlement.limits.allowTakeItemImport;

  const openUpgradeModal = (reason: string, tier?: PaidPlanTier) => {
    setUpgradeInitialTier(tier ?? getNextUpgradeTier(entitlement.effectiveTier));
    setUpgradeReason(reason);
    setUpgradeModalOpen(true);
  };

  const profileUid = profile?.uid ?? null;

  useEffect(() => {
    if (!listId || !profileUid) {
      setList(null);
      setItems([]);
      setListLoaded(false);
      setItemsLoaded(false);
      return;
    }

    const unsubList = subscribeTakeItemList(listId, (nextList) => {
      setList(nextList);
      setListLoaded(true);
      if (nextList && !isLocalDirtyRef.current) {
        setTitle(nextList.title);
        setDescription(nextList.description);
        setListMode(nextList.listMode ?? 'exclusive');
      }
    });

    const unsubItems = subscribeTakeItems(listId, (nextItems) => {
      setItems(nextItems);
      setItemsLoaded(true);
    });

    return () => {
      unsubList();
      unsubItems();
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [listId, profileUid]);

  const scheduleMetaSave = useCallback(
    () => {
      if (!listId) return;
      isLocalDirtyRef.current = true;
      setSaveState('saving');
      setEditorError(null);

      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);

      saveTimerRef.current = window.setTimeout(async () => {
        try {
          await updateTakeItemList(listId, {
            title: titleRef.current,
            description: descriptionRef.current,
            listMode: listModeRef.current,
          });
          isLocalDirtyRef.current = false;
          setSaveState('saved');
        } catch (error) {
          isLocalDirtyRef.current = false;
          setSaveState('idle');
          setEditorError(
            error instanceof Error
              ? error.message
              : 'Gagal menyimpan perubahan daftar item.',
          );
        }
      }, 600);
    },
    [listId],
  );

  const handleAddSingleItem = async () => {
    if (!listId) return;
    const clean = newItemLabel.trim();
    if (!clean) return;

    if (items.length >= maxItemsPerList) {
      openUpgradeModal(
        `Paket Anda mendukung maksimal ${maxItemsPerList.toLocaleString('id-ID')} item per daftar.`,
      );
      return;
    }

    setAdding(true);
    setSaveState('saving');
    setEditorError(null);
    try {
      const nextOrder =
        items.length > 0 ? Math.max(...items.map((i) => i.order)) + 1 : 0;
      await addTakeItems(listId, [clean], nextOrder);
      setNewItemLabel('');
      setSaveState('saved');
    } catch (error) {
      setSaveState('idle');
      setEditorError(
        error instanceof Error ? error.message : 'Gagal menambahkan item.',
      );
    } finally {
      setAdding(false);
    }
  };

  const handleBulkAdd = async () => {
    if (!listId) return;
    const lines = bulkText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    if (lines.length === 0) return;

    if (items.length + lines.length > maxItemsPerList) {
      const remaining = Math.max(0, maxItemsPerList - items.length);
      openUpgradeModal(
        `Maksimal ${maxItemsPerList.toLocaleString('id-ID')} item per daftar untuk paket saat ini (tersisa ${remaining} slot).`,
      );
      return;
    }

    setAdding(true);
    setSaveState('saving');
    setEditorError(null);
    try {
      const nextOrder =
        items.length > 0 ? Math.max(...items.map((i) => i.order)) + 1 : 0;
      await addTakeItems(listId, lines, nextOrder);
      setBulkText('');
      setBulkOpen(false);
      setSaveState('saved');
    } catch (error) {
      setSaveState('idle');
      setEditorError(
        error instanceof Error ? error.message : 'Gagal menambahkan daftar item.',
      );
    } finally {
      setAdding(false);
    }
  };

  const handleFileSelected = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setImportError(null);
    try {
      const sheets = await parseSpreadsheetFile(file);
      if (sheets.length === 0 || sheets[0].rows.length === 0) {
        setImportDraft(null);
        setImportError('File kosong atau tidak berisi data yang dapat dibaca.');
        return;
      }

      const analysis = analyzeSheetRows(sheets[0].rows);
      if (analysis.columns.length === 0) {
        setImportDraft(null);
        setImportError('Tidak ada kolom berisi data pada file tersebut.');
        return;
      }

      setBulkOpen(false);
      setImportDraft({
        fileName: file.name,
        sheets,
        sheetIndex: 0,
        columnIndex: analysis.defaultColumnIndex,
        skipHeader: analysis.defaultHasHeader,
      });
    } catch (error) {
      setImportDraft(null);
      setImportError(
        error instanceof Error
          ? error.message
          : 'Gagal membaca file CSV atau Excel.',
      );
    }
  };

  const handleImportConfirm = async (extractedItems: string[]) => {
    if (!listId || extractedItems.length === 0) return;
    if (!allowImport) {
      openUpgradeModal(
        'Impor CSV/Excel tersedia mulai paket Plus.',
        'pic',
      );
      return;
    }
    if (items.length + extractedItems.length > maxItemsPerList) {
      const remaining = Math.max(0, maxItemsPerList - items.length);
      openUpgradeModal(
        `Jumlah item melebihi batas paket (${maxItemsPerList.toLocaleString('id-ID')} item/daftar, tersisa ${remaining} slot).`,
      );
      return;
    }

    setAdding(true);
    setSaveState('saving');
    setImportError(null);
    try {
      const nextOrder =
        items.length > 0 ? Math.max(...items.map((i) => i.order)) + 1 : 0;
      await addTakeItems(listId, extractedItems, nextOrder, { isImport: true });
      setImportDraft(null);
      setSaveState('saved');
    } catch (error) {
      setImportError(
        error instanceof Error
          ? error.message
          : 'Gagal mengimpor item ke daftar.',
      );
    } finally {
      setAdding(false);
    }
  };

  const handleCopyLink = async () => {
    if (!listId) return;
    const url = buildShareUrl(`/take/${listId}`);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore clipboard restriction
    }
  };

  if (!profile) {
    return (
      <div className="-mx-4 sm:-mx-8 -my-8 px-4 sm:px-8 py-10 min-h-[calc(100vh-3.5rem)] md:min-h-screen fb-finance-canvas flex items-center justify-center">
        <div className="w-full max-w-md">
          <AuthFormCard reason="Masuk ke Forbuz untuk mengedit daftar item." />
        </div>
      </div>
    );
  }

  if (!listLoaded || !itemsLoaded) {
    return (
      <div className="-mx-4 sm:-mx-8 -my-8 px-4 sm:px-8 py-7 sm:py-9 min-h-[calc(100vh-3.5rem)] md:min-h-screen fb-finance-canvas relative overflow-x-clip">
        <div className="max-w-3xl mx-auto relative z-10 space-y-5" aria-label="Memuat editor item">
          <div className="fb-finance-surface border border-slate-200/80 rounded-3xl p-5 flex items-center justify-between gap-4">
            <div className="h-9 w-36 bg-slate-100 rounded-full animate-pulse" />
            <div className="flex items-center gap-2">
              <div className="h-9 w-28 bg-slate-100 rounded-full animate-pulse" />
              <div className="h-9 w-36 bg-slate-100 rounded-full animate-pulse" />
            </div>
          </div>
          <div className="fb-finance-surface border border-slate-200/80 rounded-3xl p-6 space-y-4">
            <div className="h-6 w-56 bg-slate-100 rounded-lg animate-pulse" />
            <div className="h-10 w-full bg-slate-100 rounded-2xl animate-pulse" />
          </div>
          <div className="fb-finance-surface border border-slate-200/80 rounded-3xl p-6 space-y-3">
            <div className="h-5 w-40 bg-slate-100 rounded animate-pulse" />
            <div className="h-11 bg-slate-100 rounded-2xl animate-pulse" />
            <div className="h-11 bg-slate-100 rounded-2xl animate-pulse" />
            <div className="h-11 bg-slate-100 rounded-2xl animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  if (!list || !profile || list.ownerId !== profile.uid) {
    return (
      <div className="-mx-4 sm:-mx-8 -my-8 px-4 sm:px-8 py-10 min-h-[calc(100vh-3.5rem)] md:min-h-screen fb-finance-canvas flex items-center justify-center">
        <div className="fb-finance-surface border border-slate-200/80 rounded-3xl p-8 text-center max-w-md w-full space-y-4 fb-panel-enter">
          <div className="w-12 h-12 rounded-2xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center mx-auto">
            <Layers className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <p className="text-base font-semibold text-slate-900">
              Daftar item tidak ditemukan
            </p>
            <p className="text-sm text-slate-600">
              Daftar mungkin sudah dihapus atau Anda tidak memiliki izin mengeditnya.
            </p>
          </div>
          <div>
            <button
              type="button"
              onClick={() => navigate('/take-items')}
              className="inline-flex items-center justify-center min-h-11 sm:min-h-9 px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer"
            >
              Kembali ke Item
            </button>
          </div>
        </div>
      </div>
    );
  }

  const availableCount = items.filter((i) => i.status === 'available').length;
  const takenCount = items.length - availableCount;

  const activeImportSheet = importDraft
    ? (importDraft.sheets[importDraft.sheetIndex] ?? importDraft.sheets[0])
    : null;
  const importAnalysis = activeImportSheet
    ? analyzeSheetRows(activeImportSheet.rows)
    : null;
  const importPreviewItems =
    importDraft && activeImportSheet
      ? extractItemsFromSheet(
          activeImportSheet.rows,
          importDraft.columnIndex,
          importDraft.skipHeader,
          TAKE_ITEM_LABEL_MAX_LENGTH,
        )
      : [];
  const remainingOrderCapacity = Math.max(0, maxItemsPerList - items.length);
  const exceedsCapacity = importPreviewItems.length > remainingOrderCapacity;

  return (
    <>
    <div className="-mx-4 sm:-mx-8 -my-8 px-4 sm:px-8 py-7 sm:py-9 min-h-[calc(100vh-3.5rem)] md:min-h-screen fb-finance-canvas relative overflow-x-clip">
      <div className="space-y-6 max-w-3xl mx-auto relative z-10 fb-panel-enter">
        {/* Top Bar */}
        <div className="fb-finance-surface border border-slate-200/80 rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to="/take-items"
              className="inline-flex items-center gap-1.5 min-h-10 sm:min-h-9 px-3.5 py-1.5 text-xs sm:text-sm font-medium text-slate-700 hover:text-slate-900 bg-slate-100/80 hover:bg-slate-200/80 rounded-full transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Item</span>
            </Link>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="text-xs text-slate-500 whitespace-nowrap">
              {saveState === 'saving'
                ? 'Menyimpan...'
                : saveState === 'saved'
                  ? 'Tersimpan otomatis'
                  : 'Auto-save aktif'}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <Link
              to={`/take-items/${list.id}/sheet`}
              className="inline-flex items-center justify-center gap-1.5 min-h-10 sm:min-h-9 px-4 py-1.5 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-full transition-colors whitespace-nowrap"
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>Live Sheet</span>
            </Link>

            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className="inline-flex items-center justify-center gap-1.5 min-h-10 sm:min-h-9 px-4 py-1.5 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-full transition-colors cursor-pointer whitespace-nowrap"
            >
              {copiedLink ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Tautan Tersalin</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Salin Tautan</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setQrModalOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 min-h-10 sm:min-h-9 px-4 py-1.5 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-full transition-colors cursor-pointer whitespace-nowrap"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>QR Code</span>
            </button>

            <Link
              to={`/take/${list.id}`}
              className="inline-flex items-center justify-center gap-1.5 min-h-10 sm:min-h-9 px-4 py-1.5 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full shadow-xs transition-all active:scale-[0.98] whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Lihat Halaman Item</span>
            </Link>
          </div>
        </div>

        {/* Top Bar End */}
        {editorError && (
          <div
            role="alert"
            className="flex items-center gap-2.5 p-3.5 text-xs sm:text-sm text-red-700 bg-red-50 border border-red-200 rounded-2xl"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{editorError}</span>
          </div>
        )}

        {/* Metadata Card */}
        <section className="fb-finance-surface border border-slate-200/80 rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5 pb-1">
            <span className="w-9 h-9 rounded-xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4" />
            </span>
            <h1 className="text-base font-semibold text-slate-900">
              Detail Daftar Item
            </h1>
          </div>

          <div>
            <label
              htmlFor="take-list-title"
              className="block text-xs font-medium text-slate-600 mb-1.5"
            >
              Judul Daftar Item
            </label>
            <input
              id="take-list-title"
              type="text"
              maxLength={TAKE_LIST_TITLE_MAX_LENGTH}
              value={title}
              onChange={(e) => {
                titleRef.current = e.target.value;
                setTitle(e.target.value);
                scheduleMetaSave();
              }}
              placeholder="Contoh: Nomor Meja, Kode Voucher, Daftar Tugas"
              className="w-full px-3.5 py-2.5 text-base sm:text-lg font-bold text-slate-900 bg-slate-50 border border-slate-200 rounded-2xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-500 focus:border-brand-500"
            />
          </div>

          <div>
            <label
              htmlFor="take-list-desc"
              className="block text-xs font-medium text-slate-600 mb-1.5"
            >
              Keterangan (Opsional)
            </label>
            <input
              id="take-list-desc"
              type="text"
              maxLength={TAKE_LIST_DESC_MAX_LENGTH}
              value={description}
              onChange={(e) => {
                descriptionRef.current = e.target.value;
                setDescription(e.target.value);
                scheduleMetaSave();
              }}
              placeholder="Petunjuk singkat untuk pengambil item"
              className="w-full px-3.5 py-2.5 text-sm text-slate-800 bg-slate-50 border border-slate-200 rounded-2xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-500 focus:border-brand-500"
            />
          </div>
        </section>

        {/* Items Card */}
        <section className="fb-finance-surface border border-slate-200/80 rounded-3xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-slate-100">
            <h2 className="text-base font-semibold text-slate-900 tabular-nums">
              Daftar Item ({items.length})
            </h2>
            <div className="flex items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
              <span>{availableCount} tersedia</span>
              <span aria-hidden="true">·</span>
              <span>{takenCount} diambil</span>
            </div>
          </div>

          {/* Add Items */}
          <div className="space-y-3">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
              onChange={(e) => void handleFileSelected(e)}
              className="hidden"
            />

            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                disabled={adding}
                maxLength={TAKE_ITEM_LABEL_MAX_LENGTH}
                value={newItemLabel}
                onChange={(e) => setNewItemLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleAddSingleItem();
                  }
                }}
                placeholder="Tulis nama item lalu tekan Enter atau Tambah..."
                className="flex-1 px-3.5 py-2.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-2xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-500 focus:border-brand-500"
              />
              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                <button
                  type="button"
                  disabled={adding || !newItemLabel.trim()}
                  onClick={() => void handleAddSingleItem()}
                  className="inline-flex items-center justify-center gap-1.5 min-h-10 sm:min-h-9 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Item</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImportDraft(null);
                    setImportError(null);
                    setBulkOpen((v) => !v);
                  }}
                  className="min-h-10 sm:min-h-9 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-full transition-colors cursor-pointer whitespace-nowrap"
                >
                  {bulkOpen ? 'Tutup Banyak' : 'Tambah Banyak'}
                </button>
                <button
                  type="button"
                  disabled={adding}
                  onClick={() => {
                    if (!allowImport) {
                      openUpgradeModal(
                        'Impor item dari CSV atau Excel tersedia mulai paket Plus.',
                        'pic',
                      );
                      return;
                    }
                    fileInputRef.current?.click();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 min-h-10 sm:min-h-9 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-full transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Impor CSV/Excel</span>
                </button>
              </div>
            </div>

            {importError && (
              <p
                role="alert"
                className="flex items-center gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-2xl px-3.5 py-2.5"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{importError}</span>
              </p>
            )}

            {bulkOpen && (
              <div className="p-4 bg-slate-50/90 border border-slate-200/80 rounded-2xl space-y-3">
                <p className="text-xs font-medium text-slate-600">
                  Tempel daftar item (1 baris untuk 1 item):
                </p>
                <textarea
                  rows={4}
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                  placeholder={'Item A\nItem B\nItem C'}
                  className="w-full px-3.5 py-2.5 text-sm font-mono text-slate-900 bg-white border border-slate-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-brand-500"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={adding || !bulkText.trim()}
                    onClick={() => void handleBulkAdd()}
                    className="min-h-10 sm:min-h-9 px-4 py-1.5 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer"
                  >
                    {adding ? 'Menambahkan...' : 'Simpan Semua Baris'}
                  </button>
                </div>
              </div>
            )}

            {importDraft && activeImportSheet && importAnalysis && (
              <div className="p-4 bg-slate-50/90 border border-slate-200/80 rounded-2xl space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 truncate">
                    {importDraft.fileName}
                  </span>
                  <button
                    type="button"
                    onClick={() => setImportDraft(null)}
                    className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 rounded-full cursor-pointer shrink-0 transition-colors"
                  >
                    Batal
                  </button>
                </div>

                {(importDraft.sheets.length > 1 ||
                  importAnalysis.columns.length > 1 ||
                  activeImportSheet.rows.length > 1) && (
                  <div className="flex flex-wrap items-center gap-3">
                    {importDraft.sheets.length > 1 && (
                      <select
                        aria-label="Pilih sheet"
                        value={importDraft.sheetIndex}
                        onChange={(e) => {
                          const nextIdx = Number(e.target.value);
                          const nextSheet = importDraft.sheets[nextIdx];
                          if (!nextSheet) return;
                          const nextAnalysis = analyzeSheetRows(nextSheet.rows);
                          setImportDraft({
                            ...importDraft,
                            sheetIndex: nextIdx,
                            columnIndex: nextAnalysis.defaultColumnIndex,
                            skipHeader: nextAnalysis.defaultHasHeader,
                          });
                        }}
                        className="px-3 py-1.5 text-xs text-slate-800 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500"
                      >
                        {importDraft.sheets.map((sheet, idx) => (
                          <option key={sheet.name} value={idx}>
                            Sheet: {sheet.name}
                          </option>
                        ))}
                      </select>
                    )}

                    {importAnalysis.columns.length > 1 && (
                      <select
                        aria-label="Pilih kolom"
                        value={importDraft.columnIndex}
                        onChange={(e) =>
                          setImportDraft({
                            ...importDraft,
                            columnIndex: Number(e.target.value),
                          })
                        }
                        className="px-3 py-1.5 text-xs text-slate-800 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500 max-w-xs"
                      >
                        {importAnalysis.columns.map((col) => (
                          <option key={col.index} value={col.index}>
                            {col.label}
                            {col.sample ? ` (${col.sample.slice(0, 24)})` : ''}
                          </option>
                        ))}
                      </select>
                    )}

                    {activeImportSheet.rows.length > 1 && (
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={importDraft.skipHeader}
                          onChange={(e) =>
                            setImportDraft({
                              ...importDraft,
                              skipHeader: e.target.checked,
                            })
                          }
                          className="rounded border-slate-300 text-brand-600 focus:ring-brand-600"
                        />
                        Lewati baris pertama
                      </label>
                    )}
                  </div>
                )}

                {importPreviewItems.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Tidak ada item ditemukan pada kolom ini.
                  </p>
                ) : (
                  <div className="bg-white border border-slate-200/80 rounded-xl px-3.5 py-2.5 text-xs font-mono text-slate-700 space-y-1">
                    {importPreviewItems.slice(0, 5).map((val, idx) => (
                      <div key={`${idx}-${val}`} className="truncate">
                        <span className="text-slate-400 mr-2">{idx + 1}.</span>
                        {val}
                      </div>
                    ))}
                    {importPreviewItems.length > 5 && (
                      <div className="text-slate-400 pt-0.5">
                        +{importPreviewItems.length - 5} item lainnya
                      </div>
                    )}
                  </div>
                )}

                {exceedsCapacity && (
                  <p className="text-xs text-red-700">
                    Jumlah item melebihi batas paket {maxItemsPerList.toLocaleString('id-ID')} item (tersisa {remainingOrderCapacity} slot).
                  </p>
                )}

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={
                      adding ||
                      importPreviewItems.length === 0 ||
                      exceedsCapacity
                    }
                    onClick={() => void handleImportConfirm(importPreviewItems)}
                    className="min-h-10 sm:min-h-9 px-4 py-1.5 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer"
                  >
                    {adding
                      ? 'Mengimpor...'
                      : `Impor ${importPreviewItems.length} Item`}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Vertical Numbered Item List */}
          {items.length === 0 ? (
            <p className="text-sm text-slate-500 text-center py-10 border border-dashed border-slate-200 rounded-2xl">
              Belum ada item. Tambahkan item pertama di atas.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-2xl overflow-hidden bg-white/60">
              {items.map((item, idx) => (
                <TakeItemEditorRow
                  key={item.id}
                  listId={list.id}
                  listMode={listMode}
                  index={idx + 1}
                  item={item}
                  onError={setEditorError}
                />
              ))}
            </div>
          )}
        </section>

      </div>
    </div>

      <UpgradePassModal
        open={upgradeModalOpen}
        reason={upgradeReason}
        initialTier={upgradeInitialTier}
        onClose={() => {
          setUpgradeModalOpen(false);
          setUpgradeReason(null);
        }}
      />

      <QrCodeModal
        target={
          qrModalOpen && listId
            ? {
                url: buildShareUrl(`/take/${listId}`),
                title: title.trim() || list.title || 'Daftar Item Forbuz',
                category: 'Daftar Item Forbuz',
                subtitle: description.trim() || list.description?.trim() || undefined,
              }
            : null
        }
        onClose={() => setQrModalOpen(false)}
      />
    </>
  );
}

function TakeItemEditorRow({
  listId,
  listMode,
  index,
  item,
  onError,
}: {
  listId: string;
  listMode: 'exclusive' | 'multi_claim';
  index: number;
  item: TakeItem;
  onError: (msg: string | null) => void;
}) {
  const [label, setLabel] = useState(item.label);
  const [totalStock, setTotalStock] = useState<string>(
    item.totalStock !== null && item.totalStock !== undefined ? String(item.totalStock) : ''
  );
  const [maxPerUser, setMaxPerUser] = useState<string>(
    item.maxPerUser !== null && item.maxPerUser !== undefined ? String(item.maxPerUser) : ''
  );
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setLabel(item.label);
    setTotalStock(item.totalStock !== null && item.totalStock !== undefined ? String(item.totalStock) : '');
    setMaxPerUser(item.maxPerUser !== null && item.maxPerUser !== undefined ? String(item.maxPerUser) : '');
  }, [item.label, item.totalStock, item.maxPerUser]);

  const isClaimed = item.status === 'claimed';
  const isReserved = item.status === 'reserved';

  const commitLabel = async () => {
    const clean = label.trim().slice(0, TAKE_ITEM_LABEL_MAX_LENGTH);
    if (!clean) {
      setLabel(item.label);
      return;
    }
    if (clean !== item.label) {
      onError(null);
      try {
        await updateTakeItemLabel(listId, item.id, clean);
      } catch (error) {
        setLabel(item.label);
        onError(
          error instanceof Error
            ? error.message
            : 'Gagal memperbarui nama item.',
        );
      }
    }
  };

  const commitConfig = async () => {
    onError(null);
    try {
      const stockNum = totalStock.trim() === '' ? null : Number(totalStock);
      const maxNum = maxPerUser.trim() === '' ? null : Number(maxPerUser);
      await updateTakeItemConfig(listId, item.id, {
        totalStock: stockNum,
        maxPerUser: maxNum,
      });
    } catch (error) {
      onError(
        error instanceof Error ? error.message : 'Gagal menyimpan konfigurasi item.',
      );
    }
  };

  const handleRelease = async () => {
    setBusy(true);
    onError(null);
    try {
      await ownerReleaseTakeItem(listId, item.id);
    } catch (error) {
      onError(
        error instanceof Error ? error.message : 'Gagal melepas item.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    onError(null);
    try {
      await deleteTakeItem(listId, item.id);
    } catch (error) {
      onError(
        error instanceof Error ? error.message : 'Gagal menghapus item.',
      );
    } finally {
      setBusy(false);
    }
  };

  const totalClaimedQty = (item.claims ?? []).reduce((sum, c) => sum + c.quantity, 0);

  return (
    <div className="px-4 py-3.5 space-y-2 hover:bg-slate-50/70 transition-colors">
      <div className="flex items-center gap-3">
        <span className="w-8 text-xs font-mono tabular-nums text-slate-400 shrink-0 text-right">
          {index}.
        </span>

        <input
          type="text"
          disabled={busy}
          maxLength={TAKE_ITEM_LABEL_MAX_LENGTH}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          onBlur={() => void commitLabel()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.currentTarget.blur();
            }
          }}
          className="flex-1 min-w-0 text-sm font-semibold text-slate-900 bg-transparent border-b border-transparent focus:border-brand-600 focus:outline-none py-0.5"
        />

        <div className="flex items-center gap-2 shrink-0 text-xs">
          {listMode === 'multi_claim' ? (
            <span className="text-slate-600 font-mono tabular-nums">
              Klaim: <strong className="text-brand-600">{totalClaimedQty}</strong>
              {item.totalStock ? ` / ${item.totalStock}` : ''} unit
            </span>
          ) : isClaimed ? (
            <span className="text-brand-600 font-medium">
              Diambil · {item.takenByName ?? 'Pengguna'}
            </span>
          ) : isReserved ? (
            <>
              <span className="text-amber-700 font-medium">
                Diambil · {item.takenByName ?? 'Pengguna'}
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRelease()}
                title="Kembalikan status item menjadi tersedia"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-full cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Lepas</span>
              </button>
            </>
          ) : (
            <span className="text-slate-400">Tersedia</span>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleDelete()}
            aria-label={`Hapus item ${index}`}
            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-full cursor-pointer transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {listMode === 'multi_claim' && (
        <div className="pl-11 pr-2 flex flex-wrap items-center gap-4 text-xs text-slate-600 pt-1">
          <div className="flex items-center gap-1.5">
            <span className="text-slate-500">Stok Total:</span>
            <input
              type="number"
              min="1"
              placeholder="Tanpa batas"
              value={totalStock}
              onChange={(e) => setTotalStock(e.target.value)}
              onBlur={() => void commitConfig()}
              className="w-24 px-2 py-1 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-slate-500">Maks/User:</span>
            <input
              type="number"
              min="1"
              placeholder="Tanpa batas"
              value={maxPerUser}
              onChange={(e) => setMaxPerUser(e.target.value)}
              onBlur={() => void commitConfig()}
              className="w-24 px-2 py-1 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
          </div>
          {item.claims && item.claims.length > 0 && (
            <div className="text-slate-500 truncate max-w-xs">
              Klaim:{' '}
              {item.claims.map((c) => `${c.userName} (${c.quantity})`).join(', ')}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
