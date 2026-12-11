import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ExternalLink, Layers, Loader2, Lock, Share2, Upload } from 'lucide-react';
import { LinkifiedText } from '@/src/components/LinkifiedText';
import { ContentBlockDisplay } from '@/src/components/ContentBlockDisplay';
import {
  CopySnippetDisplay,
  FileAttachmentDisplay,
  ImageContentDisplay,
  LinkCardDisplay,
  VideoEmbedDisplay,
} from '@/src/components/ContentComponentsDisplay';
import { ReadOnlyTextDisplay } from '@/src/components/ReadOnlyTextDisplay';
import {
  PageStepNavigator,
  type PageStepMeta,
} from '@/src/components/PageBreakComponents';
import { SectionGroupDisplay } from '@/src/components/SectionComponents';
import { useAuth } from '@/src/features/auth/AuthContext';
import { AuthFormCard } from '@/src/features/auth/AuthPage';
import {
  subscribeForm,
  subscribeFormQuestions,
} from '@/src/services/formBuilderService';
import { formatCurrencyIDR, parseNumericValue } from '@/src/utils/formFieldUtils';
import { groupItemsByPage, groupItemsBySection } from '@/src/utils/sectionGrouping';
import { extractFormStages } from '@/src/utils/stageWorkflow';
import type {
  FormQuestion,
  FormSummary,
  PageBreakMode,
  UploadFileCategory,
} from '@/src/types/form';

const UPLOAD_CATEGORY_LABELS: Record<UploadFileCategory, string> = {
  any: 'Semua jenis file',
  image: 'Gambar',
  pdf: 'PDF',
  document: 'Dokumen',
  spreadsheet: 'Spreadsheet',
};

