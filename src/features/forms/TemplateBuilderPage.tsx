import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Image as ImageIcon,
  Loader2,
  Save,
  X,
} from 'lucide-react';
import { useAuth } from '@/src/features/auth/AuthContext';
import { AuthFormCard } from '@/src/features/auth/AuthPage';
import {
  COMPONENT_CATEGORIES,
  ComponentPickerModal,
  type ComponentCategory,
} from '@/src/features/form-builder/ComponentPickerModal';
import { QuestionEditorCard } from '@/src/features/form-builder/QuestionEditorCard';
import {
  createCustomFormTemplate,
  FORM_DESC_MAX_LENGTH,
  FORM_TITLE_MAX_LENGTH,
  getFormTemplate,
  updateFormTemplate,
} from '@/src/services/formBuilderService';
import { subscribeMyTeamConnections } from '@/src/services/teamService';
import type {
  ContentBlockVariant,
  FormQuestion,
  FormTemplateQuestionSnapshot,
  FormTemplateSettingsSnapshot,
  QuestionType,
  TextDisplaySize,
  TextDisplayStyle,
  UploadSettings,
} from '@/src/types/form';
import type { SocialPlatform } from '@/src/types/socialMedia';
import type { TeamConnection } from '@/src/types/user';
import { compressImageFileToDataUrl } from '@/src/utils/imageCompression';

function createLocalQuestionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tpl_q_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function buildDefaultTemplateQuestion(
  type: QuestionType,
  order: number,
  maxUploadSizeMB = 5,
): FormQuestion {
  const id = createLocalQuestionId();
  const base: FormQuestion = {
    id,
    type,
    title: '',
    description: '',
    required: false,
    order,
  };

  switch (type) {
    case 'short_text':
      return { ...base, title: 'Pertanyaan Teks Singkat' };
    case 'long_text':
      return { ...base, title: 'Pertanyaan Teks Panjang' };
    case 'choice':
      return {
        ...base,
        title: 'Pertanyaan Pilihan',
        choiceSettings: {
          allowMultiple: false,
          options: ['Pilihan 1', 'Pilihan 2'],
          allowOther: true,
        },
      };
    case 'upload_file':
      return {
        ...base,
        title: 'Unggah File',
        uploadSettings: {
          acceptedTypes: ['any'] as UploadSettings['acceptedTypes'],
          maxSizeMB: Math.min(25, Math.max(1, Math.round(maxUploadSizeMB) || 5)),
        },
      };
    case 'choice_team':
      return {
        ...base,
        title: 'Pilih Tim',
        teamChoiceSettings: { teams: [], allowOther: true },
      };
    case 'social_media':
      return {
        ...base,
        title: 'Media Sosial',
        socialMediaSettings: {
          platforms: [] as SocialPlatform[],
          allowManual: false,
        },
      };
    case 'read_only_text':
      return {
        ...base,
        title: '',
        readOnlyTextSettings: {
          text: '',
          html: '',
          fontSize: 'base' as TextDisplaySize,
          isBold: false,
          isItalic: false,
          displayStyle: 'paragraph' as TextDisplayStyle,
        },
      };
    case 'content_block':
      return {
        ...base,
        title: 'Content Block',
        contentBlockSettings: {
          title: 'Informasi Penting',
          html: '',
          text: 'Berikan panduan atau informasi kepada pengisi formulir di sini.',
          variant: 'info' as ContentBlockVariant,
          stepsEnabled: false,
          steps: [],
        },
      };
    case 'separator':
      return { ...base, title: 'Separator' };
  }
}

function isNonInputType(type: QuestionType): boolean {
  return (
    type === 'read_only_text' ||
    type === 'content_block' ||
    type === 'separator'
  );
}

function toTemplateSnapshots(
  items: FormQuestion[],
): FormTemplateQuestionSnapshot[] {
  return items.map((q, idx) => ({
    type: q.type,
    title: isNonInputType(q.type)
      ? (q.title || '').trim()
      : (q.title || '').trim() || 'Pertanyaan Tanpa Judul',
    description: q.description || '',
    required: isNonInputType(q.type) ? false : Boolean(q.required),
    order: idx,
    ...(q.choiceSettings ? { choiceSettings: q.choiceSettings } : {}),
    ...(q.uploadSettings ? { uploadSettings: q.uploadSettings } : {}),
    ...(q.teamChoiceSettings ? { teamChoiceSettings: q.teamChoiceSettings } : {}),
    ...(q.socialMediaSettings ? { socialMediaSettings: q.socialMediaSettings } : {}),
    ...(q.readOnlyTextSettings ? { readOnlyTextSettings: q.readOnlyTextSettings } : {}),
    ...(q.contentBlockSettings ? { contentBlockSettings: q.contentBlockSettings } : {}),
  }));
}

