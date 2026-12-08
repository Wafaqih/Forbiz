import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  Layers,
  Pencil,
  Search,
  Table2,
  User,
} from 'lucide-react';
import { useAuth } from '@/src/features/auth/AuthContext';
import { AuthFormCard } from '@/src/features/auth/AuthPage';
import { subscribeUserForms } from '@/src/services/dashboardService';
import { subscribeBatchGroup } from '@/src/services/formBuilderService';
import { subscribeUserTakeItemLists } from '@/src/services/takeItemService';
import type { FormSummary, TakeItemList } from '@/src/types/form';
import { formatIndonesianDate } from '@/src/utils/date';

type SheetCategoryFilter = 'all' | 'forms' | 'items';

interface SheetTableSegment {
  key: string;
  isBatchGroup: boolean;
  forms: FormSummary[];
}

interface GroupSheetProgress {
  percent: number;
  summaryText: string;
}

function getGroupSheetProgress(forms: FormSummary[]): GroupSheetProgress {
  if (forms.length === 0) {
    return { percent: 0, summaryText: '0 respons' };
  }

  const allHaveLimit = forms.every(
    (f) => typeof f.responseLimit === 'number' && f.responseLimit >= 1,
  );

  if (allHaveLimit) {
    let totalLimit = 0;
    let totalCappedResponses = 0;
    for (const f of forms) {
      const limit = f.responseLimit as number;
      const count = Math.max(0, f.responseCount ?? 0);
      totalLimit += limit;
      totalCappedResponses += Math.min(count, limit);
    }
    const percent =
      totalLimit > 0
        ? Math.min(100, Math.round((totalCappedResponses / totalLimit) * 100))
        : 0;
    return {
      percent,
      summaryText: `${totalCappedResponses}/${totalLimit} respons`,
    };
  }

  let progressSum = 0;
  let totalRawResponses = 0;
  for (const f of forms) {
    const count = Math.max(0, f.responseCount ?? 0);
    totalRawResponses += count;
    if (typeof f.responseLimit === 'number' && f.responseLimit >= 1) {
      progressSum += Math.min(1, count / f.responseLimit);
    } else {
      progressSum += count > 0 ? 1 : 0;
    }
  }
  const percent = Math.min(
    100,
    Math.round((progressSum / forms.length) * 100),
  );
  return {
    percent,
    summaryText: `${totalRawResponses} respons`,
  };
}

function buildSheetFormSegments(list: FormSummary[]): SheetTableSegment[] {
  const batchBuckets = new Map<string, FormSummary[]>();
  const entries: Array<{
    key: string;
    isBatch: boolean;
    forms: FormSummary[];
    latestMs: number;
  }> = [];

  for (const form of list) {
    if (form.batchGroupId) {
      const existing = batchBuckets.get(form.batchGroupId);
      if (existing) {
        existing.push(form);
      } else {
        batchBuckets.set(form.batchGroupId, [form]);
      }
    } else {
      entries.push({
        key: form.id,
        isBatch: false,
        forms: [form],
        latestMs: form.updatedAt?.toMillis?.() ?? 0,
      });
    }
  }

  for (const [groupId, groupForms] of batchBuckets.entries()) {
    const sorted = [...groupForms].sort((a, b) => {
      const aNum = a.batchNumber ?? 0;
      const bNum = b.batchNumber ?? 0;
      if (bNum !== aNum) return bNum - aNum;
      return (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0);
    });
    const latestMs = sorted.reduce(
      (max, item) => Math.max(max, item.updatedAt?.toMillis?.() ?? 0),
      0,
    );
    entries.push({
      key: `batch-${groupId}`,
      isBatch: sorted.length > 1,
      forms: sorted,
      latestMs,
    });
  }

  entries.sort((a, b) => b.latestMs - a.latestMs);

  const segments: SheetTableSegment[] = [];
  for (const entry of entries) {
    if (entry.isBatch) {
      segments.push({
        key: entry.key,
        isBatchGroup: true,
        forms: entry.forms,
      });
    } else {
      const last = segments[segments.length - 1];
      if (last && !last.isBatchGroup) {
        last.forms.push(...entry.forms);
      } else {
        segments.push({
          key: `single-${entry.key}`,
          isBatchGroup: false,
          forms: [...entry.forms],
        });
      }
    }
  }

  return segments;
}

