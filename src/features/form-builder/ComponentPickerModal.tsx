import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlignLeft,
  BookOpen,
  Calendar,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  Columns3,
  Copy,
  FileText,
  Hash,
  Image as ImageIcon,
  Layers,
  LayoutList,
  Link2,
  ListChecks,
  Loader2,
  Lock,
  MessageCircle,
  Minus,
  Paperclip,
  PlusSquare,
  SeparatorHorizontal,
  Share2,
  Type,
  Upload,
  Users,
  Video,
  X,
} from 'lucide-react';
import type { QuestionType } from '@/src/types/form';

export type ComponentCategory = 'input' | 'content' | 'layout';

export interface ComponentOptionItem {
  id: string;
  type?: QuestionType;
  label: string;
  description: string;
  icon: typeof Type;
  available: boolean;
}

export interface ComponentCategoryConfig {
  id: ComponentCategory;
  label: string;
  icon: typeof Type;
  items: ComponentOptionItem[];
}

export const COMPONENT_CATEGORIES: ComponentCategoryConfig[] = [
  {
    id: 'input',
    label: 'Input',
    icon: PlusSquare,
    items: [
      {
        id: 'short_text',
        type: 'short_text',
        label: 'Teks Singkat',
        description: 'Jawaban singkat satu baris seperti nama, email, atau judul.',
        icon: Type,
        available: true,
      },
      {
        id: 'long_text',
        type: 'long_text',
        label: 'Teks Panjang',
        description: 'Jawaban paragraf panjang untuk catatan atau deskripsi.',
        icon: AlignLeft,
        available: true,
      },
      {
        id: 'number',
        type: 'number',
        label: 'Angka & Nominal',
        description: 'Input angka biasa atau nominal uang Rupiah.',
        icon: Hash,
        available: true,
      },
      {
        id: 'date',
        type: 'date',
        label: 'Tanggal',
        description: 'Pilih tanggal dengan opsi tambahan jam.',
        icon: Calendar,
        available: true,
      },
      {
        id: 'choice',
        type: 'choice',
        label: 'Pilihan',
        description: 'Pilihan tunggal atau ganda dengan opsi kustom.',
        icon: ListChecks,
        available: true,
      },
      {
        id: 'dropdown',
        type: 'dropdown',
        label: 'Dropdown',
        description: 'Menu pilihan ringkas untuk daftar opsi panjang.',
        icon: ChevronDown,
        available: true,
      },
      {
        id: 'checkbox',
        type: 'checkbox',
        label: 'Checkbox',
        description: 'Kotak centang untuk memilih satu atau beberapa opsi.',
        icon: CheckSquare,
        available: true,
      },
      {
        id: 'choice_team',
        type: 'choice_team',
        label: 'Pilih Tim',
        description: 'Pilih anggota atau tim partner yang terhubung.',
        icon: Users,
        available: true,
      },
      {
        id: 'upload_file',
        type: 'upload_file',
        label: 'Unggah File',
        description: 'Lampiran satu atau beberapa file: gambar, PDF, dokumen, atau spreadsheet.',
        icon: Upload,
        available: true,
      },
      {
        id: 'metrics_row',
        type: 'metrics_row',
        label: 'Baris Metrik',
        description: 'Satu baris tetap berisi beberapa kolom angka, nominal, atau teks.',
        icon: Columns3,
        available: true,
      },
      {
        id: 'consent',
        type: 'consent',
        label: 'Konfirmasi',
        description: 'Pernyataan persetujuan dengan kotak centang wajib.',
        icon: CheckCircle2,
        available: true,
      },
      {
        id: 'whatsapp',
        type: 'whatsapp',
        label: 'WhatsApp',
        description: 'Nomor WhatsApp terformat otomatis dengan tautan chat.',
        icon: MessageCircle,
        available: true,
      },
      {
        id: 'social_media',
        type: 'social_media',
        label: 'Media Sosial',
        description:
          'Input akun atau tautan profil media sosial (khusus kampanye media sosial).',
        icon: Share2,
        available: true,
      },
    ],
  },
  {
    id: 'content',
    label: 'Content',
    icon: FileText,
    items: [
      {
        id: 'read_only_text',
        type: 'read_only_text',
        label: 'Teks Informasi',
        description: 'Teks informasi terformat tanpa kolom input jawaban.',
        icon: FileText,
        available: true,
      },
      {
        id: 'content_block',
        type: 'content_block',
        label: 'Content Block',
        description: 'Blok panduan dengan varian warna, gambar, dan langkah.',
        icon: BookOpen,
        available: true,
      },
      {
        id: 'image',
        type: 'image',
        label: 'Gambar',
        description: 'Tampilkan gambar referensi dengan caption dan fitur perbesar.',
        icon: ImageIcon,
        available: true,
      },
      {
        id: 'copy_snippet',
        type: 'copy_snippet',
        label: 'Teks Salin Cepat',
        description: 'Blok teks, caption, atau format dengan tombol salin satu klik.',
        icon: Copy,
        available: true,
      },
      {
        id: 'file_attachment',
        type: 'file_attachment',
        label: 'File Unduhan',
        description: 'Sediakan satu atau beberapa file brief maupun template untuk diunduh responden.',
        icon: Paperclip,
        available: true,
      },
      {
        id: 'video_embed',
        type: 'video_embed',
        label: 'Video / Media',
        description: 'Sematkan video panduan dari YouTube, Drive, TikTok, atau Vimeo.',
        icon: Video,
        available: true,
      },
      {
        id: 'link_card',
        type: 'link_card',
        label: 'Kartu Tautan',
        description: 'Kartu tautan eksternal rapi untuk grup WhatsApp, Drive, atau SOP.',
        icon: Link2,
        available: true,
      },
    ],
  },
  {
    id: 'layout',
    label: 'Layout',
    icon: Layers,
    items: [
      {
        id: 'section',
        type: 'section',
        label: 'Section',
        description: 'Header bagian formulir dengan opsi mode accordion (buka-tutup).',
        icon: LayoutList,
        available: true,
      },
      {
        id: 'separator',
        type: 'separator',
        label: 'Separator',
        description: 'Garis pemisah horizontal antar bagian formulir.',
        icon: Minus,
        available: true,
      },
      {
        id: 'page_break',
        type: 'page_break',
        label: 'Halaman Baru',
        description: 'Pisahkan tampilan halaman atau buat halaman submit terpisah.',
        icon: SeparatorHorizontal,
        available: true,
      },
    ],
  },
];

