import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bold,
  Check,
  Italic,
  Link2,
  List,
  ListOrdered,
  Unlink,
  X,
} from 'lucide-react';
import {
  canonicalHtmlToEditorHtml,
  domToCanonicalHtml,
  getCanonicalRichHtmlFromTextOrHtml,
  sanitizeRichLinkHref,
  stripRichHtmlToPlainText,
} from '@/src/utils/richText';

interface RichTextEditorProps {
  valueHtml?: string;
  valueText?: string;
  disabled?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  minHeightClass?: string;
  onChange: (next: { html: string; text: string }) => void;
}

interface ToolbarState {
  isBold: boolean;
  isItalic: boolean;
  isBullet: boolean;
  isNumbered: boolean;
  activeLinkHref: string | null;
}

const EMPTY_STATE: ToolbarState = {
  isBold: false,
  isItalic: false,
  isBullet: false,
  isNumbered: false,
  activeLinkHref: null,
};

function findClosestAnchor(
  container: HTMLElement,
  node: Node | null,
): HTMLAnchorElement | null {
  let cur: Node | null = node;
  while (cur && cur !== container) {
    if (
      cur.nodeType === Node.ELEMENT_NODE &&
      (cur as HTMLElement).tagName.toLowerCase() === 'a'
    ) {
      return cur as HTMLAnchorElement;
    }
    cur = cur.parentNode;
  }
  return null;
}