function fromTemplateSnapshots(
  items: FormTemplateQuestionSnapshot[],
): FormQuestion[] {
  return items.map((q, idx) => ({
    id: createLocalQuestionId(),
    type: q.type,
    title: q.title ?? '',
    description: q.description ?? '',
    required: Boolean(q.required),
    order: idx,
    ...(q.choiceSettings ? { choiceSettings: q.choiceSettings } : {}),
    ...(q.uploadSettings ? { uploadSettings: q.uploadSettings } : {}),
    ...(q.teamChoiceSettings ? { teamChoiceSettings: q.teamChoiceSettings } : {}),
    ...(q.socialMediaSettings ? { socialMediaSettings: q.socialMediaSettings } : {}),
    ...(q.readOnlyTextSettings ? { readOnlyTextSettings: q.readOnlyTextSettings } : {}),
    ...(q.contentBlockSettings ? { contentBlockSettings: q.contentBlockSettings } : {}),
  }));
}

export function TemplateBuilderPage() {
  const { templateId } = useParams<{ templateId?: string }>();
  const navigate = useNavigate();
  const { profile, entitlement } = useAuth();
  const isEditMode = Boolean(templateId);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');
  const [showBannerBox, setShowBannerBox] = useState(false);
  const [baseSettings, setBaseSettings] = useState<FormTemplateSettingsSnapshot>(
    {},
  );
  const [questions, setQuestions] = useState<FormQuestion[]>([]);
  const [partnerTeams, setPartnerTeams] = useState<TeamConnection[]>([]);

  const [loading, setLoading] = useState(isEditMode);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [activeComponentModal, setActiveComponentModal] =
    useState<ComponentCategory | null>(null);

  const bannerFileInputRef = useRef<HTMLInputElement | null>(null);
  const descriptionTextAreaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!profile?.uid) {
      setPartnerTeams([]);
      return;
    }
    const unsub = subscribeMyTeamConnections(profile.uid, setPartnerTeams);
    return () => unsub();
  }, [profile?.uid]);

  useEffect(() => {
    if (!isEditMode || !templateId || !profile?.uid) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    getFormTemplate(templateId)
      .then((tpl) => {
        if (cancelled) return;
        setName(tpl.name || '');
        setDescription(tpl.description || '');
        const initialBanner = tpl.settings?.bannerUrl || '';
        setBannerUrl(initialBanner);
        setShowBannerBox(Boolean(initialBanner));
        setBaseSettings(tpl.settings ?? {});
        setQuestions(fromTemplateSnapshots(tpl.questions ?? []));
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Gagal memuat data template formulir.',
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isEditMode, profile?.uid, templateId]);

  const handleAddQuestion = useCallback(
    async (type: QuestionType): Promise<boolean> => {
      const defaultUploadSize = Math.min(5, entitlement.limits.maxUploadSizeMB);
      setQuestions((prev) => [
        ...prev,
        buildDefaultTemplateQuestion(type, prev.length, defaultUploadSize),
      ]);
      return true;
    },
    [entitlement.limits.maxUploadSizeMB],
  );

  const handleQuestionChange = (updated: FormQuestion) => {
    setQuestions((prev) =>
      prev.map((q) => (q.id === updated.id ? updated : q)),
    );
  };

  const handleDuplicateQuestion = (question: FormQuestion, index: number) => {
    const clonedSettings = structuredClone(question);
    const nonInput = isNonInputType(question.type);
    const clonedTitle = nonInput
      ? question.title
        ? `${question.title} (Salinan)`
        : ''
      : `${question.title || 'Pertanyaan'} (Salinan)`;

    const duplicated: FormQuestion = {
      ...clonedSettings,
      id: createLocalQuestionId(),
      title: clonedTitle.slice(0, 200),
    };

    setQuestions((prev) => {
      const next = [...prev];
      next.splice(index + 1, 0, duplicated);
      return next.map((item, idx) => ({ ...item, order: idx }));
    });
  };

  const handleDeleteQuestion = (questionId: string) => {
    setQuestions((prev) =>
      prev
        .filter((q) => q.id !== questionId)
        .map((item, idx) => ({ ...item, order: idx })),
    );
  };

  const handleMoveQuestion = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    setQuestions((prev) => {
      if (targetIndex < 0 || targetIndex >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(targetIndex, 0, moved);
      return next.map((item, idx) => ({ ...item, order: idx }));
    });
  };

  const handleSaveTemplate = async () => {
    if (!profile || saving || actionBusy) return;

    const trimmedName = name.trim();
    if (!trimmedName) {
      setActionError('Nama template wajib diisi.');
      return;
    }

    setSaving(true);
    setActionError(null);
    try {
      const nextSettings: FormTemplateSettingsSnapshot = {
        ...baseSettings,
        bannerUrl: bannerUrl.trim(),
      };
      const snapshots = toTemplateSnapshots(questions);

      if (isEditMode && templateId) {
        await updateFormTemplate(templateId, profile.uid, {
          name: trimmedName,
          description,
          questions: snapshots,
          settings: nextSettings,
        });
      } else {
        await createCustomFormTemplate(profile.uid, profile.name, {
          name: trimmedName,
          description,
          questions: snapshots,
          settings: nextSettings,
        });
      }

      navigate('/forms?tab=template');
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Gagal menyimpan template formulir.',
      );
    } finally {
      setSaving(false);
    }
  };

  if (!profile) {
    return (
      <div className="max-w-md mx-auto py-8">
        <AuthFormCard reason="Masuk ke akun Forbuz Anda untuk membuat atau mengedit template formulir." />
      </div>
    );
  }

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto py-12 flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-6 h-6 text-brand-600 animate-spin" />
        <p className="text-sm text-slate-600">Memuat template...</p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="max-w-xl mx-auto py-10 space-y-4">
        <div className="p-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl">
          {loadError}
        </div>
        <Link
          to="/forms?tab=template"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali ke Template
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-3xl mx-auto">
      {/* Top Action Bar */}
      <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-200">
        <Link
          to="/forms?tab=template"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali
        </Link>

        <button
          type="button"
          disabled={saving || actionBusy}
          onClick={() => void handleSaveTemplate()}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-xl transition-colors cursor-pointer whitespace-nowrap shadow-xs"
        >
          {saving ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Save className="w-4 h-4" />
          )}
          Simpan Template
        </button>
      </div>

      {actionError && (
        <div
          role="alert"
          className="p-3.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl"
        >
          {actionError}
        </div>
      )}

      {/* Template Title, Description & Banner */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <span className="text-sm font-semibold text-slate-900">
            {isEditMode ? 'Edit Template' : 'Buat Template Baru'}
          </span>

          <button
            type="button"
            onClick={() => setShowBannerBox((prev) => !prev)}
            aria-label="Aktifkan atau Sembunyikan Banner Template"
            title={showBannerBox ? 'Sembunyikan Banner' : 'Tambahkan Banner'}
            className={`inline-flex items-center justify-center p-2 rounded-lg border transition-colors cursor-pointer ${
              showBannerBox || bannerUrl
                ? 'bg-brand-50 text-brand-700 border-brand-200 hover:bg-brand-100'
                : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100 hover:text-slate-700'
            }`}
          >
            <ImageIcon className="w-4 h-4" />
          </button>
        </div>

        {(showBannerBox || bannerUrl) && (
          <div>
            <input
              ref={bannerFileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/jpg,image/webp,image/gif"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                  setActionBusy(true);
                  const compressed = await compressImageFileToDataUrl(file);
                  setBannerUrl(compressed);
                } catch (err) {
                  setActionError(
                    err instanceof Error
                      ? err.message
                      : 'Gagal mengunggah banner.',
                  );
                } finally {
                  setActionBusy(false);
                  if (bannerFileInputRef.current) {
                    bannerFileInputRef.current.value = '';
                  }
                }
              }}
              className="hidden"
            />
            {bannerUrl ? (
              <div className="relative group rounded-xl overflow-hidden border border-slate-200 bg-slate-100 h-40 sm:h-48">
                <img
                  src={bannerUrl}
                  alt="Template Banner"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => bannerFileInputRef.current?.click()}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-white/25 hover:bg-white/40 backdrop-blur-md rounded-lg transition-colors cursor-pointer"
                  >
                    Ubah Banner
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBannerUrl('');
                      setShowBannerBox(false);
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-red-600/80 hover:bg-red-600 rounded-lg transition-colors cursor-pointer"
                  >
                    Hapus
                  </button>
                </div>
              </div>
            ) : (
              <div className="relative border-2 border-dashed border-slate-300 hover:border-brand-500 rounded-xl bg-slate-50 hover:bg-brand-50/30 transition-colors p-6 text-center">
                <button
                  type="button"
                  onClick={() => setShowBannerBox(false)}
                  aria-label="Tutup Banner"
                  className="absolute top-2 right-2 p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => bannerFileInputRef.current?.click()}
                  className="flex flex-col items-center justify-center gap-1.5 mx-auto cursor-pointer text-slate-600 w-full"
                >
                  <ImageIcon className="w-7 h-7 text-slate-400" />
                  <span className="text-sm font-semibold text-slate-800">
                    Tambahkan Banner Template
                  </span>
                  <span className="text-xs text-brand-600 font-medium">
                    Klik untuk unggah gambar
                  </span>
                </button>
              </div>
            )}
          </div>
        )}

        <div>
          <label
            htmlFor="template-builder-name"
            className="block text-xs font-medium text-slate-500 mb-1"
          >
            Nama Template
          </label>
          <input
            id="template-builder-name"
            type="text"
            maxLength={FORM_TITLE_MAX_LENGTH}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Masukkan nama template"
            className="w-full text-xl font-bold text-slate-900 bg-transparent border-b border-slate-200 pb-2 focus:outline-none focus:border-brand-600"
          />
        </div>

        <div>
          <label
            htmlFor="template-builder-description"
            className="block text-xs font-medium text-slate-500 mb-1"
          >
            Deskripsi (Opsional)
          </label>
          <textarea
            ref={descriptionTextAreaRef}
            id="template-builder-description"
            rows={2}
            maxLength={FORM_DESC_MAX_LENGTH}
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              const target = e.target;
              target.style.height = 'auto';
              target.style.height = `${Math.min(target.scrollHeight, 120)}px`;
            }}
            placeholder="Tambahkan keterangan formulir untuk template ini"
            className="w-full text-sm text-slate-700 bg-transparent border-b border-slate-200 pb-2 resize-none focus:outline-none focus:border-brand-600 overflow-y-auto"
          />
        </div>
      </section>

      {/* Questions List */}
      <section className="space-y-4">
        {questions.length === 0 ? (
          <div className="bg-white border border-dashed border-slate-300 rounded-xl p-8 text-center">
            <p className="text-sm font-medium text-slate-900">
              Belum ada komponen pertanyaan
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Pilih kategori komponen di toolbar bawah untuk menyusun template.
            </p>
          </div>
        ) : (
          questions.map((question, index) => (
            <QuestionEditorCard
              key={question.id}
              question={question}
              disabled={saving}
              ownerTeam={{ uid: profile.uid, name: profile.name }}
              partnerTeams={partnerTeams}
              maxUploadSizeMB={entitlement.limits.maxUploadSizeMB}
              hasVaultPassword={false}
              canMoveUp={index > 0}
              canMoveDown={index < questions.length - 1}
              onChange={handleQuestionChange}
              onDuplicate={() => handleDuplicateQuestion(question, index)}
              onDelete={() => handleDeleteQuestion(question.id)}
              onMoveUp={() => handleMoveQuestion(index, 'up')}
              onMoveDown={() => handleMoveQuestion(index, 'down')}
            />
          ))
        )}
      </section>

      {/* Sticky Bottom Component Category Toolbar */}
      <section
        aria-label="Tambah komponen template"
        className="sticky bottom-4 z-30 flex justify-center pointer-events-none"
      >
        <div
          role="toolbar"
          aria-label="Kategori komponen template"
          className="pointer-events-auto max-w-full overflow-x-auto bg-white/95 backdrop-blur-md border border-slate-200/90 shadow-lg shadow-slate-900/10 rounded-2xl p-1.5 flex items-center gap-1"
        >
          {COMPONENT_CATEGORIES.map((category) => {
            const Icon = category.icon;
            const isActive = activeComponentModal === category.id;
            return (
              <button
                key={category.id}
                type="button"
                disabled={saving || actionBusy}
                onClick={() => setActiveComponentModal(category.id)}
                className={`inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-medium rounded-xl transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 ${
                  isActive
                    ? 'bg-brand-600 text-white shadow-xs'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{category.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      <ComponentPickerModal
        activeCategory={activeComponentModal}
        busy={saving || actionBusy}
        onClose={() => setActiveComponentModal(null)}
        onConfirmAdd={handleAddQuestion}
      />
    </div>
  );
}