function formatFormStatusMeta(form: FormSummary): {
  label: string;
  badgeClass: string;
} {
  if (form.isArchived) {
    return {
      label: 'Arsip',
      badgeClass: 'bg-slate-100 text-slate-600 border border-slate-200',
    };
  }
  if (form.status === 'Published') {
    return {
      label: 'Published',
      badgeClass: 'bg-emerald-50 text-emerald-700 border border-emerald-200/60',
    };
  }
  if (form.status === 'Closed') {
    return {
      label: 'Closed',
      badgeClass: 'bg-amber-50 text-amber-700 border border-amber-200/60',
    };
  }
  return {
    label: 'Draft',
    badgeClass: 'bg-blue-50 text-brand-700 border border-blue-200/60',
  };
}

export function SheetsPage() {
  const { profile } = useAuth();

  const [forms, setForms] = useState<FormSummary[]>([]);
  const [takeItemLists, setTakeItemLists] = useState<TakeItemList[]>([]);
  const [batchGroupTitles, setBatchGroupTitles] = useState<
    Record<string, string>
  >({});
  const [formsLoaded, setFormsLoaded] = useState(false);
  const [itemsLoaded, setItemsLoaded] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] =
    useState<SheetCategoryFilter>('all');
  const [includeArchived, setIncludeArchived] = useState(false);

  const [collapsedGroups, setCollapsedGroups] = useState<
    Record<string, boolean>
  >({});
  const [expandedGroupRows, setExpandedGroupRows] = useState<
    Record<string, boolean>
  >({});
  const [formsSectionCollapsed, setFormsSectionCollapsed] = useState(false);
  const [itemsSectionCollapsed, setItemsSectionCollapsed] = useState(false);

  const profileUid = profile?.uid ?? null;

  useEffect(() => {
    if (!profileUid) {
      setForms([]);
      setTakeItemLists([]);
      setFormsLoaded(true);
      setItemsLoaded(true);
      return;
    }

    setFormsLoaded(false);
    setItemsLoaded(false);

    const unsubForms = subscribeUserForms(
      profileUid,
      (nextForms) => {
        setForms(nextForms);
        setFormsLoaded(true);
      },
      undefined,
      false,
    );

    const unsubTakeItems = subscribeUserTakeItemLists(
      profileUid,
      (nextLists) => {
        setTakeItemLists(nextLists);
        setItemsLoaded(true);
      },
    );

    return () => {
      unsubForms();
      unsubTakeItems();
    };
  }, [profileUid]);

  useEffect(() => {
    if (!profileUid) return;
    const groupIds = Array.from(
      new Set(forms.map((f) => f.batchGroupId).filter(Boolean)),
    ) as string[];
    if (groupIds.length === 0) return;

    const unsubs = groupIds.map((groupId) =>
      subscribeBatchGroup(groupId, (group) => {
        if (group?.title) {
          setBatchGroupTitles((prev) => ({
            ...prev,
            [groupId]: group.title,
          }));
        }
      }),
    );

    return () => {
      unsubs.forEach((unsub) => unsub());
    };
  }, [forms, profileUid]);

  const archivedFormsCount = useMemo(
    () => forms.filter((f) => Boolean(f.isArchived)).length,
    [forms],
  );

  const visibleFormsBase = useMemo(
    () => forms.filter((form) => (includeArchived ? true : !form.isArchived)),
    [forms, includeArchived],
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredForms = useMemo(() => {
    if (!normalizedQuery) return visibleFormsBase;
    return visibleFormsBase.filter((form) => {
      const titleMatch = form.title.toLowerCase().includes(normalizedQuery);
      const descMatch = (form.description ?? '')
        .toLowerCase()
        .includes(normalizedQuery);
      const itemMatch = (form.takeItemListTitle ?? '')
        .toLowerCase()
        .includes(normalizedQuery);
      const groupTitle = form.batchGroupId
        ? (batchGroupTitles[form.batchGroupId] ?? '').toLowerCase()
        : '';
      return (
        titleMatch ||
        descMatch ||
        itemMatch ||
        (groupTitle.length > 0 && groupTitle.includes(normalizedQuery))
      );
    });
  }, [visibleFormsBase, normalizedQuery, batchGroupTitles]);

  const formSegments = useMemo(
    () => buildSheetFormSegments(filteredForms),
    [filteredForms],
  );

  const batchSegments = useMemo(
    () => formSegments.filter((seg) => seg.isBatchGroup),
    [formSegments],
  );

  const areAllBatchGroupsCollapsed =
    batchSegments.length > 0 &&
    batchSegments.every((seg) => Boolean(collapsedGroups[seg.key]));

  const toggleGroupCollapse = (key: string) => {
    setCollapsedGroups((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const toggleGroupRowLimit = (key: string) => {
    setExpandedGroupRows((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleToggleAllBatchGroups = () => {
    const nextCollapsed = !areAllBatchGroupsCollapsed;
    setCollapsedGroups((prev) => {
      const updated = { ...prev };
      for (const seg of batchSegments) {
        updated[seg.key] = nextCollapsed;
      }
      return updated;
    });
  };

  const filteredTakeItemLists = useMemo(() => {
    if (!normalizedQuery) return takeItemLists;
    return takeItemLists.filter((list) => {
      const titleMatch = list.title.toLowerCase().includes(normalizedQuery);
      const descMatch = (list.description ?? '')
        .toLowerCase()
        .includes(normalizedQuery);
      return titleMatch || descMatch;
    });
  }, [takeItemLists, normalizedQuery]);

  const totalSheetsCount = visibleFormsBase.length + takeItemLists.length;
  const totalResponsesCount = useMemo(
    () =>
      visibleFormsBase.reduce(
        (sum, form) => sum + Math.max(0, form.responseCount ?? 0),
        0,
      ),
    [visibleFormsBase],
  );

  const loading = !formsLoaded || !itemsLoaded;

  if (!profile) {
    return (
      <div className="-mx-4 sm:-mx-8 -my-8 px-4 sm:px-8 py-10 min-h-[calc(100vh-3.5rem)] md:min-h-screen fb-finance-canvas flex items-center justify-center">
        <div className="w-full max-w-md">
          <AuthFormCard reason="Masuk ke Forbuz untuk mengakses Live Sheet formulir dan daftar item Anda." />
        </div>
      </div>
    );
  }

  const showFormsSection =
    categoryFilter === 'all' || categoryFilter === 'forms';
  const showItemsSection =
    categoryFilter === 'all' || categoryFilter === 'items';

  const hasVisibleResults =
    (showFormsSection && formSegments.length > 0) ||
    (showItemsSection && filteredTakeItemLists.length > 0);

  const renderFormRow = (form: FormSummary) => {
    const statusMeta = formatFormStatusMeta(form);
    const hasLimit =
      typeof form.responseLimit === 'number' && form.responseLimit >= 1;
    const count = Math.max(0, form.responseCount ?? 0);
    const limit = form.responseLimit ?? 0;
    const isQuotaMet = hasLimit && count >= limit;

    return (
      <div
        key={form.id}
        className="px-4 sm:px-5 py-3.5 hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2 min-w-0">
            <Link
              to={`/forms/${form.id}/sheet`}
              state={{ fromSheets: true }}
              className="text-sm font-semibold text-slate-900 hover:text-brand-600 transition-colors truncate"
            >
              {form.title || 'Formulir Tanpa Judul'}
            </Link>
            <span
              className={`shrink-0 text-[10px] px-2 py-0.5 rounded-full font-medium ${statusMeta.badgeClass}`}
            >
              {statusMeta.label}
            </span>
          </div>

          {form.takeItemListTitle && (
            <p className="text-[11px] text-brand-700 truncate">
              Terhubung ke item: {form.takeItemListTitle}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3 sm:gap-4 shrink-0">
          <div className="flex items-center gap-3 text-[11px] text-slate-500">
            <div
              className={`flex items-center gap-1 font-mono font-medium tabular-nums ${
                isQuotaMet ? 'text-emerald-600' : 'text-slate-600'
              }`}
            >
              <User
                className={`w-3 h-3 shrink-0 ${
                  isQuotaMet ? 'text-emerald-600' : 'text-slate-400'
                }`}
              />
              <span>{hasLimit ? `${count}/${limit}` : `${count}`}</span>
            </div>

            <div className="hidden md:flex items-center gap-1.5">
              <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
              <span className="tabular-nums">
                {formatIndonesianDate(
                  form.isArchived && form.archivedAt
                    ? form.archivedAt
                    : (form.updatedAt ?? form.createdAt),
                )}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Link
              to={`/forms/${form.id}/edit`}
              title="Edit formulir"
              aria-label={`Edit ${form.title}`}
              className="inline-flex items-center justify-center min-w-8 min-h-8 px-2.5 py-1 text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-full transition-colors"
            >
              <Pencil className="w-3.5 h-3.5" />
            </Link>
            <Link
              to={`/forms/${form.id}/sheet`}
              state={{ fromSheets: true }}
              className="inline-flex items-center gap-1.5 min-h-8 px-3.5 py-1.5 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full shadow-xs transition-all active:scale-[0.98] whitespace-nowrap"
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>Live Sheet</span>
            </Link>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="-mx-4 sm:-mx-8 -my-8 px-4 sm:px-8 py-7 sm:py-9 min-h-[calc(100vh-3.5rem)] md:min-h-screen fb-finance-canvas relative overflow-x-clip">
      <svg
        aria-hidden="true"
        viewBox="0 0 1200 220"
        preserveAspectRatio="none"
        className="pointer-events-none select-none absolute inset-x-0 bottom-0 w-full h-36 sm:h-48 text-brand-100/70 dark:text-brand-900/20"
      >
        <path
          fill="currentColor"
          d="M0,120 C240,190 480,70 760,125 C960,165 1090,115 1200,85 L1200,220 L0,220 Z"
        />
      </svg>

      <div className="max-w-5xl mx-auto relative z-10 space-y-7 fb-panel-enter">
        {/* Hero Intro */}
        <header className="flex items-start justify-between gap-6">
          <div className="min-w-0 max-w-xl">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 sm:w-13 sm:h-13 rounded-2xl bg-brand-100 border border-brand-200 text-brand-600 flex items-center justify-center shrink-0 shadow-xs">
                <Table2 className="w-6 h-6" />
              </div>
              <h1 className="text-[28px] sm:text-[32px] font-bold tracking-tight text-slate-900 leading-tight">
                Sheet
              </h1>
            </div>
            <p className="mt-3 text-sm sm:text-[15px] text-slate-600 leading-relaxed">
              Pantau seluruh Live Sheet formulir, Group Sheet, dan daftar item Anda secara real-time dari satu menu.
            </p>
          </div>

          <div
            aria-hidden="true"
            className="hidden sm:flex items-center justify-center relative w-28 h-24 shrink-0 pointer-events-none select-none"
          >
            <div className="absolute inset-0 rounded-full bg-brand-200/40 dark:bg-brand-500/15 blur-xl" />
            <div className="relative w-20 h-16 rounded-2xl bg-gradient-to-br from-brand-500 to-indigo-600 shadow-lg shadow-brand-600/25 -rotate-6 flex items-center justify-center border border-white/30">
              <div className="w-10 h-10 rounded-xl bg-white/18 border border-white/25 flex items-center justify-center text-white">
                <Table2 className="w-5 h-5" />
              </div>
            </div>
          </div>
        </header>

        {loading ? (
          <div className="space-y-5" aria-label="Memuat daftar Live Sheet">
            <div className="h-40 rounded-[26px] bg-brand-100/70 border border-brand-200/60 animate-pulse" />
            <div className="h-16 rounded-2xl bg-white/80 border border-slate-200/80 animate-pulse" />
            <div className="space-y-4">
              {[1, 2].map((idx) => (
                <div
                  key={idx}
                  className="fb-finance-surface rounded-3xl border border-slate-200/80 p-5 space-y-3"
                >
                  <div className="h-6 w-52 bg-slate-100 rounded-lg animate-pulse" />
                  <div className="h-12 w-full bg-slate-100 rounded-2xl animate-pulse" />
                  <div className="h-12 w-full bg-slate-100 rounded-2xl animate-pulse" />
                </div>
              ))}
            </div>
          </div>
        ) : visibleFormsBase.length === 0 && takeItemLists.length === 0 ? (
          <div className="fb-finance-surface rounded-[28px] border border-slate-200/80 p-7 sm:p-11 text-center space-y-5">
            <div className="w-14 h-14 bg-brand-50 border border-brand-100 text-brand-600 rounded-2xl flex items-center justify-center mx-auto shadow-xs">
              <Table2 className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900">
                Belum ada Live Sheet tersedia
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
                Buat formulir atau daftar item terlebih dahulu, lalu pantau hasilnya langsung dari menu Sheet ini.
              </p>
            </div>
            <div className="pt-1 flex flex-wrap items-center justify-center gap-2.5">
              <Link
                to="/forms"
                className="inline-flex items-center justify-center gap-1.5 min-h-10 px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full shadow-xs transition-all active:scale-[0.98] whitespace-nowrap"
              >
                <FileText className="w-4 h-4" />
                <span>Buka Formulir Saya</span>
              </Link>
              <Link
                to="/take-items"
                className="inline-flex items-center justify-center gap-1.5 min-h-10 px-5 py-2 text-xs sm:text-sm font-semibold text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-full transition-colors whitespace-nowrap"
              >
                <Layers className="w-4 h-4" />
                <span>Buka Item</span>
              </Link>
            </div>
            {archivedFormsCount > 0 && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setIncludeArchived(true)}
                  className="text-xs font-medium text-brand-600 hover:text-brand-700 cursor-pointer underline underline-offset-2"
                >
                  Tampilkan {archivedFormsCount} formulir yang diarsipkan
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            {/* Highlight Summary Card */}
            <section className="fb-finance-highlight rounded-[26px] p-5 sm:p-7 text-white relative overflow-hidden">
              <svg
                aria-hidden="true"
                viewBox="0 0 320 220"
                className="pointer-events-none select-none absolute -right-4 -bottom-6 w-56 sm:w-72 h-auto text-white opacity-[0.09]"
              >
                <circle cx="210" cy="140" r="110" fill="currentColor" />
                <circle cx="135" cy="165" r="72" fill="currentColor" />
              </svg>

              <div className="relative z-10 flex flex-col lg:flex-row lg:items-end justify-between gap-5">
                <div className="min-w-0 space-y-3">
                  <div className="inline-flex items-center gap-2.5">
                    <span className="w-10 h-10 rounded-xl bg-white/18 border border-white/25 flex items-center justify-center shrink-0">
                      <Table2 className="w-5 h-5 text-white" />
                    </span>
                    <span className="text-sm font-semibold text-white/95">
                      Ringkasan Live Sheet
                    </span>
                  </div>

                  <div>
                    <p className="text-3xl sm:text-[40px] leading-tight font-bold font-display tracking-tight tabular-nums text-white">
                      {totalSheetsCount} Live Sheet
                    </p>
                    <p className="mt-1.5 text-xs sm:text-sm text-blue-50/90 leading-relaxed font-mono tabular-nums">
                      {visibleFormsBase.length} Formulir · {takeItemLists.length} Daftar Item ·{' '}
                      {totalResponsesCount.toLocaleString('id-ID')} Total Respons
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <Link
                    to="/forms"
                    className="fb-highlight-pill-cta inline-flex items-center justify-center gap-1.5 min-h-10 px-4 py-2 text-xs font-semibold rounded-full transition-all active:scale-[0.98] whitespace-nowrap"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Kelola Formulir</span>
                  </Link>
                  <Link
                    to="/take-items"
                    className="inline-flex items-center justify-center gap-1.5 min-h-10 px-4 py-2 text-xs font-semibold text-white bg-white/15 hover:bg-white/25 border border-white/25 rounded-full transition-colors whitespace-nowrap"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Kelola Item</span>
                  </Link>
                </div>
              </div>
            </section>

            {/* Filter & Search Bar */}
            <div className="fb-finance-surface rounded-2xl border border-slate-200/80 p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari judul formulir, grup sheet, atau daftar item..."
                  aria-label="Cari Live Sheet"
                  className="w-full pl-10 pr-3.5 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-500"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div
                  role="tablist"
                  aria-label="Filter jenis Live Sheet"
                  className="inline-flex items-center p-1 bg-slate-100/90 border border-slate-200/80 rounded-xl"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={categoryFilter === 'all'}
                    onClick={() => setCategoryFilter('all')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                      categoryFilter === 'all'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Semua ({totalSheetsCount})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={categoryFilter === 'forms'}
                    onClick={() => setCategoryFilter('forms')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                      categoryFilter === 'forms'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Formulir ({visibleFormsBase.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={categoryFilter === 'items'}
                    onClick={() => setCategoryFilter('items')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                      categoryFilter === 'items'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Item ({takeItemLists.length})
                  </button>
                </div>

                {showFormsSection && batchSegments.length > 0 && (
                  <button
                    type="button"
                    onClick={handleToggleAllBatchGroups}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {areAllBatchGroupsCollapsed ? (
                      <>
                        <ChevronDown className="w-3.5 h-3.5" />
                        <span>Perluas Grup</span>
                      </>
                    ) : (
                      <>
                        <ChevronUp className="w-3.5 h-3.5" />
                        <span>Ciutkan Grup</span>
                      </>
                    )}
                  </button>
                )}

                {archivedFormsCount > 0 && (
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none px-1">
                    <input
                      type="checkbox"
                      checked={includeArchived}
                      onChange={(e) => setIncludeArchived(e.target.checked)}
                      className="rounded border-slate-300 text-brand-600 focus:ring-brand-600"
                    />
                    <span>Arsip ({archivedFormsCount})</span>
                  </label>
                )}
              </div>
            </div>

            {!hasVisibleResults ? (
              <div className="fb-finance-surface rounded-3xl border border-slate-200/80 p-10 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-800">
                  Tidak ada Live Sheet yang cocok
                </p>
                <p className="text-xs text-slate-500">
                  Coba ubah kata kunci pencarian atau filter kategori di atas.
                </p>
              </div>
            ) : (
              <div className="space-y-8">
                {/* Formulir Live Sheets (Collapsible Section + Group Sheets) */}
                {showFormsSection && formSegments.length > 0 && (
                  <section className="space-y-3.5">
                    <button
                      type="button"
                      onClick={() => setFormsSectionCollapsed((v) => !v)}
                      aria-expanded={!formsSectionCollapsed}
                      className="w-full flex items-center justify-between gap-3 py-1 text-left group cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <FileText className="w-4 h-4 text-brand-600" />
                        <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900 group-hover:text-brand-700 transition-colors">
                          Live Sheet Formulir
                        </h2>
                        <span className="text-xs font-medium text-slate-500 tabular-nums">
                          ({filteredForms.length})
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 group-hover:text-slate-900 transition-colors">
                        <span>{formsSectionCollapsed ? 'Perluas' : 'Ciutkan'}</span>
                        {formsSectionCollapsed ? (
                          <ChevronDown className="w-4 h-4" />
                        ) : (
                          <ChevronUp className="w-4 h-4" />
                        )}
                      </span>
                    </button>

                    {!formsSectionCollapsed && (
                      <div className="space-y-4">
                        {formSegments.map((segment) => {
                          if (segment.isBatchGroup) {
                            const groupId =
                              segment.forms[0]?.batchGroupId || '';
                            const groupTitle =
                              (groupId && batchGroupTitles[groupId]) ||
                              segment.forms[0]?.title ||
                              'Group Sheet';
                            const progress = getGroupSheetProgress(
                              segment.forms,
                            );
                            const isCollapsed = Boolean(
                              collapsedGroups[segment.key],
                            );
                            const isExpandedRows = Boolean(
                              expandedGroupRows[segment.key],
                            );
                            const visibleGroupForms = isExpandedRows
                              ? segment.forms
                              : segment.forms.slice(0, 3);
                            const hasHiddenRows = segment.forms.length > 3;

                            return (
                              <div
                                key={segment.key}
                                className="fb-finance-surface rounded-3xl border border-slate-200/80 overflow-hidden shadow-xs"
                              >
                                {/* Group Sheet Header */}
                                <div className="bg-blue-50/50 dark:bg-slate-800/60 px-4 sm:px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      toggleGroupCollapse(segment.key)
                                    }
                                    aria-expanded={!isCollapsed}
                                    className="flex items-center gap-2.5 min-w-[200px] flex-1 text-left cursor-pointer group"
                                  >
                                    <div className="w-8 h-8 rounded-xl bg-blue-100/80 text-brand-600 flex items-center justify-center shrink-0">
                                      <Layers className="w-4 h-4" />
                                    </div>
                                    <div className="min-w-0 flex items-center gap-2 flex-wrap">
                                      <span className="text-sm font-bold text-slate-900 group-hover:text-brand-700 transition-colors truncate">
                                        {groupTitle}
                                      </span>
                                      <span className="text-xs font-medium text-brand-700 bg-blue-100/70 px-2.5 py-0.5 rounded-full shrink-0 tabular-nums">
                                        {segment.forms.length} Sheet
                                      </span>
                                    </div>
                                  </button>

                                  <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
                                    <div className="flex items-center gap-2 font-mono text-xs tabular-nums text-slate-600">
                                      <span>{progress.percent}% progres</span>
                                      <div className="w-14 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                        <div
                                          className="h-full bg-brand-600 rounded-full transition-all duration-300"
                                          style={{
                                            width: `${progress.percent}%`,
                                          }}
                                        />
                                      </div>
                                    </div>

                                    {segment.forms[0] && (
                                      <Link
                                        to={`/forms/${segment.forms[0].id}/sheet`}
                                        state={{ fromSheets: true }}
                                        className="inline-flex items-center gap-1.5 min-h-8 px-3 py-1 text-xs font-semibold text-brand-700 bg-white border border-brand-200 hover:bg-brand-50 rounded-full transition-colors whitespace-nowrap"
                                      >
                                        <Table2 className="w-3.5 h-3.5" />
                                        <span>Buka Grup</span>
                                      </Link>
                                    )}

                                    <button
                                      type="button"
                                      onClick={() =>
                                        toggleGroupCollapse(segment.key)
                                      }
                                      aria-label={
                                        isCollapsed
                                          ? `Perluas grup ${groupTitle}`
                                          : `Ciutkan grup ${groupTitle}`
                                      }
                                      className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-white/70 rounded-lg transition-colors cursor-pointer"
                                    >
                                      {isCollapsed ? (
                                        <ChevronDown className="w-4 h-4" />
                                      ) : (
                                        <ChevronUp className="w-4 h-4" />
                                      )}
                                    </button>
                                  </div>
                                </div>

                                {/* Group Sheet Rows */}
                                {!isCollapsed && (
                                  <div>
                                    <div className="divide-y divide-slate-100">
                                      {visibleGroupForms.map((form) =>
                                        renderFormRow(form),
                                      )}
                                    </div>

                                    {hasHiddenRows && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          toggleGroupRowLimit(segment.key)
                                        }
                                        className="w-full py-2.5 text-xs font-semibold text-brand-600 hover:text-brand-700 hover:bg-slate-50/70 flex items-center justify-center gap-1 border-t border-slate-100 transition-colors cursor-pointer"
                                      >
                                        {isExpandedRows ? (
                                          <>
                                            <span>Ciutkan</span>
                                            <ChevronUp className="w-3.5 h-3.5" />
                                          </>
                                        ) : (
                                          <>
                                            <span>
                                              Lihat {segment.forms.length - 3}{' '}
                                              sheet lainnya
                                            </span>
                                            <ChevronDown className="w-3.5 h-3.5" />
                                          </>
                                        )}
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          }

                          // Standalone forms segment
                          return (
                            <div
                              key={segment.key}
                              className="fb-finance-surface rounded-3xl border border-slate-200/80 divide-y divide-slate-100 overflow-hidden shadow-xs"
                            >
                              {segment.forms.map((form) => renderFormRow(form))}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                )}

                {/* Take Item Live Sheets (Collapsible Section) */}
                {showItemsSection && filteredTakeItemLists.length > 0 && (
                  <section className="space-y-3.5">
                    <button
                      type="button"
                      onClick={() => setItemsSectionCollapsed((v) => !v)}
                      aria-expanded={!itemsSectionCollapsed}
                      className="w-full flex items-center justify-between gap-3 py-1 text-left group cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <Layers className="w-4 h-4 text-brand-600" />
                        <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900 group-hover:text-brand-700 transition-colors">
                          Live Sheet Item
                        </h2>
                        <span className="text-xs font-medium text-slate-500 tabular-nums">
                          ({filteredTakeItemLists.length})
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 group-hover:text-slate-900 transition-colors">
                        <span>{itemsSectionCollapsed ? 'Perluas' : 'Ciutkan'}</span>
                        {itemsSectionCollapsed ? (
                          <ChevronDown className="w-4 h-4" />
                        ) : (
                          <ChevronUp className="w-4 h-4" />
                        )}
                      </span>
                    </button>

                    {!itemsSectionCollapsed && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {filteredTakeItemLists.map((list) => (
                          <div
                            key={list.id}
                            className="fb-finance-surface rounded-3xl border border-slate-200/80 hover:border-brand-300 hover:-translate-y-0.5 hover:shadow-md transition-all duration-200 motion-reduce:transition-none flex flex-col justify-between"
                          >
                            <Link
                              to={`/take-items/${list.id}/sheet`}
                              state={{ fromSheets: true }}
                              className="block p-5 sm:p-6 pb-4 space-y-2 flex-1 group"
                            >
                              <h3 className="text-base font-semibold text-slate-900 group-hover:text-brand-700 transition-colors line-clamp-1">
                                {list.title}
                              </h3>
                              {list.description?.trim() && (
                                <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                                  {list.description.trim()}
                                </p>
                              )}
                              <p className="text-xs text-slate-500 font-mono tabular-nums pt-0.5 flex items-center gap-1.5 flex-wrap">
                                <span>
                                  {list.listMode === 'multi_claim'
                                    ? 'Multi-Klaim'
                                    : 'Eksklusif'}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>
                                  Diubah{' '}
                                  {formatIndonesianDate(
                                    list.updatedAt ?? list.createdAt,
                                  )}
                                </span>
                              </p>
                            </Link>

                            <div className="px-5 sm:px-6 py-3.5 border-t border-slate-100 flex items-center justify-between gap-2 text-xs flex-wrap">
                              <Link
                                to={`/take-items/${list.id}/sheet`}
                                state={{ fromSheets: true }}
                                className="inline-flex items-center gap-1.5 min-h-9 px-4 py-1.5 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full shadow-xs transition-all active:scale-[0.98] whitespace-nowrap"
                              >
                                <Table2 className="w-3.5 h-3.5" />
                                <span>Buka Live Sheet</span>
                              </Link>

                              <div className="flex items-center gap-1.5">
                                <Link
                                  to={`/take-items/${list.id}/edit`}
                                  className="inline-flex items-center gap-1.5 min-h-9 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-full transition-colors whitespace-nowrap"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                  <span>Edit</span>
                                </Link>
                                <Link
                                  to={`/take/${list.id}`}
                                  className="inline-flex items-center gap-1.5 min-h-9 px-3 py-1.5 text-xs font-medium text-brand-700 bg-brand-50 border border-brand-100 hover:bg-brand-100 rounded-full transition-colors whitespace-nowrap"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                  <span>Buka</span>
                                </Link>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
