import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bold,
  ChevronDown,
  ChevronUp,
  Copy,
  Heading,
  Italic,
  List,
  ListOrdered,
  Lock,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { ContentBlockEditor } from '@/src/components/ContentBlockEditor';
import {
  canonicalHtmlToEditorHtml,
  domToCanonicalHtml,
  execValueToFontSize,
  fontSizeToExecValue,
  getCanonicalRichHtmlFromSettings,
  stripRichHtmlToPlainText,
} from '@/src/utils/richText';
import type {
  FormQuestion,
  QuestionType,
  TeamChoiceOption,
  TextDisplaySize,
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
  hasVaultPassword?: boolean;
  onOpenVaultSettings?: () => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onChange: (updated: FormQuestion) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
}

const INPUT_QUESTION_TYPE_LABELS: Record<
  Exclude<QuestionType, 'read_only_text' | 'content_block' | 'separator'>,
  string
> = {
  short_text: 'Teks Singkat',
  long_text: 'Teks Panjang',
  choice: 'Pilihan',
  choice_team: 'Pilih Tim',
  upload_file: 'Unggah File',
  social_media: 'Media Sosial',
};

const FONT_SIZE_OPTIONS: { value: TextDisplaySize; label: string; title: string }[] = [
  { value: 'xl', label: 'H1', title: 'Heading 1 (H1)' },
  { value: 'lg', label: 'H2', title: 'Heading 2 (H2)' },
  { value: 'base', label: 'H3', title: 'Heading 3 (H3)' },
  { value: 'sm', label: 'H4', title: 'Heading 4 (H4)' },
];

const UPLOAD_CATEGORIES: { value: UploadFileCategory; label: string }[] = [
  { value: 'any', label: 'Semua Jenis File' },
  { value: 'image', label: 'Gambar (JPG, PNG, WebP)' },
  { value: 'pdf', label: 'PDF' },
  { value: 'document', label: 'Dokumen (DOC, DOCX)' },
  { value: 'spreadsheet', label: 'Spreadsheet (XLS, XLSX, CSV)' },
];

const SIZE_LIMIT_OPTIONS = [1, 2, 5, 10, 25];

interface ToolbarFormatState {
  fontSize: TextDisplaySize | null;
  isBold: boolean;
  isItalic: boolean;
  isBullet: boolean;
  isNumbered: boolean;
}

const EMPTY_TOOLBAR_STATE: ToolbarFormatState = {
  fontSize: null,
  isBold: false,
  isItalic: false,
  isBullet: false,
  isNumbered: false,
};

function getSelectionFontSize(container: HTMLElement, range: Range): TextDisplaySize | null {
  const getSizeForNode = (node: Node): TextDisplaySize => {
    let cur: Node | null = node;
    while (cur && cur !== container) {
      if (cur.nodeType === Node.ELEMENT_NODE) {
        const el = cur as HTMLElement;
        if (el.tagName.toLowerCase() === 'font') {
          const mapped = execValueToFontSize(el.getAttribute('size'));
          if (mapped) return mapped;
        }
      }
      cur = cur.parentNode;
    }
    return 'base';
  };

  if (range.collapsed) {
    if (range.startContainer) {
      return getSizeForNode(range.startContainer);
    }
    return 'base';
  }

  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  const sizes = new Set<TextDisplaySize>();
  let node = walker.nextNode();
  while (node) {
    if ((node.textContent ?? '').length > 0 && range.intersectsNode(node)) {
      sizes.add(getSizeForNode(node));
      if (sizes.size > 1) return null;
    }
    node = walker.nextNode();
  }

  if (sizes.size === 1) {
    return Array.from(sizes)[0];
  }
  return getSizeForNode(range.startContainer);
}

