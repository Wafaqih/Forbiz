import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FileUp,
  Layers,
  Loader2,
  Lock,
  Plus,
  X,
} from 'lucide-react';
import { LinkifiedText } from '@/src/components/LinkifiedText';
import { useAuth } from '@/src/features/auth/AuthContext';
import { subscribeForm } from '@/src/services/formBuilderService';
import {
  getAcceptAttribute,
  getFormForSubmission,
  getFormQuestionsForSubmission,
  isFormQuotaFull,
  submitFormResponse,
  validateFileAgainstSettings,
} from '@/src/services/submissionService';
import {
  isTakeItemAvailableAt,
  isTakeItemTakenByUser,
  subscribeTakeItemList,
  subscribeTakeItems,
} from '@/src/services/takeItemService';
import type {
  FormQuestion,
  FormSummary,
  QuestionAnswerValue,
  TakeItem,
  TakeItemList,
  UploadFileCategory,
} from '@/src/types/form';
import {
  SOCIAL_URL_MAX_LENGTH,
  SOCIAL_USERNAME_MAX_LENGTH,
  addSocialAccount,
  subscribeSocialAccounts,
} from '@/src/services/socialMediaService';
import {
  buildSocialAccountUrl,
  formatFollowersCount,
  normalizeSocialUsername,
  type SocialAccount,
  type SocialMediaAnswer,
  type SocialPlatform,
} from '@/src/types/socialMedia';
import type { UserProfile } from '@/src/types/user';

