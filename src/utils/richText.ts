import type { ReadOnlyTextSettings, TextDisplaySize } from '../types/form';

export type RichInlinePart =
  | { kind: 'br' }
  | {
      kind: 'text';
      text: string;
      bold: boolean;
      italic: boolean;
      size?: TextDisplaySize;
      href?: string;
    };

export type RichBlockNode =
  | { kind: 'paragraph'; parts: RichInlinePart[] }
  | { kind: 'list'; ordered: boolean; items: RichInlinePart[][] };

const VALID_SIZES = new Set<TextDisplaySize>(['sm', 'base', 'lg', 'xl']);

export function getReadOnlyTextSizeClass(fontSize?: TextDisplaySize): string {
  switch (fontSize) {
    case 'sm':
      return 'text-xs sm:text-sm leading-relaxed';
    case 'lg':
      return 'text-base sm:text-lg leading-relaxed';
    case 'xl':
      return 'text-lg sm:text-xl leading-relaxed';
    case 'base':
    default:
      return 'text-sm sm:text-base leading-relaxed';
  }
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#39;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/&gt;/gi, '>')
    .replace(/&lt;/gi, '<')
    .replace(/&amp;/gi, '&');
}

export function sanitizeRichLinkHref(raw: string): string {
  if (typeof raw !== 'string') return '';
  const trimmed = decodeHtmlEntities(raw).trim();
  if (!trimmed || trimmed.length > 2000) return '';
  if (/[\u0000-\u001F\s]/.test(trimmed)) return '';

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('https://') ||
    lower.startsWith('http://') ||
    lower.startsWith('mailto:')
  ) {
    return trimmed;
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return '';
  }
  if (/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return '';
}

const ALLOWED_SANITIZE_TAGS = new Set([
  'p',
  'ul',
  'ol',
  'li',
  'br',
  'strong',
  'em',
  'span',
  'a',
]);

/**
 * Strict allowlist sanitizer safe for both Node.js server and browser.
 * Strips all scripts, styles, unknown tags, and attributes except `data-size` on `<span>`
 * and validated `href` on `<a>`.
 */
export function sanitizeRichHtml(rawHtml: string): string {
  if (typeof rawHtml !== 'string' || !rawHtml) return '';

  const withoutDangerousBlocks = rawHtml
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '');

  const tokens = withoutDangerousBlocks.split(/(<[^>]+>)/g);
  const out: string[] = [];
  const openLinkStack: boolean[] = [];

  for (const token of tokens) {
    if (!token) continue;
    if (!token.startsWith('<') || !token.endsWith('>')) {
      out.push(escapeHtml(decodeHtmlEntities(token)));
      continue;
    }

    const match = token.match(/^<\s*(\/?)\s*([a-zA-Z0-9]+)([\s\S]*?)\/?\s*>$/);
    if (!match) continue;

    const isClosing = match[1] === '/';
    let tag = match[2].toLowerCase();
    const attrs = match[3] || '';

    if (tag === 'b') tag = 'strong';
    else if (tag === 'i') tag = 'em';
    else if (tag === 'div') tag = 'p';

    if (!ALLOWED_SANITIZE_TAGS.has(tag)) continue;

    if (tag === 'br') {
      if (!isClosing) out.push('<br>');
      continue;
    }

    if (tag === 'a') {
      if (isClosing) {
        const wasValid = openLinkStack.pop();
        if (wasValid) {
          out.push('</a>');
        }
        continue;
      }
      const hrefMatch =
        attrs.match(/\bhref\s*=\s*"([^"]*)"/i) ??
        attrs.match(/\bhref\s*=\s*'([^']*)'/i);
      const safeHref = sanitizeRichLinkHref(hrefMatch ? hrefMatch[1] : '');
      if (safeHref) {
        openLinkStack.push(true);
        out.push(
          `<a href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer">`,
        );
      } else {
        openLinkStack.push(false);
      }
      continue;
    }

    if (isClosing) {
      out.push(`</${tag}>`);
      continue;
    }

    if (tag === 'span') {
      const sizeMatch = attrs.match(/\bdata-size\s*=\s*["'](sm|base|lg|xl)["']/i);
      if (
        sizeMatch &&
        VALID_SIZES.has(sizeMatch[1].toLowerCase() as TextDisplaySize)
      ) {
        out.push(`<span data-size="${sizeMatch[1].toLowerCase()}">`);
      } else {
        out.push('<span>');
      }
      continue;
    }

    out.push(`<${tag}>`);
  }

  while (openLinkStack.length > 0) {
    if (openLinkStack.pop()) {
      out.push('</a>');
    }
  }

  return out.join('');
}