export function FormPreviewPage() {
  const { formId } = useParams<{ formId: string }>();
  const { profile } = useAuth();

  const [form, setForm] = useState<FormSummary | null>(null);
  const [questions, setQuestions] = useState<FormQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [previewAnswers, setPreviewAnswers] = useState<Record<string, string | string[]>>({});
  const [previewOtherChoices, setPreviewOtherChoices] = useState<Record<string, string>>({});
  const [previewOtherTeams, setPreviewOtherTeams] = useState<Record<string, string>>({});
  const [currentPageIndex, setCurrentPageIndex] = useState(0);

  const profileUid = profile?.uid ?? null;

  useEffect(() => {
    if (!formId || !profileUid) {
      setForm(null);
      setQuestions([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    let formDone = false;
    let questionsDone = false;
    const checkDone = () => {
      if (formDone && questionsDone) setLoading(false);
    };

    const unsubForm = subscribeForm(formId, (nextForm) => {
      setForm(nextForm);
      formDone = true;
      checkDone();
    });

    const unsubQuestions = subscribeFormQuestions(formId, (nextQuestions) => {
      setQuestions(nextQuestions);
      questionsDone = true;
      checkDone();
    });

    return () => {
      unsubForm();
      unsubQuestions();
    };
  }, [formId, profileUid]);

  const handleToggleCheckbox = (questionId: string, option: string) => {
    const current = Array.isArray(previewAnswers[questionId])
      ? (previewAnswers[questionId] as string[])
      : [];
    const next = current.includes(option)
      ? current.filter((item) => item !== option)
      : [...current, option];
    setPreviewAnswers({ ...previewAnswers, [questionId]: next });
  };

  if (!profile) {
    return (
      <div className="max-w-md mx-auto py-8">
        <AuthFormCard reason="Masuk ke Forbuz untuk melihat pratinjau formulir." />
      </div>
    );
  }

  if (loading) {
    return (
      <div className="py-16 flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-6 h-6 text-brand-600 animate-spin" />
        <p className="text-sm text-slate-600">Memuat preview formulir...</p>
      </div>
    );
  }

  if (!form) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center max-w-md mx-auto">
        <p className="text-base font-semibold text-slate-900">
          Formulir tidak ditemukan
        </p>
        <Link
          to="/forms"
          className="inline-block mt-4 px-4 py-2 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg"
        >
          Kembali ke Formulir Saya
        </Link>
      </div>
    );
  }

  const previewPages = groupItemsByPage(questions, 'preview');
  const safePageIndex = Math.min(currentPageIndex, Math.max(0, previewPages.length - 1));
  const activePage = previewPages[safePageIndex] ?? previewPages[0];
  const previewStages = extractFormStages(form, questions);
  const fps = form.firstPageSettings ?? null;
  const hasAnyTakeItem =
    Boolean(form.takeItemListId) ||
    previewStages.some((st) => Boolean(st.takeItemListId));

  const nextButtonLabel =
    safePageIndex === 0
      ? fps?.nextButtonLabel?.trim() || 'Berikutnya'
      : activePage?.breakItem?.pageBreakSettings?.nextButtonLabel?.trim() ||
        'Berikutnya';

  const lastPageCustomSubmitLabel = (() => {
    if (previewPages.length === 1) {
      const raw = fps?.nextButtonLabel?.trim();
      return raw && raw !== 'Berikutnya' ? raw : null;
    }
    const raw = activePage?.breakItem?.pageBreakSettings?.nextButtonLabel?.trim();
    return raw && raw !== 'Berikutnya' ? raw : null;
  })();

  return (
    <div className="w-full min-w-0 max-w-2xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
        <Link
          to={`/forms/${form.id}/edit`}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>Kembali ke Editor</span>
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs text-slate-500">Mode Preview</span>
          {form.status === 'Published' && !form.isArchived && (
            <Link
              to={`/f/${form.id}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              <span>Isi Formulir</span>
            </Link>
          )}
        </div>
      </div>

      <div className="w-full min-w-0 bg-white border border-slate-200 rounded-xl overflow-hidden">
        {form.bannerUrl && (
          <div className="w-full h-40 sm:h-48 bg-slate-100 overflow-hidden border-b border-slate-200">
            <img src={form.bannerUrl} alt="Form Banner" className="w-full h-full object-cover" />
          </div>
        )}
        <div className="p-5 sm:p-8">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 break-words [overflow-wrap:anywhere]">
            {form.title}
          </h1>
          {form.description && (
            <p className="mt-2 text-sm text-slate-600 whitespace-pre-line break-words [overflow-wrap:anywhere]">
              <LinkifiedText text={form.description} />
            </p>
          )}

          <div className="mt-6 pt-5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
            <span>
              Mengisi sebagai{' '}
              <span className="font-medium text-slate-900">
                {profile?.name ?? 'Pengguna'}
              </span>
            </span>
            {((typeof form.responseLimit === 'number' && form.responseLimit >= 1) ||
              (typeof form.perUserResponseLimit === 'number' &&
                form.perUserResponseLimit >= 1)) && (
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                {[
                  typeof form.responseLimit === 'number' && form.responseLimit >= 1
                    ? `Kuota ${form.responseCount}/${form.responseLimit}`
                    : null,
                  typeof form.perUserResponseLimit === 'number' &&
                  form.perUserResponseLimit >= 1
                    ? `Maks. ${form.perUserResponseLimit}x/responden`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="w-full min-w-0 space-y-4">
        {questions.length === 0 && !hasAnyTakeItem ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-500 text-center">
            Formulir ini belum memiliki pertanyaan.
          </div>
        ) : (
          (() => {
            const renderPreviewItem = (q: FormQuestion) =>
              q.type === 'read_only_text' ? (
              <ReadOnlyTextDisplay
                key={q.id}
                title={q.title}
                description={q.description}
                settings={q.readOnlyTextSettings}
              />
            ) : q.type === 'content_block' ? (
              <ContentBlockDisplay
                key={q.id}
                title={q.title}
                settings={q.contentBlockSettings}
              />
            ) : q.type === 'image' ? (
              <ImageContentDisplay
                key={q.id}
                title={q.title}
                settings={q.imageSettings}
              />
            ) : q.type === 'copy_snippet' ? (
              <CopySnippetDisplay
                key={q.id}
                title={q.title}
                settings={q.copySnippetSettings}
              />
            ) : q.type === 'file_attachment' ? (
              <FileAttachmentDisplay
                key={q.id}
                title={q.title}
                settings={q.fileAttachmentSettings}
              />
            ) : q.type === 'video_embed' ? (
              <VideoEmbedDisplay
                key={q.id}
                title={q.title}
                settings={q.videoEmbedSettings}
              />
            ) : q.type === 'link_card' ? (
              <LinkCardDisplay
                key={q.id}
                title={q.title}
                settings={q.linkCardSettings}
              />
            ) : q.type === 'separator' ? (
              <div key={q.id} className="py-1">
                <hr className="border-t border-slate-200" />
              </div>
            ) : (
            <div
              key={q.id}
              className="w-full min-w-0 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-3"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 break-words [overflow-wrap:anywhere]">
                  {q.title}
                  {q.required && <span className="text-red-600 ml-1">*</span>}
                </p>
                {q.description && (
                  <p className="mt-1 text-xs text-slate-500 whitespace-pre-line break-words [overflow-wrap:anywhere]">
                    <LinkifiedText text={q.description} />
                  </p>
                )}
              </div>

              {q.type === 'short_text' && (
                <input
                  type="text"
                  value={
                    typeof previewAnswers[q.id] === 'string'
                      ? (previewAnswers[q.id] as string)
                      : ''
                  }
                  onChange={(e) =>
                    setPreviewAnswers({ ...previewAnswers, [q.id]: e.target.value })
                  }
                  placeholder="Jawaban singkat Anda"
                  className="w-full px-3.5 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              )}

              {q.type === 'long_text' && (
                <textarea
                  rows={3}
                  value={
                    typeof previewAnswers[q.id] === 'string'
                      ? (previewAnswers[q.id] as string)
                      : ''
                  }
                  onChange={(e) =>
                    setPreviewAnswers({ ...previewAnswers, [q.id]: e.target.value })
                  }
                  placeholder="Jawaban panjang Anda"
                  className="w-full px-3.5 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              )}

              {q.type === 'number' && (() => {
                const isCurrency = q.numberSettings?.mode === 'currency';
                const rawVal =
                  typeof previewAnswers[q.id] === 'string'
                    ? (previewAnswers[q.id] as string)
                    : '';
                const parsed = parseNumericValue(rawVal);
                return (
                  <div className="space-y-1">
                    <div className="flex items-center border border-slate-300 rounded-lg bg-white overflow-hidden focus-within:ring-2 focus-within:ring-brand-600">
                      {isCurrency && (
                        <span className="px-3 py-2 text-xs font-mono font-semibold text-slate-600 bg-slate-50 border-r border-slate-200">
                          Rp
                        </span>
                      )}
                      <input
                        type="number"
                        step={q.numberSettings?.allowDecimal ? 'any' : '1'}
                        value={rawVal}
                        onChange={(e) =>
                          setPreviewAnswers({ ...previewAnswers, [q.id]: e.target.value })
                        }
                        placeholder={isCurrency ? '0' : 'Masukkan angka'}
                        className="w-full px-3.5 py-2 text-sm text-slate-900 bg-transparent focus:outline-none font-mono tabular-nums"
                      />
                      {!isCurrency && q.numberSettings?.unit && (
                        <span className="px-3 py-2 text-xs font-medium text-slate-600 bg-slate-50 border-l border-slate-200">
                          {q.numberSettings.unit}
                        </span>
                      )}
                    </div>
                    {isCurrency && parsed !== null && (
                      <p className="text-xs text-slate-500 font-mono tabular-nums">
                        {formatCurrencyIDR(parsed)}
                      </p>
                    )}
                  </div>
                );
              })()}

              {q.type === 'date' && (
                <input
                  type={q.dateSettings?.includeTime ? 'datetime-local' : 'date'}
                  value={
                    typeof previewAnswers[q.id] === 'string'
                      ? (previewAnswers[q.id] as string)
                      : ''
                  }
                  onChange={(e) =>
                    setPreviewAnswers({ ...previewAnswers, [q.id]: e.target.value })
                  }
                  className="w-full sm:w-auto sm:min-w-[220px] max-w-full px-3.5 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 font-mono tabular-nums"
                />
              )}

              {q.type === 'dropdown' && q.choiceSettings && (
                <div className="space-y-2">
                  <select
                    value={
                      typeof previewAnswers[q.id] === 'string'
                        ? (previewAnswers[q.id] as string)
                        : ''
                    }
                    onChange={(e) =>
                      setPreviewAnswers({ ...previewAnswers, [q.id]: e.target.value })
                    }
                    className="w-full px-3.5 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                  >
                    <option value="">-- Pilih jawaban --</option>
                    {q.choiceSettings.options.map((opt, idx) => (
                      <option key={idx} value={opt}>
                        {opt}
                      </option>
                    ))}
                    {q.choiceSettings.allowOther !== false && (
                      <option value="__other__">Lainnya</option>
                    )}
                  </select>
                  {q.choiceSettings.allowOther !== false &&
                    previewAnswers[q.id] === '__other__' && (
                      <input
                        type="text"
                        maxLength={150}
                        value={previewOtherChoices[q.id] ?? ''}
                        onChange={(e) =>
                          setPreviewOtherChoices({
                            ...previewOtherChoices,
                            [q.id]: e.target.value,
                          })
                        }
                        placeholder="Masukkan pilihan lainnya..."
                        className="w-full px-3.5 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                      />
                    )}
                </div>
              )}

              {q.type === 'metrics_row' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  {(q.metricsSettings?.fields ?? []).map((field) => (
                    <div key={field.id} className="space-y-1">
                      <label className="block text-xs font-medium text-slate-700">
                        {field.label}
                        {field.required && <span className="text-red-600 ml-0.5">*</span>}
                      </label>
                      <div className="flex items-center border border-slate-300 rounded-lg bg-white overflow-hidden">
                        {field.type === 'currency' && (
                          <span className="px-2.5 py-1.5 text-xs font-mono font-semibold text-slate-600 bg-slate-50 border-r border-slate-200">
                            Rp
                          </span>
                        )}
                        <input
                          type={field.type === 'text' ? 'text' : 'number'}
                          placeholder={field.type === 'text' ? 'Isi nilai' : '0'}
                          className="w-full px-3 py-1.5 text-sm text-slate-900 bg-transparent focus:outline-none font-mono tabular-nums"
                        />
                        {field.type !== 'currency' && field.unit && (
                          <span className="px-2.5 py-1.5 text-[11px] text-slate-500 bg-slate-50 border-l border-slate-200">
                            {field.unit}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {q.type === 'consent' && (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
                  {q.consentSettings?.statement && (
                    <p className="text-sm text-slate-700 whitespace-pre-line">
                      {q.consentSettings.statement}
                    </p>
                  )}
                  <label className="flex items-start gap-2.5 text-sm font-medium text-slate-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={previewAnswers[q.id] === 'agreed'}
                      onChange={(e) =>
                        setPreviewAnswers({
                          ...previewAnswers,
                          [q.id]: e.target.checked ? 'agreed' : '',
                        })
                      }
                      className="mt-0.5 rounded border-slate-300 text-brand-600 focus:ring-brand-600"
                    />
                    <span>
                      {q.consentSettings?.checkboxLabel || 'Saya menyetujui pernyataan di atas'}
                    </span>
                  </label>
                </div>
              )}

              {q.type === 'whatsapp' && (
                <div className="flex items-center border border-slate-300 rounded-lg bg-white overflow-hidden focus-within:ring-2 focus-within:ring-brand-600">
                  <span className="px-3 py-2 text-xs font-mono font-semibold text-slate-600 bg-slate-50 border-r border-slate-200">
                    {q.whatsappSettings?.defaultCountryCode || '+62'}
                  </span>
                  <input
                    type="tel"
                    value={
                      typeof previewAnswers[q.id] === 'string'
                        ? (previewAnswers[q.id] as string)
                        : ''
                    }
                    onChange={(e) =>
                      setPreviewAnswers({ ...previewAnswers, [q.id]: e.target.value })
                    }
                    placeholder="081234567890"
                    className="w-full px-3.5 py-2 text-sm text-slate-900 bg-transparent focus:outline-none font-mono tabular-nums"
                  />
                </div>
              )}

              {(q.type === 'choice' || q.type === 'checkbox') && q.choiceSettings && (() => {
                const isMultiple = q.type === 'checkbox' || q.choiceSettings.allowMultiple;
                const allowOther = q.choiceSettings.allowOther !== false;
                const otherSelected = isMultiple
                  ? Array.isArray(previewAnswers[q.id]) &&
                    (previewAnswers[q.id] as string[]).includes('__other__')
                  : previewAnswers[q.id] === '__other__';

                return (
                  <div className="space-y-2">
                    {q.choiceSettings.options.map((opt, idx) => {
                      const checked = isMultiple
                        ? Array.isArray(previewAnswers[q.id]) &&
                          (previewAnswers[q.id] as string[]).includes(opt)
                        : previewAnswers[q.id] === opt;

                      return (
                        <label
                          key={idx}
                          className="flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer"
                        >
                          <input
                            type={isMultiple ? 'checkbox' : 'radio'}
                            name={`preview-${q.id}`}
                            checked={checked}
                            onChange={() => {
                              if (isMultiple) {
                                handleToggleCheckbox(q.id, opt);
                              } else {
                                setPreviewAnswers({ ...previewAnswers, [q.id]: opt });
                              }
                            }}
                            className="text-brand-600 focus:ring-brand-600"
                          />
                          {opt}
                        </label>
                      );
                    })}

                    {allowOther && (
                      <div className="space-y-2">
                        <label className="flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer">
                          <input
                            type={isMultiple ? 'checkbox' : 'radio'}
                            name={`preview-${q.id}`}
                            checked={otherSelected}
                            onChange={() => {
                              if (isMultiple) {
                                handleToggleCheckbox(q.id, '__other__');
                              } else {
                                setPreviewAnswers({ ...previewAnswers, [q.id]: '__other__' });
                              }
                            }}
                            className="text-brand-600 focus:ring-brand-600"
                          />
                          Lainnya
                        </label>
                        {otherSelected && (
                          <input
                            type="text"
                            maxLength={150}
                            value={previewOtherChoices[q.id] ?? ''}
                            onChange={(e) =>
                              setPreviewOtherChoices({
                                ...previewOtherChoices,
                                [q.id]: e.target.value,
                              })
                            }
                            placeholder="Masukkan pilihan lainnya..."
                            className="w-full px-3.5 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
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
                  <div className="space-y-2">
                    {teamOptions.length === 0 && !allowOther ? (
                      <p className="text-xs text-slate-400">
                        Belum ada Partner/Tim yang dipilih.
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
                              name={`preview-${q.id}`}
                              checked={previewAnswers[q.id] === team.connectionId}
                              onChange={() =>
                                setPreviewAnswers({
                                  ...previewAnswers,
                                  [q.id]: team.connectionId,
                                })
                              }
                              className="text-brand-600 focus:ring-brand-600"
                            />
                            {team.teamName}
                          </label>
                        ))}
                        {allowOther && (
                          <div className="space-y-2">
                            <label className="flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer">
                              <input
                                type="radio"
                                name={`preview-${q.id}`}
                                checked={previewAnswers[q.id] === '__other__'}
                                onChange={() =>
                                  setPreviewAnswers({
                                    ...previewAnswers,
                                    [q.id]: '__other__',
                                  })
                                }
                                className="text-brand-600 focus:ring-brand-600"
                              />
                              Lainnya
                            </label>
                            {previewAnswers[q.id] === '__other__' && (
                              <input
                                type="text"
                                maxLength={100}
                                value={previewOtherTeams[q.id] ?? ''}
                                onChange={(e) =>
                                  setPreviewOtherTeams({
                                    ...previewOtherTeams,
                                    [q.id]: e.target.value,
                                  })
                                }
                                placeholder="Masukkan nama tim..."
                                className="w-full px-3.5 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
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
                const platforms = q.socialMediaSettings?.platforms ?? [];
                return platforms.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    Belum ada platform yang dipilih.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {platforms.map((platform) => (
                      <div
                        key={platform}
                        className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5"
                      >
                        <div className="flex items-center gap-2">
                          <Share2 className="w-3.5 h-3.5 text-brand-600" />
                          <span className="text-xs font-semibold text-slate-800">
                            {platform}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500">
                          {q.socialMediaSettings?.allowManual
                            ? `Pengisi form dapat memilih akun ${platform} terdaftar atau mengisi manual.`
                            : `Pengisi form akan memilih akun ${platform} mereka yang terdaftar di menu Akun.`}
                        </p>
                      </div>
                    ))}
                  </div>
                );
              })()}

              {q.type === 'upload_file' && q.uploadSettings && (
                <div className="space-y-1.5">
                  <div className="p-4 border border-dashed border-slate-300 rounded-lg bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4 min-w-0">
                    <div className="flex items-start sm:items-center gap-3 text-xs text-slate-600 min-w-0">
                      <Upload className="w-4 h-4 text-slate-500 shrink-0 mt-0.5 sm:mt-0" />
                      <span className="min-w-0 break-words">
                        {q.uploadSettings.acceptedTypes
                          .map((t) => UPLOAD_CATEGORY_LABELS[t])
                          .join(', ')}{' '}
                        · Maksimal {q.uploadSettings.maxSizeMB} MB
                        {q.uploadSettings.allowMultiple
                          ? ` · Hingga ${q.uploadSettings.maxFiles ?? 5} file`
                          : ''}
                      </span>
                    </div>
                    <span className="text-xs text-slate-400 shrink-0">
                      Pilih File (Preview)
                    </span>
                  </div>
                  {q.uploadSettings.isSensitive && (
                    <p className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800">
                      <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <span>Sensitif Content · Terenkripsi &amp; Hanya Owner</span>
                    </p>
                  )}
                </div>
              )}
            </div>
            );

            const pageMetas: PageStepMeta[] = previewPages.map((p, idx) => {
              const isLast = idx === previewPages.length - 1;
              if (idx === 0) {
                const effectiveMode: PageBreakMode =
                  previewPages.length === 1 || isLast || fps?.mode === 'stage'
                    ? 'stage'
                    : 'pagination';
                return {
                  pageIndex: 0,
                  title: fps?.title?.trim() || 'Halaman 1',
                  description: typeof fps?.description === 'string' ? fps.description : '',
                  mode: effectiveMode,
                  gateCondition: 'none',
                };
              }
              const pb = p.breakItem?.pageBreakSettings;
              const effectiveMode: PageBreakMode =
                isLast || pb?.mode === 'stage' ? 'stage' : 'pagination';
              return {
                pageIndex: idx,
                title: p.breakItem?.title?.trim() || `Halaman ${idx + 1}`,
                description: p.breakItem?.description ?? '',
                mode: effectiveMode,
                gateCondition: pb?.gateCondition,
              };
            });

            const { leadingItems, sections } = groupItemsBySection(
              activePage.items,
              `preview-p${safePageIndex}`,
            );

            const showSinglePageSubheader =
              previewPages.length === 1 &&
              Boolean(
                (fps?.title?.trim() && fps.title.trim() !== 'Halaman 1') ||
                  fps?.description?.trim(),
              );

            return (
              <>
                {previewPages.length > 1 && (
                  <PageStepNavigator
                    pages={pageMetas}
                    currentPageIndex={safePageIndex}
                    allowStepClick
                    onSelectPage={(idx) => {
                      setCurrentPageIndex(idx);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                  />
                )}
                {showSinglePageSubheader && (
                  <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-1">
                    {fps?.title?.trim() && (
                      <h2 className="text-sm sm:text-base font-semibold text-slate-900 break-words [overflow-wrap:anywhere]">
                        {fps.title.trim()}
                      </h2>
                    )}
                    {fps?.description?.trim() && (
                      <p className="text-xs sm:text-sm text-slate-600 whitespace-pre-line leading-relaxed break-words [overflow-wrap:anywhere]">
                        <LinkifiedText text={fps.description.trim()} />
                      </p>
                    )}
                  </div>
                )}
                {activePage.items.length === 0 ? (
                  <div className="bg-white border border-dashed border-slate-200 rounded-xl p-6 text-xs text-slate-500 text-center">
                    Belum ada komponen pada halaman ini.
                  </div>
                ) : (
                  <>
                    {leadingItems.map((q) => renderPreviewItem(q))}
                    {sections.map((group) => (
                      <SectionGroupDisplay
                        key={group.sectionKey}
                        title={group.section.title}
                        description={group.section.description}
                        settings={group.section.sectionSettings}
                        itemCount={group.items.length}
                        requiredCount={group.items.filter((item) => item.required).length}
                      >
                        {group.items.map((item) => renderPreviewItem(item))}
                      </SectionGroupDisplay>
                    ))}
                  </>
                )}
              </>
            );
          })()
        )}

        {(() => {
          let stageTakeItemId: string | null = null;
          let stageTakeItemTitle: string | null = null;

          if (fps) {
            const isSubmitBoundary =
              safePageIndex === previewPages.length - 1 ||
              (safePageIndex === 0
                ? fps.mode === 'stage'
                : previewPages[safePageIndex]?.breakItem?.pageBreakSettings?.mode === 'stage');
            if (!isSubmitBoundary) return null;

            let boundaryStageIndex = -1;
            for (let i = 0; i <= safePageIndex; i += 1) {
              const isBoundary =
                i === previewPages.length - 1 ||
                (i === 0
                  ? fps.mode === 'stage'
                  : previewPages[i]?.breakItem?.pageBreakSettings?.mode === 'stage');
              if (isBoundary) boundaryStageIndex += 1;
            }
            const matchedStage = previewStages[boundaryStageIndex];
            stageTakeItemId = matchedStage?.takeItemListId ?? null;
            stageTakeItemTitle = matchedStage?.takeItemListTitle ?? null;
          } else {
            const isEndOfCurrentStage =
              safePageIndex === previewPages.length - 1 ||
              previewPages[safePageIndex + 1]?.breakItem?.pageBreakSettings?.mode === 'stage';
            if (!isEndOfCurrentStage) return null;

            stageTakeItemId = form.takeItemListId ?? null;
            stageTakeItemTitle = form.takeItemListTitle ?? null;
            for (let i = safePageIndex; i >= 1; i -= 1) {
              const pb = previewPages[i]?.breakItem?.pageBreakSettings;
              if (pb?.mode === 'stage') {
                stageTakeItemId = pb.takeItemListId ?? null;
                stageTakeItemTitle = pb.takeItemListTitle ?? null;
                break;
              }
            }
          }

          if (!stageTakeItemId) return null;

          return (
            <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-medium text-brand-600">
                  <Layers className="w-3.5 h-3.5" />
                  <span>Item</span>
                </div>
                <p className="text-sm font-semibold text-slate-900">
                  {stageTakeItemTitle || 'Daftar Item'}
                </p>
              </div>
              <span className="px-3 py-1.5 text-xs font-medium text-slate-400 bg-slate-50 border border-slate-200 rounded-lg shrink-0 self-start sm:self-auto">
                Buka Item (Preview)
              </span>
            </div>
          );
        })()}
      </div>

      {(() => {
        const isFirst = safePageIndex === 0;
        const isLast = safePageIndex >= previewPages.length - 1;

        return (
          <div className="flex flex-wrap items-center justify-between gap-3">
            {!isFirst ? (
              <button
                type="button"
                onClick={() => {
                  setCurrentPageIndex(Math.max(0, safePageIndex - 1));
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
              >
                Sebelumnya
              </button>
            ) : (
              <div />
            )}

            {!isLast ? (
              <button
                type="button"
                onClick={() => {
                  setCurrentPageIndex(Math.min(previewPages.length - 1, safePageIndex + 1));
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="px-5 py-2.5 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors cursor-pointer"
              >
                {nextButtonLabel}
              </button>
            ) : (
              <button
                type="button"
                disabled
                className="px-5 py-2.5 text-sm font-medium text-white bg-brand-600 opacity-50 rounded-lg cursor-not-allowed"
              >
                {lastPageCustomSubmitLabel
                  ? `${lastPageCustomSubmitLabel} (Mode Preview)`
                  : 'Kirim Formulir (Mode Preview)'}
              </button>
            )}
          </div>
        );
      })()}
    </div>
  );
}