const UPLOAD_CATEGORY_LABELS: Record<UploadFileCategory, string> = {
  any: 'Semua jenis file',
  image: 'Gambar',
  pdf: 'PDF',
  document: 'Dokumen',
  spreadsheet: 'Spreadsheet',
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function FormFillPage() {
  const { formId } = useParams<{ formId: string }>();
  const { profile, openAuthPrompt } = useAuth();

  const [loading, setLoading] = useState(true);
  const [formState, setFormState] = useState<'ok' | 'not_found' | 'unavailable'>('ok');
  const [form, setForm] = useState<FormSummary | null>(null);
  const [questions, setQuestions] = useState<FormQuestion[]>([]);
  const [takeItemList, setTakeItemList] = useState<TakeItemList | null>(null);
  const [takeItems, setTakeItems] = useState<TakeItem[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [answers, setAnswers] = useState<Record<string, QuestionAnswerValue>>({});
  const [otherChoiceInputs, setOtherChoiceInputs] = useState<Record<string, string>>({});
  const [otherTeamInputs, setOtherTeamInputs] = useState<Record<string, string>>({});
  const [manualSocialModes, setManualSocialModes] = useState<
    Record<string, Record<string, boolean>>
  >({});
  const [manualSocialInputs, setManualSocialInputs] = useState<
    Record<string, Record<string, string>>
  >({});
  const [quickSocialQuestionId, setQuickSocialQuestionId] = useState<string | null>(null);
  const [quickSocialPlatform, setQuickSocialPlatform] = useState<SocialPlatform>('Instagram');
  const [quickSocialUsername, setQuickSocialUsername] = useState('');
  const [quickSocialUrl, setQuickSocialUrl] = useState('');
  const [quickSocialUrlManuallyEdited, setQuickSocialUrlManuallyEdited] = useState(false);
  const [quickSocialFollowers, setQuickSocialFollowers] = useState('');
  const [quickSocialSaving, setQuickSocialSaving] = useState(false);
  const [quickSocialError, setQuickSocialError] = useState<string | null>(null);
  const [pendingFiles, setPendingFiles] = useState<Record<string, File>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  const [mySocialAccounts, setMySocialAccounts] = useState<SocialAccount[]>([]);

  useEffect(() => {
    if (!formId) return;

    let active = true;
    let unsubForm: (() => void) | null = null;

    const loadForm = async () => {
      setLoading(true);
      try {
        const result = await getFormForSubmission(formId);
        if (!active) return;

        if (result.state !== 'ok') {
          setFormState(result.state);
          setForm(null);
          setLoading(false);
          return;
        }

        setFormState('ok');
        setForm(result.form);

        if (result.form.status === 'Published') {
          const qList = await getFormQuestionsForSubmission(formId);
          if (!active) return;
          setQuestions(qList);
        }

        setLoading(false);

        unsubForm = subscribeForm(
          formId,
          (liveForm) => {
            if (!active) return;
            if (!liveForm) {
              setFormState('not_found');
              setForm(null);
              return;
            }
            setForm(liveForm);
          },
          undefined,
          undefined,
          true,
        );
      } catch {
        if (!active) return;
        setFormState('unavailable');
        setForm(null);
        setLoading(false);
      }
    };

    void loadForm();
    return () => {
      active = false;
      if (unsubForm) unsubForm();
    };
  }, [formId]);

  useEffect(() => {
    const listId = form?.status === 'Published' ? form.takeItemListId : null;
    if (!listId) {
      setTakeItemList(null);
      setTakeItems([]);
      return;
    }

    const unsubList = subscribeTakeItemList(
      listId,
      setTakeItemList,
      undefined,
      undefined,
      true,
    );
    const unsubItems = subscribeTakeItems(
      listId,
      setTakeItems,
      undefined,
      undefined,
      true,
    );

    return () => {
      unsubList();
      unsubItems();
    };
  }, [form?.status, form?.takeItemListId]);

  useEffect(() => {
    if (!form?.takeItemListId || submittedId) return;
    const hasTimed = takeItems.some(
      (item) => item.status === 'reserved' && item.takenUntil !== null,
    );
    if (!hasTimed) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [form?.takeItemListId, submittedId, takeItems]);

  const profileUid = profile?.uid ?? null;

  useEffect(() => {
    if (!profileUid) {
      setMySocialAccounts([]);
      return;
    }
    const unsub = subscribeSocialAccounts(profileUid, setMySocialAccounts);
    return () => unsub();
  }, [profileUid]);

  const clearFieldError = (questionId: string) => {
    setFieldErrors((prev) => {
      if (!prev[questionId]) return prev;
      const next = { ...prev };
      delete next[questionId];
      return next;
    });
  };

  const handleToggleChoiceMultiple = (questionId: string, option: string) => {
    clearFieldError(questionId);
    setAnswers((prev) => {
      const current = Array.isArray(prev[questionId])
        ? (prev[questionId] as string[])
        : [];
      const next = current.includes(option)
        ? current.filter((item) => item !== option)
        : [...current, option];
      return { ...prev, [questionId]: next };
    });
  };

  const handleFileChange = (question: FormQuestion, file: File | null) => {
    if (!file) return;
    const check = validateFileAgainstSettings(file, question.uploadSettings);
    if (!check.valid) {
      setFieldErrors((prev) => ({
        ...prev,
        [question.id]: check.error ?? 'File tidak valid.',
      }));
      return;
    }

    clearFieldError(question.id);
    setPendingFiles((prev) => ({ ...prev, [question.id]: file }));
  };

  const handleRemoveFile = (questionId: string) => {
    setPendingFiles((prev) => {
      const next = { ...prev };
      delete next[questionId];
      return next;
    });
  };

  const handleResetForNewSubmission = () => {
    setAnswers({});
    setOtherChoiceInputs({});
    setOtherTeamInputs({});
    setManualSocialModes({});
    setManualSocialInputs({});
    setQuickSocialQuestionId(null);
    setQuickSocialUsername('');
    setQuickSocialUrl('');
    setQuickSocialUrlManuallyEdited(false);
    setQuickSocialFollowers('');
    setQuickSocialError(null);
    setPendingFiles({});
    setFieldErrors({});
    setSubmitError(null);
    setSubmittedId(null);
  };

  const openQuickSocialRegister = (question: FormQuestion) => {
    const platforms = question.socialMediaSettings?.platforms ?? [];
    if (platforms.length === 0) return;
    if (quickSocialQuestionId === question.id) {
      setQuickSocialQuestionId(null);
      setQuickSocialError(null);
      return;
    }
    const firstMissing =
      platforms.find((p) => !mySocialAccounts.some((acc) => acc.platform === p)) ??
      platforms[0];
    setQuickSocialQuestionId(question.id);
    setQuickSocialPlatform(firstMissing);
    setQuickSocialUsername('');
    setQuickSocialUrl('');
    setQuickSocialUrlManuallyEdited(false);
    setQuickSocialFollowers('');
    setQuickSocialError(null);
  };

  const handleSaveQuickSocial = async (questionId: string) => {
    if (!profile || quickSocialSaving) return;
    const cleanUsername = normalizeSocialUsername(quickSocialUsername).slice(
      0,
      SOCIAL_USERNAME_MAX_LENGTH,
    );
    if (!cleanUsername) {
      setQuickSocialError('Username wajib diisi.');
      return;
    }

    const trimmedFollowers = quickSocialFollowers.trim();
    let parsedFollowers: number | null = null;
    if (trimmedFollowers) {
      const digitsOnly = trimmedFollowers.replace(/[.,\s]/g, '');
      if (!/^\d+$/.test(digitsOnly)) {
        setQuickSocialError('Jumlah followers harus berupa angka bulat positif.');
        return;
      }
      parsedFollowers = Number(digitsOnly);
      if (!Number.isSafeInteger(parsedFollowers) || parsedFollowers > 2_000_000_000) {
        setQuickSocialError('Jumlah followers melebihi batas maksimal.');
        return;
      }
    }

    const rawUrl =
      quickSocialUrl.trim() ||
      buildSocialAccountUrl(quickSocialPlatform, cleanUsername);
    const cleanUrl = rawUrl.slice(0, SOCIAL_URL_MAX_LENGTH);
    if (cleanUrl) {
      try {
        const parsed = new URL(cleanUrl);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          setQuickSocialError('Link akun harus menggunakan http:// atau https://.');
          return;
        }
      } catch {
        setQuickSocialError('Format link akun tidak valid.');
        return;
      }
    }

    setQuickSocialSaving(true);
    setQuickSocialError(null);
    try {
      const id = await addSocialAccount(profile.uid, {
        platform: quickSocialPlatform,
        username: cleanUsername,
        accountUrl: cleanUrl,
        followersCount: parsedFollowers,
      });

      setMySocialAccounts((prev) => {
        if (prev.some((acc) => acc.id === id)) return prev;
        return [
          {
            id,
            uid: profile.uid,
            platform: quickSocialPlatform,
            username: cleanUsername,
            accountUrl: cleanUrl,
            followersCount: parsedFollowers,
          },
          ...prev,
        ];
      });

      clearFieldError(questionId);
      setManualSocialModes((prev) => ({
        ...prev,
        [questionId]: {
          ...(prev[questionId] ?? {}),
          [quickSocialPlatform]: false,
        },
      }));
      setAnswers((prev) => {
        const prevObj =
          typeof prev[questionId] === 'object' &&
          prev[questionId] !== null &&
          !Array.isArray(prev[questionId])
            ? (prev[questionId] as SocialMediaAnswer)
            : {};
        return {
          ...prev,
          [questionId]: {
            ...prevObj,
            [quickSocialPlatform]: {
              platform: quickSocialPlatform,
              username: cleanUsername,
              accountUrl: cleanUrl,
              followersCount: parsedFollowers,
            },
          },
        };
      });

      setQuickSocialQuestionId(null);
      setQuickSocialUsername('');
      setQuickSocialUrl('');
      setQuickSocialUrlManuallyEdited(false);
      setQuickSocialFollowers('');
    } catch (error) {
      setQuickSocialError(
        error instanceof Error
          ? error.message
          : 'Gagal mendaftarkan akun media sosial.',
      );
    } finally {
      setQuickSocialSaving(false);
    }
  };

  const myTakenCount = profile
    ? takeItems.filter((item) => isTakeItemTakenByUser(item, profile.uid, nowMs)).length
    : 0;
  const availableTakeCount = takeItems.filter((item) =>
    isTakeItemAvailableAt(item, nowMs),
  ).length;

  const quotaFull = form ? isFormQuotaFull(form) : false;

  const validateFormFields = (includeSocialMedia: boolean) => {
    const nextErrors: Record<string, string> = {};

    for (const q of questions) {
      if (q.type === 'choice_team' && answers[q.id] === '__other__') {
        if (!(otherTeamInputs[q.id] ?? '').trim()) {
          nextErrors[q.id] = 'Masukkan nama tim lainnya.';
        }
        continue;
      }

      if (q.type === 'choice') {
        const val = answers[q.id];
        if (q.choiceSettings?.allowMultiple) {
          const list = Array.isArray(val) ? val : [];
          if (list.includes('__other__') && !(otherChoiceInputs[q.id] ?? '').trim()) {
            nextErrors[q.id] = 'Masukkan pilihan lainnya.';
          } else if (q.required && list.length === 0) {
            nextErrors[q.id] = 'Pilih minimal satu opsi.';
          }
        } else if (val === '__other__') {
          if (!(otherChoiceInputs[q.id] ?? '').trim()) {
            nextErrors[q.id] = 'Masukkan pilihan lainnya.';
          }
        } else if (q.required && (typeof val !== 'string' || val.trim().length === 0)) {
          nextErrors[q.id] = 'Pertanyaan ini wajib dipilih.';
        }
        continue;
      }

      if (q.type === 'social_media') {
        const allowManual = Boolean(q.socialMediaSettings?.allowManual);
        if (!includeSocialMedia && !allowManual) continue;

        const targetPlatforms = q.socialMediaSettings?.platforms ?? [];
        if (targetPlatforms.length === 0) continue;

        const val = answers[q.id] as SocialMediaAnswer | undefined;
        const missingRequired = targetPlatforms.filter((p) => {
          const cleanUser = (val?.[p]?.username ?? '').trim().replace(/^@+/, '');
          return q.required && !cleanUser;
        });

        if (missingRequired.length > 0) {
          nextErrors[q.id] = allowManual
            ? `Lengkapi akun untuk: ${missingRequired.join(', ')}.`
            : `Pilih akun untuk: ${missingRequired.join(', ')}.`;
        }
        continue;
      }

      if (!q.required) continue;

      if (q.type === 'upload_file') {
        if (!pendingFiles[q.id]) {
          nextErrors[q.id] = 'File wajib diunggah.';
        }
      } else if (q.type === 'choice_team') {
        const val = answers[q.id];
        if (typeof val !== 'string' || val.trim().length === 0) {
          nextErrors[q.id] = 'Pilih salah satu tim.';
        }
      } else {
        const val = answers[q.id];
        if (typeof val !== 'string' || val.trim().length === 0) {
          nextErrors[q.id] = 'Pertanyaan ini wajib diisi.';
        }
      }
    }

    return nextErrors;
  };

  const executeSubmit = async (submitter: UserProfile) => {
    if (!form || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const result = await submitFormResponse({
        form,
        questions,
        userId: submitter.uid,
        userName: submitter.name,
        textAndChoiceAnswers: answers,
        otherChoiceInputs,
        otherTeamInputs,
        pendingFiles,
      });
      setSubmittedId(result.submissionId);
    } catch (error) {
      let friendly = 'Gagal mengirim formulir. Pastikan formulir masih dibuka dan coba lagi.';
      if (error instanceof Error) {
        try {
          const parsed = JSON.parse(error.message) as { error?: string };
          if (parsed.error && parsed.error.toLowerCase().includes('permission')) {
            friendly =
              'Pengiriman ditolak oleh aturan keamanan. Pastikan formulir masih berstatus Published dan muat ulang halaman.';
          }
        } catch {
          if (error.message.trim().length > 0) {
            friendly = error.message;
          }
        }
      }
      setSubmitError(friendly);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form || submitting) return;

    if (isFormQuotaFull(form)) {
      setSubmitError('Kuota pengisian formulir sudah penuh.');
      return;
    }

    setSubmitError(null);

    if (!profile) {
      const preAuthErrors = validateFormFields(false);
      if (Object.keys(preAuthErrors).length > 0) {
        setFieldErrors(preAuthErrors);
        setSubmitError('Harap lengkapi semua kolom yang wajib diisi.');
        return;
      }

      const needsSocialSelection = questions.some(
        (q) =>
          q.required &&
          q.type === 'social_media' &&
          !q.socialMediaSettings?.allowManual,
      );
      openAuthPrompt(
        'Daftar atau masuk untuk mengirim formulir. Nama tampilan Anda akan dicatat sebagai pengirim.',
        (freshProfile) => {
          if (!needsSocialSelection) {
            void executeSubmit(freshProfile);
          }
        },
      );
      return;
    }

    const nextErrors = validateFormFields(true);
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setSubmitError('Harap lengkapi semua kolom yang wajib diisi.');
      return;
    }

    await executeSubmit(profile);
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200 px-4 sm:px-8 h-14 flex items-center justify-between">
        <Link
          to="/"
          className="flex items-center"
        >
          <img
            src="/assets/logo/Forbiz-logo-new.png"
            alt="Forbiz"
            className="h-7 w-auto object-contain"
          />
        </Link>
        {profile ? (
          <Link
            to="/"
            className="text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap"
          >
            Ke Dashboard
          </Link>
        ) : (
          <button
            type="button"
            onClick={() =>
              openAuthPrompt('Masuk atau daftar untuk menggunakan akun Forbiz Anda.')
            }
            className="text-sm font-medium text-brand-600 hover:text-brand-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            Masuk
          </button>
        )}
      </header>

      <main className="max-w-2xl mx-auto px-4 py-8 sm:py-10">
        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3">
            <Loader2 className="w-6 h-6 text-brand-600 animate-spin" />
            <p className="text-sm text-slate-600">Memuat formulir...</p>
          </div>
        ) : formState !== 'ok' || !form ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
            <h1 className="text-lg font-semibold text-slate-900">
              Formulir Tidak Tersedia
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              Tautan formulir tidak ditemukan atau formulir belum dipublikasikan oleh pemiliknya.
            </p>
            <Link
              to="/"
              className="inline-block mt-6 px-4 py-2 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg"
            >
              Kembali ke Dashboard
            </Link>
          </div>
        ) : form.status === 'Draft' ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
            <h1 className="text-lg font-semibold text-slate-900">
              Formulir Masih Berstatus Draft
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              Formulir ini belum dipublikasikan sehingga belum dapat menerima respons.
            </p>
            {profile && form.ownerId === profile.uid && (
              <Link
                to={`/forms/${form.id}/edit`}
                className="inline-block mt-6 px-4 py-2 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg"
              >
                Buka Editor
              </Link>
            )}
          </div>
        ) : form.status === 'Closed' || form.isArchived ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
            <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center mx-auto mb-3">
              <Lock className="w-5 h-5" />
            </div>
            <h1 className="text-lg font-semibold text-slate-900">
              {form.isArchived ? 'Formulir Diarsipkan' : 'Formulir Sudah Ditutup'}
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              <strong>{form.title}</strong> tidak lagi menerima pengiriman jawaban baru.
            </p>
          </div>
        ) : quotaFull && !submittedId ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
            <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center mx-auto mb-3">
              <Lock className="w-5 h-5" />
            </div>
            <h1 className="text-lg font-semibold text-slate-900">
              Kuota Pengisian Sudah Penuh
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              <strong>{form.title}</strong> telah mencapai batas maksimal{' '}
              <span className="font-mono tabular-nums">{form.responseLimit}</span>{' '}
              pengisian.
            </p>
          </div>
        ) : submittedId ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-5">
            <div className="w-11 h-11 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">
                Formulir Berhasil Dikirim
              </h1>
              <p className="mt-1.5 text-sm text-slate-600">
                Terima kasih, <span className="font-medium text-slate-900">{profile?.name ?? 'Pengguna'}</span>.
                Respons Anda untuk <strong>{form.title}</strong> telah tersimpan.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Link
                to={`/submitted/${submittedId}`}
                className="px-4 py-2.5 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors"
              >
                Lihat Jawaban Saya
              </Link>
              <button
                type="button"
                onClick={handleResetForNewSubmission}
                className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
              >
                Kirim Jawaban Lain
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Header Card */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                {form.title}
              </h1>
              {form.description && (
                <p className="mt-2 text-sm text-slate-600 whitespace-pre-line">
                  <LinkifiedText text={form.description} />
                </p>
              )}

              <div className="mt-6 pt-5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="text-slate-600">
                  Mengisi sebagai{' '}
                  <strong className="font-semibold text-slate-900">
                    {profile ? profile.name : 'Tamu'}
                  </strong>
                </span>
                <span className="text-xs text-slate-500">
                  Oleh {form.ownerName}
                  {typeof form.responseLimit === 'number' &&
                    form.responseLimit >= 1 && (
                      <>
                        {' · '}
                        <span className="font-mono tabular-nums">
                          Kuota {form.responseCount}/{form.responseLimit}
                        </span>
                      </>
                    )}
                </span>
              </div>
            </div>

            {/* Question Cards */}
            {questions.map((q) => {
              const errorMsg = fieldErrors[q.id];
              const selectedFile = pendingFiles[q.id];

              return (
                <div
                  key={q.id}
                  className={`bg-white border rounded-xl p-6 space-y-3 ${
                    errorMsg ? 'border-red-300' : 'border-slate-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {q.title}
                        {q.required && <span className="text-red-600 ml-1">*</span>}
                      </p>
                      {q.description && (
                        <p className="mt-1 text-xs text-slate-500 whitespace-pre-line">
                          <LinkifiedText text={q.description} />
                        </p>
                      )}
                    </div>

                    {profile &&
                      q.type === 'social_media' &&
                      (q.socialMediaSettings?.platforms ?? []).length > 0 && (
                        <button
                          type="button"
                          onClick={() => openQuickSocialRegister(q)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700 shrink-0 cursor-pointer whitespace-nowrap"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Daftarkan akun</span>
                        </button>
                      )}
                  </div>

                  {q.type === 'short_text' && (
                    <input
                      type="text"
                      value={
                        typeof answers[q.id] === 'string'
                          ? (answers[q.id] as string)
                          : ''
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        clearFieldError(q.id);
                        setAnswers((prev) => ({ ...prev, [q.id]: val }));
                      }}
                      placeholder="Masukkan jawaban Anda"
                      className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-brand-600"
                    />
                  )}

                  {q.type === 'long_text' && (
                    <textarea
                      rows={4}
                      value={
                        typeof answers[q.id] === 'string'
                          ? (answers[q.id] as string)
                          : ''
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        clearFieldError(q.id);
                        setAnswers((prev) => ({ ...prev, [q.id]: val }));
                      }}
                      placeholder="Masukkan jawaban lengkap Anda"
                      className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-brand-600"
                    />
                  )}

                  {q.type === 'choice' && q.choiceSettings && (() => {
                    const isMultiple = q.choiceSettings.allowMultiple;
                    const allowOther = q.choiceSettings.allowOther !== false;
                    const otherSelected = isMultiple
                      ? Array.isArray(answers[q.id]) &&
                        (answers[q.id] as string[]).includes('__other__')
                      : answers[q.id] === '__other__';

                    return (
                      <div className="space-y-2.5">
                        {q.choiceSettings.options.map((opt, idx) => {
                          const checked = isMultiple
                            ? Array.isArray(answers[q.id]) &&
                              (answers[q.id] as string[]).includes(opt)
                            : answers[q.id] === opt;

                          return (
                            <label
                              key={idx}
                              className="flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer"
                            >
                              <input
                                type={isMultiple ? 'checkbox' : 'radio'}
                                name={`question-${q.id}`}
                                checked={checked}
                                onChange={() => {
                                  if (isMultiple) {
                                    handleToggleChoiceMultiple(q.id, opt);
                                  } else {
                                    clearFieldError(q.id);
                                    setAnswers((prev) => ({ ...prev, [q.id]: opt }));
                                  }
                                }}
                                className="text-brand-600 focus:ring-brand-600"
                              />
                              <span>{opt}</span>
                            </label>
                          );
                        })}

                        {allowOther && (
                          <div className="space-y-2">
                            <label className="flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer">
                              <input
                                type={isMultiple ? 'checkbox' : 'radio'}
                                name={`question-${q.id}`}
                                checked={otherSelected}
                                onChange={() => {
                                  if (isMultiple) {
                                    handleToggleChoiceMultiple(q.id, '__other__');
                                  } else {
                                    clearFieldError(q.id);
                                    setAnswers((prev) => ({ ...prev, [q.id]: '__other__' }));
                                  }
                                }}
                                className="text-brand-600 focus:ring-brand-600"
                              />
                              <span>Lainnya</span>
                            </label>
                            {otherSelected && (
                              <input
                                type="text"
                                maxLength={150}
                                value={otherChoiceInputs[q.id] ?? ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  clearFieldError(q.id);
                                  setOtherChoiceInputs((prev) => ({
                                    ...prev,
                                    [q.id]: val,
                                  }));
                                }}
                                placeholder="Masukkan pilihan lainnya..."
                                className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-brand-600"
                              />
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {q.type === 'choice_team' && (() => {
                    const teamOptions = q.teamChoiceSettings?.teams ?? [];
                    const allowOther = q.teamChoiceSettings?.allowOther !== false;
                    return (
                      <div className="space-y-2.5">
                        {teamOptions.length === 0 && !allowOther ? (
                          <p className="text-xs text-slate-500">
                            Belum ada pilihan tim tersedia.
                          </p>
                        ) : (
                          <>
                            {teamOptions.map((team) => (
                              <label
                                key={team.connectionId}
                                className="flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer"
                              >
                                <input
                                  type="radio"
                                  name={`question-${q.id}`}
                                  checked={answers[q.id] === team.connectionId}
                                  onChange={() => {
                                    clearFieldError(q.id);
                                    setAnswers((prev) => ({
                                      ...prev,
                                      [q.id]: team.connectionId,
                                    }));
                                  }}
                                  className="text-brand-600 focus:ring-brand-600"
                                />
                                <span>{team.teamName}</span>
                              </label>
                            ))}

                            {allowOther && (
                              <div className="space-y-2">
                                <label className="flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer">
                                  <input
                                    type="radio"
                                    name={`question-${q.id}`}
                                    checked={answers[q.id] === '__other__'}
                                    onChange={() => {
                                      clearFieldError(q.id);
                                      setAnswers((prev) => ({
                                        ...prev,
                                        [q.id]: '__other__',
                                      }));
                                    }}
                                    className="text-brand-600 focus:ring-brand-600"
                                  />
                                  <span>Lainnya</span>
                                </label>
                                {answers[q.id] === '__other__' && (
                                  <input
                                    type="text"
                                    maxLength={100}
                                    value={otherTeamInputs[q.id] ?? ''}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      clearFieldError(q.id);
                                      setOtherTeamInputs((prev) => ({
                                        ...prev,
                                        [q.id]: val,
                                      }));
                                    }}
                                    placeholder="Masukkan nama tim..."
                                    className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-brand-600"
                                  />
                                )}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })()}

                  {q.type === 'social_media' && (() => {
                    const allowManual = Boolean(q.socialMediaSettings?.allowManual);
                    const platforms = q.socialMediaSettings?.platforms ?? [];
                    const isQuickOpen = quickSocialQuestionId === q.id;

                    if (platforms.length === 0) {
                      return (
                        <p className="text-xs text-slate-500">
                          Belum ada platform yang tersedia.
                        </p>
                      );
                    }

                    return (
                      <div className="space-y-3">
                        {profile && isQuickOpen && (
                          <div className="p-3.5 bg-brand-50/50 border border-brand-200 rounded-lg space-y-3">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <select
                                value={quickSocialPlatform}
                                onChange={(e) => {
                                  const nextPlatform = e.target.value as SocialPlatform;
                                  setQuickSocialPlatform(nextPlatform);
                                  if (!quickSocialUrlManuallyEdited) {
                                    setQuickSocialUrl(
                                      buildSocialAccountUrl(nextPlatform, quickSocialUsername),
                                    );
                                  }
                                  if (quickSocialError) setQuickSocialError(null);
                                }}
                                aria-label="Platform akun baru"
                                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                              >
                                {platforms.map((p) => (
                                  <option key={p} value={p}>
                                    {p}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="text"
                                maxLength={SOCIAL_USERNAME_MAX_LENGTH}
                                value={quickSocialUsername}
                                onChange={(e) => {
                                  const nextUsername = e.target.value;
                                  setQuickSocialUsername(nextUsername);
                                  if (!quickSocialUrlManuallyEdited) {
                                    setQuickSocialUrl(
                                      buildSocialAccountUrl(quickSocialPlatform, nextUsername),
                                    );
                                  }
                                  if (quickSocialError) setQuickSocialError(null);
                                }}
                                placeholder="Username"
                                aria-label="Username akun baru"
                                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                              />
                              <input
                                type="number"
                                min={0}
                                step={1}
                                value={quickSocialFollowers}
                                onChange={(e) => {
                                  setQuickSocialFollowers(e.target.value);
                                  if (quickSocialError) setQuickSocialError(null);
                                }}
                                placeholder="Jumlah followers (opsional)"
                                aria-label="Jumlah followers akun baru"
                                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 tabular-nums"
                              />
                              <input
                                type="url"
                                maxLength={SOCIAL_URL_MAX_LENGTH}
                                value={quickSocialUrl}
                                onChange={(e) => {
                                  const nextUrl = e.target.value;
                                  setQuickSocialUrl(nextUrl);
                                  setQuickSocialUrlManuallyEdited(nextUrl.trim().length > 0);
                                  if (quickSocialError) setQuickSocialError(null);
                                }}
                                placeholder={
                                  buildSocialAccountUrl(quickSocialPlatform, 'username') ||
                                  'Link akun (https://...)'
                                }
                                aria-label="Link akun baru"
                                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                              />
                            </div>

                            {quickSocialError && (
                              <p className="text-xs text-red-600">{quickSocialError}</p>
                            )}

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={quickSocialSaving}
                                onClick={() => void handleSaveQuickSocial(q.id)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                              >
                                {quickSocialSaving && (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                )}
                                Simpan Akun
                              </button>
                              <button
                                type="button"
                                disabled={quickSocialSaving}
                                onClick={() => {
                                  setQuickSocialQuestionId(null);
                                  setQuickSocialError(null);
                                }}
                                className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                              >
                                Batal
                              </button>
                            </div>
                          </div>
                        )}

                        {!profile && !allowManual ? (
                          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs text-slate-600">
                              Platform: {platforms.join(', ')}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                openAuthPrompt(
                                  'Masuk atau daftar untuk memilih atau mendaftarkan akun media sosial Anda.',
                                )
                              }
                              className="text-xs font-medium text-brand-600 hover:text-brand-700 underline cursor-pointer"
                            >
                              Masuk untuk memilih akun
                            </button>
                          </div>
                        ) : (
                          platforms.map((platform) => {
                            const matchingAccounts = mySocialAccounts.filter(
                              (acc) => acc.platform === platform,
                            );
                            const selectedVal = (
                              answers[q.id] as SocialMediaAnswer | undefined
                            )?.[platform];
                            const manualUsername =
                              manualSocialInputs[q.id]?.[platform] ?? '';
                            const isManualSelected = Boolean(
                              manualSocialModes[q.id]?.[platform],
                            );

                            const updateManualUsername = (nextUsername: string) => {
                              clearFieldError(q.id);
                              setManualSocialModes((prev) => ({
                                ...prev,
                                [q.id]: {
                                  ...(prev[q.id] ?? {}),
                                  [platform]: true,
                                },
                              }));
                              setManualSocialInputs((prev) => ({
                                ...prev,
                                [q.id]: {
                                  ...(prev[q.id] ?? {}),
                                  [platform]: nextUsername,
                                },
                              }));
                              setAnswers((prev) => {
                                const prevObj =
                                  typeof prev[q.id] === 'object' &&
                                  prev[q.id] !== null &&
                                  !Array.isArray(prev[q.id])
                                    ? (prev[q.id] as SocialMediaAnswer)
                                    : {};
                                return {
                                  ...prev,
                                  [q.id]: {
                                    ...prevObj,
                                    [platform]: {
                                      platform,
                                      username: nextUsername,
                                      accountUrl: '',
                                    },
                                  },
                                };
                              });
                            };

                            const renderManualInput = () => (
                              <input
                                type="text"
                                maxLength={SOCIAL_USERNAME_MAX_LENGTH}
                                value={manualUsername}
                                onChange={(e) => updateManualUsername(e.target.value)}
                                placeholder={`Username ${platform}`}
                                aria-label={`Username ${platform}`}
                                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-brand-600"
                              />
                            );

                            return (
                              <div
                                key={platform}
                                className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5"
                              >
                                <p className="text-xs font-semibold text-slate-800">
                                  {platform}
                                </p>

                                {!profile || matchingAccounts.length === 0 ? (
                                  allowManual ? (
                                    renderManualInput()
                                  ) : (
                                    <p className="text-xs text-slate-500">
                                      Belum ada akun {platform} terdaftar.
                                    </p>
                                  )
                                ) : (
                                  <div className="space-y-2">
                                    {matchingAccounts.map((acc) => {
                                      const isSelected =
                                        !isManualSelected &&
                                        selectedVal?.username === acc.username &&
                                        (selectedVal?.accountUrl ?? '') ===
                                          (acc.accountUrl ?? '');

                                      return (
                                        <label
                                          key={acc.id}
                                          className="flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer"
                                        >
                                          <input
                                            type="radio"
                                            name={`social-${q.id}-${platform}`}
                                            checked={isSelected}
                                            onChange={() => {
                                              clearFieldError(q.id);
                                              setManualSocialModes((prev) => ({
                                                ...prev,
                                                [q.id]: {
                                                  ...(prev[q.id] ?? {}),
                                                  [platform]: false,
                                                },
                                              }));
                                              setAnswers((prev) => {
                                                const prevObj =
                                                  typeof prev[q.id] === 'object' &&
                                                  prev[q.id] !== null &&
                                                  !Array.isArray(prev[q.id])
                                                    ? (prev[q.id] as SocialMediaAnswer)
                                                    : {};
                                                return {
                                                  ...prev,
                                                  [q.id]: {
                                                    ...prevObj,
                                                    [platform]: {
                                                      platform,
                                                      username: acc.username,
                                                      accountUrl:
                                                        acc.accountUrl ||
                                                        buildSocialAccountUrl(platform, acc.username),
                                                      followersCount: acc.followersCount ?? null,
                                                    },
                                                  },
                                                };
                                              });
                                            }}
                                            className="text-brand-600 focus:ring-brand-600"
                                          />
                                          <span className="font-medium">@{acc.username}</span>
                                          {acc.followersCount !== null &&
                                            acc.followersCount !== undefined && (
                                              <span className="text-xs text-slate-500 tabular-nums">
                                                · {formatFollowersCount(acc.followersCount)} followers
                                              </span>
                                            )}
                                          {acc.accountUrl && (
                                            <span className="text-xs text-slate-500 truncate max-w-[200px]">
                                              ({acc.accountUrl})
                                            </span>
                                          )}
                                        </label>
                                      );
                                    })}

                                    {allowManual && (
                                      <div className="space-y-2">
                                        <label className="flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer">
                                          <input
                                            type="radio"
                                            name={`social-${q.id}-${platform}`}
                                            checked={isManualSelected}
                                            onChange={() =>
                                              updateManualUsername(manualUsername)
                                            }
                                            className="text-brand-600 focus:ring-brand-600"
                                          />
                                          <span>Input manual</span>
                                        </label>
                                        {isManualSelected && renderManualInput()}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    );
                  })()}

                  {q.type === 'upload_file' && q.uploadSettings && (
                    <div className="space-y-2">
                      {selectedFile ? (
                        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 truncate">
                              {selectedFile.name}
                            </p>
                            <p className="text-xs text-slate-500 font-mono tabular-nums">
                              {formatFileSize(selectedFile.size)}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveFile(q.id)}
                            aria-label="Hapus file terpilih"
                            className="p-1.5 text-slate-500 hover:text-red-600 rounded-lg cursor-pointer shrink-0"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <label className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 border border-dashed border-slate-300 hover:border-brand-400 rounded-lg bg-slate-50 cursor-pointer transition-colors">
                          <div className="flex items-center gap-3 text-xs text-slate-600">
                            <FileUp className="w-4 h-4 text-slate-500 shrink-0" />
                            <span>
                              Pilih file ({q.uploadSettings.acceptedTypes
                                .map((t) => UPLOAD_CATEGORY_LABELS[t])
                                .join(', ')}{' '}
                              · Maks {q.uploadSettings.maxSizeMB} MB)
                            </span>
                          </div>
                          <span className="text-xs font-medium text-brand-600 shrink-0">
                            Pilih File
                          </span>
                          <input
                            type="file"
                            className="hidden"
                            accept={getAcceptAttribute(q.uploadSettings)}
                            onChange={(e) => {
                              handleFileChange(q, e.target.files?.[0] ?? null);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      )}
                    </div>
                  )}

                  {errorMsg && (
                    <p role="alert" className="text-xs text-red-600">
                      {errorMsg}
                    </p>
                  )}
                </div>
              );
            })}

            {/* Take Item Card (Standalone, Live) */}
            {form.takeItemListId && (
              <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-brand-600">
                    <Layers className="w-3.5 h-3.5" />
                    <span>Item</span>
                  </div>
                  <p className="text-sm font-semibold text-slate-900">
                    {takeItemList?.title || form.takeItemListTitle || 'Item'}
                  </p>
                  <p className="text-xs text-slate-500 font-mono tabular-nums">
                    {availableTakeCount}/{takeItems.length} tersedia
                    {myTakenCount > 0 ? ` · ${myTakenCount} Anda ambil` : ''}
                  </p>
                </div>

                <Link
                  to={`/take/${form.takeItemListId}?returnTo=${encodeURIComponent(`/f/${form.id}`)}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-lg transition-colors shrink-0 self-start sm:self-auto whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Buka Item
                </Link>
              </div>
            )}

            {submitError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700"
              >
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{submitError}</span>
              </div>
            )}

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                {submitting ? 'Mengirim...' : 'Kirim Formulir'}
              </button>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
