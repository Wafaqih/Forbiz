import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlignLeft,
  BookOpen,
  FileText,
  Image as ImageIcon,
  Layers,
  LayoutList,
  ListChecks,
  Loader2,
  Minus,
  PlusSquare,
  SeparatorHorizontal,
  Share2,
  Type,
  Upload,
  Users,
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
        id: 'choice',
        type: 'choice',
        label: 'Pilihan',
        description: 'Pilihan tunggal atau ganda dengan opsi kustom.',
        icon: ListChecks,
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
        description: 'Lampiran gambar, PDF, dokumen, atau spreadsheet.',
        icon: Upload,
        available: true,
      },
      {
        id: 'social_media',
        type: 'social_media',
        label: 'Media Sosial',
        description: 'Input akun atau tautan profil media sosial (khusus kampanye media sosial).',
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
        label: 'Gambar',
        description: 'Belum tersedia saat ini.',
        icon: ImageIcon,
        available: false,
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
        label: 'Section',
        description: 'Belum tersedia saat ini.',
        icon: LayoutList,
        available: false,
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
        label: 'Page Break',
        description: 'Belum tersedia saat ini.',
        icon: SeparatorHorizontal,
        available: false,
      },
    ],
  },
];

interface ComponentPickerModalProps {
  activeCategory: ComponentCategory | null;
  busy: boolean;
  onClose: () => void;
  onConfirmAdd: (type: QuestionType) => Promise<boolean>;
}

export function ComponentPickerModal({
  activeCategory,
  busy,
  onClose,
  onConfirmAdd,
}: ComponentPickerModalProps) {
  const [addingType, setAddingType] = useState<QuestionType | null>(null);
  const submitGuardRef = useRef(false);
  const savedScrollYRef = useRef<number | null>(null);
  const prevOverflowRef = useRef<string>('');

  const categoryConfig = activeCategory
    ? COMPONENT_CATEGORIES.find((c) => c.id === activeCategory) ?? null
    : null;
  const isOpen = Boolean(categoryConfig);

  useEffect(() => {
    setAddingType(null);
  }, [activeCategory]);

  useEffect(() => {
    if (!isOpen) return;

    savedScrollYRef.current = window.scrollY;
    prevOverflowRef.current = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitGuardRef.current && !busy) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflowRef.current;
      const targetScrollY = savedScrollYRef.current;
      savedScrollYRef.current = null;
      if (targetScrollY !== null) {
        window.requestAnimationFrame(() => {
          window.scrollTo({ top: targetScrollY, behavior: 'instant' as ScrollBehavior });
        });
      }
    };
  }, [isOpen, busy, onClose]);

  const handleCloseSafe = () => {
    if (submitGuardRef.current || addingType !== null || busy) return;
    onClose();
  };

  const handleSelectComponent = async (type: QuestionType) => {
    if (submitGuardRef.current || addingType !== null || busy) return;
    submitGuardRef.current = true;
    setAddingType(type);
    try {
      const ok = await onConfirmAdd(type);
      if (ok) {
        onClose();
      }
    } finally {
      submitGuardRef.current = false;
      setAddingType(null);
    }
  };

  const isDisabled = addingType !== null || busy;

  return (
    <AnimatePresence>
      {categoryConfig && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="component-picker-modal-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={handleCloseSafe}
            aria-hidden="true"
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 16 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 bg-white border border-slate-200 rounded-t-2xl sm:rounded-2xl shadow-xl max-w-xl w-full max-h-[85vh] flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3">
              <div>
                <h2
                  id="component-picker-modal-title"
                  className="text-base font-bold text-slate-900"
                >
                  Tambah Komponen {categoryConfig.label}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Klik komponen untuk menambahkannya ke formulir.
                </p>
              </div>
              <button
                type="button"
                disabled={isDisabled}
                onClick={handleCloseSafe}
                aria-label="Tutup modal komponen"
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Grid Cards */}
            <div className="p-4 sm:p-5 pb-6 sm:pb-5 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {categoryConfig.items.map((item) => {
                  const Icon = item.icon;
                  const isAvailable = item.available && Boolean(item.type);
                  const isAddingThis = isAvailable && addingType === item.type;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={!isAvailable || isDisabled}
                      onClick={() => {
                        if (isAvailable && item.type) {
                          void handleSelectComponent(item.type);
                        }
                      }}
                      className={`group text-left p-3.5 rounded-xl border transition-all flex items-start gap-3 ${
                        !isAvailable
                          ? 'bg-slate-50/70 border-slate-200/80 opacity-60 cursor-not-allowed'
                          : isAddingThis
                            ? 'bg-brand-50/60 border-brand-600 ring-1 ring-brand-600 cursor-wait'
                            : 'bg-white border-slate-200 hover:border-brand-400 hover:bg-brand-50/30 active:scale-[0.99] cursor-pointer disabled:opacity-60'
                      }`}
                    >
                      <span
                        className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                          !isAvailable
                            ? 'bg-slate-100 text-slate-400'
                            : isAddingThis
                              ? 'bg-brand-600 text-white'
                              : 'bg-slate-100 text-slate-600 group-hover:bg-brand-50 group-hover:text-brand-600'
                        }`}
                      >
                        {isAddingThis ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Icon className="w-4 h-4" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-sm font-semibold leading-tight ${
                            isAvailable ? 'text-slate-900' : 'text-slate-500'
                          }`}
                        >
                          {item.label}
                        </p>
                        <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                          {item.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