export function stripRichHtmlToPlainText(html: string): string {
  if (!html) return '';
  const withNewlines = html
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/\s*(p|div|li|ul|ol)\s*>/gi, '\n')
    .replace(/<[^>]+>/g, '');
  return decodeHtmlEntities(withNewlines)
    .replace(/\u200B/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trimEnd();
}

export function getCanonicalRichHtmlFromSettings(
  settings?: Partial<ReadOnlyTextSettings>,
  fallbackDescription?: string,
): string {
  if (settings && typeof settings.html === 'string') {
    return sanitizeRichHtml(settings.html);
  }

  const plain = settings?.text || fallbackDescription || '';
  if (!plain.trim()) return '';

  const wrapInline = (escapedLine: string): string => {
    let result = escapedLine;
    if (!result) return '';
    if (settings?.isItalic) result = `<em>${result}</em>`;
    if (settings?.isBold) result = `<strong>${result}</strong>`;
    if (settings?.fontSize && settings.fontSize !== 'base') {
      result = `<span data-size="${settings.fontSize}">${result}</span>`;
    }
    return result;
  };

  const lines = plain.split('\n');
  if (
    settings?.displayStyle === 'bullet' ||
    settings?.displayStyle === 'numbered'
  ) {
    const nonEmpty = lines
      .map((l: string) => l.trimEnd())
      .filter((l: string) => l.trim().length > 0);
    if (nonEmpty.length === 0) return '';
    const tag = settings.displayStyle === 'numbered' ? 'ol' : 'ul';
    const lis = nonEmpty
      .map((l: string) => `<li>${wrapInline(escapeHtml(l))}</li>`)
      .join('');
    return `<${tag}>${lis}</${tag}>`;
  }

  return lines
    .map((line: string) => {
      const content = wrapInline(escapeHtml(line));
      return `<p>${content || '<br>'}</p>`;
    })
    .join('');
}

export function getCanonicalRichHtmlFromTextOrHtml(
  html?: string,
  text?: string,
): string {
  if (typeof html === 'string' && html.trim().length > 0) {
    return sanitizeRichHtml(html);
  }
  const plain = typeof text === 'string' ? text : '';
  if (!plain.trim()) return '';
  return plain
    .split('\n')
    .map((line) => `<p>${line ? escapeHtml(line) : '<br>'}</p>`)
    .join('');
}

const SIZE_TO_FONT_ATTR: Record<TextDisplaySize, string> = {
  sm: '2',
  base: '3',
  lg: '5',
  xl: '6',
};

const FONT_ATTR_TO_SIZE: Record<string, TextDisplaySize> = {
  '1': 'sm',
  '2': 'sm',
  '3': 'base',
  '4': 'lg',
  '5': 'lg',
  '6': 'xl',
  '7': 'xl',
};

export function fontSizeToExecValue(size: TextDisplaySize): string {
  return SIZE_TO_FONT_ATTR[size] ?? '3';
}

export function execValueToFontSize(
  val: string | null | undefined,
): TextDisplaySize | null {
  if (!val) return null;
  return FONT_ATTR_TO_SIZE[val.trim()] ?? null;
}

