import { Link } from 'react-router-dom';
import { ChevronDown, ChevronUp, Copy, Plus, Trash2 } from 'lucide-react';
import type {
  FormQuestion,
  QuestionType,
  TeamChoiceOption,
  UploadFileCategory,
} from '@/src/types/form';
import type { TeamConnection } from '@/src/types/user';
import {
  SOCIAL_PLATFORMS,
  type SocialPlatform,
} from '@/src/types/socialMedia';
import {
  CHOICE_MAX_OPTIONS,
  CHOICE_OPTION_MAX_LENGTH,
  QUESTION_DESC_MAX_LENGTH,
  QUESTION_TITLE_MAX_LENGTH,
} from '@/src/services/formBuilderService';

interface QuestionEditorCardProps {
  question: FormQuestion;
  disabled: boolean;
  ownerTeam?: { uid: string; name: string };
  partnerTeams?: TeamConnection[];
  maxUploadSizeMB?: number;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onChange: (updated: FormQuestion) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
}

const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  short_text: 'Teks Singkat',
  long_text: 'Teks Panjang',
  choice: 'Pilihan',
  choice_team: 'Pilih Tim',
  upload_file: 'Unggah File',
  social_media: 'Media Sosial',
};

const UPLOAD_CATEGORIES: { value: UploadFileCategory; label: string }[] = [
  { value: 'any', label: 'Semua Jenis File' },
  { value: 'image', label: 'Gambar (JPG, PNG, WebP)' },
  { value: 'pdf', label: 'PDF' },
  { value: 'document', label: 'Dokumen (DOC, DOCX)' },
  { value: 'spreadsheet', label: 'Spreadsheet (XLS, XLSX, CSV)' },
];

const SIZE_LIMIT_OPTIONS = [1, 2, 5, 10, 25];