export interface InsertTargetInfo {
  position: number;
  label?: string;
}

interface ComponentCategoryDockProps {
  activeCategory: ComponentCategory | null;
  disabled?: boolean;
  busy: boolean;
  lockedTypes?: Set<string>;
  insertTarget?: InsertTargetInfo | null;
  onClearInsertTarget?: () => void;
  sectionAriaLabel: string;
  toolbarAriaLabel: string;
  onChangeCategory: (category: ComponentCategory | null) => void;
  onConfirmAdd: (type: QuestionType) => Promise<boolean>;
}

const CATEGORY_POSITION_CLASSES: Record<
  ComponentCategory,
  {
    wrapper: string;
    stack: string;
    origin: string;
  }
> = {
  input: {
    wrapper: 'left-0 flex justify-start',
    stack: 'items-start',
    origin: 'origin-bottom-left',
  },
  content: {
    wrapper: 'inset-x-0 flex justify-center',
    stack: 'items-center',
    origin: 'origin-bottom',
  },
  layout: {
    wrapper: 'right-0 flex justify-end',
    stack: 'items-end',
    origin: 'origin-bottom-right',
  },
};

interface CategoryOptionsMenuProps {
  categoryConfig: ComponentCategoryConfig;
  addingType: QuestionType | null;
  isActionLocked: boolean;
  lockedTypes?: Set<string>;
  prefersReducedMotion: boolean;
  onSelectComponent: (type: QuestionType) => void;
}