export function canonicalHtmlToEditorHtml(canonicalHtml: string): string {
  const safe = sanitizeRichHtml(canonicalHtml);
  if (!safe) return '';

  return safe
    .replace(/<(\/?)strong>/gi, '<$1b>')
    .replace(/<(\/?)em>/gi, '<$1i>')
    .replace(
      /<span\s+data-size="(sm|base|lg|xl)">/gi,
      (_m, sz: string) =>
        `<font size="${SIZE_TO_FONT_ATTR[sz as TextDisplaySize] ?? '3'}">`,
    )
    .replace(/<\/span>/gi, '</font>');
}

function walkEditorNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    const raw = (node.textContent ?? '').replace(/\u200B/g, '');
    return escapeHtml(raw);
  }

  if (node.nodeType !== Node.ELEMENT_NODE) {
    return '';
  }

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (
    tag === 'script' ||
    tag === 'style' ||
    tag === 'iframe' ||
    tag === 'object'
  ) {
    return '';
  }

  if (tag === 'br') {
    return '<br>';
  }

  const childrenHtml = Array.from(el.childNodes).map(walkEditorNode).join('');

  if (tag === 'a') {
    const safeHref = sanitizeRichLinkHref(el.getAttribute('href') ?? '');
    if (!childrenHtml) return '';
    return safeHref
      ? `<a href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer">${childrenHtml}</a>`
      : childrenHtml;
  }

  if (tag === 'b' || tag === 'strong') {
    return childrenHtml ? `<strong>${childrenHtml}</strong>` : '';
  }

  if (tag === 'i' || tag === 'em') {
    return childrenHtml ? `<em>${childrenHtml}</em>` : '';
  }

  if (tag === 'font') {
    const sizeAttr = el.getAttribute('size') ?? '';
    const mapped = FONT_ATTR_TO_SIZE[sizeAttr];
    if (!childrenHtml) return '';
    return mapped
      ? `<span data-size="${mapped}">${childrenHtml}</span>`
      : childrenHtml;
  }

  if (tag === 'span') {
    if (!childrenHtml) return '';
    let result = childrenHtml;
    const dataSize = el.getAttribute('data-size') as TextDisplaySize | null;
    if (dataSize && VALID_SIZES.has(dataSize)) {
      result = `<span data-size="${dataSize}">${result}</span>`;
    }
    const fontWeight = el.style?.fontWeight;
    if (fontWeight === 'bold' || Number(fontWeight) >= 600) {
      result = `<strong>${result}</strong>`;
    }
    if (el.style?.fontStyle === 'italic') {
      result = `<em>${result}</em>`;
    }
    return result;
  }

  if (tag === 'ul' || tag === 'ol') {
    return childrenHtml ? `<${tag}>${childrenHtml}</${tag}>` : '';
  }

  if (tag === 'li') {
    return `<li>${childrenHtml || '<br>'}</li>`;
  }

  if (tag === 'p' || tag === 'div') {
    const trimmed = childrenHtml.trim();
    if (/^<(ul|ol)\b/i.test(trimmed)) {
      return childrenHtml;
    }
    return `<p>${childrenHtml || '<br>'}</p>`;
  }

  return childrenHtml;
}

export function domToCanonicalHtml(root: HTMLElement): string {
  const raw = Array.from(root.childNodes).map(walkEditorNode).join('');
  const sanitized = sanitizeRichHtml(raw);
  const plain = stripRichHtmlToPlainText(sanitized);
  const hasList = /<(ul|ol)>[\s\S]*<li>/i.test(sanitized);
  if (!plain.trim() && !hasList) {
    return '';
  }
  return sanitized;
}