export function QuestionEditorCard({
  question,
  disabled,
  ownerTeam,
  partnerTeams = [],
  maxUploadSizeMB = 25,
  canMoveUp,
  canMoveDown,
  onChange,
  onDuplicate,
  onDelete,
  onMoveUp,
  onMoveDown,
}: QuestionEditorCardProps) {
  const effectiveMaxUploadMB = Math.min(25, Math.max(1, maxUploadSizeMB));

  const handleTypeChange = (nextType: QuestionType) => {
    if (nextType === question.type) return;

    const updated: FormQuestion = {
      ...question,
      type: nextType,
    };

    if (nextType === 'choice') {
      updated.choiceSettings = question.choiceSettings ?? {
        allowMultiple: false,
        options: ['Pilihan 1', 'Pilihan 2'],
        allowOther: true,
      };
      delete updated.uploadSettings;
      delete updated.teamChoiceSettings;
      delete updated.socialMediaSettings;
    } else if (nextType === 'upload_file') {
      updated.uploadSettings = question.uploadSettings ?? {
        acceptedTypes: ['any'],
        maxSizeMB: Math.min(5, effectiveMaxUploadMB),
      };
      delete updated.choiceSettings;
      delete updated.teamChoiceSettings;
      delete updated.socialMediaSettings;
    } else if (nextType === 'choice_team') {
      updated.teamChoiceSettings = question.teamChoiceSettings ?? {
        teams: [],
        allowOther: true,
      };
      delete updated.choiceSettings;
      delete updated.uploadSettings;
      delete updated.socialMediaSettings;
    } else if (nextType === 'social_media') {
      updated.socialMediaSettings = question.socialMediaSettings ?? {
        platforms: [],
        allowManual: false,
      };
      delete updated.choiceSettings;
      delete updated.uploadSettings;
      delete updated.teamChoiceSettings;
    } else {
      delete updated.choiceSettings;
      delete updated.uploadSettings;
      delete updated.teamChoiceSettings;
      delete updated.socialMediaSettings;
    }

    onChange(updated);
  };

  const options = question.choiceSettings?.options ?? ['Pilihan 1'];
  const allowMultiple = question.choiceSettings?.allowMultiple ?? false;
  const allowOtherChoice = question.choiceSettings?.allowOther !== false;

  const handleOptionChange = (index: number, value: string) => {
    const nextOptions = [...options];
    nextOptions[index] = value.slice(0, CHOICE_OPTION_MAX_LENGTH);
    onChange({
      ...question,
      choiceSettings: {
        allowMultiple,
        options: nextOptions,
        allowOther: allowOtherChoice,
      },
    });
  };

  const handleAddOption = () => {
    if (options.length >= CHOICE_MAX_OPTIONS) return;
    onChange({
      ...question,
      choiceSettings: {
        allowMultiple,
        options: [...options, `Pilihan ${options.length + 1}`],
        allowOther: allowOtherChoice,
      },
    });
  };

  const handleRemoveOption = (index: number) => {
    if (options.length <= 1) return;
    onChange({
      ...question,
      choiceSettings: {
        allowMultiple,
        options: options.filter((_, idx) => idx !== index),
        allowOther: allowOtherChoice,
      },
    });
  };

  const acceptedTypes = question.uploadSettings?.acceptedTypes ?? ['any'];
  const maxSizeMB = question.uploadSettings?.maxSizeMB ?? 5;

  const handleToggleUploadCategory = (category: UploadFileCategory) => {
    let next: UploadFileCategory[];
    if (category === 'any') {
      next = ['any'];
    } else {
      const withoutAny = acceptedTypes.filter((item) => item !== 'any');
      if (withoutAny.includes(category)) {
        const remaining = withoutAny.filter((item) => item !== category);
        next = remaining.length > 0 ? remaining : ['any'];
      } else {
        next = [...withoutAny, category];
      }
    }

    onChange({
      ...question,
      uploadSettings: {
        acceptedTypes: next,
        maxSizeMB,
      },
    });
  };

  const selectedTeams = question.teamChoiceSettings?.teams ?? [];
  const allowOtherTeam = question.teamChoiceSettings?.allowOther !== false;
  const selfConnectionId = ownerTeam ? `self_${ownerTeam.uid}` : null;

  const handleToggleTeamOption = (option: TeamChoiceOption) => {
    const exists = selectedTeams.some((t) => t.connectionId === option.connectionId);
    const nextTeams = exists
      ? selectedTeams.filter((t) => t.connectionId !== option.connectionId)
      : [...selectedTeams, option];

    onChange({
      ...question,
      teamChoiceSettings: {
        teams: nextTeams,
        allowOther: allowOtherTeam,
      },
    });
  };

  const inactiveSavedTeams = selectedTeams.filter(
    (saved) =>
      saved.connectionId !== selfConnectionId &&
      !partnerTeams.some((pt) => pt.connectionId === saved.connectionId),
  );

  const selectedPlatforms = question.socialMediaSettings?.platforms ?? [];
  const allowManualSocial = Boolean(question.socialMediaSettings?.allowManual);

  const handleTogglePlatformOption = (platform: SocialPlatform) => {
    const exists = selectedPlatforms.includes(platform);
    const next = exists
      ? selectedPlatforms.filter((p) => p !== platform)
      : [...selectedPlatforms, platform];
    onChange({
      ...question,
      socialMediaSettings: {
        platforms: next,
        allowManual: allowManualSocial,
      },
    });
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 transition-colors">
      {/* Top Row: Reorder buttons, Title, Type selector */}
      <div className="flex flex-col sm:flex-row sm:items-start gap-3">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          {!disabled && (
            <div className="flex flex-col items-center shrink-0">
              <button
                type="button"
                disabled={!canMoveUp}
                onClick={onMoveUp}
                title="Pindah ke atas"
                aria-label="Pindah ke atas"
                className="p-0.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded disabled:opacity-25 disabled:pointer-events-none transition-colors cursor-pointer"
              >
                <ChevronUp className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={!canMoveDown}
                onClick={onMoveDown}
                title="Pindah ke bawah"
                aria-label="Pindah ke bawah"
                className="p-0.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded disabled:opacity-25 disabled:pointer-events-none transition-colors cursor-pointer"
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>
          )}

          <input
            type="text"
            disabled={disabled}
            maxLength={QUESTION_TITLE_MAX_LENGTH}
            value={question.title}
            onChange={(e) => onChange({ ...question, title: e.target.value })}
            placeholder="Judul pertanyaan"
            aria-label="Judul pertanyaan"
            className="w-full px-3 py-2 text-sm font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-600 focus:border-brand-600 disabled:opacity-70"
          />
        </div>

        <select
          disabled={disabled}
          value={question.type}
          onChange={(e) => handleTypeChange(e.target.value as QuestionType)}
          aria-label="Jenis input"
          className="px-3 py-2 text-sm text-slate-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-brand-600 disabled:opacity-70 shrink-0"
        >
          {(Object.keys(QUESTION_TYPE_LABELS) as QuestionType[]).map((typeKey) => (
            <option key={typeKey} value={typeKey}>
              {QUESTION_TYPE_LABELS[typeKey]}
            </option>
          ))}
        </select>
      </div>

      {/* Optional Description */}
      <div className="mt-3 sm:pl-7">
        <input
          type="text"
          disabled={disabled}
          maxLength={QUESTION_DESC_MAX_LENGTH}
          value={question.description}
          onChange={(e) => onChange({ ...question, description: e.target.value })}
          placeholder="Deskripsi atau petunjuk pengisian (opsional)"
          aria-label="Deskripsi pertanyaan"
          className="w-full px-3 py-1.5 text-xs text-slate-600 bg-transparent border-b border-slate-200 focus:outline-none focus:border-brand-600 disabled:opacity-70"
        />
      </div>

      {/* Type-Specific Settings / Preview */}
      <div className="mt-4 sm:pl-7">
        {question.type === 'short_text' && (
          <div className="px-3 py-2 text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg bg-slate-50/50">
            Kolom jawaban singkat (satu baris)
          </div>
        )}

        {question.type === 'long_text' && (
          <div className="px-3 py-4 text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg bg-slate-50/50">
            Kolom jawaban panjang (beberapa baris)
          </div>
        )}

        {question.type === 'choice' && (
          <div className="space-y-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                disabled={disabled}
                checked={allowMultiple}
                onChange={(e) =>
                  onChange({
                    ...question,
                    choiceSettings: {
                      allowMultiple: e.target.checked,
                      options,
                      allowOther: allowOtherChoice,
                    },
                  })
                }
                className="rounded border-slate-300 text-brand-600 focus:ring-brand-600"
              />
              Izinkan pilih lebih dari satu
            </label>

            <div className="space-y-2">
              {options.map((opt, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={`w-3.5 h-3.5 border border-slate-300 shrink-0 ${
                      allowMultiple ? 'rounded-xs' : 'rounded-full'
                    }`}
                  />
                  <input
                    type="text"
                    disabled={disabled}
                    maxLength={CHOICE_OPTION_MAX_LENGTH}
                    value={opt}
                    onChange={(e) => handleOptionChange(idx, e.target.value)}
                    placeholder={`Pilihan ${idx + 1}`}
                    aria-label={`Pilihan ${idx + 1}`}
                    className="flex-1 px-3 py-1.5 text-sm text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-brand-600 disabled:opacity-70"
                  />
                  {!disabled && options.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveOption(idx)}
                      aria-label={`Hapus pilihan ${idx + 1}`}
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              {!disabled && options.length < CHOICE_MAX_OPTIONS && (
                <button
                  type="button"
                  onClick={handleAddOption}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-600 hover:text-brand-700 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah Pilihan
                </button>
              )}

              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={disabled}
                  checked={allowOtherChoice}
                  onChange={(e) =>
                    onChange({
                      ...question,
                      choiceSettings: {
                        allowMultiple,
                        options,
                        allowOther: e.target.checked,
                      },
                    })
                  }
                  className="rounded border-slate-300 text-brand-600 focus:ring-brand-600"
                />
                <span>Sertakan opsi &ldquo;Lainnya&rdquo; (isi custom)</span>
              </label>
            </div>
          </div>
        )}

        {question.type === 'choice_team' && (
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-700">
                Pilih Partner/Tim yang Ditampilkan
              </p>
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                {selectedTeams.length} dipilih
              </span>
            </div>

            <div className="space-y-1.5">
              {ownerTeam && selfConnectionId && (
                <label className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={disabled}
                    checked={selectedTeams.some(
                      (t) => t.connectionId === selfConnectionId,
                    )}
                    onChange={() =>
                      handleToggleTeamOption({
                        connectionId: selfConnectionId,
                        memberId: ownerTeam.uid,
                        teamName: ownerTeam.name || 'Saya',
                      })
                    }
                    className="rounded border-slate-300 text-brand-600 focus:ring-brand-600"
                  />
                  <span>{ownerTeam.name} (Saya)</span>
                </label>
              )}

              {partnerTeams.map((team) => {
                const displayTeamName = team.memberName || team.teamName;
                const checked = selectedTeams.some(
                  (t) => t.connectionId === team.connectionId,
                );
                return (
                  <label
                    key={team.connectionId}
                    className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={checked}
                      onChange={() =>
                        handleToggleTeamOption({
                          connectionId: team.connectionId,
                          memberId: team.memberId,
                          teamName: displayTeamName,
                        })
                      }
                      className="rounded border-slate-300 text-brand-600 focus:ring-brand-600"
                    />
                    <span>{displayTeamName}</span>
                  </label>
                );
              })}

              {inactiveSavedTeams.map((saved) => (
                <label
                  key={saved.connectionId}
                  className="flex items-center gap-2 text-xs text-slate-500 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    disabled={disabled}
                    checked
                    onChange={() => handleToggleTeamOption(saved)}
                    className="rounded border-slate-300 text-brand-600 focus:ring-brand-600"
                  />
                  <span>{saved.teamName} (Tidak aktif)</span>
                </label>
              ))}
            </div>

            {partnerTeams.length === 0 && (
              <p className="text-xs text-slate-500">
                Belum ada Partner/Tim aktif.{' '}
                <Link
                  to="/account"
                  className="font-medium text-brand-600 hover:text-brand-700"
                >
                  Kelola di Akun
                </Link>
              </p>
            )}

            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 pt-2 border-t border-slate-200 cursor-pointer">
              <input
                type="checkbox"
                disabled={disabled}
                checked={allowOtherTeam}
                onChange={(e) =>
                  onChange({
                    ...question,
                    teamChoiceSettings: {
                      teams: selectedTeams,
                      allowOther: e.target.checked,
                    },
                  })
                }
                className="rounded border-slate-300 text-brand-600 focus:ring-brand-600"
              />
              <span>Sertakan opsi &ldquo;Lainnya&rdquo; (isi custom)</span>
            </label>
          </div>
        )}

        {question.type === 'social_media' && (
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-700">
                Pilih Platform Media Sosial yang Dijadikan Pertanyaan
              </p>
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                {selectedPlatforms.length} platform
              </span>
            </div>

            <div className="space-y-1.5">
              {SOCIAL_PLATFORMS.map((platform) => {
                const checked = selectedPlatforms.includes(platform);
                return (
                  <label
                    key={platform}
                    className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={checked}
                      onChange={() => handleTogglePlatformOption(platform)}
                      className="rounded border-slate-300 text-brand-600 focus:ring-brand-600"
                    />
                    <span>{platform}</span>
                  </label>
                );
              })}
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 pt-2 border-t border-slate-200 cursor-pointer">
              <input
                type="checkbox"
                disabled={disabled}
                checked={allowManualSocial}
                onChange={(e) =>
                  onChange({
                    ...question,
                    socialMediaSettings: {
                      platforms: selectedPlatforms,
                      allowManual: e.target.checked,
                    },
                  })
                }
                className="rounded border-slate-300 text-brand-600 focus:ring-brand-600"
              />
              <span>Izinkan input manual</span>
            </label>
          </div>
        )}

        {question.type === 'upload_file' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
            <div>
              <p className="text-xs font-medium text-slate-700 mb-2">
                Jenis File Diterima
              </p>
              <div className="space-y-1.5">
                {UPLOAD_CATEGORIES.map((cat) => (
                  <label
                    key={cat.value}
                    className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={acceptedTypes.includes(cat.value)}
                      onChange={() => handleToggleUploadCategory(cat.value)}
                      className="rounded border-slate-300 text-brand-600 focus:ring-brand-600"
                    />
                    {cat.label}
                  </label>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor={`max-size-${question.id}`}
                className="block text-xs font-medium text-slate-700 mb-2"
              >
                Batas Ukuran Maksimal
              </label>
              <select
                id={`max-size-${question.id}`}
                disabled={disabled}
                value={maxSizeMB}
                onChange={(e) => {
                  const chosen = Number(e.target.value);
                  onChange({
                    ...question,
                    uploadSettings: {
                      acceptedTypes,
                      maxSizeMB: Math.min(effectiveMaxUploadMB, chosen),
                    },
                  });
                }}
                className="w-full px-3 py-1.5 text-xs text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
              >
                {SIZE_LIMIT_OPTIONS.map((size) => (
                  <option
                    key={size}
                    value={size}
                    disabled={size > effectiveMaxUploadMB}
                  >
                    {size} MB{size > effectiveMaxUploadMB ? ' (Pass)' : ''}
                  </option>
                ))}
              </select>
              {effectiveMaxUploadMB < 25 && (
                <p className="mt-1.5 text-[11px] text-slate-500">
                  Maks. {effectiveMaxUploadMB} MB untuk paket saat ini.
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Footer: Required Toggle & Actions */}
      <div className="mt-5 pt-4 border-t border-slate-100 sm:pl-7 flex items-center justify-between gap-4">
        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            disabled={disabled}
            checked={question.required}
            onChange={(e) => onChange({ ...question, required: e.target.checked })}
            className="rounded border-slate-300 text-brand-600 focus:ring-brand-600"
          />
          Wajib diisi
        </label>

        {!disabled && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onDuplicate}
              title="Gandakan komponen"
              aria-label="Gandakan komponen"
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              <Copy className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onDelete}
              title="Hapus komponen"
              aria-label="Hapus komponen"
              className="p-2 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