export function RichTextEditor({
  valueHtml,
  valueText,
  disabled = false,
  placeholder = 'Tuliskan isi konten...',
  ariaLabel = 'Editor teks kaya',
  minHeightClass = 'min-h-[4.5rem]',
  onChange,
}: RichTextEditorProps) {
  const [isFocused, setIsFocused] = useState(false);
  const [toolbarState, setToolbarState] = useState<ToolbarState>(EMPTY_STATE);
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [linkUrlInput, setLinkUrlInput] = useState('');
  const [editingLinkHref, setEditingLinkHref] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);

  const editorRef = useRef<HTMLDivElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const lastSyncedHtmlRef = useRef<string>('');
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const canonicalHtml = getCanonicalRichHtmlFromTextOrHtml(valueHtml, valueText);
  const isEmpty =
    stripRichHtmlToPlainText(canonicalHtml).trim().length === 0 &&
    !/<(ul|ol)>[\s\S]*<li>/i.test(canonicalHtml);

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (canonicalHtml === lastSyncedHtmlRef.current) return;
    if (isFocused && document.activeElement === el) return;

    el.innerHTML = canonicalHtmlToEditorHtml(canonicalHtml);
    lastSyncedHtmlRef.current = canonicalHtml;
  }, [canonicalHtml, isFocused]);

  const syncToParent = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    const nextHtml = domToCanonicalHtml(el);
    const nextText = stripRichHtmlToPlainText(nextHtml).slice(0, 5000);
    lastSyncedHtmlRef.current = nextHtml;
    onChangeRef.current({ html: nextHtml, text: nextText });
  }, []);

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
    const anchor = findClosestAnchor(el, range.startContainer);

    setToolbarState({
      isBold: document.queryCommandState('bold'),
      isItalic: document.queryCommandState('italic'),
      isBullet: document.queryCommandState('insertUnorderedList'),
      isNumbered: document.queryCommandState('insertOrderedList'),
      activeLinkHref: anchor?.getAttribute('href') ?? null,
    });
  }, []);

  useEffect(() => {
    if (!isFocused) return;
    const onSelectionChange = () => refreshToolbarState();
    document.addEventListener('selectionchange', onSelectionChange);
    return () => document.removeEventListener('selectionchange', onSelectionChange);
  }, [isFocused, refreshToolbarState]);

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

  const applyFormat = (cmd: 'bold' | 'italic' | 'bullet' | 'numbered') => {
    if (disabled) return;
    if (!ensureSelectionInEditor()) return;

    try {
      document.execCommand('styleWithCSS', false, 'false');
    } catch {
      // Ignore unsupported browsers
    }

    if (cmd === 'bold') document.execCommand('bold');
    else if (cmd === 'italic') document.execCommand('italic');
    else if (cmd === 'bullet') document.execCommand('insertUnorderedList');
    else if (cmd === 'numbered') document.execCommand('insertOrderedList');

    syncToParent();
    refreshToolbarState();
  };

  const handleOpenLinkBar = () => {
    if (disabled) return;
    let detectedHref = toolbarState.activeLinkHref;
    const el = editorRef.current;
    if (el) {
      const sel = window.getSelection();
      if (
        sel &&
        sel.rangeCount > 0 &&
        el.contains(sel.anchorNode) &&
        el.contains(sel.focusNode)
      ) {
        const range = sel.getRangeAt(0);
        savedRangeRef.current = range.cloneRange();
        detectedHref =
          findClosestAnchor(el, range.startContainer)?.getAttribute('href') ?? detectedHref;
      }
    }
    setEditingLinkHref(detectedHref ?? null);
    setLinkUrlInput(detectedHref ?? 'https://');
    setLinkError(null);
    setLinkModalOpen((prev) => !prev);
  };

  const handleApplyLink = () => {
    if (disabled) return;
    const safeHref = sanitizeRichLinkHref(linkUrlInput);
    if (!safeHref) {
      setLinkError('Masukkan URL tautan yang valid (contoh: https://contoh.com).');
      return;
    }

    if (!ensureSelectionInEditor()) return;
    const sel = window.getSelection();
    const el = editorRef.current;
    if (!sel || !el || sel.rangeCount === 0) return;

    const range = sel.getRangeAt(0);
    const existingAnchor = findClosestAnchor(el, range.startContainer);

    if (range.collapsed && existingAnchor) {
      existingAnchor.setAttribute('href', safeHref);
      existingAnchor.setAttribute('target', '_blank');
      existingAnchor.setAttribute('rel', 'noopener noreferrer');
    } else if (range.collapsed) {
      const anchor = document.createElement('a');
      anchor.href = safeHref;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.textContent = safeHref;
      range.insertNode(anchor);
      const after = document.createRange();
      after.setStartAfter(anchor);
      after.collapse(true);
      sel.removeAllRanges();
      sel.addRange(after);
    } else {
      document.execCommand('createLink', false, safeHref);
      const newAnchor = findClosestAnchor(el, sel.anchorNode);
      if (newAnchor) {
        newAnchor.setAttribute('target', '_blank');
        newAnchor.setAttribute('rel', 'noopener noreferrer');
      }
    }

    setLinkModalOpen(false);
    setEditingLinkHref(null);
    setLinkError(null);
    syncToParent();
    refreshToolbarState();
  };

  const handleRemoveLink = () => {
    if (disabled) return;
    if (!ensureSelectionInEditor()) return;
    const el = editorRef.current;
    const sel = window.getSelection();
    if (!el || !sel || sel.rangeCount === 0) return;

    const range = sel.getRangeAt(0);
    const anchor = findClosestAnchor(el, range.startContainer);
    if (range.collapsed && anchor) {
      const selectRange = document.createRange();
      selectRange.selectNodeContents(anchor);
      sel.removeAllRanges();
      sel.addRange(selectRange);
    }
    document.execCommand('unlink');
    setLinkModalOpen(false);
    setEditingLinkHref(null);
    setLinkError(null);
    syncToParent();
    refreshToolbarState();
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const plain = e.clipboardData.getData('text/plain');
    if (plain) {
      document.execCommand('insertText', false, plain);
      syncToParent();
    }
  };

  return (
    <div
      className={`rounded-lg border bg-white transition-colors ${
        isFocused
          ? 'border-brand-600 ring-2 ring-brand-600/15'
          : 'border-slate-200 hover:border-slate-300'
      }`}
    >
      {!disabled && (
        <div className="px-2.5 py-1.5 border-b border-slate-100 bg-slate-50/70 rounded-t-lg space-y-2">
          <div className="flex items-center gap-1 flex-wrap">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyFormat('bold')}
              title="Tebal"
              aria-label="Tebal"
              aria-pressed={toolbarState.isBold}
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                toolbarState.isBold
                  ? 'bg-brand-50 text-brand-700'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
              }`}
            >
              <Bold className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyFormat('italic')}
              title="Miring"
              aria-label="Miring"
              aria-pressed={toolbarState.isItalic}
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                toolbarState.isItalic
                  ? 'bg-brand-50 text-brand-700'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
              }`}
            >
              <Italic className="w-3.5 h-3.5" />
            </button>

            <span aria-hidden="true" className="w-px h-4 bg-slate-200 mx-0.5" />

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyFormat('bullet')}
              title="Daftar bullet"
              aria-label="Daftar bullet"
              aria-pressed={toolbarState.isBullet}
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                toolbarState.isBullet
                  ? 'bg-brand-50 text-brand-700'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
              }`}
            >
              <List className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyFormat('numbered')}
              title="Daftar bernomor"
              aria-label="Daftar bernomor"
              aria-pressed={toolbarState.isNumbered}
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                toolbarState.isNumbered
                  ? 'bg-brand-50 text-brand-700'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
              }`}
            >
              <ListOrdered className="w-3.5 h-3.5" />
            </button>

            <span aria-hidden="true" className="w-px h-4 bg-slate-200 mx-0.5" />

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleOpenLinkBar}
              title="Sisipkan atau ubah tautan"
              aria-label="Sisipkan atau ubah tautan"
              aria-pressed={linkModalOpen || Boolean(toolbarState.activeLinkHref)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                linkModalOpen || toolbarState.activeLinkHref
                  ? 'bg-brand-50 text-brand-700'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Tautan</span>
            </button>
          </div>

          {linkModalOpen && (
            <div className="p-2 bg-white border border-slate-200 rounded-md space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  type="url"
                  value={linkUrlInput}
                  onChange={(e) => {
                    setLinkUrlInput(e.target.value);
                    if (linkError) setLinkError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleApplyLink();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      setLinkModalOpen(false);
                    }
                  }}
                  placeholder="https://contoh.com"
                  aria-label="URL tautan"
                  className="flex-1 min-w-[180px] px-2.5 py-1 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded focus:outline-none focus:bg-white focus:border-brand-600"
                />
                <button
                  type="button"
                  onClick={handleApplyLink}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 rounded transition-colors cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Terapkan</span>
                </button>
                {(editingLinkHref || toolbarState.activeLinkHref) && (
                  <button
                    type="button"
                    onClick={handleRemoveLink}
                    title="Hapus tautan"
                    aria-label="Hapus tautan"
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-red-600 bg-red-50 hover:bg-red-100 rounded transition-colors cursor-pointer"
                  >
                    <Unlink className="w-3.5 h-3.5" />
                    <span>Hapus</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setLinkModalOpen(false)}
                  title="Tutup"
                  aria-label="Tutup panel tautan"
                  className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {linkError && (
                <p className="text-[11px] text-red-600">{linkError}</p>
              )}
            </div>
          )}
        </div>
      )}

      <div className="relative px-3 py-2.5">
        {isEmpty && (
          <span className="pointer-events-none select-none absolute top-2.5 left-3 text-sm text-slate-400">
            {placeholder}
          </span>
        )}
        <div
          ref={editorRef}
          contentEditable={!disabled}
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label={ariaLabel}
          onFocus={() => {
            setIsFocused(true);
            refreshToolbarState();
          }}
          onBlur={() => {
            setIsFocused(false);
            setToolbarState(EMPTY_STATE);
            syncToParent();
          }}
          onInput={syncToParent}
          onKeyUp={refreshToolbarState}
          onMouseUp={refreshToolbarState}
          onPaste={handlePaste}
          className={`rich-text-editor rich-text-editor-links w-full ${minHeightClass} text-sm text-slate-800 focus:outline-none break-words ${
            disabled ? 'opacity-70 pointer-events-none' : ''
          }`}
        />
      </div>
    </div>
  );
}