export function parseCanonicalHtmlToBlocks(html: string): RichBlockNode[] {
  const safe = sanitizeRichHtml(html);
  if (!safe) return [];

  const blocks: RichBlockNode[] = [];
  let currentParagraph: RichInlinePart[] | null = null;
  let currentList: { ordered: boolean; items: RichInlinePart[][] } | null = null;
  let currentListItem: RichInlinePart[] | null = null;

  let boldDepth = 0;
  let italicDepth = 0;
  const spanSizeStack: (TextDisplaySize | null)[] = [];
  const linkStack: (string | null)[] = [];

  const getCurrentSize = (): TextDisplaySize | undefined => {
    for (let i = spanSizeStack.length - 1; i >= 0; i--) {
      if (spanSizeStack[i]) return spanSizeStack[i] as TextDisplaySize;
    }
    return undefined;
  };

  const getCurrentHref = (): string | undefined => {
    for (let i = linkStack.length - 1; i >= 0; i--) {
      if (linkStack[i]) return linkStack[i] as string;
    }
    return undefined;
  };

  const pushPart = (part: RichInlinePart) => {
    if (currentListItem) {
      currentListItem.push(part);
      return;
    }
    if (!currentParagraph) {
      currentParagraph = [];
    }
    currentParagraph.push(part);
  };

  const flushParagraph = () => {
    if (currentParagraph && currentParagraph.length > 0) {
      blocks.push({ kind: 'paragraph', parts: currentParagraph });
    }
    currentParagraph = null;
  };

  const flushListItem = () => {
    if (currentList && currentListItem) {
      currentList.items.push(currentListItem);
    }
    currentListItem = null;
  };

  const flushList = () => {
    flushListItem();
    if (currentList && currentList.items.length > 0) {
      blocks.push({
        kind: 'list',
        ordered: currentList.ordered,
        items: currentList.items,
      });
    }
    currentList = null;
  };

  const tokens = safe.split(/(<[^>]+>)/g);

  for (const token of tokens) {
    if (!token) continue;
    if (!token.startsWith('<')) {
      const text = decodeHtmlEntities(token);
      if (text) {
        const href = getCurrentHref();
        pushPart({
          kind: 'text',
          text,
          bold: boldDepth > 0,
          italic: italicDepth > 0,
          size: getCurrentSize(),
          ...(href ? { href } : {}),
        });
      }
      continue;
    }

    const match = token.match(/^<\s*(\/?)\s*([a-zA-Z0-9]+)([\s\S]*?)>$/);
    if (!match) continue;

    const isClosing = match[1] === '/';
    const tag = match[2].toLowerCase();
    const attrs = match[3] || '';

    if (tag === 'br') {
      pushPart({ kind: 'br' });
    } else if (tag === 'strong') {
      boldDepth = isClosing ? Math.max(0, boldDepth - 1) : boldDepth + 1;
    } else if (tag === 'em') {
      italicDepth = isClosing ? Math.max(0, italicDepth - 1) : italicDepth + 1;
    } else if (tag === 'a') {
      if (isClosing) {
        linkStack.pop();
      } else {
        const hrefMatch = attrs.match(/href="([^"]+)"/i);
        const safeHref = hrefMatch ? sanitizeRichLinkHref(hrefMatch[1]) : '';
        linkStack.push(safeHref || null);
      }
    } else if (tag === 'span') {
      if (isClosing) {
        spanSizeStack.pop();
      } else {
        const sizeMatch = attrs.match(/data-size="(sm|base|lg|xl)"/i);
        const sz = sizeMatch
          ? (sizeMatch[1].toLowerCase() as TextDisplaySize)
          : null;
        spanSizeStack.push(sz && VALID_SIZES.has(sz) ? sz : null);
      }
    } else if (tag === 'p') {
      if (isClosing) {
        flushParagraph();
      } else {
        flushParagraph();
        currentParagraph = [];
      }
    } else if (tag === 'ul' || tag === 'ol') {
      if (isClosing) {
        flushList();
      } else {
        flushParagraph();
        flushList();
        currentList = { ordered: tag === 'ol', items: [] };
      }
    } else if (tag === 'li') {
      if (isClosing) {
        flushListItem();
      } else {
        if (!currentList) {
          flushParagraph();
          currentList = { ordered: false, items: [] };
        }
        flushListItem();
        currentListItem = [];
      }
    }
  }

  flushList();
  flushParagraph();

  return blocks;
}