export function QuestionEditorCard({
  question,
  disabled,
  ownerTeam,
  partnerTeams = [],
  maxUploadSizeMB = 25,
  hasVaultPassword = false,
  onOpenVaultSettings,
  canMoveUp,
  canMoveDown,
  onChange,
  onDuplicate,
  onDelete,
  onMoveUp,
  onMoveDown,
}: QuestionEditorCardProps) {
  const [isBodyFocused, setIsBodyFocused] = useState(false);
  const [isSizeModalOpen, setIsSizeModalOpen] = useState(false);
  const [toolbarState, setToolbarState] = useState<ToolbarFormatState>(EMPTY_TOOLBAR_STATE);
  const editorRef = useRef<HTMLDivElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const lastSyncedHtmlRef = useRef<string>('');
  const effectiveMaxUploadMB = Math.min(25, Math.max(1, maxUploadSizeMB));

  const canonicalRichHtml =
    question.type === 'read_only_text'
      ? getCanonicalRichHtmlFromSettings(question.readOnlyTextSettings, question.description)
      : '';
  const isBodyEmpty =
    question.type === 'read_only_text' &&
    stripRichHtmlToPlainText(canonicalRichHtml).trim().length === 0 &&
    !/<(ul|ol)>[\s\S]*<li>/i.test(canonicalRichHtml);

  useEffect(() => {
    if (question.type !== 'read_only_text') return;
    const el = editorRef.current;
    if (!el) return;
    if (canonicalRichHtml === lastSyncedHtmlRef.current) return;
    if (isBodyFocused && document.activeElement === el) return;

    el.innerHTML = canonicalHtmlToEditorHtml(canonicalRichHtml);
    lastSyncedHtmlRef.current = canonicalRichHtml;
  }, [question.type, question.id, canonicalRichHtml, isBodyFocused]);

  const refreshToolbarState = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    const sel = window.getSelection();
    if (
      !sel ||
      sel.rangeCount === 0 ||
      !el.contains(sel.anchorNode) ||
      !el.contains(sel.focusNode)
    ) {
      return;
    }

    const range = sel.getRangeAt(0);
    savedRangeRef.current = range.cloneRange();

    setToolbarState({
      fontSize: getSelectionFontSize(el, range),
      isBold: document.queryCommandState('bold'),
      isItalic: document.queryCommandState('italic'),
      isBullet: document.queryCommandState('insertUnorderedList'),
      isNumbered: document.queryCommandState('insertOrderedList'),
    });
  }, []);

  useEffect(() => {
    if (question.type !== 'read_only_text' || !isBodyFocused) return;
    const onSelectionChange = () => refreshToolbarState();
    document.addEventListener('selectionchange', onSelectionChange);
    return () => document.removeEventListener('selectionchange', onSelectionChange);
  }, [question.type, isBodyFocused, refreshToolbarState]);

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
      delete updated.readOnlyTextSettings;
    } else if (nextType === 'upload_file') {
      updated.uploadSettings = question.uploadSettings ?? {
        acceptedTypes: ['any'],
        maxSizeMB: Math.min(5, effectiveMaxUploadMB),
      };
      delete updated.choiceSettings;
      delete updated.teamChoiceSettings;
      delete updated.socialMediaSettings;
      delete updated.readOnlyTextSettings;
    } else if (nextType === 'choice_team') {
      updated.teamChoiceSettings = question.teamChoiceSettings ?? {
        teams: [],
        allowOther: true,
      };
      delete updated.choiceSettings;
      delete updated.uploadSettings;
      delete updated.socialMediaSettings;
      delete updated.readOnlyTextSettings;
    } else if (nextType === 'social_media') {
      updated.socialMediaSettings = question.socialMediaSettings ?? {
        platforms: [],
        allowManual: false,
      };
      delete updated.choiceSettings;
      delete updated.uploadSettings;
      delete updated.teamChoiceSettings;
      delete updated.readOnlyTextSettings;
    } else if (nextType === 'read_only_text') {
      updated.readOnlyTextSettings = question.readOnlyTextSettings ?? {
        text: 'Tuliskan informasi atau catatan penting di sini.',
        fontSize: 'base',
        isBold: false,
        isItalic: false,
        displayStyle: 'paragraph',
      };
      delete updated.choiceSettings;
      delete updated.uploadSettings;
      delete updated.teamChoiceSettings;
      delete updated.socialMediaSettings;
    } else {
      delete updated.choiceSettings;
      delete updated.uploadSettings;
      delete updated.teamChoiceSettings;
      delete updated.socialMediaSettings;
      delete updated.readOnlyTextSettings;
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
  const isSensitive = Boolean(question.uploadSettings?.isSensitive);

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
        isSensitive,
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

  if (question.type === 'separator') {
    return (
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-1 min-w-0">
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

          <div className="flex items-center gap-3 flex-1 min-w-0">
            <span className="text-xs font-medium text-slate-400 shrink-0">
              Separator
            </span>
            <div className="h-px bg-slate-200 flex-1" />
          </div>
        </div>

        {!disabled && (
          <div className="flex items-center gap-1 shrink-0">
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
    );
  }

  if (question.type === 'content_block') {
    return (
      <ContentBlockEditor
        question={question}
        disabled={disabled}
        canMoveUp={canMoveUp}
        canMoveDown={canMoveDown}
        onChange={onChange}
        onDuplicate={onDuplicate}
        onDelete={onDelete}
        onMoveUp={onMoveUp}
        onMoveDown={onMoveDown}
      />
    );
  }

  if (question.type === 'read_only_text') {
    const roSettings = question.readOnlyTextSettings ?? {
      text: question.description || '',
      fontSize: 'base',
      isBold: false,
      isItalic: false,
      displayStyle: 'paragraph',
    };

    const syncEditorToQuestion = () => {
      const el = editorRef.current;
      if (!el) return;
      const nextHtml = domToCanonicalHtml(el);
      const nextPlain = stripRichHtmlToPlainText(nextHtml).slice(0, 5000);
      lastSyncedHtmlRef.current = nextHtml;
      onChange({
        ...question,
        required: false,
        readOnlyTextSettings: {
          ...roSettings,
          html: nextHtml,
          text: nextPlain,
        },
      });
    };

    const ensureSelectionInEditor = () => {
      const el = editorRef.current;
      if (!el) return false;
      const sel = window.getSelection();
      if (
        sel &&
        sel.rangeCount > 0 &&
        el.contains(sel.anchorNode) &&
        el.contains(sel.focusNode)
      ) {
        return true;
      }

      el.focus();
      if (!sel) return false;
      sel.removeAllRanges();
      if (
        savedRangeRef.current &&
        el.contains(savedRangeRef.current.startContainer) &&
        el.contains(savedRangeRef.current.endContainer)
      ) {
        sel.addRange(savedRangeRef.current);
        return true;
      }

      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      sel.addRange(range);
      savedRangeRef.current = range.cloneRange();
      return true;
    };

    const applyFormatCommand = (
      action:
        | { kind: 'size'; size: TextDisplaySize }
        | { kind: 'bold' | 'italic' | 'bullet' | 'numbered' },
    ) => {
      if (disabled) return;
      if (!ensureSelectionInEditor()) return;

      try {
        document.execCommand('styleWithCSS', false, 'false');
      } catch {
        // Ignore browsers that do not support styleWithCSS
      }

      if (action.kind === 'size') {
        document.execCommand('fontSize', false, fontSizeToExecValue(action.size));
      } else if (action.kind === 'bold') {
        document.execCommand('bold');
      } else if (action.kind === 'italic') {
        document.execCommand('italic');
      } else if (action.kind === 'bullet') {
        document.execCommand('insertUnorderedList');
      } else if (action.kind === 'numbered') {
        document.execCommand('insertOrderedList');
      }

      syncEditorToQuestion();
      refreshToolbarState();
    };

    const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
      e.preventDefault();
      const plain = e.clipboardData.getData('text/plain');
      if (plain) {
        document.execCommand('insertText', false, plain);
        syncEditorToQuestion();
      }
    };

    return (
      <div className="bg-white border border-slate-200 border-l-4 border-l-brand-600 rounded-xl p-5 sm:p-6 transition-colors">
        <div className="flex items-start gap-2">
          {!disabled && (
            <div className="flex flex-col items-center shrink-0 pt-1">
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

          <div className="flex-1 min-w-0 space-y-3">
            <input
              type="text"
              disabled={disabled}
              maxLength={QUESTION_TITLE_MAX_LENGTH}
              value={question.title}
              onChange={(e) =>
                onChange({ ...question, title: e.target.value, required: false })
              }
              placeholder="Judul teks (opsional)"
              aria-label="Judul teks"
              className="w-full text-base sm:text-lg font-semibold text-slate-900 bg-transparent border-b border-slate-200 pb-1.5 focus:outline-none focus:border-brand-600 disabled:opacity-70"
            />

            <div className="relative">
              {isBodyEmpty && (
                <span className="pointer-events-none select-none absolute top-0 left-0 text-sm sm:text-base text-slate-400">
                  Deskripsi atau isi teks (opsional)
                </span>
              )}
              <div
                ref={editorRef}
                contentEditable={!disabled}
                suppressContentEditableWarning
                role="textbox"
                aria-multiline="true"
                aria-label="Isi teks informasi"
                onFocus={() => {
                  setIsBodyFocused(true);
                  refreshToolbarState();
                }}
                onBlur={() => {
                  setIsBodyFocused(false);
                  setToolbarState(EMPTY_TOOLBAR_STATE);
                  syncEditorToQuestion();
                }}
                onInput={syncEditorToQuestion}
                onKeyUp={refreshToolbarState}
                onMouseUp={refreshToolbarState}
                onPaste={handlePaste}
                className={`rich-text-editor w-full min-h-[2.75rem] bg-transparent border-b pb-1.5 text-slate-700 focus:outline-none break-words transition-colors ${
                  isBodyFocused
                    ? 'border-brand-600'
                    : 'border-slate-200 hover:border-slate-300'
                } ${disabled ? 'opacity-70 pointer-events-none' : ''}`}
              />
            </div>
          </div>
        </div>

        {!disabled && (
          <div className="mt-4 pt-3 border-t border-slate-100 sm:pl-7 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 flex-wrap">
              <div className="relative">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setIsSizeModalOpen((prev) => !prev)}
                  title="Pilih Ukuran Heading (H)"
                  aria-label="Pilih Ukuran Heading (H)"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  <Heading className="w-4 h-4 text-slate-600" />
                  <span>
                    {toolbarState.fontSize === 'xl'
                      ? 'H1'
                      : toolbarState.fontSize === 'lg'
                      ? 'H2'
                      : toolbarState.fontSize === 'base'
                      ? 'H3'
                      : toolbarState.fontSize === 'sm'
                      ? 'H4'
                      : 'H'}
                  </span>
                  <ChevronDown className="w-3 h-3 text-slate-400" />
                </button>

                {isSizeModalOpen && (
                  <div className="absolute left-0 bottom-full mb-1 w-40 bg-white border border-slate-200 rounded-xl shadow-lg py-1 z-50">
                    <div className="px-3 py-1.5 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                      Pilih Ukuran Teks (H)
                    </div>
                    {FONT_SIZE_OPTIONS.map((opt) => {
                      const active = toolbarState.fontSize === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            applyFormatCommand({ kind: 'size', size: opt.value });
                            setIsSizeModalOpen(false);
                          }}
                          className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between transition-colors cursor-pointer ${
                            active ? 'bg-brand-50 text-brand-700 font-semibold' : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span>{opt.label}</span>
                          <span className="text-[10px] text-slate-400">
                            {opt.value === 'xl' ? 'Heading 1' : opt.value === 'lg' ? 'Heading 2' : opt.value === 'base' ? 'Heading 3' : 'Heading 4'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <span aria-hidden="true" className="w-px h-4 bg-slate-200 mx-1" />

              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyFormatCommand({ kind: 'bold' })}
                title="Tebal"
                aria-label="Tebal"
                aria-pressed={toolbarState.isBold}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  toolbarState.isBold
                    ? 'bg-brand-50 text-brand-700'
                    : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Bold className="w-4 h-4" />
              </button>

              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyFormatCommand({ kind: 'italic' })}
                title="Miring"
                aria-label="Miring"
                aria-pressed={toolbarState.isItalic}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  toolbarState.isItalic
                    ? 'bg-brand-50 text-brand-700'
                    : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Italic className="w-4 h-4" />
              </button>

              <span aria-hidden="true" className="w-px h-4 bg-slate-200 mx-1" />

              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyFormatCommand({ kind: 'bullet' })}
                title="Daftar bullet"
                aria-label="Daftar bullet"
                aria-pressed={toolbarState.isBullet}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  toolbarState.isBullet
                    ? 'bg-brand-50 text-brand-700'
                    : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <List className="w-4 h-4" />
              </button>

              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyFormatCommand({ kind: 'numbered' })}
                title="Daftar bernomor"
                aria-label="Daftar bernomor"
                aria-pressed={toolbarState.isNumbered}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  toolbarState.isNumbered
                    ? 'bg-brand-50 text-brand-700'
                    : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <ListOrdered className="w-4 h-4" />
              </button>
            </div>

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
          </div>
        )}
      </div>
    );
  }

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
          {(
            Object.keys(INPUT_QUESTION_TYPE_LABELS) as Exclude<
              QuestionType,
              'read_only_text' | 'content_block' | 'separator'
            >[]
          ).map((typeKey) => (
            <option key={typeKey} value={typeKey}>
              {INPUT_QUESTION_TYPE_LABELS[typeKey]}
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
                      isSensitive,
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

            <div className="sm:col-span-2 pt-3 border-t border-slate-200 space-y-2">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={disabled}
                  checked={isSensitive}
                  onChange={(e) =>
                    onChange({
                      ...question,
                      uploadSettings: {
                        acceptedTypes,
                        maxSizeMB,
                        isSensitive: e.target.checked,
                      },
                    })
                  }
                  className="mt-0.5 rounded border-slate-300 text-brand-600 focus:ring-brand-600"
                />
                <div className="space-y-0.5">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    Sensitif Content (Hanya Owner + Dilindungi Password)
                  </span>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    File dienkripsi di brankas privat, tersembunyi dari link publik/partner/klien maupun ekspor, dan hanya bisa dibuka oleh Owner setelah memasukkan Password Brankas.
                  </p>
                </div>
              </label>

              {isSensitive && !hasVaultPassword && onOpenVaultSettings && !disabled && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg">
                  <span className="text-[11px] font-medium text-amber-900">
                    Atur Password Brankas formulir terlebih dahulu sebelum mempublikasikan.
                  </span>
                  <button
                    type="button"
                    onClick={onOpenVaultSettings}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-amber-900 bg-white hover:bg-amber-100 border border-amber-300 rounded-md cursor-pointer shrink-0"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Atur Password Brankas
                  </button>
                </div>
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