function CategoryOptionsMenu({
  categoryConfig,
  addingType,
  isActionLocked,
  lockedTypes,
  prefersReducedMotion,
  onSelectComponent,
}: CategoryOptionsMenuProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [scrollEdges, setScrollEdges] = useState<{
    canScrollUp: boolean;
    canScrollDown: boolean;
  }>({ canScrollUp: false, canScrollDown: false });

  const updateScrollEdges = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const { scrollTop, scrollHeight, clientHeight } = el;
    const canScrollUp = scrollTop > 4;
    const canScrollDown = scrollTop + clientHeight < scrollHeight - 4;
    setScrollEdges((prev) =>
      prev.canScrollUp === canScrollUp && prev.canScrollDown === canScrollDown
        ? prev
        : { canScrollUp, canScrollDown },
    );
  }, []);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTop = 0;

    const rafId = window.requestAnimationFrame(() => {
      updateScrollEdges();
    });

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        updateScrollEdges();
      });
      resizeObserver.observe(el);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
    };
  }, [updateScrollEdges]);

  const scrollMaskClass =
    scrollEdges.canScrollUp && scrollEdges.canScrollDown
      ? 'fb-picker-mask-both'
      : scrollEdges.canScrollDown
        ? 'fb-picker-mask-bottom'
        : scrollEdges.canScrollUp
          ? 'fb-picker-mask-top'
          : '';

  const alignStyles = CATEGORY_POSITION_CLASSES[categoryConfig.id];

  return (
    <motion.div
      initial={prefersReducedMotion ? false : { opacity: 0, y: 10, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={
        prefersReducedMotion ? undefined : { opacity: 0, y: 8, scale: 0.96 }
      }
      transition={
        prefersReducedMotion
          ? { duration: 0 }
          : { duration: 0.17, ease: [0.16, 1, 0.3, 1] }
      }
      className={`absolute bottom-full mb-2.5 z-10 pointer-events-none ${alignStyles.wrapper} ${alignStyles.origin}`}
    >
      <div
        ref={scrollContainerRef}
        role="menu"
        aria-label={`Pilihan komponen ${categoryConfig.label}`}
        onScroll={updateScrollEdges}
        className={`pointer-events-auto max-h-[min(38vh,232px)] max-w-[calc(100vw-2rem)] overflow-y-auto overscroll-contain fb-no-scrollbar px-1.5 pt-1 pb-2.5 flex flex-col gap-2 ${alignStyles.stack} ${scrollMaskClass}`}
      >
        {categoryConfig.items.map((item, index) => {
          const Icon = item.icon;
          const isAvailable = item.available && Boolean(item.type);
          const isAddingThis = isAvailable && addingType === item.type;
          const isPremiumLocked = Boolean(
            isAvailable && item.type && lockedTypes?.has(item.type),
          );

          return (
            <motion.button
              key={item.id}
              type="button"
              role="menuitem"
              disabled={!isAvailable || isActionLocked}
              title={
                !isAvailable
                  ? item.description
                  : isPremiumLocked
                    ? 'Fitur premium · bisa dicoba & dipratinjau, perlu Paket atau Ketengan untuk terbit'
                    : undefined
              }
              initial={
                prefersReducedMotion ? false : { opacity: 0, y: 8, scale: 0.96 }
              }
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={
                prefersReducedMotion
                  ? { duration: 0 }
                  : {
                      duration: 0.16,
                      delay: Math.min(index * 0.025, 0.12),
                      ease: [0.16, 1, 0.3, 1],
                    }
              }
              onClick={() => {
                if (isAvailable && item.type) {
                  onSelectComponent(item.type);
                }
              }}
              className={`group inline-flex items-center gap-2.5 min-h-[42px] px-4 py-2 rounded-full border text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-all shadow-md shadow-slate-900/8 dark:shadow-slate-950/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                !isAvailable
                  ? 'bg-slate-50/95 dark:bg-slate-800/85 border-slate-200/80 dark:border-slate-700/70 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                  : isAddingThis
                    ? 'bg-brand-600 border-brand-600 text-white cursor-wait'
                    : 'bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-slate-200/90 dark:border-slate-700/90 text-slate-800 dark:text-slate-100 hover:border-brand-400 hover:bg-brand-50/95 dark:hover:bg-slate-800 hover:text-brand-700 dark:hover:text-brand-300 active:scale-[0.97] cursor-pointer disabled:opacity-60'
              }`}
            >
              {isAddingThis ? (
                <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
              ) : (
                <Icon
                  className={`w-4 h-4 shrink-0 transition-colors ${
                    !isAvailable
                      ? 'text-slate-400 dark:text-slate-500'
                      : 'text-slate-600 dark:text-slate-300 group-hover:text-brand-600 dark:group-hover:text-brand-400'
                  }`}
                />
              )}
              <span>{item.label}</span>
              {isPremiumLocked && (
                <Lock
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isAddingThis
                      ? 'text-white/90'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                  aria-label="Fitur premium"
                />
              )}
              {!isAvailable && (
                <span className="text-[11px] font-normal text-slate-400 dark:text-slate-500">
                  · Segera
                </span>
              )}
            </motion.button>
          );
        })}
      </div>
    </motion.div>
  );
}

export function ComponentCategoryDock({
  activeCategory,
  disabled = false,
  busy,
  lockedTypes,
  insertTarget = null,
  onClearInsertTarget,
  sectionAriaLabel,
  toolbarAriaLabel,
  onChangeCategory,
  onConfirmAdd,
}: ComponentCategoryDockProps) {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [addingType, setAddingType] = useState<QuestionType | null>(null);

  const submitGuardRef = useRef(false);
  const tabButtonRefs = useRef<Partial<Record<ComponentCategory, HTMLButtonElement | null>>>(
    {},
  );

  const categoryConfig =
    !disabled && activeCategory
      ? COMPONENT_CATEGORIES.find((c) => c.id === activeCategory) ?? null
      : null;
  const isOpen = Boolean(categoryConfig);
  const isActionLocked = addingType !== null || busy || disabled;

  useEffect(() => {
    setAddingType(null);
  }, [activeCategory]);

  const handleCloseSafe = useCallback(() => {
    if (submitGuardRef.current || addingType !== null || busy) return;
    const prevCategory = activeCategory;
    onChangeCategory(null);
    if (prevCategory) {
      window.requestAnimationFrame(() => {
        tabButtonRefs.current[prevCategory]?.focus();
      });
    }
  }, [activeCategory, addingType, busy, onChangeCategory]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitGuardRef.current && !busy) {
        e.preventDefault();
        handleCloseSafe();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [busy, handleCloseSafe, isOpen]);

  const handleToggleCategory = (categoryId: ComponentCategory) => {
    if (isActionLocked) return;
    onChangeCategory(activeCategory === categoryId ? null : categoryId);
  };

  const handleSelectComponent = async (type: QuestionType) => {
    if (submitGuardRef.current || isActionLocked) return;
    submitGuardRef.current = true;
    setAddingType(type);
    try {
      const ok = await onConfirmAdd(type);
      if (ok) {
        onChangeCategory(null);
      }
    } finally {
      submitGuardRef.current = false;
      setAddingType(null);
    }
  };

  return (
    <>
      {/* Subtle click-away backdrop */}
      <AnimatePresence>
        {categoryConfig && (
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.16 }}
            onClick={handleCloseSafe}
            aria-hidden="true"
            className="fixed inset-0 z-30 bg-slate-900/12 dark:bg-slate-950/35 backdrop-blur-[1.5px]"
          />
        )}
      </AnimatePresence>

      {/* Sticky Bottom Component Category Toolbar + Anchored Floating Picker */}
      <section
        aria-label={sectionAriaLabel}
        className="sticky bottom-4 z-40 max-w-3xl mx-auto flex justify-center pointer-events-none"
      >
        <div className="relative inline-flex flex-col items-center pointer-events-auto max-w-full">
          {/* Anchored Floating Options Container */}
          <AnimatePresence mode="wait">
            {categoryConfig && (
              <CategoryOptionsMenu
                key={categoryConfig.id}
                categoryConfig={categoryConfig}
                addingType={addingType}
                isActionLocked={isActionLocked}
                lockedTypes={lockedTypes}
                prefersReducedMotion={prefersReducedMotion}
                onSelectComponent={(type) => void handleSelectComponent(type)}
              />
            )}
          </AnimatePresence>

          {/* Active Insertion Position Indicator */}
          {insertTarget && !disabled && (
            <div className="mb-1.5 flex justify-center max-w-full">
              <div className="inline-flex items-center gap-1.5 max-w-[min(calc(100vw-2rem),22rem)] px-3 py-1 rounded-full bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-brand-200 dark:border-brand-700/60 shadow-sm text-[11px] font-medium text-slate-600 dark:text-slate-300">
                <span
                  aria-hidden="true"
                  className="w-1.5 h-1.5 rounded-full bg-brand-600 dark:bg-brand-400 shrink-0"
                />
                <span className="truncate">
                  Disisipkan di bawah{' '}
                  <strong className="font-semibold text-brand-700 dark:text-brand-300">
                    #{insertTarget.position}
                    {insertTarget.label ? ` · ${insertTarget.label}` : ''}
                  </strong>
                </span>
                {onClearInsertTarget && (
                  <button
                    type="button"
                    disabled={isActionLocked}
                    onClick={onClearInsertTarget}
                    title="Reset ke paling bawah"
                    aria-label="Reset posisi tambah ke paling bawah"
                    className="ml-0.5 p-0.5 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Bottom Category Toolbar */}
          <div
            role="toolbar"
            aria-label={toolbarAriaLabel}
            className="max-w-full overflow-x-auto bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200/90 dark:border-slate-700/90 shadow-lg shadow-slate-900/10 rounded-2xl p-1.5 flex items-center gap-1"
          >
            {COMPONENT_CATEGORIES.map((category) => {
              const Icon = category.icon;
              const isActive = activeCategory === category.id && !disabled;
              return (
                <button
                  key={category.id}
                  ref={(node) => {
                    tabButtonRefs.current[category.id] = node;
                  }}
                  type="button"
                  disabled={isActionLocked}
                  aria-expanded={isActive}
                  aria-haspopup="menu"
                  onClick={() => handleToggleCategory(category.id)}
                  className={`inline-flex items-center gap-2 min-h-[40px] px-3.5 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-medium rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                    isActive
                      ? 'bg-brand-600 text-white shadow-xs'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{category.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>
    </>
  );
}
